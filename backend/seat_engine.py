"""SeatSync Python Group Seat Recommendation & Arrangement Engine.

Owns 100% of seat-arrangement logic:
- Finding consecutive available seats in the same row while respecting walkway aisles.
- Scoring and ranking group arrangements by viewing distance, center alignment, and budget.
- Supporting variable group sizes (1 to 10 tickets).
- Generating clearly explained split-seat alternatives when consecutive seats cannot fit.
- Validating request payloads and outgoing seat recommendations.
"""

from __future__ import annotations

import math
from typing import Any, Dict, List, Optional, Tuple


VALID_PRIORITIES = {"best-overall", "best-viewing", "best-budget"}
MIN_GROUP_SIZE = 1
MAX_GROUP_SIZE = 10


def is_selectable_seat(seat: Dict[str, Any]) -> bool:
    status = seat.get("availability_status")
    if status == "available":
        return True
    if status == "locked" and bool(seat.get("locked_by_current_user")):
        return True
    return False


def row_sort_key(label: str) -> int:
    value = 0
    for ch in str(label).strip().upper():
        if "A" <= ch <= "Z":
            value = value * 26 + (ord(ch) - 64)
        else:
            value = value * 36 + ord(ch)
    return value


def score_seat(
    seat: Dict[str, Any],
    row_index: int,
    total_rows: int,
    min_col: int,
    max_col: int,
    min_price_cents: int,
    max_price_cents: int,
    priority: str,
) -> float:
    normalized_depth = 0.6 if total_rows <= 1 else row_index / (total_rows - 1)
    depth_score = max(0.0, 1.0 - abs(normalized_depth - 0.62) / 0.62)

    mid_col = (min_col + max_col) / 2.0
    half_span = max(1.0, (max_col - min_col) / 2.0)
    seat_num = int(seat["seat_number"])
    center_score = max(0.0, 1.0 - abs(seat_num - mid_col) / half_span)

    price_cents = int(seat["effective_price_cents"])
    price_span = max(1, max_price_cents - min_price_cents)
    if max_price_cents == min_price_cents:
        budget_score = 1.0
    else:
        budget_score = max(0.0, 1.0 - (price_cents - min_price_cents) / price_span)

    tier = seat.get("tier", "standard")
    tier_bonus = 0.95 if tier == "recliner" else (0.85 if tier == "premium" else 0.65)

    if priority == "best-viewing":
        return depth_score * 50.0 + center_score * 40.0 + tier_bonus * 10.0
    if priority == "best-budget":
        return budget_score * 55.0 + depth_score * 25.0 + center_score * 20.0
    return depth_score * 40.0 + center_score * 35.0 + budget_score * 15.0 + tier_bonus * 10.0


def find_consecutive_runs_in_row(
    seats_in_row: List[Dict[str, Any]],
    size: int,
    allow_cross_aisle: bool = False,
) -> List[List[Dict[str, Any]]]:
    if len(seats_in_row) < size or size < 1:
        return []
    ordered = sorted(seats_in_row, key=lambda s: int(s["seat_number"]))
    runs: List[List[Dict[str, Any]]] = []

    for i in range(0, len(ordered) - size + 1):
        window = ordered[i : i + size]
        contiguous = True
        for j in range(1, len(window)):
            if int(window[j]["seat_number"]) != int(window[j - 1]["seat_number"]) + 1:
                contiguous = False
                break
            if not allow_cross_aisle and bool(window[j].get("is_aisle")):
                contiguous = False
                break
        if contiguous:
            runs.append(window)

    return runs


def max_consecutive_block_size(
    by_row: Dict[str, List[Dict[str, Any]]],
    allow_cross_aisle: bool = False,
) -> int:
    max_block = 0
    for row_seats in by_row.values():
        ordered = sorted(row_seats, key=lambda s: int(s["seat_number"]))
        current = 0
        for idx, seat in enumerate(ordered):
            if idx == 0 or (
                int(seat["seat_number"]) == int(ordered[idx - 1]["seat_number"]) + 1
                and (allow_cross_aisle or not bool(seat.get("is_aisle")))
            ):
                current += 1
            else:
                current = 1
            if current > max_block:
                max_block = current
    return max_block


