import json
from pathlib import Path
import sys
import threading
import unittest
from http.server import ThreadingHTTPServer
from urllib import request as urllib_request

sys.path.insert(0, str(Path(__file__).resolve().parent))

from app import SeatSyncRequestHandler  # noqa: E402
from seat_engine import analyze_group_seating, validate_request_payload  # noqa: E402


def make_seat(
    row_label: str,
    seat_number: int,
    status: str = "available",
    price_cents: int = 1800,
    tier: str = "standard",
    locked_by_me: bool = False,
    is_aisle: bool | None = None,
) -> dict:
    if is_aisle is None:
        is_aisle = seat_number in (4, 9)
    return {
        "seat_id": f"seat-{row_label}-{seat_number}",
        "row_label": row_label,
        "seat_number": seat_number,
        "seat_code": f"{row_label}{seat_number}",
        "tier": tier,
        "base_price_cents": price_cents,
        "effective_price_cents": price_cents,
        "is_aisle": is_aisle,
        "is_accessible": False,
        "availability_status": status,
        "locked_by_current_user": locked_by_me,
        "lock_expires_at": None,
    }


class TestPythonSeatBackend(unittest.TestCase):
    def test_consecutive_same_row_and_aisle_avoidance(self) -> None:
        all_seats = []
        for row in ("A", "B", "C", "D", "E", "F"):
            tier = "premium" if row in ("D", "E") else "standard"
            price = 2400 if tier == "premium" else 1600
            for num in range(1, 11):
                status = "available"
                if row == "D" and num in (5, 6):
                    status = "booked"
                if row == "E" and num == 5:
                    status = "locked"
                all_seats.append(make_seat(row, num, status=status, price_cents=price, tier=tier))

        result = analyze_group_seating("st-demo", all_seats, 3, "best-viewing")
        self.assertTrue(result["validated"])
        self.assertIsNone(result["unavailableReason"])
        rec = result["adjacentRecommendation"]
        self.assertIsNotNone(rec)
        self.assertEqual(len(rec["seats"]), 3)
        self.assertTrue(rec["isContiguous"])
        for i in range(1, len(rec["seats"])):
            self.assertFalse(rec["seats"][i]["is_aisle"])

        budget = analyze_group_seating("st-demo", all_seats, 2, "best-budget")
        self.assertIsNotNone(budget["adjacentRecommendation"])
        self.assertEqual(budget["adjacentRecommendation"]["totalPriceCents"], 3200)

    def test_split_alternatives_when_consecutive_seats_unavailable(self) -> None:
        seats = [
            make_seat("C", 1, "available", is_aisle=False),
            make_seat("C", 2, "available", is_aisle=False),
            make_seat("C", 3, "available", is_aisle=False),
            make_seat("C", 4, "booked", is_aisle=False),
            make_seat("C", 5, "booked", is_aisle=False),
            make_seat("C", 6, "available", is_aisle=False),
            make_seat("C", 7, "available", is_aisle=False),
        ]
        result = analyze_group_seating("st-split", seats, 5, "best-overall")
        self.assertIsNone(result["adjacentRecommendation"])
        self.assertIn("3 seats", result["unavailableReason"])
        self.assertGreaterEqual(len(result["alternatives"]), 1)
        self.assertEqual(result["alternatives"][0]["splitPattern"], "3 + 2 split")
        self.assertEqual(len(result["alternatives"][0]["seats"]), 5)

    def test_validation_rejects_bad_inputs(self) -> None:
        _, err = validate_request_payload({"showtimeId": "", "ticketQuantity": 2, "seats": []})
        self.assertIsNotNone(err)
        _, err_qty = validate_request_payload({"showtimeId": "s1", "ticketQuantity": 99, "seats": []})
        self.assertIsNotNone(err_qty)

    def test_http_server_routes(self) -> None:
        server = ThreadingHTTPServer(("127.0.0.1", 0), SeatSyncRequestHandler)
        port = server.server_address[1]
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            with urllib_request.urlopen(f"http://127.0.0.1:{port}/api/health") as resp:
                self.assertEqual(resp.status, 200)
                health = json.loads(resp.read().decode("utf-8"))
                self.assertEqual(health["engine"], "python")

            seats = [make_seat("D", num, is_aisle=(num == 4)) for num in range(1, 9)]
            req = urllib_request.Request(
                f"http://127.0.0.1:{port}/api/seats/recommend",
                data=json.dumps(
                    {
                        "showtimeId": "st-http",
                        "ticketQuantity": 3,
                        "priority": "best-overall",
                        "seats": seats,
                    }
                ).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urllib_request.urlopen(req) as resp:
                self.assertEqual(resp.status, 200)
                body = json.loads(resp.read().decode("utf-8"))
                self.assertEqual(body["adjacentRecommendation"]["splitPattern"], "3 together")
        finally:
            server.shutdown()
            server.server_close()


if __name__ == "__main__":
    unittest.main()
