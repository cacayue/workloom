#!/usr/bin/env python3
"""Execute explicit step commands with fail-closed safety checks."""

from __future__ import annotations

import argparse
import json
import shlex
import subprocess
from pathlib import Path

FORBIDDEN_SNIPPETS = [
    "git reset --hard",
    "git clean -fd",
    "git clean -fdx",
    "checkout -- .",
    "rm -rf",
    "del /f /s /q",
    "shutdown ",
]

FORBIDDEN_SHELL_SYNTAX = ["&&", "||", "|", ";", "`", "$(", "\n", "\r"]

ALLOWED_EXECUTABLES = {"python", "python3", "py", "dotnet", "pnpm", "npm", "npx", "git"}
ALLOWED_GIT_SUBCOMMANDS = {"status", "diff", "rev-parse"}
ALLOWED_DOTNET_VERBS = {"build", "test", "format"}
ALLOWED_PACKAGE_MANAGER_SCRIPTS = {
    "build",
    "check",
    "format",
    "lint",
    "test",
    "test:unit",
    "test:gate",
    "typecheck",
    "vitest",
}
ALLOWED_PACKAGE_MANAGER_BINARIES = {"vitest", "playwright", "eslint", "prettier", "tsc"}
ALLOWED_PYTHON_MODULES = {"compileall", "pytest", "unittest"}
ALLOWED_PYTHON_SCRIPT_PATHS = {
    ".claude/skills/safe-refactoring-executor/scripts/parse-refactoring-goal.py",
    ".claude/skills/safe-refactoring-executor/scripts/execute-step.py",
    ".claude/skills/safe-refactoring-executor/scripts/run-tests.py",
    ".claude/skills/safe-refactoring-executor/scripts/safe-refactor.py",
    ".agents/skills/architecture-and-engineering/safe-refactoring-executor/scripts/parse-refactoring-goal.py",
    ".agents/skills/architecture-and-engineering/safe-refactoring-executor/scripts/execute-step.py",
    ".agents/skills/architecture-and-engineering/safe-refactoring-executor/scripts/run-tests.py",
    ".agents/skills/architecture-and-engineering/safe-refactoring-executor/scripts/safe-refactor.py",
}

PYTHON_PATH_FLAGS_BY_SCRIPT = {
    ".claude/skills/safe-refactoring-executor/scripts/parse-refactoring-goal.py": {
        "--output"
    },
    ".claude/skills/safe-refactoring-executor/scripts/execute-step.py": {
        "--repo",
        "--step-file",
        "--output",
    },
    ".claude/skills/safe-refactoring-executor/scripts/run-tests.py": {
        "--repo",
        "--output-json",
        "--output-log",
    },
    ".claude/skills/safe-refactoring-executor/scripts/safe-refactor.py": {
        "--repo",
        "--plan",
        "--output-report",
        "--state-dir",
    },
    ".agents/skills/architecture-and-engineering/safe-refactoring-executor/scripts/parse-refactoring-goal.py": {
        "--output"
    },
    ".agents/skills/architecture-and-engineering/safe-refactoring-executor/scripts/execute-step.py": {
        "--repo",
        "--step-file",
        "--output",
    },
    ".agents/skills/architecture-and-engineering/safe-refactoring-executor/scripts/run-tests.py": {
        "--repo",
        "--output-json",
        "--output-log",
    },
    ".agents/skills/architecture-and-engineering/safe-refactoring-executor/scripts/safe-refactor.py": {
        "--repo",
        "--plan",
        "--output-report",
        "--state-dir",
    },
}

PYTHON_MODULE_PATH_FLAGS = {
    "compileall": set(),
    "pytest": {"--rootdir", "--confcutdir", "--basetemp"},
    "unittest": set(),
}

DOTNET_FLAGS_WITH_VALUES = {
    "-c",
    "--configuration",
    "-f",
    "--framework",
    "--runtime",
    "--verbosity",
    "-v",
    "-o",
    "--output",
    "--artifacts-path",
    "--results-directory",
    "--test-adapter-path",
    "--logger",
    "--filter",
}

