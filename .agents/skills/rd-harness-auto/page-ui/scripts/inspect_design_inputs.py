#!/usr/bin/env python3
"""Resolve and inventory local design-reference images."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import struct
import subprocess
import sys
from pathlib import Path


ROLES = {"TARGET", "CURRENT", "CANDIDATE", "SUPPORTING"}
SCOPES = {"FULL_SHELL", "PAGE", "CROP", "SUPPORTING"}
IMAGE_SUFFIXES = {".png", ".jpg", ".jpeg", ".gif", ".webp"}


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--item", action="append", nargs=3, metavar=("ROLE", "SCOPE", "PATH"),
        required=True,
    )
    parser.add_argument("--output", type=Path)
    return parser.parse_args()


def resolve_path(raw: str) -> tuple[Path | None, str | None]:
    if re.match(r"^[A-Za-z]:[\\/]", raw):
        try:
            result = subprocess.run(
                ["wslpath", "-u", raw], check=True, capture_output=True,
                text=True,
            )
        except (OSError, subprocess.CalledProcessError) as error:
            return None, f"wslpath failed: {error}"
        return Path(result.stdout.strip()).resolve(), None
    return Path(raw).expanduser().resolve(), None


def image_size(path: Path) -> tuple[int, int] | None:
    data = path.read_bytes()
    if data.startswith(b"\x89PNG\r\n\x1a\n") and len(data) >= 24:
        return struct.unpack(">II", data[16:24])
    if data[:6] in {b"GIF87a", b"GIF89a"} and len(data) >= 10:
        return struct.unpack("<HH", data[6:10])
    if data.startswith(b"RIFF") and data[8:12] == b"WEBP" and data[12:16] == b"VP8X":
        return (
            1 + int.from_bytes(data[24:27], "little"),
            1 + int.from_bytes(data[27:30], "little"),
        )
    if data.startswith(b"\xff\xd8"):
        index = 2
        while index + 9 < len(data):
            if data[index] != 0xFF:
                index += 1
                continue
            marker = data[index + 1]
            length = int.from_bytes(data[index + 2:index + 4], "big")
            if marker in range(0xC0, 0xC4):
                return struct.unpack(">HH", data[index + 5:index + 9])[::-1]
            index += max(length + 2, 2)
    return None


def expand(path: Path) -> list[Path]:
    if path.is_dir():
        return sorted(
            item for item in path.rglob("*")
            if item.is_file() and item.suffix.lower() in IMAGE_SUFFIXES
        )
    return [path]


def inspect(role: str, scope: str, raw: str) -> list[dict[str, object]]:
    resolved, error = resolve_path(raw)
    if error or resolved is None:
        return [{"role": role, "scope": scope, "original_path": raw,
                 "resolved_path": None, "readable": False, "error": error}]
    paths = expand(resolved)
    if not paths:
        return [{"role": role, "scope": scope, "original_path": raw,
                 "resolved_path": str(resolved), "readable": False,
                 "error": "directory contains no supported images"}]
    records = []
    for path in paths:
        readable = path.is_file() and os.access(path, os.R_OK)
        record: dict[str, object] = {
            "role": role, "scope": scope, "original_path": raw,
            "resolved_path": str(path), "readable": readable,
        }
        if readable:
            payload = path.read_bytes()
            size = image_size(path)
            record.update({"sha256": hashlib.sha256(payload).hexdigest(),
                           "media_type": path.suffix.lower().lstrip(".")})
            if size:
                record.update({"width": size[0], "height": size[1]})
            else:
                record["error"] = "image dimensions could not be detected"
        else:
            record["error"] = "path is not a readable file"
        records.append(record)
    return records


def main() -> int:
    args = parse_args()
    errors = []
    records = []
    for role, scope, raw in args.item:
        role, scope = role.upper(), scope.upper()
        if role not in ROLES or scope not in SCOPES:
            errors.append(f"invalid role/scope: {role}/{scope}")
            continue
        records.extend(inspect(role, scope, raw))
    if not any(item.get("role") == "TARGET" and item.get("readable") for item in records):
        errors.append("at least one readable TARGET is required")
    payload = {"valid": not errors and all(
        item.get("readable") and not item.get("error") for item in records
    ),
               "inputs": records, "errors": errors}
    rendered = json.dumps(payload, ensure_ascii=False, indent=2)
    if args.output:
        args.output.write_text(rendered + "\n", encoding="utf-8")
    else:
        print(rendered)
    return 0 if payload["valid"] else 1


if __name__ == "__main__":
    sys.exit(main())
