#!/usr/bin/env python3
"""Validate stage-specific checks and regional visual evidence."""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from contract_profile_rules import (
    VALID_CONTRACT_DEPTHS,
    VALID_CRUD_ARCHETYPES,
    VALID_PAGE_FAMILIES,
    VALID_TARGET_BASES,
)


FINAL_RESULTS = {"PASS", "FAILED", "BLOCKED", "DEVIATION_ACCEPTED"}
CHECK_LAYERS = {
    "CONTRACT", "FOCUSED", "AFFECTED", "RUNTIME", "AUTH_FLOW", "VISUAL", "MANUAL",
}
DISCREPANCY_STATES = {"OPEN", "RESOLVED", "DEVIATION_ACCEPTED"}
CAPTURE_ORIGINS = {"DESIGN_REFERENCE", "USER_SUPPLIED", "RUNTIME_CAPTURE"}
VISUAL_STYLE_CATEGORIES = {"COLOR", "TYPOGRAPHY"}
BROWSER_DRIVERS = {"gstack-browse", "codex-browser-cdp"}
CODEX_BROWSER_DRIVER = "codex-browser-cdp"


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument(
        "--stage",
        choices=("implementation", "acceptance-ready", "accepted", "acceptance"),
        default="implementation",
    )
    return parser.parse_args()


def normalize_stage(stage: str) -> str:
    return "accepted" if stage == "acceptance" else stage


def missing(item: dict, fields: tuple[str, ...], label: str, errors: list[str]) -> None:
    for field in fields:
        if item.get(field) in (None, "", []):
            errors.append(f"{label}: {field} is missing")


def unique(items: list[dict], field: str, label: str, errors: list[str]) -> None:
    values = [str(item.get(field, "")).upper() for item in items if item.get(field)]
    for value in sorted(set(values)):
        if values.count(value) > 1:
            errors.append(f"{label}: duplicate {field} {value}")


def required_layers(stage: str) -> set[str]:
    layers = {"CONTRACT", "FOCUSED", "AFFECTED"}
    if stage in {"acceptance-ready", "accepted"}:
        layers |= {"RUNTIME", "AUTH_FLOW", "VISUAL"}
    if stage == "accepted":
        layers.add("MANUAL")
    return layers


def validate_visual_decisions(payload: dict, errors: list[str]) -> None:
    if "visual_decisions" not in payload:
        errors.append("manifest: visual_decisions is missing")
        return
    decisions = payload["visual_decisions"]
    if not isinstance(decisions, list):
        errors.append("manifest: visual_decisions must be a list")
        return
    unique(decisions, "region_id", "visual_decisions", errors)
    for item in decisions:
        label = f"visual decision {item.get('region_id', '?')}"
        missing(
            item,
            ("region_id", "contract_ids", "reference_state", "runtime_data_state",
             "render_state", "icon_spec", "mark_spec", "focused_assertion"),
            label,
            errors,
        )


def validate_region_evidence(
    capture: dict,
    discrepancy_categories: dict[str, str],
    errors: list[str],
) -> set[str]:
    regions = capture.get("regions", [])
    label_prefix = f"capture {capture.get('id', '?')}"
    if not regions:
        errors.append(f"{label_prefix}: regions is missing")
        return set()
    unique(regions, "region_id", f"{label_prefix} regions", errors)
    covered: set[str] = set()
    for item in regions:
        label = f"{label_prefix} region {item.get('region_id', '?')}"
        missing(
            item,
            ("region_id", "contract_ids", "discrepancy_ids", "target_crop",
             "candidate_crop", "fixture_or_data_state", "verdict"),
            label,
            errors,
        )
        discrepancy_ids = {str(value) for value in item.get("discrepancy_ids", [])}
        covered |= discrepancy_ids
        categories = {discrepancy_categories[item_id] for item_id in discrepancy_ids
                      if item_id in discrepancy_categories}
        if categories & VISUAL_STYLE_CATEGORIES and not item.get("computed_styles"):
            errors.append(f"{label}: computed_styles is missing for {sorted(categories)}")
        if "ICON" in categories and not item.get("rendered_identity"):
            errors.append(f"{label}: rendered_identity is missing for ICON")
        if str(item.get("verdict", "")).upper() not in {"PASS", "DEVIATION_ACCEPTED"}:
            errors.append(f"{label}: visual verdict is not passing")
    return covered


