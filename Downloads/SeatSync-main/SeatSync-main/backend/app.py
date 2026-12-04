+#!/usr/bin/env python3
"""SeatSync Unified Python Application Server (Port 3000).

Serves:
- Pure HTML, CSS, ES-module JS, and image assets from public/
- Clean-URL SPA fallback for client routes (/, /movies, /movies/:id, /movies/:id/book)
- Python group seat arrangement & recommendation engine (/api/seats/recommend)
"""

from __future__ import annotations

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import mimetypes
import os
from pathlib import Path
from typing import Any, Dict, Optional
from urllib import parse as urllib_parse

from seat_engine import analyze_group_seating, validate_request_payload


ROOT_DIR = Path(__file__).resolve().parent.parent
PUBLIC_DIR = ROOT_DIR / "public"

# Register reliable web MIME types
mimetypes.add_type("application/javascript; charset=utf-8", ".js")
mimetypes.add_type("application/javascript; charset=utf-8", ".mjs")
mimetypes.add_type("text/css; charset=utf-8", ".css")
mimetypes.add_type("image/svg+xml", ".svg")
mimetypes.add_type("image/jpeg", ".jpg")
mimetypes.add_type("image/jpeg", ".jpeg")


class SeatSyncRequestHandler(BaseHTTPRequestHandler):
    server_version = "SeatSyncPythonServer/3.0"

    def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
        return

    def _send_json(self, status_code: int, body: Any) -> None:
        encoded = json.dumps(body).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(encoded)))
        self.end_headers()
        self.wfile.write(encoded)

    def _send_file(self, file_path: Path, cache_control: str = "no-cache") -> None:
        if not file_path.is_file():
            self._send_json(404, {"error": "File not found."})
            return
        mime_type, _ = mimetypes.guess_type(str(file_path))
        if not mime_type:
            mime_type = "application/octet-stream"
        data = file_path.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", mime_type)
        self.send_header("Cache-Control", cache_control)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def _read_json_body(self) -> tuple[Optional[Dict[str, Any]], Optional[str]]:
        try:
            content_length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            return None, "Invalid Content-Length header."

        if content_length <= 0 or content_length > 2_000_000:
            return None, "Invalid or oversized request body."

        raw = self.rfile.read(content_length)
        try:
            parsed = json.loads(raw.decode("utf-8"))
        except Exception:
            return None, "Malformed JSON payload."

        if not isinstance(parsed, dict):
            return None, "Request body must be a JSON object."
        return parsed, None

    def _resolve_static_path(self, raw_path: str) -> Optional[Path]:
        clean = raw_path.lstrip("/")
        if clean.startswith("src/assets/images/"):
            clean = clean.replace("src/assets/images/", "assets/images/", 1)
        target = (PUBLIC_DIR / clean).resolve()
        public_root = PUBLIC_DIR.resolve()
        if target != public_root and not str(target).startswith(str(public_root) + os.sep):
            return None
        return target

    def do_GET(self) -> None:
        parsed_url = urllib_parse.urlparse(self.path)
        req_path = urllib_parse.unquote(parsed_url.path)

        if req_path in ("/health", "/api/health", "/api/seats/health"):
            self._send_json(200, {"status": "ok", "engine": "python"})
            return

        if req_path.startswith("/api/"):
            self._send_json(404, {"error": "API endpoint not found."})
            return

        if req_path != "/":
            candidate = self._resolve_static_path(req_path)
            if candidate and candidate.is_file():
                cache = (
                    "public, max-age=3600"
                    if req_path.startswith("/assets/")
                    else "no-cache"
                )
                self._send_file(candidate, cache_control=cache)
                return

            ext = Path(req_path).suffix.lower()
            if ext in {".js", ".mjs", ".css", ".jpg", ".jpeg", ".png", ".svg", ".ico", ".json", ".map"}:
                self._send_json(404, {"error": f"Static asset not found: {req_path}"})
                return

        self._send_file(PUBLIC_DIR / "index.html", cache_control="no-cache")

    def do_POST(self) -> None:
        parsed_url = urllib_parse.urlparse(self.path)
        req_path = parsed_url.path

        if req_path in ("/recommend", "/api/seats/recommend"):
            body, err = self._read_json_body()
            if err or body is None:
                self._send_json(400, {"error": err or "Invalid request."})
                return

            validated_req, val_err = validate_request_payload(body, require_seats=True)
            if val_err or validated_req is None:
                self._send_json(400, {"error": val_err or "Validation failed."})
                return

            result = analyze_group_seating(
                showtime_id=validated_req["showtimeId"],
                all_seats=validated_req["seats"],
                ticket_quantity=validated_req["ticketQuantity"],
                priority=validated_req["priority"],
            )
            self._send_json(200, result)
            return

        self._send_json(404, {"error": "API endpoint not found."})


def main() -> None:
    host = os.environ.get("HOST", "0.0.0.0")
    port = int(os.environ.get("PORT", "3000"))
    server = ThreadingHTTPServer((host, port), SeatSyncRequestHandler)
    print(f"SeatSync Python server running on http://{host}:{port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
