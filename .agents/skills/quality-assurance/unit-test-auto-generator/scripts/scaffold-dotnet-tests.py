#!/usr/bin/env python3
"""Generate starter xUnit or NUnit test files from a .NET test matrix."""

from __future__ import annotations

import argparse
import json
from pathlib import Path


def load_matrix(path: str) -> dict:
    return json.loads(Path(path).read_text(encoding="utf-8"))


def test_attribute(framework: str) -> str:
    return "Fact" if framework == "xunit" else "Test"


def using_block(framework: str) -> list[str]:
    framework_ns = "Xunit" if framework == "xunit" else "NUnit.Framework"
    return [
        "using System;",
        "using System.Threading.Tasks;",
        "using Moq;",
        f"using {framework_ns};",
        "",
    ]


def default_value(parameter_type: str) -> str:
    lowered = parameter_type.lower()
    if "string" in lowered:
        return '"value"'
    if "guid" in lowered:
        return "Guid.NewGuid()"
    if any(token in lowered for token in ["int", "long", "short"]):
        return "1"
    if any(token in lowered for token in ["decimal", "double", "float"]):
        return "1"
    if "bool" in lowered:
        return "true"
    if "datetime" in lowered:
        return "DateTime.UtcNow"
    return f"default({parameter_type})"


def render_method(
    framework: str, class_name: str, constructor_dependencies: list[dict], method: dict
) -> list[str]:
    lines: list[str] = []
    attribute = test_attribute(framework)
    is_async = bool(method.get("is_async"))
    async_prefix = "async " if is_async else ""
    return_type = "Task" if is_async else "void"

    for case in method["cases"]:
        test_name = case["id"].split(".")[-1].replace("-", "_")
        lines.extend(
            [
                f"    [{attribute}]",
                f"    public {async_prefix}{return_type} {class_name}_{method['name']}_{test_name}()",
                "    {",
            ]
        )
        for dependency in constructor_dependencies:
            lines.append(
                f"        var {dependency['name']} = new Mock<{dependency['type']}>();"
            )
        ctor_args = ", ".join(
            dependency["name"] + ".Object" for dependency in constructor_dependencies
        )
        lines.append(
            f"        var sut = new {class_name}({ctor_args});"
            if ctor_args
            else f"        var sut = new {class_name}();"
        )
        for parameter in method["parameters"]:
            lines.append(
                f"        var {parameter['name']} = {default_value(parameter['type'])};"
            )
        args = ", ".join(parameter["name"] for parameter in method["parameters"])
        invocation = f"sut.{method['name']}({args})"
        if case["kind"] == "exception":
            if is_async and framework == "xunit":
                lines.append(
                    "        // TODO: Replace Exception with the exact expected exception type."
                )
                lines.append(
                    f"        await Assert.ThrowsAsync<Exception>(async () => await {invocation});"
                )
            elif is_async:
                lines.append(
                    "        // TODO: Replace Exception with the exact expected exception type."
                )
                lines.append(
                    f"        Assert.ThrowsAsync<Exception>(async () => await {invocation});"
                )
            elif framework == "xunit":
                lines.append(
                    "        // TODO: Replace Exception with the exact expected exception type."
                )
                lines.append(f"        Assert.Throws<Exception>(() => {invocation});")
            else:
                lines.append(
                    "        // TODO: Replace Exception with the exact expected exception type."
                )
                lines.append(f"        Assert.Throws<Exception>(() => {invocation});")
        else:
            lines.append(
                f"        var result = await {invocation};"
                if is_async
                else f"        var result = {invocation};"
            )
            lines.append("        // TODO: Replace with domain-specific assertions.")
            if framework == "xunit":
                lines.append("        Assert.NotNull(result);")
            else:
                lines.append("        Assert.That(result, Is.Not.Null);")
        lines.extend(["    }", ""])
    return lines


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Generate starter .NET unit tests from a matrix JSON file."
    )
    parser.add_argument(
        "--matrix", required=True, help="JSON from generate-test-matrix.py"
    )
    parser.add_argument("--framework", choices=["xunit", "nunit"], default="xunit")
    parser.add_argument(
        "--namespace",
        default="GeneratedTests",
        help="Namespace for the output test file.",
    )
    parser.add_argument(
        "--output", required=True, help="Path to write the generated .cs file."
    )
    args = parser.parse_args()

    matrix = load_matrix(args.matrix)
    lines = using_block(args.framework)
    lines.extend([f"namespace {args.namespace};", ""])

    for class_entry in matrix.get("matrix", []):
        class_name = class_entry["class"]
        lines.extend([f"public class {class_name}Tests", "{"])
        for method in class_entry.get("methods", []):
            lines.extend(
                render_method(
                    args.framework,
                    class_name,
                    class_entry.get("constructor_dependencies", []),
                    method,
                )
            )
        lines.append("}")
        lines.append("")

    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text("\n".join(lines).strip() + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
