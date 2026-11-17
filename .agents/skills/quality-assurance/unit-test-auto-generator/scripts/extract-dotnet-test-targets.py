#!/usr/bin/env python3
"""Extract public-method and seam information from .NET source files for test planning."""

from __future__ import annotations

import argparse
import json
import re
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
NAMESPACE_RE = re.compile(r"^\s*namespace\s+([A-Za-z0-9_.]+)")
CLASS_RE = re.compile(
    r"^\s*public\s+(?:sealed\s+|abstract\s+|partial\s+)*class\s+(?P<name>[A-Za-z_][A-Za-z0-9_]*)"
)
METHOD_RE = re.compile(
    r"^\s*public\s+(?P<async>async\s+)?(?P<return>[A-Za-z0-9_<>,.?\[\]]+)\s+(?P<name>[A-Za-z_][A-Za-z0-9_]*)\s*\((?P<params>[^)]*)\)"
)
CTOR_RE_TEMPLATE = r"^\s*public\s+{class_name}\s*\((?P<params>[^)]*)\)"
PARAM_RE = re.compile(
    r"(?:this\s+)?(?P<type>[A-Za-z0-9_<>,.?\[\]]+)\s+(?P<name>[A-Za-z_][A-Za-z0-9_]*)$"
)
THROW_RE = re.compile(r"\bthrow\s+new\s+([A-Za-z_][A-Za-z0-9_.]*)")
BRANCH_PATTERNS = {
    "if": re.compile(r"\bif\s*\("),
    "switch": re.compile(r"\bswitch\s*\("),
    "loop": re.compile(r"\b(for|foreach|while)\s*\("),
    "guard": re.compile(
        r"\bArgumentNullException\b|\bArgumentException\b|\bInvalidOperationException\b"
    ),
}


def iter_cs_files(paths: list[str]) -> list[Path]:
    results: list[Path] = []
    for raw in paths:
        candidate = Path(raw).resolve()
        if candidate.is_file() and candidate.suffix.lower() == ".cs":
            results.append(candidate)
            continue
        if candidate.is_dir():
            for path in candidate.rglob("*.cs"):
                if any(part in IGNORE_DIRS for part in path.parts):
                    continue
                results.append(path)
    return sorted(set(results))


def parse_parameters(raw: str) -> list[dict[str, str]]:
    parameters: list[dict[str, str]] = []
    for part in [item.strip() for item in raw.split(",") if item.strip()]:
        cleaned = re.sub(r"\s*=.*$", "", part).strip()
        cleaned = re.sub(r"\b(in|out|ref|params|this)\b\s+", "", cleaned).strip()
        match = PARAM_RE.search(cleaned)
        if not match:
            continue
        parameters.append({"type": match.group("type"), "name": match.group("name")})
    return parameters


def method_body(lines: list[str], start_index: int) -> list[str]:
    body: list[str] = []
    brace_depth = 0
    saw_open = False
    for line in lines[start_index:]:
        body.append(line)
        opens = line.count("{")
        closes = line.count("}")
        if opens:
            saw_open = True
        brace_depth += opens - closes
        if saw_open and brace_depth <= 0:
            break
    return body


def parse_file(path: Path) -> dict:
    text = path.read_text(encoding="utf-8", errors="ignore")
    lines = text.splitlines()
    namespace = "Global"
    classes: list[dict] = []
    current_class: dict | None = None

    for index, line in enumerate(lines):
        namespace_match = NAMESPACE_RE.match(line)
        if namespace_match:
            namespace = namespace_match.group(1)

        class_match = CLASS_RE.match(line)
        if class_match:
            current_class = {
                "name": class_match.group("name"),
                "namespace": namespace,
                "constructor_dependencies": [],
                "methods": [],
            }
            classes.append(current_class)
            continue

        if current_class is None:
            continue

        ctor_match = re.match(
            CTOR_RE_TEMPLATE.format(class_name=re.escape(current_class["name"])), line
        )
        if ctor_match:
            current_class["constructor_dependencies"] = parse_parameters(
                ctor_match.group("params")
            )
            continue

        method_match = METHOD_RE.match(line)
        if not method_match or method_match.group("name") == current_class["name"]:
            continue

        body = method_body(lines, index)
        throws = sorted(
            {match.group(1) for match in THROW_RE.finditer("\n".join(body))}
        )
        branch_signals = {
            name: sum(1 for item in body if pattern.search(item))
            for name, pattern in BRANCH_PATTERNS.items()
        }
        dependency_usages = []
        for dependency in current_class["constructor_dependencies"]:
            usage_pattern = re.compile(
                rf"\b_{re.escape(dependency['name'])}\b|\b{re.escape(dependency['name'])}\b"
            )
            if any(usage_pattern.search(item) for item in body):
                dependency_usages.append(dependency["name"])

        current_class["methods"].append(
            {
                "name": method_match.group("name"),
                "return_type": method_match.group("return"),
                "is_async": bool(method_match.group("async"))
                or "Task" in method_match.group("return"),
                "parameters": parse_parameters(method_match.group("params")),
                "exception_hints": throws,
                "branch_signals": branch_signals,
                "dependency_usages": dependency_usages,
            }
        )

    return {
        "file": str(path),
        "namespace": namespace,
        "classes": classes,
    }


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Extract .NET test-target information from source files."
    )
    parser.add_argument(
        "paths", nargs="+", help="One or more .cs files or directories to scan."
    )
    parser.add_argument("--output", required=True, help="Path to write JSON output.")
    args = parser.parse_args()

    payload = {
        "sources": [parse_file(path) for path in iter_cs_files(args.paths)],
    }

    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(
        json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8"
    )


if __name__ == "__main__":
    main()
