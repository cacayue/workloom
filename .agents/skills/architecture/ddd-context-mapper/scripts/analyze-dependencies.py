#!/usr/bin/env python3
"""Analyze C# project and namespace dependencies for context mapping."""

from __future__ import annotations

import argparse
import json
import re
from collections import Counter, defaultdict
from pathlib import Path
from typing import Iterable
import xml.etree.ElementTree as ET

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
USING_RE = re.compile(r"^\s*using\s+([A-Za-z_][\w\.]+)\s*;", re.MULTILINE)
NAMESPACE_RE = re.compile(r"^\s*namespace\s+([A-Za-z_][\w\.]*)", re.MULTILINE)
SYMBOL_RE = re.compile(r"\b(class|interface|record|enum)\s+([A-Za-z_][A-Za-z0-9_]*)")


def iter_files(root: Path, suffixes: set[str]) -> Iterable[Path]:
    for path in root.rglob("*"):
        if any(part in IGNORE_DIRS for part in path.parts):
            continue
        if path.is_file() and path.suffix.lower() in suffixes:
            yield path


def top_module(path: Path, root: Path) -> str:
    rel = path.relative_to(root)
    return rel.parts[0] if len(rel.parts) > 1 else path.stem


def analyze_cs_files(root: Path) -> tuple[dict[str, dict], Counter[tuple[str, str]]]:
    modules: dict[str, dict] = defaultdict(
        lambda: {
            "files": [],
            "namespaces": set(),
            "symbols": set(),
            "usings": Counter(),
        }
    )
    dependency_edges: Counter[tuple[str, str]] = Counter()

    cs_files = list(iter_files(root, {".cs"}))
    module_names = {top_module(path, root) for path in cs_files}

    for file_path in cs_files:
        module = top_module(file_path, root)
        text = file_path.read_text(encoding="utf-8", errors="ignore")
        module_data = modules[module]
        module_data["files"].append(str(file_path.relative_to(root)).replace("\\", "/"))
        module_data["namespaces"].update(NAMESPACE_RE.findall(text))
        module_data["symbols"].update(symbol for _, symbol in SYMBOL_RE.findall(text))

        for using_name in USING_RE.findall(text):
            root_token = using_name.split(".")[0]
            module_data["usings"][root_token] += 1
            if root_token in module_names and root_token != module:
                dependency_edges[(module, root_token)] += 1

    return modules, dependency_edges


def analyze_project_references(
    root: Path, dependency_edges: Counter[tuple[str, str]]
) -> list[dict[str, str]]:
    project_refs: list[dict[str, str]] = []
    for project_file in iter_files(root, {".csproj"}):
        source_module = top_module(project_file, root)
        try:
            tree = ET.parse(project_file)
        except ET.ParseError:
            continue
        for ref in tree.findall(".//ProjectReference"):
            include = ref.attrib.get("Include")
            if not include:
                continue
            target_path = (project_file.parent / include).resolve()
            target_module = target_path.stem
            dependency_edges[(source_module, target_module)] += 3
            project_refs.append(
                {
                    "source": source_module,
                    "target": target_module,
                    "include": include.replace("\\", "/"),
                }
            )
    return project_refs


def serialise_modules(modules: dict[str, dict]) -> list[dict]:
    result = []
    for name in sorted(modules):
        data = modules[name]
        result.append(
            {
                "name": name,
                "file_count": len(data["files"]),
                "files": sorted(data["files"]),
                "namespaces": sorted(data["namespaces"]),
                "symbol_sample": sorted(data["symbols"])[:20],
                "top_usings": [
                    {"name": key, "count": count}
                    for key, count in data["usings"].most_common(10)
                ],
            }
        )
    return result


def serialise_edges(edges: Counter[tuple[str, str]]) -> list[dict]:
    return [
        {"source": source, "target": target, "count": count}
        for (source, target), count in sorted(
            edges.items(), key=lambda item: (-item[1], item[0][0], item[0][1])
        )
    ]


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Analyze C# dependencies for DDD context mapping."
    )
    parser.add_argument("repo", help="Repository or solution root to analyze.")
    parser.add_argument(
        "--output", required=True, help="Path to write the JSON analysis."
    )
    args = parser.parse_args()

    root = Path(args.repo).resolve()
    modules, dependency_edges = analyze_cs_files(root)
    project_refs = analyze_project_references(root, dependency_edges)

    output = {
        "root": str(root),
        "scanned_cs_files": sum(
            item["file_count"] for item in serialise_modules(modules)
        ),
        "modules": serialise_modules(modules),
        "dependency_edges": serialise_edges(dependency_edges),
        "project_references": project_refs,
    }

    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(
        json.dumps(output, indent=2, ensure_ascii=False), encoding="utf-8"
    )


if __name__ == "__main__":
    main()
