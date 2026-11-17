#!/usr/bin/env python3

from __future__ import annotations

import importlib.util
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


MODULE_PATH = Path(__file__).with_name("validate_contract.py")
SPEC = importlib.util.spec_from_file_location("validate_contract", MODULE_PATH)
assert SPEC and SPEC.loader
MODULE = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = MODULE
SPEC.loader.exec_module(MODULE)


def valid_contract(status: str = "ACCEPTED") -> str:
    return f"""---
contract_status: {status}
task_type: FRONTEND
target_route: /dashboard
target_module: src/web/dashboard
design_ref: docs/design/screen.png
git_ref: abc123
required_viewports: 1440x900,1280x800,1024x768
page_family: ANALYTICAL
crud_archetype: N/A
contract_depth: FULL
target_basis: DESIGN_REFERENCE
shell_mode: INHERIT
content_mode: PRODUCTION_FACTS
token_scope: PAGE
---
# Design Reconstruction Contract
## Page profile
- Family: ANALYTICAL
- CRUD preflight/archetype evidence: N/A: analytical profile
- Contract depth and retained baseline: FULL initial contract
- Target basis: DESIGN_REFERENCE
- Selected profile reference: analytical-workspace-profile.md
## Authority and inputs
Evidence.
## Input manifest
| Input ID | Role | Original path | Resolved path | Reference scope | Dimensions | Evidence |
| --- | --- | --- | --- | --- | --- | --- |
| `INPUT-001` | TARGET | docs/design/screen.png | /repo/docs/design/screen.png | FULL_SHELL | 1536x1536 | inputs.json |
## Scope
Page content.
## Region tree
Page > Filter.
## Design elements
| ID | Region | Design anchor | Dimension | Decision | Owner | Acceptance assertion | Evidence | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `FILTER-001` | Filter | toolbar | DATA | ADAPT | Dashboard | Changes all panels | shot.png | PASS |
| `SHELL-001` | Shell | sidebar | SHELL | INHERIT | App Layout | Shell remains visible | shot.png | PASS |
| `INTERACTION-001` | Filter | submit | INTERACTION | DIRECT | Dashboard | Refreshes committed query | shot.png | PASS |
## Data contracts
| ID | Source | Scope key | Consumers | Empty rule | Acceptance |
| --- | --- | --- | --- | --- | --- |
| `FILTER-001` | Organization API | organizationId | KPI and matrix | Empty | Same snapshot |
## Query transactions
| Contract IDs | Draft state | Commit trigger | Committed snapshot | Reset result | Refresh input | URL sync | Consumers | Acceptance |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `FILTER-001` | organizationId | Apply | query snapshot | Default scope commits | Same snapshot | Read/write | KPI and matrix | Request observed |
## Action legitimacy
| ID | User goal | Trigger | Workflow owner or destination | Context propagation | Permission | Visibility | Success behavior | Failure behavior | Acceptance |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `INTERACTION-001` | Apply filters | Submit | Dashboard query | Tenant and snapshot | dashboard.read | Authorized users | Refreshes data | Error state | Request observed |
## Content ownership
| Contract IDs | Fact or copy | Canonical region | Allowed secondary mention | Duplication rule | Acceptance |
| --- | --- | --- | --- | --- | --- |
| `FILTER-001` | Query scope | Query context | Table export metadata | One visible owner | Single context rendered |
## Fixture contract
N/A: content_mode PRODUCTION_FACTS
## Display identity
| Contract IDs | Entity | Stable key | Primary label | Secondary label | Fallback | Duplicate handling |
| --- | --- | --- | --- | --- | --- | --- |
| `FILTER-001` | Organization | id | name | code | code | Keep IDs |
## State matrix
| Contract IDs | Region | loading | ready | empty | partial | stale | unknown | error | permission | overflow |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `SHELL-001` | Page | Skeleton | Data | Empty state | Coverage | Timestamp | Governed unknown | Error | Guard | Scroll |
## Visual contract
| Contract IDs | Role | Shared token or component | Design anchor | Acceptance |
| --- | --- | --- | --- | --- |
| `SHELL-001` | Canvas | --cockpit-canvas | background | Token used |
## Viewport matrix
| Contract IDs | Viewport | Structure | Content | Interaction | Overflow | Evidence | Verdict |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `SHELL-001` | 1440x900 | Two columns | Full | Works | No overflow | 1440.png | PASS |
| `SHELL-001` | 1280x800 | Two columns | Full | Works | Wrap | 1280.png | PASS |
| `SHELL-001` | 1024x768 | One column | Full | Works | Scroll | 1024.png | PASS |
## Implementation slices
| Slice | Contract IDs | Files | Verification | Status |
| --- | --- | --- | --- | --- |
| S1 | FILTER-001, SHELL-001, INTERACTION-001 | page.vue | focused tests | PASS |
## Verification status
| Check ID | Layer | Command or evidence | Result | Artifact |
| --- | --- | --- | --- | --- |
| CHECK-001 | CONTRACT | validator | PASS | contract.json |
| CHECK-002 | FOCUSED | focused tests | PASS | unit.xml |
| CHECK-003 | AFFECTED | typecheck | PASS | typecheck.log |
| CHECK-004 | RUNTIME | runtime status | PASS | runtime.json |
| CHECK-005 | AUTH_FLOW | authenticated route | PASS | auth.json |
| CHECK-006 | VISUAL | screenshots | PASS | shot.png |
| CHECK-007 | MANUAL | reviewer approval | PASS | approval.md |
## Discrepancy ledger
| Discrepancy ID | Contract IDs | Category | Target evidence | Current evidence | Status | Resolution evidence |
| --- | --- | --- | --- | --- | --- | --- |
| N/A | N/A | N/A | N/A | N/A | RESOLVED | N/A |
## Coverage
- Inventory coverage: 100%
- Decision coverage: 100%
- Ownership coverage: 100%
- Assertion coverage: 100%
- Active-filter consumption: 100%
- Query-transaction coverage: 100%
- Action-legitimacy coverage: 100%
- Content-ownership coverage: 100%
- Viewport coverage: 100%
## Blockers and recovery
| Blocker ID | Contract IDs | Evidence | Owner | Recovery condition | Next command |
| --- | --- | --- | --- | --- | --- |
| N/A | N/A | None | Dashboard | None | N/A |
## Human decisions
| Decision ID | Contract IDs | Decision | Reviewer | Evidence ref |
| --- | --- | --- | --- | --- |
| N/A | N/A | No deviations | Reviewer | approval.md |
"""


