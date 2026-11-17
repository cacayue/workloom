#!/usr/bin/env python3
"""Orchestrate a guarded refactoring plan with verification after each step."""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path


def workspace_root() -> Path:
    return Path(__file__).resolve().parents[4]


def resolve_workspace_path(base: Path, candidate: str | None) -> Path | None:
    if not candidate:
        return None
    path = Path(candidate)
    if not path.is_absolute():
        path = base / path
    return path.resolve(strict=False)


def ensure_within_root(path: Path, root: Path, label: str, scope_name: str) -> None:
    try:
        path.relative_to(root)
    except ValueError as error:
        raise ValueError(
            f"{label} must stay inside the {scope_name}: {path}"
        ) from error


def run_python(script: Path, *args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, str(script), *args],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )


def ensure_plan(scripts_dir: Path, goal: str | None, plan_path: Path) -> dict:
    if goal:
        completed = run_python(
            scripts_dir / "parse-refactoring-goal.py",
            "--goal",
            goal,
            "--output",
            str(plan_path),
        )
        if completed.returncode != 0:
            raise RuntimeError(completed.stderr or completed.stdout)
    return json.loads(plan_path.read_text(encoding="utf-8"))


def load_json_result(path: Path, fallback: dict) -> dict:
    if not path.exists():
        return fallback
    return json.loads(path.read_text(encoding="utf-8"))


def write_report(
    path: Path, plan: dict, baseline: dict, step_results: list[dict], execute: bool
) -> None:
    lines = [
        f"# Safe Refactor Report: {plan.get('goal', 'Unnamed goal')}",
        "",
        f"- Pattern: `{plan.get('pattern', 'unknown')}`",
        f"- Confidence: `{plan.get('confidence', 'unknown')}`",
        f"- Execute mode: `{execute}`",
        f"- Baseline passed: `{baseline.get('passed')}`",
        "",
        "## Steps",
    ]
    for result in step_results:
        lines.extend(
            [
                f"### Step {result['id']}: {result['title']}",
                f"- Planned only: `{result['planned_only']}`",
                f"- Execution success: `{result.get('execution_success')}`",
                f"- Verification passed: `{result.get('verification_passed')}`",
                f"- Notes: {result.get('notes', 'None')}",
                "",
            ]
        )
    if execute and any(
        not item.get("verification_passed", True) for item in step_results
    ):
        lines.extend(
            [
                "## Manual attention required",
                "- A step failed verification. Review the per-step JSON artifacts and restore the last known good state manually before continuing.",
                "",
            ]
        )
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines), encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Plan and optionally execute a guarded refactor sequence."
    )
    parser.add_argument("--repo", required=True, help="Repository root.")
    parser.add_argument("--goal", help="Natural-language refactoring goal.")
    parser.add_argument(
        "--plan", help="Existing plan JSON path. If omitted, --goal is required."
    )
    parser.add_argument(
        "--test-command",
        required=True,
        help="Verification command to run after each step.",
    )
    parser.add_argument("--output-report", required=True, help="Markdown report path.")
    parser.add_argument("--state-dir", help="Directory for plan/test/step artifacts.")
    parser.add_argument(
        "--execute",
        action="store_true",
        help="Execute step commands. Without this flag the tool stays in plan-only mode.",
    )
    args = parser.parse_args()

    workspace = workspace_root()
    repo_root = resolve_workspace_path(workspace, args.repo)
    if repo_root is None:
        raise ValueError("--repo is required.")
    ensure_within_root(repo_root, workspace, "Repository root", "workspace")

    plan_arg = resolve_workspace_path(repo_root, args.plan) if args.plan else None
    if plan_arg is not None:
        ensure_within_root(plan_arg, repo_root, "Plan path", "repository")

    output_report = resolve_workspace_path(repo_root, args.output_report)
    if output_report is None:
        raise ValueError("--output-report is required.")
    ensure_within_root(output_report, repo_root, "Output report path", "repository")

    state_arg = (
        resolve_workspace_path(repo_root, args.state_dir) if args.state_dir else None
    )
    if state_arg is not None:
        ensure_within_root(state_arg, repo_root, "State directory", "repository")

    scripts_dir = Path(__file__).resolve().parent
    state_dir = (
        state_arg
        if state_arg
        else output_report.with_suffix("").parent / "safe-refactor-state"
    )
    ensure_within_root(state_dir, repo_root, "State directory", "repository")
    state_dir.mkdir(parents=True, exist_ok=True)

    if not args.goal and plan_arg is None:
        raise ValueError("Provide either --goal or --plan.")

    plan_path = plan_arg if plan_arg else state_dir / "plan.json"
    plan = ensure_plan(scripts_dir, args.goal, plan_path)

    baseline_json = state_dir / "baseline-test.json"
    baseline_log = state_dir / "baseline-test.log"
    baseline_run = run_python(
        scripts_dir / "run-tests.py",
        "--repo",
        str(repo_root),
        "--command",
        args.test_command,
        "--output-json",
        str(baseline_json),
        "--output-log",
        str(baseline_log),
    )
    baseline = load_json_result(
        baseline_json,
        {
            "passed": False,
            "reason": "Baseline verification did not produce a JSON artifact.",
            "log_path": str(baseline_log),
        },
    )
    if baseline_run.returncode != 0:
        write_report(output_report, plan, baseline, [], args.execute)
        raise SystemExit(baseline_run.returncode)

    step_results = []
    for step in plan.get("steps", []):
        result = {
            "id": step.get("id"),
            "title": step.get("title", "Untitled step"),
            "planned_only": not args.execute,
            "execution_success": None,
            "verification_passed": None,
            "notes": "",
        }
        if args.execute:
            step_path = state_dir / f"step-{step['id']}.json"
            step_path.write_text(
                json.dumps(step, indent=2, ensure_ascii=False), encoding="utf-8"
            )
            execution_json = state_dir / f"step-{step['id']}-execution.json"
            execution_run = run_python(
                scripts_dir / "execute-step.py",
                "--repo",
                str(repo_root),
                "--step-file",
                str(step_path),
                "--output",
                str(execution_json),
            )
            execution = load_json_result(
                execution_json,
                {
                    "executed": False,
                    "success": False,
                    "reason": "Step execution did not produce a JSON artifact.",
                },
            )
            result["execution_success"] = execution.get("success", False)
            if execution_run.returncode != 0:
                result["verification_passed"] = False
                result["notes"] = (
                    "Execution failed or was refused before verification. Review the execution artifact."
                )
                step_results.append(result)
                break

            step_test_json = state_dir / f"step-{step['id']}-test.json"
            step_test_log = state_dir / f"step-{step['id']}-test.log"
            test_run = run_python(
                scripts_dir / "run-tests.py",
                "--repo",
                str(repo_root),
                "--command",
                args.test_command,
                "--output-json",
                str(step_test_json),
                "--output-log",
                str(step_test_log),
            )
            verification = load_json_result(
                step_test_json,
                {
                    "passed": False,
                    "reason": "Verification did not produce a JSON artifact.",
                    "log_path": str(step_test_log),
                },
            )
            result["verification_passed"] = verification.get("passed", False)
            if test_run.returncode != 0:
                result["notes"] = (
                    "Verification failed. Stop here and restore the last known good state manually."
                )
                step_results.append(result)
                break
            result["notes"] = "Execution and verification both passed."
        else:
            result["notes"] = (
                "Plan-only mode. Populate step commands and rerun with --execute when ready."
            )
        step_results.append(result)

    write_report(output_report, plan, baseline, step_results, args.execute)


if __name__ == "__main__":
    main()