DOTNET_BOOLEAN_FLAGS = {
    "--no-restore",
    "--no-build",
    "--nologo",
    "--diagnostics",
}


def workspace_root() -> Path:
    return Path(__file__).resolve().parents[4]


def write_result(path: Path, result: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(result, indent=2, ensure_ascii=False), encoding="utf-8")


def executable_name(argv: list[str]) -> str:
    return Path(argv[0]).name.lower()


def resolve_path(base: Path, candidate: str) -> Path:
    path = Path(candidate)
    if not path.is_absolute():
        path = base / path
    return path.resolve(strict=False)


def is_within(path: Path, root: Path) -> bool:
    try:
        path.relative_to(root)
        return True
    except ValueError:
        return False


def first_non_flag(
    argv: list[str],
    start_index: int = 1,
    flags_with_values: set[str] | None = None,
    flags_without_values: set[str] | None = None,
) -> str | None:
    value_flags = flags_with_values or set()
    boolean_flags = flags_without_values or set()
    index = start_index
    while index < len(argv):
        item = argv[index]
        if item in value_flags:
            index += 2
            continue
        if any(
            item.startswith(f"{flag}=") for flag in value_flags if flag.startswith("--")
        ):
            index += 1
            continue
        if item in boolean_flags:
            index += 1
            continue
        if item.startswith("-"):
            index += 1
            continue
        return item.lower()
    return None


def meaningful_tokens(
    argv: list[str],
    start_index: int = 1,
    flags_with_values: set[str] | None = None,
    flags_without_values: set[str] | None = None,
) -> list[str]:
    tokens: list[str] = []
    value_flags = flags_with_values or set()
    boolean_flags = flags_without_values or set()
    index = start_index
    while index < len(argv):
        item = argv[index]
        if item in value_flags:
            index += 2
            continue
        if any(
            item.startswith(f"{flag}=") for flag in value_flags if flag.startswith("--")
        ):
            index += 1
            continue
        if item in boolean_flags:
            index += 1
            continue
        if item.startswith("-"):
            index += 1
            continue
        tokens.append(item)
        index += 1
    return tokens


def collect_flag_values(items: list[str], flag_names: set[str]) -> list[str]:
    values: list[str] = []
    index = 0
    while index < len(items):
        item = items[index]
        if item in flag_names:
            if index + 1 >= len(items):
                raise ValueError(f"Flag requires a value: {item}")
            values.append(items[index + 1])
            index += 2
            continue
        matched = False
        for flag in flag_names:
            if flag.startswith("--") and item.startswith(f"{flag}="):
                values.append(item.split("=", 1)[1])
                matched = True
                break
        if matched:
            index += 1
            continue
        index += 1
    return values


def validate_repo_target(candidate: str, repo_root: Path, context: str) -> None:
    resolved = resolve_path(repo_root, candidate)
    if not is_within(resolved, repo_root):
        raise ValueError(f"{context} must stay inside the repository: {candidate}")


def resolve_repo_local_path(repo_root: Path, candidate: str, context: str) -> Path:
    resolved = resolve_path(repo_root, candidate)
    if not is_within(resolved, repo_root):
        raise ValueError(f"{context} must stay inside the repository: {candidate}")
    return resolved


def validate_directory_flags(
    argv: list[str], repo_root: Path, flag_names: set[str], context: str
) -> None:
    for value in collect_flag_values(argv[1:], flag_names):
        validate_repo_target(value, repo_root, context)


def validate_dotnet_targets(argv: list[str], repo_root: Path, context: str) -> None:
    targets = meaningful_tokens(
        argv,
        flags_with_values=DOTNET_FLAGS_WITH_VALUES,
        flags_without_values=DOTNET_BOOLEAN_FLAGS,
    )
    for item in targets[1:]:
        validate_repo_target(item, repo_root, context)


