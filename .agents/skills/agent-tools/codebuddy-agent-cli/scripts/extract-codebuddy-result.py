#!/usr/bin/env python3
"""Extract the CodeBuddy result payload from a raw wrapper output stream.

The wrapper prints a CBC_* receipt block, then CodeBuddy's raw output, then a
trailing CBC_EXIT_CODE line. Receipt lines can contain "[REDACTED]", so locate
the JSON payload by the first line that starts with "[" instead of the first
"[" character. Read the final answer from the element whose type is "result".
"""

from __future__ import annotations

import json
import pathlib
import sys


def payload_text(raw: str) -> str:
    marker = raw.find("\n[")
    if marker != -1:
        return raw[marker + 1:]
    if raw.startswith("["):
        return raw
    raise ValueError("no JSON payload array found after the CBC receipt")


def main() -> int:
    if len(sys.argv) != 2:
        print("usage: extract-codebuddy-result.py <raw-output-file>", file=sys.stderr)
        return 2

    try:
        raw = pathlib.Path(sys.argv[1]).read_text(encoding="utf-8")
        document, _ = json.JSONDecoder().raw_decode(payload_text(raw))
    except (OSError, UnicodeError, ValueError, json.JSONDecodeError) as error:
        print(f"extract-codebuddy-result: {error}", file=sys.stderr)
        return 2

    if not isinstance(document, list):
        print("extract-codebuddy-result: payload is not a message array", file=sys.stderr)
        return 2

    final = next((item for item in document if item.get("type") == "result"), None)
    if final is None:
        print("extract-codebuddy-result: no result element found", file=sys.stderr)
        return 2

    json.dump(
        {
            "result": final.get("result"),
            "is_error": final.get("is_error"),
            "num_turns": final.get("num_turns"),
            "permission_denials": final.get("permission_denials"),
            "session_id": final.get("session_id"),
            "total_cost_usd": final.get("total_cost_usd"),
        },
        sys.stdout,
        ensure_ascii=False,
        indent=2,
    )
    sys.stdout.write("\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
