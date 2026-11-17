#!/usr/bin/env python3
"""Render a Markdown capacity report and starter k6 bundle from JSON facts.

The output is deterministic and only relies on the Python standard library.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any, Iterable


ROOT = Path(__file__).resolve().parent.parent
TEMPLATE_DIR = ROOT / "assets" / "templates"
DEFAULT_OUTPUT_DIR = "capacity-bundle"

DEFAULT_REPORT_TEMPLATE = """# {{TITLE}}

## Executive summary
{{SUMMARY}}

## Assumptions
{{ASSUMPTIONS}}

## Mixed workload model
{{WORKLOADS}}

## Capacity targets and headroom
{{TARGETS}}

## Bottleneck-first findings
{{BOTTLENECKS}}

## Scenario ladder
{{SCENARIOS}}

## Staging validation
{{VALIDATION}}

## Generated bundle
{{BUNDLE}}

## Source facts
- Input file: {{INPUT_FILE}}
"""

DEFAULT_K6_TEMPLATE = """import http from 'k6/http';
import { check, sleep } from 'k6';

// Base URL used to assemble the starter request list.
// {{BASE_URL}}

export const options = {
  stages: {{STAGES}},
  thresholds: {{THRESHOLDS}},
};

const endpoints = {{ENDPOINTS}};

function pickEndpoint() {
  const totalWeight = endpoints.reduce((sum, item) => sum + item.weight, 0);
  let cursor = Math.random() * totalWeight;

  for (const item of endpoints) {
    cursor -= item.weight;
    if (cursor <= 0) {
      return item;
    }
  }

  return endpoints[endpoints.length - 1];
}

export default function () {
  const request = pickEndpoint();
  const response = http.request(request.method, request.url, request.body, request.params);

  check(response, {
    'status is below 500': (r) => r.status < 500,
  });

  sleep(request.sleepSeconds);
}
"""

DEFAULT_K6_README_TEMPLATE = """# {{TITLE}} k6 starter bundle

This bundle is meant for staging or controlled pre-production validation only.
It assumes synthetic data and no billable external calls unless the facts say otherwise.

## Files

- `load-test.js` — mixed-workload starter script.

## Before you run

- Confirm the base URL, headers, and payloads match the staging environment.
- Stub or sandbox any third-party service that could be billed or rate-limited.
- Make sure the data set is synthetic or anonymized.

## Command

```bash
k6 run ./load-test.js
```

## Stop conditions