def legacy_contract() -> str:
    content = valid_contract()
    for line in (
        "page_family: ANALYTICAL\n", "crud_archetype: N/A\n",
        "contract_depth: FULL\n", "target_basis: DESIGN_REFERENCE\n",
    ):
        content = content.replace(line, "")
    profile_start = content.index("## Page profile\n")
    authority_start = content.index("## Authority and inputs\n")
    content = content[:profile_start] + content[authority_start:]
    query_start = content.index("## Query transactions\n")
    display_start = content.index("## Display identity\n")
    interaction = """## Interaction contracts
| ID | Trigger | Preconditions | Result | Permission | Failure behavior | Acceptance |
| --- | --- | --- | --- | --- | --- | --- |
| `INTERACTION-001` | Submit | Authorized | Refresh | dashboard.read | Error state | Request observed |
"""
    content = content[:query_start] + interaction + content[display_start:]
    content = content.replace("| stale | unknown | error |", "| stale | error |")
    content = content.replace("| Timestamp | Governed unknown | Error |", "| Timestamp | Error |")
    content = content.replace(
        "| Contract IDs | Region | loading | ready | empty | partial | stale | error | permission | overflow |\n"
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
        "| Contract IDs | Region | loading | ready | empty | partial | stale | error | permission | overflow |\n"
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    )
    for line in (
        "- Query-transaction coverage: 100%\n",
        "- Action-legitimacy coverage: 100%\n",
        "- Content-ownership coverage: 100%\n",
    ):
        content = content.replace(line, "")
    return content


