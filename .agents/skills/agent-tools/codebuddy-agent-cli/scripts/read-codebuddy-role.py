#!/usr/bin/env python3
"""Load role instructions for the CodeBuddy agent CLI wrapper."""

from __future__ import annotations

import pathlib
import sys
import tomllib


BOUNDARY = """Role boundary:
- This role defines work method and output shape.
- Repository instructions and the caller's task define scope and authority.
- CodeBuddy command options define the effective model, tools, sessions, and permissions.
- Status values are complete, partial, blocked, or needs_input.
"""


def load_role(path: pathlib.Path) -> str:
    try:
        text = path.read_text(encoding="utf-8")
    except (OSError, UnicodeError) as error:
        raise ValueError(f"cannot read role file: {error}") from error

    if path.suffix.lower() != ".toml":
        instructions = text.strip()
    else:
        try:
            document = tomllib.loads(text)
        except tomllib.TOMLDecodeError as error:
            raise ValueError(f"invalid TOML role: {error}") from error
        instructions = document.get("developer_instructions")
        if not isinstance(instructions, str):
            raise ValueError("TOML role requires a string developer_instructions field")
        instructions = instructions.strip()

    if not instructions:
        raise ValueError("role instructions are empty")
    return f"{BOUNDARY}\nRole instructions:\n{instructions}\n"


def main() -> int:
    if len(sys.argv) != 2:
        print("usage: read-codebuddy-role.py <role-file>", file=sys.stderr)
        return 2

    try:
        instructions = load_role(pathlib.Path(sys.argv[1]))
    except ValueError as error:
        print(f"read-codebuddy-role: {error}", file=sys.stderr)
        return 2

    sys.stdout.write(instructions)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
