#!/usr/bin/env python3
"""Validate that a Pen design command stays on the repository-approved route."""

from __future__ import annotations

import json
import os
import sys
from collections.abc import Callable, Sequence


AGENT_MODE_FLAGS = {
    "--agent",
    "--custom",
    "--effort",
    "--list-models",
    "--max-failed-calls",
    "--model",
    "--prompt",
    "--prompt-file",
    "--repo",
    "--tasks",
    "--usage",
    "--verbose",
    "--verbose-mcp",
    "-C",
    "-c",
    "-f",
    "-m",
    "-p",
    "-t",
    "-v",
}
APP_MODE_FLAGS = {"--app", "-a"}


def has_flag(command: Sequence[str], flags: set[str]) -> bool:
    return any(
        argument in flags
        or any(
            flag.startswith("--") and argument.startswith(f"{flag}=")
            for flag in flags
        )
        for argument in command
    )


def option_value_state(
    command: Sequence[str], long_flag: str, short_flag: str
) -> tuple[bool, bool]:
    present = False
    valid = True
    for index, argument in enumerate(command):
        if argument not in {long_flag, short_flag}:
            continue
        present = True
        if index + 1 >= len(command) or command[index + 1].startswith("-"):
            valid = False
    return present, valid


def classify_route(command: Sequence[str]) -> tuple[bool, str, str | None]:
    if not command or command[0] != "pen":
        return False, "unknown", "EXPECTED_PEN_COMMAND"

    if has_flag(command, AGENT_MODE_FLAGS):
        return False, "agent", "WRONG_AGENT_ROUTE"

    if len(command) >= 2 and command[1] == "interactive":
        if has_flag(command, APP_MODE_FLAGS):
            return False, "app", "UNSUPPORTED_PEN_ROUTE"
        input_present, input_valid = option_value_state(command, "--in", "-i")
        output_present, output_valid = option_value_state(
            command, "--out", "-o"
        )
        if (input_present and not input_valid) or (
            output_present and not output_valid
        ):
            return False, "structured", "INVALID_ROUTE_ARGUMENTS"
        if output_present:
            return True, "structured", None
        return False, "structured", "HEADLESS_OUTPUT_REQUIRED"

    input_present, input_valid = option_value_state(command, "--in", "-i")
    export_present, export_valid = option_value_state(command, "--export", "-e")
    if input_present and export_present:
        if not input_valid or not export_valid:
            return False, "export-only", "INVALID_ROUTE_ARGUMENTS"
        return True, "export-only", None

    return False, "unknown", "UNSUPPORTED_PEN_ROUTE"


def main(
    argv: Sequence[str],
    exec_command: Callable[[str, list[str]], object] = os.execvp,
) -> int:
    arguments = list(argv[1:])
    execute = arguments[:1] == ["--execute"]
    if execute:
        arguments = arguments[1:]

    command = arguments
    if command[:1] == ["--"]:
        command = command[1:]

    allowed, execution_mode, fault_class = classify_route(command)
    print(
        json.dumps(
            {
                "allowed": allowed,
                "executionMode": execution_mode,
                "faultClass": fault_class,
                "observedAttempt": not allowed,
                "consumedAttempt": False,
            },
            separators=(",", ":"),
        ),
        flush=True,
    )
    if not allowed:
        return 2
    if execute:
        exec_command(command[0], command)
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