class ValidateContractTests(unittest.TestCase):
    def write_contract(self, content: str) -> Path:
        handle = tempfile.NamedTemporaryFile("w", suffix=".md", delete=False, encoding="utf-8")
        with handle:
            handle.write(content)
        path = Path(handle.name)
        self.addCleanup(path.unlink, missing_ok=True)
        return path

    def test_accepts_complete_contract_at_all_stages(self) -> None:
        path = self.write_contract(valid_contract())
        for stage in ("contract", "implementation", "accepted"):
            findings, _ = MODULE.validate_contract(path, stage)
            self.assertEqual([], findings, stage)

    def test_accepts_legacy_contract_shape(self) -> None:
        findings, metrics = MODULE.validate_contract(
            self.write_contract(legacy_contract()), "accepted",
        )
        self.assertEqual([], findings)
        self.assertEqual("LEGACY", metrics["page_family"])

    def test_acceptance_ready_defers_manual_verdict(self) -> None:
        content = valid_contract("ACCEPTANCE_READY").replace(
            "| CHECK-007 | MANUAL | reviewer approval | PASS | approval.md |",
            "| CHECK-007 | MANUAL | reviewer approval | PENDING | approval.md |",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(content), "acceptance-ready",
        )
        self.assertEqual([], findings)
        findings, _ = MODULE.validate_contract(self.write_contract(content), "accepted")
        self.assertIn("CONTRACT_STAGE_MISMATCH", {finding.code for finding in findings})
        self.assertIn("VERIFICATION_INCOMPLETE", {finding.code for finding in findings})

    def test_rejects_duplicate_ids_and_missing_filter_contract(self) -> None:
        content = valid_contract("CONTRACT_COMPLETE")
        content = content.replace("`SHELL-001`", "`FILTER-001`")
        content = content.replace("| `FILTER-001` | Organization API", "| `DATA-999` | Organization API")
        findings, _ = MODULE.validate_contract(self.write_contract(content), "contract")
        codes = {finding.code for finding in findings}
        self.assertIn("ID_DUPLICATE", codes)
        self.assertIn("DATA_CONTRACT_MISSING", codes)

    def test_acceptance_requires_evidence_and_final_verdict(self) -> None:
        content = valid_contract().replace("| 1024.png | PASS |", "| PENDING | DRAFT |")
        findings, _ = MODULE.validate_contract(self.write_contract(content), "acceptance")
        codes = {finding.code for finding in findings}
        self.assertIn("VIEWPORT_EVIDENCE", codes)
        self.assertIn("VIEWPORT_VERDICT", codes)

    def test_contract_can_use_source_of_truth_viewports(self) -> None:
        content = valid_contract().replace(
            "required_viewports: 1440x900,1280x800,1024x768",
            "required_viewports: 1366x768,1024x768",
        ).replace(
            "| `SHELL-001` | 1440x900 | Two columns | Full | Works | No overflow | 1440.png | PASS |",
            "| `SHELL-001` | 1366x768 | Two columns | Full | Works | No overflow | 1366.png | PASS |",
        ).replace(
            "| `SHELL-001` | 1280x800 | Two columns | Full | Works | Wrap | 1280.png | PASS |\n",
            "",
        )
        findings, metrics = MODULE.validate_contract(
            self.write_contract(content), "acceptance",
        )
        self.assertEqual([], findings)
        self.assertEqual(["1024x768", "1366x768"], metrics["required_viewports"])

    def test_merges_multiple_tables_in_one_section(self) -> None:
        content = valid_contract().replace(
            "| `SHELL-001` | Shell | sidebar | SHELL | INHERIT | App Layout | Shell remains visible | shot.png | PASS |",
            "### Filters\n\n"
            "| ID | Region | Design anchor | Dimension | Decision | Owner | Acceptance assertion | Evidence | Status |\n"
            "| --- | --- | --- | --- | --- | --- | --- | --- | --- |\n"
            "| `SHELL-001` | Shell | sidebar | SHELL | INHERIT | App Layout | Shell remains visible | shot.png | PASS |",
        )
        findings, metrics = MODULE.validate_contract(
            self.write_contract(content), "acceptance",
        )
        self.assertEqual([], findings)
        self.assertEqual(3, metrics["design_elements"])

    def test_rejects_unclosed_frontmatter_and_fenced_contract(self) -> None:
        unclosed = valid_contract().replace("token_scope: PAGE\n---", "token_scope: PAGE")
        findings, _ = MODULE.validate_contract(
            self.write_contract(unclosed), "acceptance",
        )
        self.assertIn("FRONTMATTER_INVALID", {finding.code for finding in findings})

        fenced = valid_contract().replace(
            "# Design Reconstruction Contract",
            "```markdown\n# Design Reconstruction Contract",
        ) + "\n```\n"
        findings, _ = MODULE.validate_contract(
            self.write_contract(fenced), "acceptance",
        )
        self.assertIn("SECTION_MISSING", {finding.code for finding in findings})

    def test_rejects_inconsistent_table_and_incomplete_slices(self) -> None:
        inconsistent = valid_contract().replace(
            "## Data contracts",
            "### Incomplete\n"
            "| ID | Status |\n"
            "| --- | --- |\n"
            "| `DATA-999` | PASS |\n"
            "## Data contracts",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(inconsistent), "acceptance",
        )
        self.assertIn("TABLE_COLUMNS", {finding.code for finding in findings})

        incomplete_slice = valid_contract().replace(
            "| S1 | FILTER-001, SHELL-001, INTERACTION-001 | page.vue | focused tests | PASS |",
            "| S1 | FILTER-001 | page.vue | focused tests | PASS |",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(incomplete_slice), "acceptance",
        )
        self.assertIn("SLICE_ID_MISSING", {finding.code for finding in findings})

    def test_rejects_draft_and_unresolved_core_sections(self) -> None:
        content = valid_contract("CONTRACT_COMPLETE").replace(
            "| `SHELL-001` | Shell | sidebar | SHELL | INHERIT | App Layout | Shell remains visible | shot.png | PASS |",
            "| `SHELL-001` | Shell | sidebar | SHELL | INHERIT | App Layout | Shell remains visible | shot.png | DRAFT |",
        ).replace(
            "| `INTERACTION-001` | Apply filters | Submit | Dashboard query | Tenant and snapshot | dashboard.read | Authorized users | Refreshes data | Error state | Request observed |",
            "| `INTERACTION-001` | Apply filters | Submit | Dashboard query | Tenant and snapshot | dashboard.read | Authorized users | Refreshes data | Error state | TODO |",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(content), "contract",
        )
        codes = {finding.code for finding in findings}
        self.assertIn("CONTRACT_INCOMPLETE", codes)
        self.assertIn("VALUE_MISSING", codes)

    def test_out_of_scope_filter_does_not_require_data_contract(self) -> None:
        content = valid_contract().replace(
            "| `FILTER-001` | Filter | toolbar | DATA | ADAPT | Dashboard | Changes all panels | shot.png | PASS |",
            "| `FILTER-001` | Filter | toolbar | DATA | OUT_OF_SCOPE | Dashboard | Approved exclusion | approval.md | PASS |",
        ).replace(
            "| `FILTER-001` | Organization API | organizationId | KPI and matrix | Empty | Same snapshot |\n",
            "| `DATA-001` | Organization API | organizationId | KPI and matrix | Empty | Same snapshot |\n",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(content), "acceptance",
        )
        self.assertNotIn("DATA_CONTRACT_MISSING", {finding.code for finding in findings})

    def test_accepted_deviation_requires_human_decision(self) -> None:
        content = valid_contract().replace(
            "| `SHELL-001` | Shell | sidebar | SHELL | INHERIT | App Layout | Shell remains visible | shot.png | PASS |",
            "| `SHELL-001` | Shell | sidebar | SHELL | INHERIT | App Layout | Shell remains visible | shot.png | DEVIATION_ACCEPTED |",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(content), "acceptance",
        )
        self.assertIn(
            "DEVIATION_DECISION_MISSING",
            {finding.code for finding in findings},
        )

    def test_rejects_incomplete_coverage_and_verification(self) -> None:
        incomplete_coverage = valid_contract().replace(
            "- Inventory coverage: 100%",
            "- Inventory coverage: 0% (target 100%)",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(incomplete_coverage), "acceptance",
        )
        self.assertIn("COVERAGE_INCOMPLETE", {finding.code for finding in findings})

        blocked_visual = valid_contract().replace(
            "| CHECK-006 | VISUAL | screenshots | PASS | shot.png |",
            "| CHECK-006 | VISUAL | screenshots | BLOCKED | none |",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(blocked_visual), "acceptance",
        )
        self.assertIn("VERIFICATION_INCOMPLETE", {finding.code for finding in findings})

        renamed_filter = valid_contract("IMPLEMENTATION_READY").replace(
            "Active-filter consumption: 100%",
            "Active-filter bogus consumption: 100%",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(renamed_filter), "implementation",
        )
        self.assertIn("COVERAGE_MISSING", {finding.code for finding in findings})

        shadowed_filter = valid_contract("IMPLEMENTATION_READY").replace(
            "- Active-filter consumption: 100%",
            "- Active-filter bogus consumption: 100%\n"
            "- Active-filter consumption: 0%",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(shadowed_filter), "implementation",
        )
        self.assertIn("COVERAGE_INCOMPLETE", {finding.code for finding in findings})

    def test_out_of_scope_requires_human_decision(self) -> None:
        content = valid_contract().replace(
            "| `SHELL-001` | Shell | sidebar | SHELL | INHERIT | App Layout | Shell remains visible | shot.png | PASS |",
            "| `SHELL-001` | Shell | sidebar | SHELL | OUT_OF_SCOPE | App Layout | Approved exclusion | approval.md | PASS |",
        ).replace(
            "| N/A | N/A | No deviations | Reviewer | approval.md |",
            "| `HUMAN-001` | `SHELL-001` | DENIED | Reviewer | denial.md |",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(content), "acceptance",
        )
        self.assertIn(
            "HUMAN_APPROVAL_MISSING",
            {finding.code for finding in findings},
        )
        empty_approval = content.replace("DENIED", "APPROVED:")
        findings, _ = MODULE.validate_contract(
            self.write_contract(empty_approval), "acceptance",
        )
        self.assertIn(
            "HUMAN_APPROVAL_MISSING",
            {finding.code for finding in findings},
        )

    def test_acceptance_rejects_none_evidence(self) -> None:
        content = valid_contract().replace("shot.png", "none")
        for artifact in ("1440.png", "1280.png", "1024.png"):
            content = content.replace(artifact, "none")
        content = content.replace(
            "| CHECK-006 | VISUAL | screenshots | PASS | none |",
            "| CHECK-006 | VISUAL | none | PASS | none |",
        ).replace("approval.md", "none")
        findings, _ = MODULE.validate_contract(
            self.write_contract(content), "acceptance",
        )
        codes = {finding.code for finding in findings}
        self.assertIn("ELEMENT_EVIDENCE", codes)
        self.assertIn("VIEWPORT_EVIDENCE", codes)
        self.assertIn("VERIFICATION_EVIDENCE_MISSING", codes)
        self.assertIn("HUMAN_DECISION_INCOMPLETE", codes)

    def test_rejects_empty_required_viewports(self) -> None:
        content = valid_contract().replace(
            "required_viewports: 1440x900,1280x800,1024x768",
            "required_viewports: ,",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(content), "acceptance",
        )
        self.assertIn("FRONTMATTER_INVALID", {finding.code for finding in findings})

        malformed = valid_contract().replace(
            "required_viewports: 1440x900,1280x800,1024x768",
            "required_viewports: banana",
        ).replace(
            "| `SHELL-001` | 1440x900 | Two columns | Full | Works | None | 1440.png | PASS |",
            "| `SHELL-001` | banana | Two columns | Full | Works | None | banana.png | PASS |",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(malformed), "acceptance",
        )
        self.assertIn("VIEWPORT_INVALID", {finding.code for finding in findings})

    def test_acceptance_rejects_unresolved_blocker_and_human_decision(self) -> None:
        content = valid_contract().replace(
            "| N/A | N/A | None | Dashboard | None | N/A |",
            "| `BLOCK-001` | `SHELL-001` | Missing | Dashboard | Fix | command |",
        ).replace(
            "| N/A | N/A | No deviations | Reviewer | approval.md |",
            "| `HUMAN-001` | `SHELL-001` | PENDING | PENDING | PENDING |",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(content), "acceptance",
        )
        codes = {finding.code for finding in findings}
        self.assertIn("BLOCKER_UNRESOLVED", codes)
        self.assertIn("HUMAN_DECISION_INCOMPLETE", codes)

    def test_rejects_malformed_table_row(self) -> None:
        content = valid_contract().replace(
            "| `SHELL-001` | Shell | sidebar | SHELL | INHERIT | App Layout | Shell remains visible | shot.png | PASS |",
            "| `SHELL-001` | Shell | sidebar | SHELL | INHERIT | App Layout | Shell remains visible | shot.png | PASS | extra |",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(content), "acceptance",
        )
        self.assertIn("TABLE_COLUMNS", {finding.code for finding in findings})

    def test_mixed_fence_markers_do_not_expose_fenced_contract(self) -> None:
        content = valid_contract().replace(
            "# Design Reconstruction Contract",
            "```markdown\n~~~\n# Design Reconstruction Contract",
        ) + "\n```\n"
        findings, _ = MODULE.validate_contract(
            self.write_contract(content), "acceptance",
        )
        self.assertIn("SECTION_MISSING", {finding.code for finding in findings})

        trailing_text = valid_contract().replace(
            "# Design Reconstruction Contract",
            "```markdown\n```still-inside\n# Design Reconstruction Contract",
        ) + "\n```\n"
        findings, _ = MODULE.validate_contract(
            self.write_contract(trailing_text), "acceptance",
        )
        self.assertIn("SECTION_MISSING", {finding.code for finding in findings})

    def test_allows_repeated_verification_layers_with_unique_check_ids(self) -> None:
        content = valid_contract().replace(
            "| CHECK-006 | VISUAL | screenshots | PASS | shot.png |",
            "| CHECK-006 | VISUAL | screenshots | PASS | shot.png |\n"
            "| CHECK-008 | VISUAL | overlay comparison | PASS | overlay.png |",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(content), "acceptance",
        )
        self.assertNotIn("VALUE_DUPLICATE", {finding.code for finding in findings})

        duplicate_check = content.replace("CHECK-008", "CHECK-006")
        findings, _ = MODULE.validate_contract(
            self.write_contract(duplicate_check), "acceptance",
        )
        self.assertIn("VALUE_DUPLICATE", {finding.code for finding in findings})

        extra_failed = valid_contract().replace(
            "| CHECK-007 | MANUAL | reviewer approval | PASS | approval.md |",
            "| CHECK-007 | MANUAL | reviewer approval | PASS | approval.md |\n"
            "| CHECK-008 | SECURITY | security scan | FAILED | security.json |",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(extra_failed), "acceptance",
        )
        self.assertIn("VERIFICATION_INCOMPLETE", {finding.code for finding in findings})

        mixed_result = valid_contract().replace(
            "| CHECK-006 | VISUAL | screenshots | PASS | shot.png |",
            "| CHECK-006 | visual | screenshots | BLOCKED | none |\n"
            "| CHECK-008 | VISUAL | overlay comparison | PASS | overlay.png |",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(mixed_result), "acceptance",
        )
        self.assertIn("VERIFICATION_INCOMPLETE", {finding.code for finding in findings})

    def test_acceptance_rejects_unresolved_core_values(self) -> None:
        content = valid_contract().replace(
            "| `INTERACTION-001` | Apply filters | Submit | Dashboard query | Tenant and snapshot | dashboard.read | Authorized users | Refreshes data | Error state | Request observed |",
            "| `INTERACTION-001` | Apply filters | Submit | Dashboard query | Tenant and snapshot | dashboard.read | Authorized users | Refreshes data | Error state | PENDING |",
        ).replace(
            "| `SHELL-001` | Canvas | --cockpit-canvas | background | Token used |",
            "| `SHELL-001` | Canvas | --cockpit-canvas | background | BLOCKED |",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(content), "acceptance",
        )
        self.assertIn("VALUE_UNRESOLVED", {finding.code for finding in findings})

        prefixed = valid_contract().replace(
            "| `INTERACTION-001` | Apply filters | Submit | Dashboard query | Tenant and snapshot | dashboard.read | Authorized users | Refreshes data | Error state | Request observed |",
            "| `INTERACTION-001` | Apply filters | Submit | Dashboard query | Tenant and snapshot | dashboard.read | Authorized users | Refreshes data | Error state | PENDING: browser proof |",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(prefixed), "acceptance",
        )
        self.assertIn("VALUE_UNRESOLVED", {finding.code for finding in findings})

    def test_rejects_duplicate_coverage_field(self) -> None:
        content = valid_contract().replace(
            "- Inventory coverage: 100%",
            "- Inventory coverage: 0%\n- Inventory coverage: 100%",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(content), "acceptance",
        )
        self.assertIn("COVERAGE_DUPLICATE", {finding.code for finding in findings})

        zero_ratio = valid_contract().replace(
            "- Viewport coverage: 100%",
            "- Viewport coverage: 00/00",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(zero_ratio), "acceptance",
        )
        self.assertIn("COVERAGE_INCOMPLETE", {finding.code for finding in findings})

    def test_missing_contract_has_json_error(self) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            missing = Path(temp_dir) / "missing-design-contract.md"
            result = subprocess.run(
                [sys.executable, str(MODULE_PATH), str(missing), "--json"],
                check=False,
                capture_output=True,
                text=True,
            )
        self.assertEqual(2, result.returncode)
        payload = json.loads(result.stdout)
        self.assertEqual("ContractNotFound", payload["error"])

    def test_rejects_unknown_and_missing_dimension_contract_references(self) -> None:
        unknown = valid_contract().replace(
            "| `SHELL-001` | Canvas | --cockpit-canvas | background | Token used |",
            "| `VISUAL-999` | Canvas | --cockpit-canvas | background | Token used |",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(unknown), "acceptance",
        )
        self.assertIn(
            "CONTRACT_REFERENCE_UNKNOWN",
            {finding.code for finding in findings},
        )

        missing = valid_contract().replace(
            "| `INTERACTION-001` | Filter | submit | INTERACTION | DIRECT | Dashboard | Refreshes committed query | shot.png | PASS |",
            "| `INTERACTION-001` | Filter | submit | INTERACTION | DIRECT | Dashboard | Refreshes committed query | shot.png | PASS |\n"
            "| `STATE-001` | Page | lifecycle | STATE | DIRECT | Dashboard | State matrix complete | shot.png | PASS |",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(missing), "acceptance",
        )
        self.assertIn(
            "DIMENSION_CONTRACT_MISSING",
            {finding.code for finding in findings},
        )

    def test_viewport_deviation_requires_human_decision(self) -> None:
        content = valid_contract().replace(
            "| `SHELL-001` | 1024x768 | One column | Full | Works | Scroll | 1024.png | PASS |",
            "| `SHELL-001` | 1024x768 | One column | Full | Works | Scroll | 1024.png | DEVIATION_ACCEPTED |",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(content), "acceptance",
        )
        self.assertIn(
            "DEVIATION_DECISION_MISSING",
            {finding.code for finding in findings},
        )

    def test_acceptance_requires_passed_slice(self) -> None:
        content = valid_contract().replace(
            "| S1 | FILTER-001, SHELL-001, INTERACTION-001 | page.vue | focused tests | PASS |",
            "| S1 | FILTER-001, SHELL-001, INTERACTION-001 | page.vue | focused tests | READY |",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(content), "acceptance",
        )
        self.assertIn("SLICE_INCOMPLETE", {finding.code for finding in findings})

    def test_table_separator_and_escaped_pipe(self) -> None:
        invalid_separator = valid_contract().replace(
            "| --- | --- | --- | --- | --- | --- | --- | --- | --- |\n"
            "| `FILTER-001` | Filter",
            "| | | | | | | | | |\n| `FILTER-001` | Filter",
            1,
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(invalid_separator), "acceptance",
        )
        self.assertIn("TABLE_COLUMNS", {finding.code for finding in findings})

        escaped_pipe = valid_contract().replace(
            "Changes all panels",
            r"Changes KPI \| matrix",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(escaped_pipe), "acceptance",
        )
        self.assertEqual([], findings)

    def test_rejects_duplicate_and_unresolved_frontmatter(self) -> None:
        duplicate = valid_contract().replace(
            "contract_status: ACCEPTED",
            "contract_status: DRAFT\ncontract_status: ACCEPTED",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(duplicate), "acceptance",
        )
        self.assertIn("FRONTMATTER_DUPLICATE", {finding.code for finding in findings})

        for field, value in (
            ("target_route", "PENDING"),
            ("target_module", "N/A"),
            ("design_ref", "NONE"),
            ("git_ref", "BLOCKED: capture"),
        ):
            content = valid_contract().replace(
                f"{field}: " + {
                    "target_route": "/dashboard",
                    "target_module": "src/web/dashboard",
                    "design_ref": "docs/design/screen.png",
                    "git_ref": "abc123",
                }[field],
                f"{field}: {value}",
            )
            findings, _ = MODULE.validate_contract(
                self.write_contract(content), "acceptance",
            )
            self.assertIn(
                "FRONTMATTER_UNRESOLVED",
                {finding.code for finding in findings},
                field,
            )

    def test_acceptance_resolves_element_viewport_slice_and_data_fields(self) -> None:
        probes = (
            ("App Layout", "PENDING"),
            ("Changes all panels", "BLOCKED: define"),
            ("Two columns", "PENDING"),
            ("page.vue", "PENDING"),
            ("focused tests", "BLOCKED - tests"),
            ("Organization API", "N/A: unavailable"),
        )
        for original, unresolved in probes:
            findings, _ = MODULE.validate_contract(
                self.write_contract(valid_contract().replace(original, unresolved, 1)),
                "acceptance",
            )
            self.assertIn(
                "VALUE_UNRESOLVED",
                {finding.code for finding in findings},
                original,
            )

    def test_rejects_unresolved_evidence_with_dash_separator(self) -> None:
        content = valid_contract().replace(
            "| CHECK-006 | VISUAL | screenshots | PASS | shot.png |",
            "| CHECK-006 | VISUAL | PENDING - capture | PASS | PENDING - artifact |",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(content), "acceptance",
        )
        self.assertIn(
            "VERIFICATION_EVIDENCE_MISSING",
            {finding.code for finding in findings},
        )

    def test_requires_action_contract_for_each_interaction_element(self) -> None:
        content = valid_contract().replace(
            "| `INTERACTION-001` | Filter | submit | INTERACTION | DIRECT | Dashboard | Refreshes committed query | shot.png | PASS |",
            "| `INTERACTION-001` | Filter | submit | INTERACTION | DIRECT | Dashboard | Refreshes committed query | shot.png | PASS |\n"
            "| `INTERACTION-002` | Export | click | INTERACTION | DIRECT | Dashboard | Downloads CSV | export.png | PASS |",
        ).replace(
            "FILTER-001, SHELL-001, INTERACTION-001",
            "FILTER-001, SHELL-001, INTERACTION-001, INTERACTION-002",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(content), "acceptance",
        )
        self.assertIn(
            "ACTION_CONTRACT_MISSING",
            {finding.code for finding in findings},
        )

    def test_rejects_duplicate_table_header(self) -> None:
        content = valid_contract().replace(
            "| Check ID | Layer | Command or evidence | Result | Artifact |\n"
            "| --- | --- | --- | --- | --- |",
            "| Check ID | Layer | Command or evidence | Result | Result | Artifact |\n"
            "| --- | --- | --- | --- | --- | --- |",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(content), "acceptance",
        )
        self.assertIn("TABLE_COLUMNS", {finding.code for finding in findings})

    def test_rejects_pending_or_conflicting_human_approval(self) -> None:
        base = valid_contract().replace(
            "| `SHELL-001` | Shell | sidebar | SHELL | INHERIT | App Layout | Shell remains visible | shot.png | PASS |",
            "| `SHELL-001` | Shell | sidebar | SHELL | OUT_OF_SCOPE | App Layout | Approved exclusion | approval.md | PASS |",
        )
        pending = base.replace(
            "| N/A | N/A | No deviations | Reviewer | approval.md |",
            "| HUMAN-001 | SHELL-001 | APPROVED: PENDING | N/A: reviewer unavailable | approval.md |",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(pending), "acceptance",
        )
        codes = {finding.code for finding in findings}
        self.assertIn("HUMAN_APPROVAL_MISSING", codes)
        self.assertIn("HUMAN_DECISION_INCOMPLETE", codes)

        conflicting = base.replace(
            "| N/A | N/A | No deviations | Reviewer | approval.md |",
            "| HUMAN-001 | SHELL-001 | DENIED | Reviewer A | denial.md |\n"
            "| HUMAN-002 | SHELL-001 | APPROVED: accepted | Reviewer B | approval.md |",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(conflicting), "acceptance",
        )
        self.assertIn(
            "HUMAN_DECISION_CONFLICT",
            {finding.code for finding in findings},
        )

    def test_out_of_scope_id_is_excluded_from_implementation_slices(self) -> None:
        content = valid_contract().replace(
            "| `SHELL-001` | Shell | sidebar | SHELL | INHERIT | App Layout | Shell remains visible | shot.png | PASS |",
            "| `SHELL-001` | Shell | sidebar | SHELL | OUT_OF_SCOPE | App Layout | Approved exclusion | approval.md | PASS |",
        ).replace(
            "FILTER-001, SHELL-001, INTERACTION-001",
            "FILTER-001, INTERACTION-001",
        ).replace(
            "| N/A | N/A | No deviations | Reviewer | approval.md |",
            "| HUMAN-001 | SHELL-001 | APPROVED: excluded | Reviewer | approval.md |",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(content), "acceptance",
        )
        self.assertEqual([], findings)

    def test_requires_resolved_core_prose_sections(self) -> None:
        for original, unresolved in (
            ("Evidence.", "TODO"),
            ("Page content.", "PENDING"),
            ("Page > Filter.", "BLOCKED: model tree"),
        ):
            findings, _ = MODULE.validate_contract(
                self.write_contract(valid_contract().replace(original, unresolved, 1)),
                "acceptance",
            )
            self.assertIn(
                "SECTION_CONTENT_UNRESOLVED",
                {finding.code for finding in findings},
                original,
            )

        fenced_tree = valid_contract().replace(
            "Page > Filter.", "```text\nPAGE\n└── FILTER\n```",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(fenced_tree), "acceptance",
        )
        self.assertEqual([], findings)

        mixed = valid_contract().replace(
            "Evidence.", "### Design inputs\nEvidence.\n- TODO: decide shell",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(mixed), "acceptance",
        )
        self.assertIn(
            "SECTION_CONTENT_UNRESOLVED",
            {finding.code for finding in findings},
        )
        numbered = valid_contract().replace("Page content.", "1. TODO", 1)
        findings, _ = MODULE.validate_contract(
            self.write_contract(numbered), "acceptance",
        )
        self.assertIn(
            "SECTION_CONTENT_UNRESOLVED",
            {finding.code for finding in findings},
        )

    def test_out_of_scope_ids_do_not_require_implementation_contract_rows(self) -> None:
        content = valid_contract().replace(
            "| `INTERACTION-001` | Filter | submit | INTERACTION | DIRECT | Dashboard | Refreshes committed query | shot.png | PASS |",
            "| `INTERACTION-001` | Filter | submit | INTERACTION | DIRECT | Dashboard | Refreshes committed query | shot.png | PASS |\n"
            "| `INTERACTION-002` | Export | click | INTERACTION | OUT_OF_SCOPE | Dashboard | Approved exclusion | approval.md | PASS |\n"
            "| `STATE-002` | Archive | lifecycle | STATE | OUT_OF_SCOPE | Dashboard | Approved exclusion | approval.md | PASS |\n"
            "| `VISUAL-002` | Archive | treatment | VISUAL | OUT_OF_SCOPE | Dashboard | Approved exclusion | approval.md | PASS |\n"
            "| `RESPONSIVE-002` | Archive | layout | RESPONSIVE | OUT_OF_SCOPE | Dashboard | Approved exclusion | approval.md | PASS |",
        ).replace(
            "| N/A | N/A | No deviations | Reviewer | approval.md |",
            "| HUMAN-001 | INTERACTION-002, STATE-002, VISUAL-002, RESPONSIVE-002 | APPROVED: excluded | Reviewer | approval.md |",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(content), "acceptance",
        )
        self.assertEqual([], findings)

    def test_implementation_rejects_unresolved_dependencies_and_blockers(self) -> None:
        for original, unresolved in (
            ("App Layout", "PENDING - owner"),
            ("Organization API", "PENDING - API"),
            ("dashboard.read", "BLOCKED - role"),
            ("Two columns", "PENDING - layout"),
            ("page.vue", "PENDING - file"),
            ("focused tests", "PENDING - verification"),
        ):
            content = valid_contract("IMPLEMENTATION_READY").replace(
                original, unresolved, 1,
            )
            findings, _ = MODULE.validate_contract(
                self.write_contract(content), "implementation",
            )
            self.assertIn(
                "VALUE_UNRESOLVED",
                {finding.code for finding in findings},
                original,
            )

        blocked = valid_contract("IMPLEMENTATION_READY").replace(
            "| N/A | N/A | None | Dashboard | None | N/A |",
            "| BLOCK-001 | SHELL-001 | Missing API | Dashboard | API ready | probe |",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(blocked), "implementation",
        )
        self.assertIn("BLOCKER_UNRESOLVED", {finding.code for finding in findings})

        missing_evidence = valid_contract("IMPLEMENTED").replace(
            "| CHECK-002 | FOCUSED | focused tests | PASS | unit.xml |",
            "| CHECK-002 | FOCUSED | PENDING - command | PASS | PENDING - artifact |",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(missing_evidence), "implementation",
        )
        self.assertIn(
            "VERIFICATION_EVIDENCE_MISSING",
            {finding.code for finding in findings},
        )

        disguised_blocker = valid_contract("IMPLEMENTATION_READY").replace(
            "| N/A | N/A | None | Dashboard | None | N/A |",
            "| N/A | SHELL-001 | Missing API | Dashboard | API ready | probe |",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(disguised_blocker), "implementation",
        )
        codes = {finding.code for finding in findings}
        self.assertIn("BLOCKER_UNRESOLVED", codes)
        self.assertIn("BLOCKER_ID_INVALID", codes)

        hidden_blocker = valid_contract("IMPLEMENTATION_READY").replace(
            "| N/A | N/A | None | Dashboard | None | N/A |",
            "| N/A | N/A | Missing API | Dashboard | API ready | probe |",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(hidden_blocker), "implementation",
        )
        self.assertIn("BLOCKER_UNRESOLVED", {finding.code for finding in findings})

    def test_validates_human_decisions_without_required_deviation(self) -> None:
        content = valid_contract().replace(
            "| N/A | N/A | No deviations | Reviewer | approval.md |",
            "| HUMAN-001 | GHOST-999 | Recorded | Reviewer | decision-a.md |\n"
            "| HUMAN-001 | SHELL-001 | Recorded | Reviewer | decision-b.md |",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(content), "acceptance",
        )
        codes = {finding.code for finding in findings}
        self.assertIn("VALUE_DUPLICATE", codes)
        self.assertIn("CONTRACT_REFERENCE_UNKNOWN", codes)

        placeholder_id = valid_contract().replace(
            "| `SHELL-001` | Shell | sidebar | SHELL | INHERIT | App Layout | Shell remains visible | shot.png | PASS |",
            "| `SHELL-001` | Shell | sidebar | SHELL | OUT_OF_SCOPE | App Layout | Approved exclusion | approval.md | PASS |",
        ).replace(
            "FILTER-001, SHELL-001, INTERACTION-001",
            "FILTER-001, INTERACTION-001",
        ).replace(
            "| N/A | N/A | No deviations | Reviewer | approval.md |",
            "| N/A | SHELL-001 | APPROVED: excluded | Reviewer | approval.md |",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(placeholder_id), "acceptance",
        )
        self.assertIn(
            "HUMAN_DECISION_ID_INVALID",
            {finding.code for finding in findings},
        )

        hidden_human = valid_contract().replace(
            "| N/A | N/A | No deviations | Reviewer | approval.md |",
            "| N/A | N/A | APPROVED: excluded | Reviewer | approval.md |",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(hidden_human), "acceptance",
        )
        self.assertIn(
            "HUMAN_DECISION_ID_INVALID",
            {finding.code for finding in findings},
        )

    def test_rejects_unresolved_na_reason_and_normalized_viewport_duplicate(self) -> None:
        state = valid_contract().replace("Skeleton", "N/A: PENDING", 1)
        findings, _ = MODULE.validate_contract(
            self.write_contract(state), "acceptance",
        )
        self.assertIn("VALUE_UNRESOLVED", {finding.code for finding in findings})
        mixed_reason = valid_contract().replace(
            "Skeleton", "N/A: ready; TODO verify", 1,
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(mixed_reason), "acceptance",
        )
        self.assertIn("VALUE_UNRESOLVED", {finding.code for finding in findings})

        mixed_approval = valid_contract().replace(
            "| `SHELL-001` | Shell | sidebar | SHELL | INHERIT | App Layout | Shell remains visible | shot.png | PASS |",
            "| `SHELL-001` | Shell | sidebar | SHELL | OUT_OF_SCOPE | App Layout | Approved exclusion | approval.md | PASS |",
        ).replace(
            "FILTER-001, SHELL-001, INTERACTION-001",
            "FILTER-001, INTERACTION-001",
        ).replace(
            "| N/A | N/A | No deviations | Reviewer | approval.md |",
            "| HUMAN-001 | SHELL-001 | APPROVED: excluded; TODO confirm | Reviewer | approval.md |",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(mixed_approval), "acceptance",
        )
        self.assertIn("HUMAN_APPROVAL_MISSING", {finding.code for finding in findings})

        duplicate = valid_contract().replace(
            "| `SHELL-001` | 1280x800 | Two columns | Full | Works | Wrap | 1280.png | PASS |",
            "| `SHELL-001` | 1440×900 | Two columns | Full | Works | Wrap | 1280.png | PASS |",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(duplicate), "acceptance",
        )
        self.assertIn("VALUE_DUPLICATE", {finding.code for finding in findings})

    def test_blocker_contract_ids_must_reference_design_elements(self) -> None:
        content = valid_contract("CONTRACT_COMPLETE").replace(
            "| N/A | N/A | None | Dashboard | None | N/A |",
            "| BLOCK-001 | GHOST-999 | Missing API | Dashboard | API ready | probe |",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(content), "contract",
        )
        self.assertIn(
            "CONTRACT_REFERENCE_UNKNOWN",
            {finding.code for finding in findings},
        )

    def test_requires_explicit_reconstruction_decisions(self) -> None:
        content = valid_contract("IMPLEMENTED").replace("shell_mode: INHERIT", "shell_mode: AUTO")
        findings, _ = MODULE.validate_contract(self.write_contract(content), "implementation")
        self.assertIn("FRONTMATTER_INVALID", {finding.code for finding in findings})

        missing = valid_contract("IMPLEMENTED").replace("content_mode: PRODUCTION_FACTS\n", "")
        findings, _ = MODULE.validate_contract(self.write_contract(missing), "implementation")
        self.assertIn("FRONTMATTER_MISSING", {finding.code for finding in findings})

    def test_rejects_unresolved_input_identity(self) -> None:
        content = valid_contract("IMPLEMENTED").replace(
            "| `INPUT-001` | TARGET | docs/design/screen.png | /repo/docs/design/screen.png | FULL_SHELL | 1536x1536 | inputs.json |",
            "| `INPUT-001` | SOURCE | docs/design/screen.png | C:\\design\\screen.png | FULL | viewport | inputs.json |",
        )
        findings, _ = MODULE.validate_contract(self.write_contract(content), "implementation")
        codes = {finding.code for finding in findings}
        self.assertIn("INPUT_ROLE_INVALID", codes)
        self.assertIn("INPUT_SCOPE_INVALID", codes)
        self.assertIn("INPUT_DIMENSIONS_INVALID", codes)
        self.assertIn("INPUT_PATH_UNRESOLVED", codes)
        self.assertIn("INPUT_TARGET_MISSING", codes)

    def test_validates_viewport_verdict_at_implementation_stage(self) -> None:
        content = valid_contract("IMPLEMENTED").replace(
            "| `SHELL-001` | 1024x768 | One column | Full | Works | Scroll | 1024.png | PASS |",
            "| `SHELL-001` | 1024x768 | One column | Full | Works | Scroll | 1024.png | OBSERVED |",
        )
        findings, _ = MODULE.validate_contract(self.write_contract(content), "implementation")
        self.assertIn("VIEWPORT_VERDICT_INVALID", {finding.code for finding in findings})

    def test_acceptance_requires_closed_discrepancies(self) -> None:
        content = valid_contract().replace(
            "| N/A | N/A | N/A | N/A | N/A | RESOLVED | N/A |",
            "| DISC-001 | SHELL-001 | TYPOGRAPHY | target.png | current.png | OPEN | PENDING |",
        )
        findings, _ = MODULE.validate_contract(self.write_contract(content), "acceptance")
        self.assertIn("DISCREPANCY_OPEN", {finding.code for finding in findings})

        duplicate = valid_contract("CONTRACT_COMPLETE").replace(
            "| N/A | N/A | None | Dashboard | None | N/A |",
            "| BLOCK-001 | SHELL-001 | Missing API | Dashboard | API ready | probe-a |\n"
            "| BLOCK-001 | FILTER-001 | Missing query | Dashboard | Query ready | probe-b |",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(duplicate), "contract",
        )
        self.assertIn("VALUE_DUPLICATE", {finding.code for finding in findings})

    def test_contract_complete_rejects_placeholder_ownership_and_assertion(self) -> None:
        for original in ("App Layout", "Changes all panels"):
            content = valid_contract("CONTRACT_COMPLETE").replace(original, "N/A", 1)
            findings, _ = MODULE.validate_contract(
                self.write_contract(content), "contract",
            )
            self.assertIn(
                "VALUE_UNRESOLVED",
                {finding.code for finding in findings},
                original,
            )

        legitimate = valid_contract("CONTRACT_COMPLETE").replace(
            "App Layout", "Pending Operations Team", 1,
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(legitimate), "contract",
        )
        self.assertEqual([], findings)

    def test_profile_metadata_enforces_family_archetype_pairing(self) -> None:
        invalid = valid_contract().replace(
            "page_family: ANALYTICAL\ncrud_archetype: N/A",
            "page_family: CRUD\ncrud_archetype: N/A",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(invalid), "accepted",
        )
        self.assertIn(
            "PROFILE_COMBINATION_INVALID",
            {finding.code for finding in findings},
        )

        valid = valid_contract().replace(
            "page_family: ANALYTICAL\ncrud_archetype: N/A",
            "page_family: CRUD\ncrud_archetype: LIST",
        )
        findings, metrics = MODULE.validate_contract(
            self.write_contract(valid), "accepted",
        )
        self.assertEqual([], findings)
        self.assertEqual("CRUD", metrics["page_family"])
        self.assertEqual("LIST", metrics["crud_archetype"])

    def test_profile_contract_requires_common_page_tables(self) -> None:
        missing_query = valid_contract().replace(
            "## Query transactions\n", "## Archived query transactions\n",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(missing_query), "contract",
        )
        self.assertIn("SECTION_MISSING", {finding.code for finding in findings})

        missing_content = valid_contract().replace(
            "| `FILTER-001` | Query scope | Query context | Table export metadata | One visible owner | Single context rendered |\n",
            "",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(missing_content), "contract",
        )
        self.assertIn("TABLE_EMPTY", {finding.code for finding in findings})

    def test_profile_contract_requires_fixture_governance(self) -> None:
        content = valid_contract().replace(
            "content_mode: PRODUCTION_FACTS", "content_mode: HYBRID",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(content), "implementation",
        )
        self.assertIn("TABLE_EMPTY", {finding.code for finding in findings})

        governed = content.replace(
            "N/A: content_mode PRODUCTION_FACTS",
            "| Contract IDs | Activation | Environment | Provenance label | Deterministic source | Filter behavior | Real-data isolation | Leak check |\n"
            "| --- | --- | --- | --- | --- | --- | --- | --- |\n"
            "| `FILTER-001` | fixture=demo | local review | Demo data | fixtures.ts | Uses committed snapshot | Separate presentation | focused activation test |",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(governed), "implementation",
        )
        self.assertEqual([], findings)

    def test_general_profile_allows_explicitly_absent_query_and_actions(self) -> None:
        content = valid_contract().replace(
            "page_family: ANALYTICAL", "page_family: GENERAL",
        ).replace(
            "target_basis: DESIGN_REFERENCE", "target_basis: USER_REQUIREMENTS",
        ).replace(
            "| `FILTER-001` | Filter | toolbar | DATA | ADAPT | Dashboard | Changes all panels | shot.png | PASS |\n",
            "| `DATA-001` | Summary | requirement | DATA | ADAPT | General page | Shows current fact | shot.png | PASS |\n",
        ).replace(
            "| `INTERACTION-001` | Filter | submit | INTERACTION | DIRECT | Dashboard | Refreshes committed query | shot.png | PASS |\n",
            "",
        ).replace("`FILTER-001`", "`DATA-001`").replace(
            "## Query transactions\n| Contract IDs | Draft state | Commit trigger | Committed snapshot | Reset result | Refresh input | URL sync | Consumers | Acceptance |\n"
            "| --- | --- | --- | --- | --- | --- | --- | --- | --- |\n"
            "| `DATA-001` | organizationId | Apply | query snapshot | Default scope commits | Same snapshot | Read/write | KPI and matrix | Request observed |",
            "## Query transactions\nN/A: page has no query or selection transaction",
        ).replace(
            "## Action legitimacy\n| ID | User goal | Trigger | Workflow owner or destination | Context propagation | Permission | Visibility | Success behavior | Failure behavior | Acceptance |\n"
            "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |\n"
            "| `INTERACTION-001` | Apply filters | Submit | Dashboard query | Tenant and snapshot | dashboard.read | Authorized users | Refreshes data | Error state | Request observed |",
            "## Action legitimacy\nN/A: page has no visible action",
        ).replace(
            "FILTER-001, SHELL-001, INTERACTION-001",
            "DATA-001, SHELL-001",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(content), "accepted",
        )
        self.assertEqual([], findings)

    def test_profile_contract_accepts_non_visual_target_and_delta_depth(self) -> None:
        content = valid_contract().replace(
            "target_basis: DESIGN_REFERENCE", "target_basis: USER_REQUIREMENTS",
        ).replace(
            "contract_depth: FULL", "contract_depth: DELTA",
        ).replace(
            "| `INPUT-001` | TARGET | docs/design/screen.png | /repo/docs/design/screen.png | FULL_SHELL | 1536x1536 | inputs.json |",
            "| `INPUT-001` | TARGET | thread:requirements | thread:requirements | PAGE | N/A: non-visual input | thread evidence |",
        )
        findings, metrics = MODULE.validate_contract(
            self.write_contract(content), "accepted",
        )
        self.assertEqual([], findings)
        self.assertEqual("DELTA", metrics["contract_depth"])

    def test_profile_contract_rejects_incomplete_action_legitimacy(self) -> None:
        content = valid_contract().replace(
            "| `INTERACTION-001` | Apply filters | Submit | Dashboard query | Tenant and snapshot | dashboard.read | Authorized users | Refreshes data | Error state | Request observed |",
            "| `INTERACTION-001` | TODO | Submit | Dashboard query | Tenant and snapshot | dashboard.read | Authorized users | Refreshes data | Error state | Request observed |",
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(content), "contract",
        )
        self.assertIn("VALUE_MISSING", {finding.code for finding in findings})

        legitimate_path = valid_contract("IMPLEMENTATION_READY").replace(
            "page.vue", "src/pending/page.vue", 1,
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(legitimate_path), "implementation",
        )
        self.assertEqual([], findings)

        hyphenated = valid_contract().replace(
            "shot.png", "pending-orders.png",
        ).replace(
            "App Layout", "Blocked-Orders Team", 1,
        ).replace(
            "unit.xml", "failed-payment.xml", 1,
        )
        findings, _ = MODULE.validate_contract(
            self.write_contract(hyphenated), "acceptance",
        )
        self.assertEqual([], findings)


if __name__ == "__main__":
    unittest.main()
