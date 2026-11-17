#!/usr/bin/env python3

from __future__ import annotations

import importlib.util
import struct
import sys
import tempfile
import unittest
import zlib
from pathlib import Path


def load_module(name: str):
    path = Path(__file__).with_name(f"{name}.py")
    spec = importlib.util.spec_from_file_location(name, path)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


INPUTS = load_module("inspect_design_inputs")
EVIDENCE = load_module("validate_evidence_manifest")


def png(width: int, height: int) -> bytes:
    def chunk(kind: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    header = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    pixels = b"".join(b"\x00" + b"\x00\x00\x00" * width for _ in range(height))
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(pixels)) + chunk(b"IEND", b"")


def valid_manifest() -> dict:
    return {
        "page_family": "ANALYTICAL", "crud_archetype": "N/A",
        "contract_depth": "FULL", "target_basis": "DESIGN_REFERENCE",
        "git_ref": "abc123", "worktree": "/repo", "route": "/dashboard",
        "tenant": "DEMO-CN", "permission": "dashboard.read",
        "required_viewports": ["1440x900"],
        "baseline": {"status_artifact": "status.txt", "target_overlap": "clear",
                     "agent_diff_artifact": "diff.txt"},
        "checks": [
            {"id": "CHK-000", "layer": "CONTRACT", "command": "validate contract",
             "state": "TERMINAL", "exit_code": 0, "result": "PASS",
             "artifact": "contract.json"},
            {"id": "CHK-001", "layer": "FOCUSED", "command": "pytest",
             "state": "TERMINAL", "exit_code": 0, "result": "PASS",
             "artifact": "pytest.log"},
            {"id": "CHK-002", "layer": "FOCUSED", "command": "typecheck",
             "state": "TERMINAL", "exit_code": 0, "result": "PASS",
             "artifact": "typecheck.log"},
            {"id": "CHK-003", "layer": "AFFECTED", "command": "affected check",
             "state": "TERMINAL", "exit_code": 0, "result": "PASS",
             "artifact": "affected.log"},
            {"id": "CHK-004", "layer": "RUNTIME", "command": "runtime status",
             "state": "TERMINAL", "exit_code": 0, "result": "PASS",
             "artifact": "runtime.json"},
            {"id": "CHK-005", "layer": "AUTH_FLOW", "command": "target route",
             "state": "TERMINAL", "exit_code": 0, "result": "PASS",
             "artifact": "auth.json"},
            {"id": "CHK-006", "layer": "VISUAL", "command": "compare crops",
             "state": "TERMINAL", "exit_code": 0, "result": "PASS",
             "artifact": "visual.json"},
            {"id": "CHK-007", "layer": "MANUAL", "command": "reviewer approval",
             "state": "TERMINAL", "exit_code": 0, "result": "PASS",
             "artifact": "approval.md"},
        ],
        "visual_decisions": [{"region_id": "CHART-FACT-STREAM",
                              "contract_ids": ["VISUAL-001"],
                              "reference_state": "empty timeline",
                              "runtime_data_state": "fixture series",
                              "render_state": "FIXTURE_BARS",
                              "icon_spec": "IconifyIcon material-symbols:timeline",
                              "mark_spec": "five flat square bars",
                              "focused_assertion": "renders five square bars"}],
        "runtime": {"manager": "repository-managed", "run_id": "run-1",
                    "status_command": "runtime status", "ensure_command": "runtime ensure",
                    "health_command": "service health", "status": "PASS",
                    "artifact": "runtime.json"},
        "browser": {"driver": "gstack-browse",
                    "account_profile_source": "docs/15-test/ai-first/e2e-account-profiles.md",
                    "execution_profile": "tenant-admin",
                    "semantic_identity": "tenant/admin",
                    "auth_evidence": "auth.json",
                    "console_artifact": "console.txt",
                    "network_artifact": "network.txt",
                    "status": "PASS"},
        "exploratory_qa": {"driver": "gstack-qa-only",
                           "mode": "FULL",
                           "scope": "target page workflow",
                           "report_artifact": "qa-report.md",
                           "screenshot_directory": "qa-screenshots",
                           "finding_count": 1, "open_finding_count": 0,
                           "status": "PASS"},
        "captures": [{"id": "CAP-001", "origin": "RUNTIME_CAPTURE", "viewport": "1440x900",
                      "contract_ids": ["VISUAL-001"], "artifact": "shot.png",
                      "page_identity": "Growth Performance", "target_reached": True,
                      "theme": "light", "data_state": "production facts",
                      "verdict": "PASS", "regions": [{
                          "region_id": "CHART-FACT-STREAM",
                          "contract_ids": ["VISUAL-001"],
                          "discrepancy_ids": ["DISC-001"],
                          "target_crop": "target-chart.png",
                          "candidate_crop": "candidate-chart.png",
                          "fixture_or_data_state": "fixture series",
                          "computed_styles": {"font-family": "Inter"},
                          "rendered_identity": "IconifyIcon material-symbols:timeline",
                          "verdict": "PASS",
                      }]}],
        "discrepancies": [{"id": "DISC-001", "contract_ids": ["VISUAL-001"],
                           "category": "typography", "target_evidence": "target.png",
                           "current_evidence": "shot.png", "status": "RESOLVED",
                           "resolution_evidence": "shot-2.png"}],
        "human_acceptance": {"status": "PASS", "reviewer": "owner",
                             "evidence": "approval.md"},
    }