- Stop when a safety threshold is crossed.
- Stop when error rate, latency, or saturation exceeds the stated target.
- Stop if the test would leave staging in an unsafe state.
"""


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", required=True, help="Structured JSON facts file")
    parser.add_argument(
        "--output-dir",
        required=True,
        help="Directory where the report and starter bundle will be written",
    )
    parser.add_argument(
        "--template-dir",
        default=str(TEMPLATE_DIR),
        help="Directory containing report and bundle templates",
    )
    return parser.parse_args()


def load_json(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8"))


def clean_text(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, (dict, list)):
        return json.dumps(value, ensure_ascii=False, indent=2, sort_keys=True)
    return str(value).strip()


def normalize_list(value: Any) -> list[str]:
    if value is None:
        return []
    if isinstance(value, list):
        items = []
        for entry in value:
            text = clean_text(entry)
            if text:
                items.append(text)
        return items
    text = clean_text(value)
    return [text] if text else []


def join_bullets(items: Iterable[str]) -> str:
    lines = [f"- {item}" for item in items if item]
    return "\n".join(lines) if lines else "- None provided"


def escape_cell(value: Any) -> str:
    return clean_text(value).replace("|", "\\|").replace("\n", " ") or "—"


def format_table(headers: list[str], rows: list[list[Any]]) -> str:
    if not rows:
        return "- No rows were provided in the structured facts."
    header_row = "| " + " | ".join(headers) + " |"
    separator = "| " + " | ".join(["---"] * len(headers)) + " |"
    body = ["| " + " | ".join(escape_cell(cell) for cell in row) + " |" for row in rows]
    return "\n".join([header_row, separator, *body])


def load_template(template_dir: Path, name: str, fallback: str) -> str:
    path = template_dir / name
    if path.exists():
        return path.read_text(encoding="utf-8")
    return fallback


def render(template: str, values: dict[str, str]) -> str:
    output = template
    for key, value in values.items():
        output = output.replace(f"{{{{{key}}}}}", value)
    return output


def get_title(data: dict[str, Any]) -> str:
    return clean_text(
        data.get("system_name")
        or data.get("title")
        or data.get("name")
        or "Capacity Planning Report"
    )


def get_base_url(data: dict[str, Any]) -> str:
    return clean_text(
        data.get("base_url")
        or data.get("target_base_url")
        or (data.get("staging") or {}).get("base_url")
        or "https://staging.example.test"
    )


def extract_workloads(data: dict[str, Any], base_url: str) -> list[dict[str, Any]]:
    raw = data.get("workloads") or data.get("endpoints") or data.get("scenarios") or []
    workloads: list[dict[str, Any]] = []
    for index, item in enumerate(raw, start=1):
        if isinstance(item, str):
            workloads.append(
                {
                    "name": item,
                    "method": "GET",
                    "url": base_url,
                    "weight": 1,
                    "sleepSeconds": 1,
                    "body": None,
                    "params": {},
                    "notes": "Named directly in the structured facts.",
                }
            )
            continue

        path = clean_text(
            item.get("path") or item.get("route") or item.get("url") or "/"
        )
        if path.startswith("http://") or path.startswith("https://"):
            url = path
        else:
            url = base_url.rstrip("/") + "/" + path.lstrip("/")

        headers = item.get("headers") or item.get("header") or {}
        body = item.get("body") or item.get("payload")
        if isinstance(body, dict):
            body_value: Any = body
        elif body is None or body == "":
            body_value = None
        else:
            body_value = body

        params: dict[str, Any] = {}
        if headers:
            params["headers"] = headers

        workloads.append(
            {
                "name": clean_text(
                    item.get("name") or item.get("journey") or f"Workload {index}"
                ),
                "method": clean_text(
                    item.get("method") or item.get("verb") or "GET"
                ).upper(),
                "url": url,
                "weight": int(item.get("weight") or item.get("share") or 1),
                "sleepSeconds": float(
                    item.get("think_time_seconds") or item.get("sleepSeconds") or 1
                ),
                "body": body_value,
                "params": params,
                "notes": clean_text(
                    item.get("notes") or item.get("risk") or item.get("comment") or ""
                ),
            }
        )
    return workloads


def format_workload_table(workloads: list[dict[str, Any]]) -> str:
    rows = []
    for workload in workloads:
        rows.append(
            [
                workload["name"],
                workload["method"],
                workload["url"],
                workload["weight"],
                workload["sleepSeconds"],
                workload["notes"],
            ]
        )
    return format_table(
        ["Workload", "Method", "URL", "Weight", "Think time (s)", "Notes"], rows
    )


def format_capacity_targets(data: dict[str, Any]) -> str:
    targets = (
        data.get("capacity_targets") or data.get("slo") or data.get("targets") or {}
    )
    if not isinstance(targets, dict):
        return join_bullets(normalize_list(targets))

    lines: list[str] = []
    for key in [
        "p95_ms",
        "error_rate",
        "availability",
        "headroom_percent",
        "concurrency",
        "rps",
    ]:
        if key in targets:
            lines.append(f"- {key}: {clean_text(targets[key])}")
    if not lines:
        lines.append("- No explicit capacity targets were provided.")
    return "\n".join(lines)


def format_dependencies(data: dict[str, Any]) -> str:
    dependencies = data.get("dependencies") or data.get("external_services") or []
    if not dependencies:
        return "- No dependencies were provided in the facts."

    lines = []
    for dependency in dependencies:
        if isinstance(dependency, str):
            lines.append(f"- {dependency}")
            continue
        name = clean_text(
            dependency.get("name") or dependency.get("service") or "Dependency"
        )
        risk = clean_text(
            dependency.get("risk")
            or dependency.get("bottleneck")
            or dependency.get("limit")
            or "Not specified."
        )
        check = clean_text(
            dependency.get("check")
            or dependency.get("validation")
            or dependency.get("note")
            or "Not specified."
        )
        lines.append(f"- **{name}** — risk: {risk}; check: {check}")
    return "\n".join(lines)


def format_scenarios(
    data: dict[str, Any], workloads: list[dict[str, Any]]
) -> list[dict[str, Any]]:
    raw = (
        data.get("stages") or data.get("scenario_ladder") or data.get("scenarios") or []
    )
    if raw:
        scenarios: list[dict[str, Any]] = []
        for index, item in enumerate(raw, start=1):
            if isinstance(item, str):
                scenarios.append({"name": item, "vus": "", "duration": "", "notes": ""})
                continue
            scenarios.append(
                {
                    "name": clean_text(
                        item.get("name") or item.get("stage") or f"Stage {index}"
                    ),
                    "vus": clean_text(
                        item.get("vus")
                        or item.get("target_vus")
                        or item.get("users")
                        or ""
                    ),
                    "duration": clean_text(
                        item.get("duration") or item.get("time") or ""
                    ),
                    "notes": clean_text(item.get("notes") or item.get("purpose") or ""),
                }
            )
        return scenarios

    fallback_names = ["warm-up", "steady-state", "spike", "soak", "recovery"]
    scenarios = []
    for index, name in enumerate(fallback_names, start=1):
        scenarios.append(
            {
                "name": name,
                "vus": 10 * index,
                "duration": f"{5 if name == 'warm-up' else 15}m",
                "notes": "Generated from default scenario ladder.",
            }
        )
    return scenarios


def format_scenario_section(scenarios: list[dict[str, Any]]) -> str:
    blocks = []
    for index, scenario in enumerate(scenarios, start=1):
        blocks.append(
            "\n".join(
                [
                    f"### Stage {index}: {scenario['name']}",
                    f"- Target VUs: {scenario['vus'] or 'Not specified'}",
                    f"- Duration: {scenario['duration'] or 'Not specified'}",
                    f"- Notes: {scenario['notes'] or 'Not specified'}",
                ]
            )
        )
    return "\n\n".join(blocks)


def format_validation(data: dict[str, Any]) -> str:
    validation = normalize_list(
        data.get("validation") or data.get("checks") or data.get("safety")
    )
    if not validation:
        validation = [
            "Use staging or controlled pre-production only.",
            "Capture app, database, cache, and dependency metrics together.",
            "Separate smoke validation from peak-capacity claims.",
            "Stop or roll back if a safety threshold is crossed.",
        ]
    return join_bullets(validation)


def format_bottlenecks(data: dict[str, Any], workloads: list[dict[str, Any]]) -> str:
    lines = []
    lines.append(
        "- Start with app, database, cache, and dependency pressure before naming a server count."
    )
    lines.append(format_dependencies(data))
    if workloads:
        high_write = [
            w["name"]
            for w in workloads
            if any(
                token in w["notes"].lower()
                for token in ["write", "db", "payment", "checkout", "job"]
            )
        ]
        if high_write:
            lines.append(f"- Likely high-pressure workloads: {', '.join(high_write)}.")
    return "\n".join(lines)


def build_k6_objects(
    workloads: list[dict[str, Any]],
    scenarios: list[dict[str, Any]],
    data: dict[str, Any],
    base_url: str,
) -> tuple[str, str, str]:
    stage_rows = []
    for stage in scenarios:
        stage_rows.append(
            {
                "duration": stage["duration"] or "1m",
                "target": stage["vus"] or 1,
            }
        )

    thresholds = data.get("thresholds") or {}
    if not isinstance(thresholds, dict):
        thresholds = {}

    capacity_targets = data.get("capacity_targets") or data.get("slo") or {}
    if isinstance(capacity_targets, dict):
        p95 = capacity_targets.get("p95_ms") or capacity_targets.get("latency_ms")
        if p95 and "http_req_duration" not in thresholds:
            thresholds["http_req_duration"] = [f"p(95)<{clean_text(p95)}"]
        error_rate = capacity_targets.get("error_rate")
        if error_rate and "http_req_failed" not in thresholds:
            thresholds["http_req_failed"] = [f"rate<{clean_text(error_rate)}"]

    endpoint_objects = []
    for workload in workloads:
        endpoint_objects.append(
            {
                "name": workload["name"],
                "method": workload["method"],
                "url": workload["url"],
                "weight": workload["weight"],
                "sleepSeconds": workload["sleepSeconds"],
                "body": workload["body"],
                "params": workload["params"],
            }
        )

    return (
        json.dumps(stage_rows, ensure_ascii=False, indent=2, sort_keys=True),
        json.dumps(thresholds, ensure_ascii=False, indent=2, sort_keys=True),
        json.dumps(endpoint_objects, ensure_ascii=False, indent=2, sort_keys=True),
    )


def format_bundle_section(output_dir: Path) -> str:
    return join_bullets(
        [
            f"`{output_dir / 'capacity-report.md'}` — Markdown report with assumptions, bottlenecks, and validation notes.",
            f"`{output_dir / 'k6' / 'load-test.js'}` — starter k6 script generated from the same facts.",
            f"`{output_dir / 'k6' / 'README.md'}` — usage notes and staging safety guidance.",
        ]
    )


def main() -> int:
    args = parse_args()
    input_path = Path(args.input)
    facts = load_json(input_path)
    base_url = get_base_url(facts)
    workloads = extract_workloads(facts, base_url)
    scenarios = format_scenarios(facts, workloads)

    template_dir = Path(args.template_dir)
    report_template = load_template(
        template_dir, "capacity-report.template.md", DEFAULT_REPORT_TEMPLATE
    )
    k6_template = load_template(
        template_dir, "k6-script.template.js", DEFAULT_K6_TEMPLATE
    )
    readme_template = load_template(
        template_dir, "k6-readme.template.md", DEFAULT_K6_README_TEMPLATE
    )

    title = get_title(facts)
    summary = clean_text(
        facts.get("summary")
        or facts.get("overview")
        or "A deterministic capacity plan derived from the provided workload facts."
    )
    assumptions = normalize_list(
        facts.get("assumptions") or facts.get("constraints") or facts.get("unknowns")
    )
    if not assumptions:
        assumptions = [
            "No assumptions were provided, so the plan should be reviewed against the source facts."
        ]

    report_text = render(
        report_template,
        {
            "TITLE": title,
            "SUMMARY": summary,
            "ASSUMPTIONS": join_bullets(assumptions),
            "WORKLOADS": format_workload_table(workloads),
            "TARGETS": format_capacity_targets(facts),
            "BOTTLENECKS": format_bottlenecks(facts, workloads),
            "SCENARIOS": format_scenario_section(scenarios),
            "VALIDATION": format_validation(facts),
            "BUNDLE": format_bundle_section(Path(args.output_dir)),
            "INPUT_FILE": str(input_path),
        },
    )

    stages_json, thresholds_json, endpoints_json = build_k6_objects(
        workloads, scenarios, facts, base_url
    )
    k6_script = render(
        k6_template,
        {
            "BASE_URL": base_url,
            "STAGES": stages_json,
            "THRESHOLDS": thresholds_json,
            "ENDPOINTS": endpoints_json,
        },
    )

    readme_text = render(
        readme_template,
        {
            "TITLE": title,
        },
    )

    output_dir = Path(args.output_dir)
    bundle_dir = output_dir / "k6"
    bundle_dir.mkdir(parents=True, exist_ok=True)
    (output_dir / "capacity-report.md").write_text(report_text, encoding="utf-8")
    (bundle_dir / "load-test.js").write_text(k6_script, encoding="utf-8")
    (bundle_dir / "README.md").write_text(readme_text, encoding="utf-8")
    print(str(output_dir))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
