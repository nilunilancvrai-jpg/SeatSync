#!/usr/bin/env python3
"""Static asset packager for SeatSync (copies public/ -> dist/ cleanly without Vite/TS)."""

from __future__ import annotations

from pathlib import Path
import shutil


def main() -> None:
    root_dir = Path(__file__).resolve().parent.parent
    public_dir = root_dir / "public"
    dist_dir = root_dir / "dist"

    if not public_dir.is_dir():
        raise SystemExit("public/ directory does not exist.")

    if dist_dir.exists():
        shutil.rmtree(dist_dir)
    shutil.copytree(public_dir, dist_dir)
    print(f"Built static SeatSync output in {dist_dir}")


if __name__ == "__main__":
    main()