def validate(payload: dict, stage: str) -> list[str]:
    stage = normalize_stage(stage)
    errors: list[str] = []
    profile_fields = (
        "page_family", "crud_archetype", "contract_depth", "target_basis",
    )
    profile_manifest = any(field in payload for field in profile_fields)
    required_fields = (
        *profile_fields, "git_ref", "worktree", "route", "tenant", "permission",
        "required_viewports", "baseline",
    ) if profile_manifest else (
        "git_ref", "worktree", "route", "tenant", "permission",
        "required_viewports", "baseline",
    )
    missing(payload, required_fields, "manifest", errors)
    if profile_manifest:
        family = str(payload.get("page_family", "")).upper()
        archetype = str(payload.get("crud_archetype", "")).upper()
        depth = str(payload.get("contract_depth", "")).upper()
        target_basis = str(payload.get("target_basis", "")).upper()
        if family not in VALID_PAGE_FAMILIES:
            errors.append(f"manifest: invalid page_family {family}")
        if archetype not in VALID_CRUD_ARCHETYPES:
            errors.append(f"manifest: invalid crud_archetype {archetype}")
        if depth not in VALID_CONTRACT_DEPTHS:
            errors.append(f"manifest: invalid contract_depth {depth}")
        if target_basis not in VALID_TARGET_BASES:
            errors.append(f"manifest: invalid target_basis {target_basis}")
        if family == "CRUD" and archetype not in {"LIST", "TREE"}:
            errors.append("manifest: CRUD requires LIST or TREE archetype")
        if family in {"GENERAL", "ANALYTICAL"} and archetype != "N/A":
            errors.append(f"manifest: {family} requires N/A archetype")
    baseline = payload.get("baseline", {})
    missing(baseline, ("status_artifact", "target_overlap", "agent_diff_artifact"),
            "baseline", errors)
    validate_visual_decisions(payload, errors)

    checks = payload.get("checks", [])
    unique(checks, "id", "checks", errors)
    for item in checks:
        label = f"check {item.get('id', '?')}"
        missing(item, ("id", "layer", "command", "state", "result", "artifact"),
                label, errors)
        layer = str(item.get("layer", "")).upper()
        result = str(item.get("result", "")).upper()
        if layer not in CHECK_LAYERS:
            errors.append(f"{label}: invalid layer {layer}")
        if result not in FINAL_RESULTS | {"PENDING", "RUNNING"}:
            errors.append(f"{label}: invalid result {result}")
        if result == "PASS" and (str(item.get("state", "")).upper() != "TERMINAL"
                                 or item.get("exit_code") != 0):
            errors.append(f"{label}: PASS requires TERMINAL state and exit_code 0")
    layers = {str(item.get("layer", "")).upper() for item in checks}
    required = required_layers(stage)
    if required - layers:
        errors.append(f"checks: missing layers {sorted(required - layers)}")
    for item in checks:
        if str(item.get("layer", "")).upper() in required and str(item.get("result", "")).upper() != "PASS":
            errors.append(f"check {item.get('id', '?')}: {stage} requires PASS")

    discrepancies = payload.get("discrepancies", [])
    unique(discrepancies, "id", "discrepancies", errors)
    categories: dict[str, str] = {}
    for item in discrepancies:
        label = f"discrepancy {item.get('id', '?')}"
        missing(item, ("id", "contract_ids", "category", "target_evidence",
                       "current_evidence", "status"), label, errors)
        status = str(item.get("status", "")).upper()
        categories[str(item.get("id", ""))] = str(item.get("category", "")).upper()
        if status not in DISCREPANCY_STATES:
            errors.append(f"{label}: invalid status {status}")
        if status != "OPEN" and not item.get("resolution_evidence"):
            errors.append(f"{label}: resolution_evidence is missing")
        if stage in {"acceptance-ready", "accepted"} and status == "OPEN":
            errors.append(f"{label}: remains OPEN")

    if stage in {"acceptance-ready", "accepted"}:
        runtime = payload.get("runtime", {})
        missing(runtime, ("manager", "run_id", "status_command", "ensure_command",
                          "health_command", "artifact"), "runtime", errors)
        if str(runtime.get("status", "")).upper() != "PASS":
            errors.append("runtime: status must be PASS")
        if str(runtime.get("manager", "")).lower() in {"ad-hoc", "adhoc", "manual-vite"}:
            errors.append("runtime: acceptance requires a repository-managed runtime")
        browser = payload.get("browser", {})
        missing(
            browser,
            ("driver", "account_profile_source", "execution_profile",
             "semantic_identity", "auth_evidence", "console_artifact",
             "network_artifact", "status"),
            "browser",
            errors,
        )
        driver = str(browser.get("driver", "")).lower()
        if driver not in BROWSER_DRIVERS:
            errors.append(
                "browser: acceptance requires gstack-browse or codex-browser-cdp driver"
            )
        if str(browser.get("account_profile_source", "")) not in {
            "docs2/testing/preparation.md",
            "docs2/testing/ai-first/e2e-account-profiles.md",
            "docs/15-test/ai-first/e2e-account-profiles.md",
        }:
            errors.append("browser: account profile source must use AI-first contract")
        if str(browser.get("status", "")).upper() != "PASS":
            errors.append("browser: status must be PASS")
        if driver == CODEX_BROWSER_DRIVER:
            missing(
                browser,
                ("runtime_artifact", "same_tab", "pre_action_artifact",
                 "health_complete", "health_truncated"),
                "browser",
                errors,
            )
            if browser.get("same_tab") is not True:
                errors.append("browser: codex-browser-cdp requires same_tab=true")
            if browser.get("health_complete") is not True:
                errors.append(
                    "browser: codex-browser-cdp requires health_complete=true"
                )
            if browser.get("health_truncated") is not False:
                errors.append(
                    "browser: codex-browser-cdp requires health_truncated=false"
                )

        exploratory_qa = payload.get("exploratory_qa", {})
        missing(
            exploratory_qa,
            ("driver", "mode", "scope", "report_artifact",
             "screenshot_directory", "finding_count", "open_finding_count",
             "status"),
            "exploratory_qa",
            errors,
        )
        if str(exploratory_qa.get("driver", "")).lower() != "gstack-qa-only":
            errors.append("exploratory_qa: acceptance requires gstack-qa-only driver")
        qa_mode = str(exploratory_qa.get("mode", "")).upper().replace("-", "_")
        if qa_mode not in {"FULL", "DIFF_AWARE"}:
            errors.append(f"exploratory_qa: invalid mode {qa_mode}")
        if profile_manifest:
            expected_qa_mode = "DIFF_AWARE" if depth == "DELTA" else "FULL"
            if qa_mode != expected_qa_mode:
                errors.append(
                    f"exploratory_qa: {depth} requires {expected_qa_mode} mode")
        for field in ("finding_count", "open_finding_count"):
            value = exploratory_qa.get(field)
            if not isinstance(value, int) or value < 0:
                errors.append(f"exploratory_qa: {field} must be a non-negative integer")
        if exploratory_qa.get("open_finding_count") != 0:
            errors.append("exploratory_qa: open findings block acceptance")
        if str(exploratory_qa.get("status", "")).upper() != "PASS":
            errors.append("exploratory_qa: status must be PASS")
        captures = payload.get("captures", [])
        unique(captures, "id", "captures", errors)
        observed: set[str] = set()
        covered_discrepancies: set[str] = set()
        for item in captures:
            label = f"capture {item.get('id', '?')}"
            missing(item, ("id", "origin", "viewport", "contract_ids", "artifact",
                           "page_identity", "theme", "data_state", "verdict"), label, errors)
            origin = str(item.get("origin", "")).upper()
            if origin not in CAPTURE_ORIGINS:
                errors.append(f"{label}: invalid origin {origin}")
            elif origin != "RUNTIME_CAPTURE":
                errors.append(f"{label}: acceptance requires RUNTIME_CAPTURE origin")
            viewport = str(item.get("viewport", "")).lower().replace("×", "x")
            if not re.fullmatch(r"\d{3,5}x\d{3,5}", viewport):
                errors.append(f"{label}: invalid viewport {viewport}")
            observed.add(viewport)
            if item.get("target_reached") is not True:
                errors.append(f"{label}: target page was not reached")
            if str(item.get("verdict", "")).upper() not in {"PASS", "DEVIATION_ACCEPTED"}:
                errors.append(f"{label}: acceptance verdict is not passing")
            covered_discrepancies |= validate_region_evidence(item, categories, errors)
        required_viewports = {str(value).lower().replace("×", "x")
                              for value in payload.get("required_viewports", [])}
        if required_viewports - observed:
            errors.append(f"captures: missing viewports {sorted(required_viewports - observed)}")
        missing_visual = {
            str(item.get("id", "")) for item in discrepancies
            if str(item.get("category", "")).upper() in VISUAL_STYLE_CATEGORIES | {"ICON"}
        } - covered_discrepancies
        if missing_visual:
            errors.append(f"regions: missing visual discrepancies {sorted(missing_visual)}")

    if stage == "accepted":
        human = payload.get("human_acceptance", {})
        missing(human, ("reviewer", "evidence"), "human_acceptance", errors)
        if str(human.get("status", "")).upper() != "PASS":
            errors.append("human_acceptance: status must be PASS")
    return errors


def main() -> int:
    args = parse_args()
    try:
        payload = json.loads(args.manifest.read_text(encoding="utf-8"))
    except (OSError, UnicodeError, json.JSONDecodeError) as error:
        print(json.dumps({"valid": False, "error": str(error)}, indent=2))
        return 2
    stage = normalize_stage(args.stage)
    errors = validate(payload, stage)
    print(json.dumps({"valid": not errors, "stage": stage, "errors": errors},
                     ensure_ascii=False, indent=2))
    return 0 if not errors else 1


if __name__ == "__main__":
    sys.exit(main())