class ReconstructionEvidenceTests(unittest.TestCase):
    def test_input_inventory_reads_png_dimensions_and_target(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "target.png"
            path.write_bytes(png(17, 23))
            records = INPUTS.inspect("TARGET", "CROP", str(path))
            self.assertEqual((17, 23), (records[0]["width"], records[0]["height"]))
            self.assertTrue(records[0]["readable"])

    def test_empty_input_directory_is_reported(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            records = INPUTS.inspect("TARGET", "PAGE", directory)
            self.assertFalse(records[0]["readable"])
            self.assertIn("no supported images", records[0]["error"])

    def test_repeated_layers_are_valid_when_checks_are_unique(self) -> None:
        self.assertEqual([], EVIDENCE.validate(valid_manifest(), "accepted"))

    def test_running_command_cannot_pass(self) -> None:
        payload = valid_manifest()
        payload["checks"][0]["state"] = "RUNNING"
        errors = EVIDENCE.validate(payload, "implementation")
        self.assertTrue(any("PASS requires TERMINAL" in error for error in errors))

    def test_acceptance_ready_requires_runtime_page_identity_and_closed_feedback(self) -> None:
        payload = valid_manifest()
        payload["runtime"]["status"] = "FAILED"
        payload["captures"][0]["target_reached"] = False
        payload["discrepancies"][0]["status"] = "OPEN"
        errors = EVIDENCE.validate(payload, "acceptance-ready")
        self.assertTrue(any("runtime" in error for error in errors))
        self.assertTrue(any("target page" in error for error in errors))
        self.assertTrue(any("remains OPEN" in error for error in errors))

    def test_acceptance_requires_runtime_capture_origin(self) -> None:
        payload = valid_manifest()
        payload["captures"][0]["origin"] = "USER_SUPPLIED"
        errors = EVIDENCE.validate(payload, "accepted")
        self.assertTrue(any("RUNTIME_CAPTURE origin" in error for error in errors))

    def test_implementation_requires_visual_decision_manifest_field(self) -> None:
        payload = valid_manifest()
        payload.pop("visual_decisions")
        errors = EVIDENCE.validate(payload, "implementation")
        self.assertTrue(any("visual_decisions" in error for error in errors))

    def test_acceptance_ready_requires_region_crops_and_icon_identity(self) -> None:
        payload = valid_manifest()
        payload["discrepancies"][0]["category"] = "ICON"
        payload["captures"][0]["regions"][0].pop("rendered_identity")
        payload["captures"][0]["regions"][0].pop("target_crop")
        errors = EVIDENCE.validate(payload, "acceptance-ready")
        self.assertTrue(any("rendered_identity" in error for error in errors))
        self.assertTrue(any("target_crop" in error for error in errors))

    def test_acceptance_ready_defers_human_acceptance(self) -> None:
        payload = valid_manifest()
        payload["human_acceptance"] = {"status": "PENDING"}
        self.assertEqual([], EVIDENCE.validate(payload, "acceptance-ready"))
        errors = EVIDENCE.validate(payload, "accepted")
        self.assertTrue(any("human_acceptance" in error for error in errors))

    def test_acceptance_accepts_current_and_original_profile_source(self) -> None:
        for source in (
            "docs2/testing/preparation.md",
            "docs2/testing/ai-first/e2e-account-profiles.md",
            "docs/15-test/ai-first/e2e-account-profiles.md",
        ):
            with self.subTest(source=source):
                payload = valid_manifest()
                payload["browser"]["account_profile_source"] = source
                self.assertEqual([], EVIDENCE.validate(payload, "accepted"))

    def test_acceptance_ready_requires_gstack_and_ai_first_identity(self) -> None:
        payload = valid_manifest()
        payload["browser"]["driver"] = "generic-browser"
        payload["browser"]["account_profile_source"] = "local-notes.md"
        errors = EVIDENCE.validate(payload, "acceptance-ready")
        self.assertTrue(any("gstack-browse" in error for error in errors))
        self.assertTrue(any("AI-first" in error for error in errors))

        payload.pop("browser")
        errors = EVIDENCE.validate(payload, "acceptance-ready")
        self.assertTrue(any("browser:" in error for error in errors))

    def test_acceptance_ready_requires_report_only_exploratory_qa(self) -> None:
        payload = valid_manifest()
        payload["exploratory_qa"]["driver"] = "gstack-qa"
        payload["exploratory_qa"]["open_finding_count"] = 1
        errors = EVIDENCE.validate(payload, "acceptance-ready")
        self.assertTrue(any("gstack-qa-only" in error for error in errors))
        self.assertTrue(any("open findings" in error for error in errors))

        payload.pop("exploratory_qa")
        errors = EVIDENCE.validate(payload, "acceptance-ready")
        self.assertTrue(any("exploratory_qa:" in error for error in errors))

    def test_acceptance_ready_accepts_codex_browser_cdp_with_complete_health(self) -> None:
        payload = valid_manifest()
        payload["browser"].update({
            "driver": "codex-browser-cdp",
            "runtime_artifact": "runtime-evidence.json",
            "same_tab": True,
            "pre_action_artifact": "pre-action.json",
            "health_complete": True,
            "health_truncated": False,
        })
        self.assertEqual([], EVIDENCE.validate(payload, "acceptance-ready"))

    def test_acceptance_ready_rejects_incomplete_codex_browser_cdp_health(self) -> None:
        payload = valid_manifest()
        payload["browser"]["driver"] = "codex-browser-cdp"
        errors = EVIDENCE.validate(payload, "acceptance-ready")
        self.assertTrue(any("runtime_artifact is missing" in error for error in errors))
        self.assertTrue(any("same_tab is missing" in error for error in errors))

        payload["browser"].update({
            "runtime_artifact": "runtime-evidence.json",
            "same_tab": False,
            "pre_action_artifact": "pre-action.json",
            "health_complete": False,
            "health_truncated": True,
        })
        errors = EVIDENCE.validate(payload, "acceptance-ready")
        self.assertTrue(any("same_tab=true" in error for error in errors))
        self.assertTrue(any("health_complete=true" in error for error in errors))
        self.assertTrue(any("health_truncated=false" in error for error in errors))

    def test_contract_depth_selects_exploratory_qa_mode(self) -> None:
        payload = valid_manifest()
        payload["contract_depth"] = "DELTA"
        errors = EVIDENCE.validate(payload, "acceptance-ready")
        self.assertTrue(any("DELTA requires DIFF_AWARE" in error for error in errors))

        payload["exploratory_qa"]["mode"] = "DIFF_AWARE"
        self.assertEqual([], EVIDENCE.validate(payload, "acceptance-ready"))


    def test_manifest_requires_valid_profile_identity(self) -> None:
        payload = valid_manifest()
        payload["page_family"] = "CRUD"
        errors = EVIDENCE.validate(payload, "implementation")
        self.assertTrue(any("CRUD requires LIST or TREE" in error for error in errors))

        payload["crud_archetype"] = "LIST"
        self.assertEqual([], EVIDENCE.validate(payload, "implementation"))

    def test_manifest_accepts_legacy_identity_shape(self) -> None:
        payload = valid_manifest()
        for field in (
            "page_family", "crud_archetype", "contract_depth", "target_basis",
        ):
            payload.pop(field)
        self.assertEqual([], EVIDENCE.validate(payload, "implementation"))


if __name__ == "__main__":
    unittest.main()
