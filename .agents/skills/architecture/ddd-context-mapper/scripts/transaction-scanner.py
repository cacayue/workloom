#!/usr/bin/env python3
"""Scan C# code for transaction-boundary signals."""

from __future__ import annotations

import argparse
import json
import re
from collections import Counter, defaultdict
from pathlib import Path

IGNORE_DIRS = {
    ".git",
    ".idea",
    ".vscode",
    "bin",
    "obj",
    "node_modules",
    "dist",
    "build",
}
PATTERNS = {
    "save_changes": re.compile(r"\bSaveChanges(?:Async)?\s*\("),
    "transaction_scope": re.compile(r"\bTransactionScope\b"),
    "begin_transaction": re.compile(r"\bBeginTransaction(?:Async)?\s*\("),
    "commit": re.compile(r"\bCommit(?:Async)?\s*\("),
    "rollback": re.compile(r"\bRollback(?:Async)?\s*\("),
    "unit_of_work": re.compile(r"\bUnitOfWork\b|\bIUnitOfWork\b"),
}
TOKEN_RE = re.compile(r"\b[A-Z][A-Za-z0-9_]+\b")


def iter_cs_files(root: Path):
    for path in root.rglob("*.cs"):
        if any(part in IGNORE_DIRS for part in path.parts):
            continue
        yield path


def top_module(path: Path, root: Path) -> str:
    rel = path.relative_to(root)
    return rel.parts[0] if len(rel.parts) > 1 else path.stem


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Scan C# files for transaction patterns."
    )
    parser.add_argument("repo", help="Repository root to analyze.")
    parser.add_argument("--output", required=True, help="Path to write JSON output.")
    parser.add_argument(
        "--context-lines",
        type=int,
        default=2,
        help="Context lines to include around each match.",
    )
    args = parser.parse_args()

    root = Path(args.repo).resolve()
    matches = []
    module_counts: dict[str, Counter[str]] = defaultdict(Counter)

    for file_path in iter_cs_files(root):
        module = top_module(file_path, root)
        lines = file_path.read_text(encoding="utf-8", errors="ignore").splitlines()
        for line_index, line in enumerate(lines, start=1):
            for pattern_name, pattern in PATTERNS.items():
                if not pattern.search(line):
                    continue
                start = max(0, line_index - 1 - args.context_lines)
                end = min(len(lines), line_index + args.context_lines)
                context = lines[start:end]
                nearby_tokens = Counter(
                    token for segment in context for token in TOKEN_RE.findall(segment)
                )
                module_counts[module][pattern_name] += 1
                matches.append(
                    {
                        "file": str(file_path.relative_to(root)).replace("\\", "/"),
                        "module": module,
                        "line": line_index,
                        "pattern": pattern_name,
                        "snippet": "\n".join(context),
                        "nearby_entities": [
                            token for token, _ in nearby_tokens.most_common(8)
                        ],
                    }
                )

    output = {
        "root": str(root),
        "matches": matches,
        "module_summary": [
            {"module": module, "pattern_counts": dict(counter)}
            for module, counter in sorted(module_counts.items())
        ],
    }

    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(
        json.dumps(output, indent=2, ensure_ascii=False), encoding="utf-8"
    )


if __name__ == "__main__":
    main()