def format_recommendation_item(
    seats: List[Dict[str, Any]],
    score: int,
    is_contiguous: bool,
    arrangement_type: str,
    split_pattern: str,
    explanation: str,
) -> Dict[str, Any]:
    ordered = sorted(seats, key=lambda s: (row_sort_key(s["row_label"]), int(s["seat_number"])))
    total_price_cents = sum(int(s["effective_price_cents"]) for s in ordered)
    rows_used: List[str] = []
    for s in ordered:
        if s["row_label"] not in rows_used:
            rows_used.append(s["row_label"])
    row_summary = (
        f"Row {rows_used[0]}" if len(rows_used) == 1 else f"Rows {', '.join(rows_used)}"
    )
    return {
        "seats": ordered,
        "seatIds": [s["seat_id"] for s in ordered],
        "seatCodes": [s["seat_code"] for s in ordered],
        "rowSummary": row_summary,
        "arrangementType": arrangement_type,
        "isContiguous": is_contiguous,
        "splitPattern": split_pattern,
        "score": max(1, min(100, int(score))),
        "totalPriceCents": total_price_cents,
        "explanation": explanation,
    }


def validate_recommendation(
    recommendation: Optional[Dict[str, Any]],
    requested_quantity: int,
    selectable_seat_ids: set[str],
) -> bool:
    if recommendation is None:
        return True
    rec_seats = recommendation.get("seats", [])
    if len(rec_seats) != requested_quantity:
        return False
    seen_ids: set[str] = set()
    for seat in rec_seats:
        sid = seat.get("seat_id")
        if not sid or sid not in selectable_seat_ids or sid in seen_ids:
            return False
        seen_ids.add(sid)
    if recommendation.get("isContiguous") and len(rec_seats) > 1:
        rows = {s["row_label"] for s in rec_seats}
        if len(rows) != 1:
            return False
        nums = sorted(int(s["seat_number"]) for s in rec_seats)
        if any(nums[i] != nums[i - 1] + 1 for i in range(1, len(nums))):
            return False
    return True


