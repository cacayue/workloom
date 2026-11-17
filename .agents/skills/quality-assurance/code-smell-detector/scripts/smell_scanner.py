from __future__ import annotations

import argparse
import json
import re
from pathlib import Path
from typing import Any

CODE_EXTENSIONS = {
    ".js",
    ".jsx",
    ".ts",
    ".tsx",
    ".py",
    ".java",
    ".kt",
    ".go",
    ".rs",
    ".json",
    ".yml",
    ".yaml",
}
IGNORED_DIRS = {"node_modules", ".git", "dist", "build", "coverage"}
FUNCTION_RE = re.compile(r"^\s*(def |async def |function |export function |const .*?=\s*\(|class )")
PARAMETER_RE = re.compile(r"\((.*?)\)")


def is_candidate_file(path: Path) -> bool:
    return path.is_file() and path.suffix.lower() in CODE_EXTENSIONS


def normalize(path: Path) -> str:
    return str(path.resolve()).replace("\\", "/")


def count_parameters(line: str) -> int:
    match = PARAMETER_RE.search(line)
    if not match:
        return 0
    raw = match.group(1).strip()
    if not raw:
        return 0
    return len([part for part in raw.split(",") if part.strip()])


def collect_file_metrics(path: Path) -> dict[str, Any]:
    text = path.read_text(encoding="utf-8", errors="ignore")
    lines = text.splitlines()
    function_lines = [line for line in lines if FUNCTION_RE.search(line)]
    parameter_counts = [count_parameters(line) for line in function_lines]
    long_line_count = sum(1 for line in lines if len(line) >= 20)
    return {
        "path": normalize(path),
        "line_count": len(lines),
        "function_like_count": len(function_lines),
        "max_parameter_count": max(parameter_counts, default=0),
        "long_line_count": long_line_count,
    }


def scan_directory(path: Path, limit: int = 30) -> dict[str, Any]:
    files: list[dict[str, Any]] = []
    for candidate in sorted(path.rglob("*")):
        if any(part in IGNORED_DIRS for part in candidate.parts):
            continue
        if is_candidate_file(candidate):
            files.append(collect_file_metrics(candidate))
        if len(files) >= limit:
            break
    return {
        "target": normalize(path),
        "mode": "directory",
        "coverage_mode": "full" if len(files) < limit else "sampled",
        "file_count": len(files),
        "files": files,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Collect lightweight code smell evidence.")
    parser.add_argument("target", help="File or directory to scan")
    parser.add_argument("--limit", type=int, default=30, help="Max files for directory scans")
    args = parser.parse_args()

    target = Path(args.target)
    if not target.exists():
        raise SystemExit(f"Target does not exist: {target}")

    if target.is_dir():
        result = scan_directory(target, limit=args.limit)
    else:
        result = {
            "target": normalize(target),
            "mode": "file",
            "coverage_mode": "full",
            "file_count": 1,
            "files": [collect_file_metrics(target)],
        }

    print(json.dumps(result, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