def validate_python_module_args(
    module_name: str, argv: list[str], repo_root: Path
) -> None:
    module_args = argv[3:]
    for value in collect_flag_values(
        module_args, PYTHON_MODULE_PATH_FLAGS.get(module_name, set())
    ):
        validate_repo_target(
            value, repo_root, f"Python module argument for {module_name}"
        )
    for item in module_args:
        if item.startswith("-") or item == "discover":
            continue
        if any(sep in item for sep in ("/", "\\")) or item in {".", ".."}:
            validate_repo_target(
                item, repo_root, f"Python module target for {module_name}"
            )


def validate_python_script_args(
    script_relative: str, argv: list[str], repo_root: Path
) -> None:
    script_args = argv[2:]
    for value in collect_flag_values(
        script_args, PYTHON_PATH_FLAGS_BY_SCRIPT.get(script_relative, set())
    ):
        validate_repo_target(
            value, repo_root, f"Python script argument for {script_relative}"
        )


def validate_python_target(argv: list[str], repo_root: Path, context: str) -> None:
    if len(argv) == 1 or argv[1] in {"--version", "-V"}:
        return
    if argv[1] == "-m":
        module_name = argv[2].lower() if len(argv) > 2 else None
        if module_name not in ALLOWED_PYTHON_MODULES:
            raise ValueError(
                f"Python module is not allowed for {context}: {module_name or 'missing'}"
            )
        validate_python_module_args(module_name, argv, repo_root)
        return

    script_path = resolve_path(repo_root, argv[1])
    if script_path.suffix.lower() != ".py":
        raise ValueError(
            "Python execution must target an approved .py file, --version, or an approved -m module."
        )
    if not is_within(script_path, repo_root):
        raise ValueError(f"Python script must stay inside the repository: {argv[1]}")
    script_relative = script_path.relative_to(repo_root).as_posix()
    if script_relative not in ALLOWED_PYTHON_SCRIPT_PATHS:
        raise ValueError(
            f"Python script is not in the approved list: {script_relative}"
        )
    validate_python_script_args(script_relative, argv, repo_root)


def ensure_allowed_entrypoint(argv: list[str], repo_root: Path) -> None:
    executable = executable_name(argv)
    if executable not in ALLOWED_EXECUTABLES:
        raise ValueError(f"Executable is not in the allowed list: {executable}")

    if executable == "git":
        validate_directory_flags(
            argv,
            repo_root,
            {"-C", "--git-dir", "--work-tree"},
            "git scope override",
        )
        subcommand = first_non_flag(
            argv,
            flags_with_values={"-C", "-c", "--git-dir", "--work-tree"},
        )
        if subcommand not in ALLOWED_GIT_SUBCOMMANDS:
            raise ValueError(
                f"Git subcommand is not allowed for safe execution: {subcommand or 'missing'}"
            )
        return

    if executable == "dotnet":
        verb = first_non_flag(argv)
        if verb not in ALLOWED_DOTNET_VERBS:
            raise ValueError(
                f"dotnet verb is not allowed for safe execution: {verb or 'missing'}"
            )
        validate_dotnet_targets(argv, repo_root, "dotnet target")
        return

    if executable == "npx":
        validate_directory_flags(
            argv, repo_root, {"-C", "--prefix"}, "npx directory override"
        )
        binary = first_non_flag(
            argv,
            flags_with_values={"-C", "--prefix"},
        )
        if binary not in ALLOWED_PACKAGE_MANAGER_BINARIES:
            raise ValueError(
                f"npx binary is not allowed for safe execution: {binary or 'missing'}"
            )
        return

    if executable in {"pnpm", "npm"}:
        validate_directory_flags(
            argv,
            repo_root,
            {"-C", "--dir", "--prefix"},
            "package-manager directory override",
        )
        tokens = meaningful_tokens(
            argv,
            flags_with_values={"-C", "--dir", "--prefix", "--filter", "-F"},
            flags_without_values={"-r", "--recursive", "-w", "--workspace-root"},
        )
        if not tokens:
            raise ValueError(
                "Package-manager command is missing an approved script target for safe execution."
            )
        command_name = tokens[0].lower()
        if command_name == "run":
            target = tokens[1].lower() if len(tokens) > 1 else None
            if target not in ALLOWED_PACKAGE_MANAGER_SCRIPTS:
                raise ValueError(
                    f"Package-manager run target is not allowed for safe execution: {target or 'missing'}"
                )
            return
        if command_name not in ALLOWED_PACKAGE_MANAGER_SCRIPTS:
            raise ValueError(
                f"Package-manager command is not allowed for safe execution: {command_name}"
            )
        return

    if executable in {"python", "python3", "py"}:
        validate_python_target(argv, repo_root, "safe execution")
        return