def analyze_group_seating(
    showtime_id: str,
    all_seats: List[Dict[str, Any]],
    ticket_quantity: int,
    priority: str = "best-overall",
) -> Dict[str, Any]:
    if ticket_quantity < MIN_GROUP_SIZE or ticket_quantity > MAX_GROUP_SIZE or not all_seats:
        return {
            "showtimeId": showtime_id,
            "requestedCount": ticket_quantity,
            "priority": priority,
            "adjacentRecommendation": None,
            "alternatives": [],
            "unavailableReason": "Select a valid showtime and ticket quantity to view recommendations.",
            "validated": True,
        }

    selectable = [s for s in all_seats if is_selectable_seat(s)]
    selectable_ids = {s["seat_id"] for s in selectable}

    if len(selectable) < ticket_quantity:
        plural_rem = "" if len(selectable) == 1 else "s"
        plural_req = "" if ticket_quantity == 1 else "s"
        return {
            "showtimeId": showtime_id,
            "requestedCount": ticket_quantity,
            "priority": priority,
            "adjacentRecommendation": None,
            "alternatives": [],
            "unavailableReason": (
                f"Only {len(selectable)} selectable seat{plural_rem} remain for this showtime, "
                f"fewer than your requested {ticket_quantity} ticket{plural_req}."
            ),
            "validated": True,
        }

    unique_rows = sorted({s["row_label"] for s in all_seats}, key=row_sort_key)
    row_index_map = {label: idx for idx, label in enumerate(unique_rows)}

    cols = [int(s["seat_number"]) for s in all_seats]
    min_col = min(cols)
    max_col = max(cols)

    prices = [int(s["effective_price_cents"]) for s in selectable]
    min_price = min(prices)
    max_price = max(prices)

    seat_score_map: Dict[str, float] = {}
    for seat in selectable:
        r_idx = row_index_map.get(seat["row_label"], 0)
        seat_score_map[seat["seat_id"]] = score_seat(
            seat,
            r_idx,
            len(unique_rows),
            min_col,
            max_col,
            min_price,
            max_price,
            priority,
        )

    by_row: Dict[str, List[Dict[str, Any]]] = {}
    for seat in selectable:
        by_row.setdefault(seat["row_label"], []).append(seat)

    best_adjacent: Optional[Dict[str, Any]] = None
    for row_label, seats_in_row in by_row.items():
        for run in find_consecutive_runs_in_row(seats_in_row, ticket_quantity, allow_cross_aisle=False):
            avg_score = sum(seat_score_map.get(s["seat_id"], 0.0) for s in run) / len(run)
            rounded = round(avg_score)
            seat_codes_str = ", ".join(s["seat_code"] for s in run)
            explanation = (
                f"Seat {run[0]['seat_code']} in Row {row_label} is aligned near the auditorium viewing sweet spot."
                if ticket_quantity == 1
                else f"Row {row_label} provides {ticket_quantity} consecutive seats together ({seat_codes_str}) without crossing an aisle."
            )
            candidate = format_recommendation_item(
                seats=run,
                score=rounded,
                is_contiguous=True,
                arrangement_type="single-seat" if ticket_quantity == 1 else "consecutive-same-row",
                split_pattern="Best single seat" if ticket_quantity == 1 else f"{ticket_quantity} together",
                explanation=explanation,
            )
            if best_adjacent is None or candidate["score"] > best_adjacent["score"]:
                best_adjacent = candidate

    if best_adjacent is not None:
        is_valid = validate_recommendation(best_adjacent, ticket_quantity, selectable_ids)
        return {
            "showtimeId": showtime_id,
            "requestedCount": ticket_quantity,
            "priority": priority,
            "adjacentRecommendation": best_adjacent if is_valid else None,
            "alternatives": [],
            "unavailableReason": None if is_valid else "Recommendation validation failed.",
            "validated": is_valid,
        }

    max_unbroken = max_consecutive_block_size(by_row, allow_cross_aisle=False)
    max_across_aisle = max_consecutive_block_size(by_row, allow_cross_aisle=True)
    block_plural = "" if max_unbroken == 1 else "s"

    if max_across_aisle >= ticket_quantity and max_unbroken < ticket_quantity:
        unavailable_reason = (
            f"Seats in the same row are separated by a walkway aisle or booked seats "
            f"(largest unbroken section has {max_unbroken} seat{block_plural})."
        )
    else:
        unavailable_reason = (
            f"No single row currently has {ticket_quantity} unbroken consecutive seats available together "
            f"(largest unbroken block has {max_unbroken} seat{block_plural})."
        )

    alternatives: List[Dict[str, Any]] = []
    seen_keys: set[str] = set()

    def register_alternative(cand: Dict[str, Any]) -> None:
        if not validate_recommendation(cand, ticket_quantity, selectable_ids):
            return
        key = ",".join(sorted(cand["seatIds"]))
        if key not in seen_keys:
            seen_keys.add(key)
            alternatives.append(cand)

    for row_label, seats_in_row in by_row.items():
        for run in find_consecutive_runs_in_row(seats_in_row, ticket_quantity, allow_cross_aisle=True):
            avg_score = sum(seat_score_map.get(s["seat_id"], 0.0) for s in run) / len(run)
            register_alternative(
                format_recommendation_item(
                    seats=run,
                    score=max(1, round(avg_score - 4)),
                    is_contiguous=False,
                    arrangement_type="same-row-across-aisle",
                    split_pattern=f"Row {row_label} across aisle",
                    explanation=f"Same row ({row_label}) split across a walkway aisle.",
                )
            )

    if ticket_quantity >= 2:
        split_configs: List[Tuple[int, int]] = []
        half_a = math.ceil(ticket_quantity / 2)
        half_b = ticket_quantity - half_a
        split_configs.append((half_a, half_b))
        if ticket_quantity >= 3 and (ticket_quantity - 1) != half_a:
            split_configs.append((ticket_quantity - 1, 1))

        for first_size, second_size in split_configs:
            first_candidates = []
            second_candidates = []

            for row_label, seats_in_row in by_row.items():
                r_idx = row_index_map.get(row_label, 0)
                for run in find_consecutive_runs_in_row(seats_in_row, first_size, allow_cross_aisle=False):
                    avg = sum(seat_score_map.get(s["seat_id"], 0.0) for s in run) / len(run)
                    first_candidates.append({"seats": run, "avg": avg, "rowIdx": r_idx})
                for run in find_consecutive_runs_in_row(seats_in_row, second_size, allow_cross_aisle=False):
                    avg = sum(seat_score_map.get(s["seat_id"], 0.0) for s in run) / len(run)
                    second_candidates.append({"seats": run, "avg": avg, "rowIdx": r_idx})

            best_split: Optional[Dict[str, Any]] = None
            for a in first_candidates:
                a_ids = {s["seat_id"] for s in a["seats"]}
                for b in second_candidates:
                    if any(s["seat_id"] in a_ids for s in b["seats"]):
                        continue
                    row_dist = abs(a["rowIdx"] - b["rowIdx"])
                    penalty = row_dist * 5
                    combined_score = max(
                        1,
                        round((a["avg"] * first_size + b["avg"] * second_size) / ticket_quantity - penalty),
                    )
                    combined_seats = a["seats"] + b["seats"]
                    row_a = a["seats"][0]["row_label"]
                    row_b = b["seats"][0]["row_label"]
                    explanation = (
                        f"{first_size} + {second_size} split in Row {row_a} separated by unavailable seats."
                        if row_dist == 0
                        else f"{first_size} seats in Row {row_a} paired with {second_size} seats in "
                        f"{'adjacent ' if row_dist == 1 else ''}Row {row_b}."
                    )
                    cand = format_recommendation_item(
                        seats=combined_seats,
                        score=combined_score,
                        is_contiguous=False,
                        arrangement_type="split-clusters",
                        split_pattern=f"{first_size} + {second_size} split",
                        explanation=explanation,
                    )
                    if best_split is None or cand["score"] > best_split["score"]:
                        best_split = cand

            if best_split is not None:
                register_alternative(best_split)

    if not alternatives:
        top_seats = sorted(
            selectable,
            key=lambda s: seat_score_map.get(s["seat_id"], 0.0),
            reverse=True,
        )[:ticket_quantity]
        avg_score = round(sum(seat_score_map.get(s["seat_id"], 0.0) for s in top_seats) / len(top_seats))
        register_alternative(
            format_recommendation_item(
                seats=top_seats,
                score=avg_score,
                is_contiguous=False,
                arrangement_type="scattered-best",
                split_pattern="Best available individual seats",
                explanation=f"{ticket_quantity} highest-scoring individual seats across available rows.",
            )
        )

    alternatives.sort(key=lambda item: item["score"], reverse=True)

    return {
        "showtimeId": showtime_id,
        "requestedCount": ticket_quantity,
        "priority": priority,
        "adjacentRecommendation": None,
        "alternatives": alternatives[:3],
        "unavailableReason": unavailable_reason,
        "validated": True,
    }


