#!/usr/bin/env python3
"""Extract and cluster domain terms from code and docs using stdlib heuristics."""

from __future__ import annotations

import argparse
import json
import re
from collections import Counter, defaultdict
from pathlib import Path
from typing import Iterable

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
TOKEN_RE = re.compile(r"[A-Za-z][A-Za-z0-9_]+")
STOP_WORDS = {
    "class",
    "interface",
    "service",
    "repository",
    "manager",
    "helper",
    "utils",
    "model",
    "entity",
    "record",
    "async",
    "task",
    "public",
    "private",
    "internal",
    "protected",
    "return",
    "void",
    "using",
    "namespace",
    "application",
    "domain",
    "shared",
    "common",
    "base",
    "core",
}


def iter_files(root: Path) -> Iterable[Path]:
    suffixes = {".cs", ".md", ".txt", ".json", ".yaml", ".yml"}
    for path in root.rglob("*"):
        if any(part in IGNORE_DIRS for part in path.parts):
            continue
        if path.is_file() and path.suffix.lower() in suffixes:
            yield path


def split_identifier(token: str) -> list[str]:
    cleaned = token.replace("_", " ")
    parts = re.sub(r"([a-z0-9])([A-Z])", r"\1 \2", cleaned).split()
    return [
        part.lower()
        for part in parts
        if len(part) > 2 and part.lower() not in STOP_WORDS
    ]


def top_module(path: Path, root: Path) -> str:
    rel = path.relative_to(root)
    return rel.parts[0] if len(rel.parts) > 1 else path.stem


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Cluster domain terms from repository files."
    )
    parser.add_argument("repo", help="Repository or document root to analyze.")
    parser.add_argument(
        "--output", required=True, help="Path to write the JSON clustering output."
    )
    parser.add_argument(
        "--top", type=int, default=12, help="Number of top terms per module."
    )
    args = parser.parse_args()

    root = Path(args.repo).resolve()
    global_terms: Counter[str] = Counter()
    module_terms: dict[str, Counter[str]] = defaultdict(Counter)
    samples: dict[str, list[str]] = defaultdict(list)

    for file_path in iter_files(root):
        module = top_module(file_path, root)
        text = file_path.read_text(encoding="utf-8", errors="ignore")
        for raw_token in TOKEN_RE.findall(text):
            parts = split_identifier(raw_token)
            if not parts:
                continue
            for part in parts:
                global_terms[part] += 1
                module_terms[module][part] += 1
            if len(samples[module]) < 25:
                samples[module].append(raw_token)

    shared_terms = [
        {
            "term": term,
            "module_count": sum(
                1 for counter in module_terms.values() if term in counter
            ),
            "count": count,
        }
        for term, count in global_terms.most_common()
        if sum(1 for counter in module_terms.values() if term in counter) > 1
    ][:25]

    output = {
        "root": str(root),
        "top_terms": [
            {"term": term, "count": count}
            for term, count in global_terms.most_common(args.top * 2)
        ],
        "modules": [
            {
                "name": module,
                "top_terms": [
                    {"term": term, "count": count}
                    for term, count in counter.most_common(args.top)
                ],
                "sample_identifiers": samples[module],
            }
            for module, counter in sorted(module_terms.items())
        ],
        "shared_terms": shared_terms,
    }

    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(
        json.dumps(output, indent=2, ensure_ascii=False), encoding="utf-8"
    )


if __name__ == "__main__":
    main()