def load_step(path: Path) -> dict:
    data = json.loads(path.read_text(encoding="utf-8"))
    if "commands" not in data:
        raise ValueError("Step file must contain a `commands` array.")
    return data


def validate_command(command: str) -> None:
    lower = command.lower()
    for snippet in FORBIDDEN_SNIPPETS:
        if snippet in lower:
            raise ValueError(f"Forbidden command snippet detected: {snippet}")
    for syntax in FORBIDDEN_SHELL_SYNTAX:
        if syntax in command:
            raise ValueError(f"Shell control syntax is not allowed: {syntax}")


def normalize_command(raw_command: object, repo_root: Path) -> list[str]:
    if isinstance(raw_command, list):
        argv = [str(part) for part in raw_command if str(part).strip()]
    elif isinstance(raw_command, str):
        validate_command(raw_command)
        argv = shlex.split(raw_command, posix=False)
    else:
        raise ValueError("Each step command must be a string or array of strings.")

    if not argv:
        raise ValueError("Step command cannot be empty.")

    validate_command(" ".join(argv))
    ensure_allowed_entrypoint(argv, repo_root)
    return argv


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Execute one explicit refactoring step."
    )
    parser.add_argument(
        "--repo", required=True, help="Repository root where commands should run."
    )
    parser.add_argument(
        "--step-file",
        required=True,
        help="JSON file containing one step with a commands array.",
    )
    parser.add_argument(
        "--output", required=True, help="Path to write the execution result JSON."
    )
    args = parser.parse_args()

    output_path: Path | None = None
    workspace = workspace_root()
    repo_root = resolve_path(workspace, args.repo)

    try:
        if not is_within(repo_root, workspace):
            raise ValueError(
                f"Repository root must stay inside the workspace: {args.repo}"
            )

        output_path = resolve_repo_local_path(
            repo_root, args.output, "Execution result path"
        )
        step_file = resolve_repo_local_path(repo_root, args.step_file, "Step file path")

        step = load_step(step_file)
        commands = step.get("commands", [])
        if not commands:
            result = {
                "title": step.get("title", "Unnamed step"),
                "executed": False,
                "success": False,
                "reason": "No commands defined for this step.",
            }
            write_result(output_path, result)
            raise SystemExit(2)

        executions = []
        for raw_command in commands:
            argv = normalize_command(raw_command, repo_root)
            completed = subprocess.run(
                argv,
                cwd=repo_root,
                shell=False,
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
            )
            execution = {
                "argv": argv,
                "command": " ".join(argv),
                "exit_code": completed.returncode,
                "stdout": completed.stdout,
                "stderr": completed.stderr,
            }
            executions.append(execution)
            if completed.returncode != 0:
                break

        result = {
            "title": step.get("title", "Unnamed step"),
            "executed": True,
            "success": bool(executions)
            and all(item["exit_code"] == 0 for item in executions),
            "executions": executions,
        }
        write_result(output_path, result)
        raise SystemExit(0 if result["success"] else 1)
    except Exception as error:
        result = {
            "title": "Unavailable",
            "executed": False,
            "success": False,
            "error_class": type(error).__name__,
            "reason": str(error),
        }
        if output_path is not None:
            write_result(output_path, result)
        raise SystemExit(1)


if __name__ == "__main__":
    main()