def validate_request_payload(
    payload: Any,
    require_seats: bool = True,
) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    if not isinstance(payload, dict):
        return None, "Request body must be a JSON object."

    showtime_id = payload.get("showtimeId")
    if not isinstance(showtime_id, str) or not showtime_id.strip():
        return None, "showtimeId must be a non-empty string."

    ticket_qty = payload.get("ticketQuantity")
    if not isinstance(ticket_qty, int) or isinstance(ticket_qty, bool):
        return None, "ticketQuantity must be an integer."
    if ticket_qty < MIN_GROUP_SIZE or ticket_qty > MAX_GROUP_SIZE:
        return None, f"ticketQuantity must be between {MIN_GROUP_SIZE} and {MAX_GROUP_SIZE}."

    priority = payload.get("priority", "best-overall")
    if priority not in VALID_PRIORITIES:
        return None, f"priority must be one of {sorted(VALID_PRIORITIES)}."

    seats = payload.get("seats")
    if seats is None and not require_seats:
        return {
            "showtimeId": showtime_id.strip(),
            "ticketQuantity": ticket_qty,
            "priority": priority,
            "seats": None,
        }, None

    if not isinstance(seats, list):
        return None, "seats must be a list."

    normalized_seats: List[Dict[str, Any]] = []
    required_keys = (
        "seat_id",
        "row_label",
        "seat_number",
        "seat_code",
        "effective_price_cents",
        "availability_status",
    )
    for idx, seat in enumerate(seats):
        if not isinstance(seat, dict):
            return None, f"seats[{idx}] must be an object."
        for key in required_keys:
            if key not in seat:
                return None, f"seats[{idx}] is missing required field '{key}'."
        normalized_seats.append(seat)

    return {
        "showtimeId": showtime_id.strip(),
        "ticketQuantity": ticket_qty,
        "priority": priority,
        "seats": normalized_seats,
    }, None
