#!/usr/bin/env python3
"""Validate the structural completeness of a design reconstruction contract."""

from __future__ import annotations

import argparse
from collections import Counter
import json
import re
import sys
from dataclasses import dataclass
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from contract_core_rules import (
    BLOCKER_PLACEHOLDER,
    DATA_COLUMNS,
    DEFAULT_REQUIRED_VIEWPORTS,
    DESIGN_COLUMNS,
    DISCREPANCY_COLUMNS,
    DISCREPANCY_PLACEHOLDER,
    HUMAN_PLACEHOLDER,
    INPUT_COLUMNS,
    PROFILE_STATE_COLUMNS,
    REQUIRED_EVIDENCE_LAYERS,
    REQUIRED_PROSE_SECTIONS,
    REQUIRED_SECTIONS,
    SLICE_COLUMNS,
    STATE_COLUMNS,
    TABLE_REQUIREMENTS,
    VALID_CONTENT_MODES,
    VALID_CONTRACT_STATUSES,
    VALID_DECISIONS,
    VALID_DIMENSIONS,
    VALID_DISCREPANCY_CATEGORIES,
    VALID_ELEMENT_STATUSES,
    VALID_INPUT_ROLES,
    VALID_REFERENCE_SCOPES,
    VALID_SHELL_MODES,
    VALID_TOKEN_SCOPES,
    VALID_VERIFICATION_RESULTS,
    VISUAL_ACCEPTANCE_STAGES,
    has_unresolved_marker,
    has_unresolved_prefix,
)
from contract_profile_rules import (
    ACTION_COLUMNS,
    CONTENT_COLUMNS,
    FIXTURE_COLUMNS,
    PROFILE_COVERAGE_FIELDS,
    PROFILE_FIELDS,
    QUERY_COLUMNS,
    metadata_choices,
    metadata_combination_error,
    required_sections,
    table_specs,
    uses_profile_contract,
)


PROFILE_TABLE_REQUIREMENTS = {
    key: value for key, value in TABLE_REQUIREMENTS.items()
    if key != "interaction contracts"
} | {
    "action legitimacy": ACTION_COLUMNS,
    "content ownership": CONTENT_COLUMNS,
}
@dataclass
class Finding:
    code: str
    message: str


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("contract", type=Path)
    parser.add_argument(
        "--stage", choices=(
            "contract", "implementation", "acceptance-ready", "accepted", "acceptance",
        ),
        default="contract",
    )
    parser.add_argument("--json", action="store_true", dest="json_output")
    return parser.parse_args()


def clean_cell(value: str) -> str:
    return value.strip().strip("`").strip()


def is_missing(value: str) -> bool:
    normalized = clean_cell(value).upper()
    return not normalized or normalized in {"TODO", "TBD", "UNKNOWN"}


def is_missing_evidence(value: str) -> bool:
    return is_missing(value) or has_unresolved_prefix(value)


def is_unresolved(value: str, *, allow_na_reason: bool = False) -> bool:
    normalized = clean_cell(value).upper()
    if allow_na_reason:
        na_reason = re.match(r"^N/A\s*[:：\-–—]\s*(\S.*)$", normalized)
        if na_reason:
            return has_unresolved_marker(na_reason.group(1))
    return has_unresolved_prefix(value)


def parse_frontmatter(
    lines: list[str],
) -> tuple[dict[str, str], set[str], bool, int]:
    if not lines or lines[0].strip() != "---":
        return {}, set(), False, 0
    result: dict[str, str] = {}
    duplicates: set[str] = set()
    for index, line in enumerate(lines[1:], start=1):
        if line.strip() == "---":
            return result, duplicates, True, index + 1
        if ":" in line:
            key, value = line.split(":", 1)
            normalized_key = key.strip().lower()
            if normalized_key in result:
                duplicates.add(normalized_key)
            result[normalized_key] = clean_cell(value)
    return result, duplicates, False, len(lines)


def parse_required_viewports(frontmatter: dict[str, str]) -> set[str]:
    configured = frontmatter.get("required_viewports", "")
    if not configured:
        return DEFAULT_REQUIRED_VIEWPORTS
    return {
        viewport.strip().lower().replace("×", "x")
        for viewport in configured.split(",")
        if viewport.strip()
    }


def parse_markdown_row(line: str) -> list[str]:
    content = line.strip()
    if content.startswith("|"):
        content = content[1:]
    if content.endswith("|") and not content.endswith(r"\|"):
        content = content[:-1]
    return [
        clean_cell(cell.replace(r"\|", "|"))
        for cell in re.split(r"(?<!\\)\|", content)
    ]


def is_table_separator(line: str) -> bool:
    cells = parse_markdown_row(line)
    return bool(cells) and all(
        re.fullmatch(r":?-{3,}:?", cell.strip()) for cell in cells
    )


def parse_table(
    lines: list[str],
    index: int,
    section: str,
    tables: dict[str, list[dict[str, str]]],
) -> int | None:
    if not lines[index].lstrip().startswith("|") or index + 1 >= len(lines):
        return None
    separator = lines[index + 1].strip()
    if not separator.lstrip().startswith("|"):
        return None
    headers = [cell.lower() for cell in parse_markdown_row(lines[index])]
    separator_cells = parse_markdown_row(separator)
    if (
        not is_table_separator(separator)
        or len(separator_cells) != len(headers)
        or len(set(headers)) != len(headers)
    ):
        tables.setdefault(section, []).append({
            "__parse_error__": "invalid Markdown table separator",
        })
        return index + 2
    index += 2
    rows: list[dict[str, str]] = []
    while index < len(lines) and lines[index].lstrip().startswith("|"):
        cells = parse_markdown_row(lines[index])
        if len(cells) == len(headers):
            rows.append(dict(zip(headers, cells)))
        else:
            rows.append({
                "__parse_error__": f"expected {len(headers)} cells, found {len(cells)}",
            })
        index += 1
    tables.setdefault(section, []).extend(rows)
    return index


def update_fence_marker(line: str, active: str) -> tuple[bool, str]:
    match = re.match(r"^\s*(`{3,}|~{3,})", line)
    if not match:
        return False, active
    marker = match.group(1)
    if not active:
        return True, marker
    closes = (
        marker[0] == active[0]
        and len(marker) >= len(active)
        and bool(re.fullmatch(rf"\s*{re.escape(marker)}\s*", line))
    )
    return True, "" if closes else active


def parse_sections(
    lines: list[str],
) -> tuple[set[str], dict[str, list[dict[str, str]]], dict[str, list[str]]]:
    sections: set[str] = set()
    tables: dict[str, list[dict[str, str]]] = {}
    bodies: dict[str, list[str]] = {}
    current = ""
    fence_marker = ""
    in_comment = False
    index = 0
    while index < len(lines):
        line = lines[index].rstrip()
        if in_comment:
            if "-->" in line:
                in_comment = False
            index += 1
            continue
        if "<!--" in line:
            if "-->" not in line.split("<!--", 1)[1]:
                in_comment = True
            index += 1
            continue
        is_fence, fence_marker = update_fence_marker(line, fence_marker)
        if is_fence:
            index += 1
            continue
        if fence_marker:
            if current in REQUIRED_PROSE_SECTIONS:
                bodies.setdefault(current, []).append(line)
            index += 1
            continue
        if line.startswith("## "):
            current = line[3:].strip().lower()
            sections.add(current)
            bodies.setdefault(current, [])
            index += 1
            continue
        if current:
            bodies.setdefault(current, []).append(line)
        next_index = parse_table(lines, index, current, tables) if current else None
        if next_index is not None:
            index = next_index
            continue
        index += 1
    return sections, tables, bodies


def require_columns(
    section: str,
    rows: list[dict[str, str]],
    columns: set[str],
    findings: list[Finding],
) -> None:
    if not rows:
        findings.append(Finding("TABLE_EMPTY", f"{section}: table has no data rows"))
        return
    for row_number, row in enumerate(rows, start=1):
        missing = columns - set(row)
        if missing:
            findings.append(Finding(
                "TABLE_COLUMNS",
                f"{section} row {row_number}: missing columns {sorted(missing)}",
            ))


def require_populated_rows(
    section: str,
    rows: list[dict[str, str]],
    columns: set[str],
    findings: list[Finding],
) -> None:
    for row_number, row in enumerate(rows, start=1):
        for column in columns:
            if column not in row or is_missing(row[column]):
                findings.append(Finding(
                    "VALUE_MISSING",
                    f"{section} row {row_number}: {column} is missing",
                ))


def require_resolved_rows(
    section: str,
    rows: list[dict[str, str]],
    columns: set[str],
    findings: list[Finding],
    *,
    allow_na_reason: bool = False,
) -> None:
    for row_number, row in enumerate(rows, start=1):
        for column in columns:
            if is_missing(row.get(column, "")) or is_unresolved(
                row.get(column, ""), allow_na_reason=allow_na_reason,
            ):
                findings.append(Finding(
                    "VALUE_UNRESOLVED",
                    f"{section} row {row_number}: {column} is unresolved",
                ))


def validate_unique_values(
    section: str,
    rows: list[dict[str, str]],
    column: str,
    findings: list[Finding],
) -> set[str]:
    values = [clean_cell(row.get(column, "")) for row in rows]
    counts = Counter(value for value in values if value)
    for value, count in sorted(counts.items()):
        if count > 1:
            findings.append(Finding(
                "VALUE_DUPLICATE",
                f"{section}: {column} {value} appears {count} times",
            ))
    return set(counts)


def parse_bullet_fields(lines: list[str]) -> tuple[dict[str, str], set[str]]:
    fields: dict[str, str] = {}
    duplicates: set[str] = set()
    for line in lines:
        match = re.match(r"^\s*-\s*([^:]+):\s*(.+?)\s*$", line)
        if match:
            key = clean_cell(match.group(1)).lower()
            if key in fields:
                duplicates.add(key)
            fields[key] = clean_cell(match.group(2))
    return fields, duplicates


def validate_required_prose(
    bodies: dict[str, list[str]],
    findings: list[Finding],
) -> None:
    for section in sorted(REQUIRED_PROSE_SECTIONS):
        values = [
            clean_cell(re.sub(r"^\s*(?:[-*+]|\d+[.)])\s*", "", line))
            for line in bodies.get(section, [])
            if clean_cell(line) and not line.lstrip().startswith("#")
        ]
        normalized_values = [
            re.sub(r"^[\s>│├└─]+", "", value)
            for value in values
        ]
        if not normalized_values or any(
            has_unresolved_marker(value) for value in normalized_values
        ):
            findings.append(Finding(
                "SECTION_CONTENT_UNRESOLVED",
                f"{section}: requires resolved content",
            ))


def substantive_rows(
    rows: list[dict[str, str]],
    identity_columns: tuple[str, ...],
    neutral_columns: dict[str, set[str]],
) -> list[dict[str, str]]:
    null_markers = {"", "N/A", "NONE"}
    return [
        row for row in rows
        if any(
            clean_cell(row.get(column, "")).upper() not in null_markers
            for column in identity_columns
        )
        or any(
            clean_cell(row.get(column, "")).upper() not in allowed
            for column, allowed in neutral_columns.items()
        )
    ]


def extract_contract_ids(value: str) -> set[str]:
    return set(re.findall(r"[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+", value.upper()))


def validate_contract_references(
    section: str,
    rows: list[dict[str, str]],
    column: str,
    element_ids: set[str],
    findings: list[Finding],
) -> set[str]:
    assigned: set[str] = set()
    for row_number, row in enumerate(rows, start=1):
        references = extract_contract_ids(row.get(column, ""))
        if not references:
            findings.append(Finding(
                "CONTRACT_REFERENCE_MISSING",
                f"{section} row {row_number}: {column} has no contract ID",
            ))
            continue
        assigned.update(references)
        unknown = references - element_ids
        if unknown:
            findings.append(Finding(
                "CONTRACT_REFERENCE_UNKNOWN",
                f"{section} row {row_number}: unknown IDs {sorted(unknown)}",
            ))
    return assigned


def coverage_is_complete(value: str) -> bool:
    normalized = clean_cell(value).replace(" ", "").lstrip("：:")
    percentage = re.fullmatch(r"(\d+(?:\.\d+)?)%", normalized)
    if percentage:
        return float(percentage.group(1)) == 100.0
    ratio = re.fullmatch(r"(\d+)/(\d+)", normalized)
    return bool(
        ratio
        and int(ratio.group(1)) == int(ratio.group(2))
        and int(ratio.group(2)) > 0
    )


def validate_element_row(
    row: dict[str, str],
    row_number: int,
    stage: str,
    findings: list[Finding],
) -> tuple[str, str, str, str]:
    element_id = clean_cell(row.get("id", ""))
    dimension = clean_cell(row.get("dimension", "")).upper()
    decision = clean_cell(row.get("decision", "")).upper()
    status = clean_cell(row.get("status", "")).upper()
    checks = (
        (dimension and dimension not in VALID_DIMENSIONS, "DIMENSION_INVALID", dimension),
        (decision and decision not in VALID_DECISIONS, "DECISION_INVALID", decision),
        (status and status not in VALID_ELEMENT_STATUSES, "STATUS_INVALID", status),
    )
    for failed, code, value in checks:
        if failed:
            findings.append(Finding(code, f"design elements row {row_number}: {value}"))
    label = element_id or f"row {row_number}"
    if stage == "contract" and status == "DRAFT":
        findings.append(Finding("CONTRACT_INCOMPLETE", f"{label} has status DRAFT"))
    if stage in {"implementation", *VISUAL_ACCEPTANCE_STAGES} and status in {"DRAFT", "BLOCKED", "FAILED"}:
        findings.append(Finding("IMPLEMENTATION_BLOCKED", f"{label} has status {status}"))
    if stage in VISUAL_ACCEPTANCE_STAGES and status not in {"PASS", "DEVIATION_ACCEPTED"}:
        findings.append(Finding("ACCEPTANCE_INCOMPLETE", f"{label} has status {status}"))
    if stage in VISUAL_ACCEPTANCE_STAGES and is_missing_evidence(row.get("evidence", "")):
        findings.append(Finding("ELEMENT_EVIDENCE", f"{label} evidence is pending"))
    return element_id, dimension, decision, status


def validate_elements(
    rows: list[dict[str, str]],
    stage: str,
    findings: list[Finding],
) -> tuple[set[str], set[str], set[str]]:
    required = DESIGN_COLUMNS
    require_columns("design elements", rows, required, findings)
    require_populated_rows("design elements", rows, required, findings)
    element_ids: set[str] = set()
    data_ids: set[str] = set()
    human_decision_required: set[str] = set()
    for row_number, row in enumerate(rows, start=1):
        element_id, dimension, decision, status = validate_element_row(
            row, row_number, stage, findings,
        )
        if element_id in element_ids:
            findings.append(Finding("ID_DUPLICATE", f"design elements: duplicate {element_id}"))
        if element_id:
            element_ids.add(element_id)
        if decision != "OUT_OF_SCOPE" and (
            dimension == "DATA" or element_id.upper().startswith("FILTER-")
        ):
            data_ids.add(element_id)
        if status == "DEVIATION_ACCEPTED" or decision == "OUT_OF_SCOPE":
            human_decision_required.add(element_id)
    return element_ids, data_ids, human_decision_required


def validate_viewports(
    rows: list[dict[str, str]],
    stage: str,
    required_viewports: set[str],
    findings: list[Finding],
) -> set[str]:
    required = {
        "contract ids", "viewport", "structure", "content", "interaction", "overflow",
        "evidence", "verdict",
    }
    require_columns("viewport matrix", rows, required, findings)
    require_populated_rows("viewport matrix", rows, required - {"evidence"}, findings)
    found = {clean_cell(row.get("viewport", "")).lower().replace("×", "x") for row in rows}
    viewport_counts = Counter(
        clean_cell(row.get("viewport", "")).lower().replace("×", "x")
        for row in rows if clean_cell(row.get("viewport", ""))
    )
    for viewport, count in sorted(viewport_counts.items()):
        if count > 1:
            findings.append(Finding(
                "VALUE_DUPLICATE",
                f"viewport matrix: viewport {viewport} appears {count} times",
            ))
    for viewport in sorted(required_viewports | found):
        if viewport and not re.fullmatch(r"\d{3,5}x\d{3,5}", viewport):
            findings.append(Finding(
                "VIEWPORT_INVALID",
                f"viewport must use WIDTHxHEIGHT: {viewport}",
            ))
    missing = required_viewports - found
    if missing:
        findings.append(Finding("VIEWPORT_MISSING", f"missing viewports {sorted(missing)}"))
    for row in rows:
        viewport = clean_cell(row.get("viewport", ""))
        verdict = clean_cell(row.get("verdict", "")).upper()
        if verdict and verdict not in VALID_ELEMENT_STATUSES:
            findings.append(Finding(
                "VIEWPORT_VERDICT_INVALID", f"{viewport}: verdict is {verdict}",
            ))
    if stage in VISUAL_ACCEPTANCE_STAGES:
        require_resolved_rows(
            "viewport matrix", rows, required, findings,
        )
        for row in rows:
            viewport = clean_cell(row.get("viewport", ""))
            evidence = clean_cell(row.get("evidence", ""))
            verdict = clean_cell(row.get("verdict", "")).upper()
            if is_missing_evidence(evidence):
                findings.append(Finding("VIEWPORT_EVIDENCE", f"{viewport}: evidence is pending"))
            if verdict not in {"PASS", "DEVIATION_ACCEPTED"}:
                findings.append(Finding("VIEWPORT_VERDICT", f"{viewport}: verdict is {verdict}"))
    return found


@dataclass
class ContractDocument:
    frontmatter: dict[str, str]
    duplicate_frontmatter: set[str]
    frontmatter_closed: bool
    sections: set[str]
    tables: dict[str, list[dict[str, str]]]
    bodies: dict[str, list[str]]
    required_viewports: set[str]


def section_declares_na(document: ContractDocument, section: str) -> bool:
    for line in document.bodies.get(section, []):
        value = clean_cell(line)
        match = re.match(r"^N/A\s*[:：\-–—]\s*(\S.*)$", value, re.IGNORECASE)
        if match and not has_unresolved_marker(match.group(1)):
            return True
    return False


def parse_contract_document(path: Path) -> ContractDocument:
    lines = path.read_text(encoding="utf-8").splitlines()
    frontmatter, duplicates, closed, body_start = parse_frontmatter(lines)
    sections, tables, bodies = parse_sections(lines[body_start:])
    return ContractDocument(
        frontmatter, duplicates, closed, sections, tables, bodies,
        parse_required_viewports(frontmatter),
    )


def validate_bidirectional_ids(
    required_ids: set[str],
    actual_ids: set[str],
    element_ids: set[str],
    missing_code: str,
    orphan_code: str,
    label: str,
    findings: list[Finding],
) -> None:
    for missing_id in sorted(required_ids - actual_ids):
        findings.append(Finding(
            missing_code, f"{missing_id} has no matching {label} row",
        ))
    for orphan_id in sorted(actual_ids - element_ids):
        findings.append(Finding(
            orphan_code, f"{label}: {orphan_id} has no design element",
        ))


def validate_metadata(
    document: ContractDocument,
    stage: str,
    findings: list[Finding],
) -> None:
    if not document.frontmatter_closed:
        findings.append(Finding(
            "FRONTMATTER_INVALID", "frontmatter must start and end with ---",
        ))
    for key in sorted(document.duplicate_frontmatter):
        findings.append(Finding(
            "FRONTMATTER_DUPLICATE", f"frontmatter key {key} appears more than once",
        ))
    if "required_viewports" in document.frontmatter and not document.required_viewports:
        findings.append(Finding(
            "FRONTMATTER_INVALID", "required_viewports must contain at least one viewport",
        ))
    required_metadata = {
        "contract_status", "task_type", "target_route", "target_module", "design_ref", "git_ref",
        "shell_mode", "content_mode", "token_scope",
    }
    profile_contract = uses_profile_contract(document.frontmatter)
    if profile_contract:
        required_metadata |= PROFILE_FIELDS
    for key in sorted(required_metadata):
        value = document.frontmatter.get(key, "")
        if is_missing(value):
            findings.append(Finding("FRONTMATTER_MISSING", f"{key} is missing"))
        elif (
            stage in {"implementation", *VISUAL_ACCEPTANCE_STAGES}
            and is_unresolved(value)
            and not (key == "crud_archetype" and clean_cell(value).upper() == "N/A")
        ):
            findings.append(Finding("FRONTMATTER_UNRESOLVED", f"{key} is unresolved"))
    contract_status = clean_cell(document.frontmatter.get("contract_status", "")).upper()
    if contract_status and contract_status not in VALID_CONTRACT_STATUSES:
        findings.append(Finding("CONTRACT_STATUS_INVALID", contract_status))
    stage_statuses = {
        "contract": VALID_CONTRACT_STATUSES - {"DRAFT"},
        "implementation": {"IMPLEMENTATION_READY", "IMPLEMENTED", "ACCEPTANCE_READY", "ACCEPTED"},
        "acceptance-ready": {"ACCEPTANCE_READY"},
        "accepted": {"ACCEPTED"},
    }
    if contract_status and contract_status not in stage_statuses[stage]:
        findings.append(Finding(
            "CONTRACT_STAGE_MISMATCH", f"{contract_status} cannot satisfy {stage}",
        ))
    choices = {
        "shell_mode": VALID_SHELL_MODES,
        "content_mode": VALID_CONTENT_MODES,
        "token_scope": VALID_TOKEN_SCOPES,
    }
    if profile_contract:
        choices |= metadata_choices()
    for field, allowed in choices.items():
        value = clean_cell(document.frontmatter.get(field, "")).upper()
        if value and not is_missing(value) and value not in allowed:
            findings.append(Finding(
                "FRONTMATTER_INVALID", f"{field} has invalid value {value}",
            ))
    if profile_contract:
        combination_error = metadata_combination_error(document.frontmatter)
        if combination_error:
            findings.append(Finding(
                "PROFILE_COMBINATION_INVALID",
                combination_error,
            ))
    expected_sections = required_sections(REQUIRED_SECTIONS) if profile_contract else REQUIRED_SECTIONS
    missing_sections = expected_sections - document.sections
    if missing_sections:
        findings.append(Finding("SECTION_MISSING", f"missing sections {sorted(missing_sections)}"))
    validate_required_prose(document.bodies, findings)


def validate_input_manifest(
    rows: list[dict[str, str]], findings: list[Finding],
) -> None:
    validate_unique_values("input manifest", rows, "input id", findings)
    readable_target = False
    for row_number, row in enumerate(rows, start=1):
        role = clean_cell(row.get("role", "")).upper()
        scope = clean_cell(row.get("reference scope", "")).upper()
        dimensions = clean_cell(row.get("dimensions", "")).lower().replace("×", "x")
        resolved = clean_cell(row.get("resolved path", ""))
        if role not in VALID_INPUT_ROLES:
            findings.append(Finding(
                "INPUT_ROLE_INVALID", f"input manifest row {row_number}: {role}",
            ))
        if scope not in VALID_REFERENCE_SCOPES:
            findings.append(Finding(
                "INPUT_SCOPE_INVALID", f"input manifest row {row_number}: {scope}",
            ))
        non_visual = re.fullmatch(
            r"n/a\s*[:：\-–—]\s*non-visual input", dimensions,
        )
        if dimensions and not non_visual and not re.fullmatch(r"\d{1,5}x\d{1,5}", dimensions):
            findings.append(Finding(
                "INPUT_DIMENSIONS_INVALID", f"input manifest row {row_number}: {dimensions}",
            ))
        if re.match(r"^[a-z]:[\\/]", resolved, re.IGNORECASE):
            findings.append(Finding(
                "INPUT_PATH_UNRESOLVED",
                f"input manifest row {row_number}: resolved path is still a Windows path",
            ))
        readable_target |= role == "TARGET" and not is_missing_evidence(row.get("evidence", ""))
    if not readable_target:
        findings.append(Finding("INPUT_TARGET_MISSING", "input manifest has no readable TARGET"))


def validate_discrepancy_ledger(
    rows: list[dict[str, str]], element_ids: set[str], stage: str,
    findings: list[Finding],
) -> set[str]:
    active = substantive_rows(
        rows, ("discrepancy id", "contract ids"), DISCREPANCY_PLACEHOLDER,
    )
    validate_unique_values("discrepancy ledger", active, "discrepancy id", findings)
    validate_contract_references(
        "discrepancy ledger", active, "contract ids", element_ids, findings,
    )
    deviations: set[str] = set()
    for row_number, row in enumerate(active, start=1):
        category = clean_cell(row.get("category", "")).upper()
        status = clean_cell(row.get("status", "")).upper()
        if category not in VALID_DISCREPANCY_CATEGORIES:
            findings.append(Finding(
                "DISCREPANCY_CATEGORY_INVALID",
                f"discrepancy ledger row {row_number}: {category}",
            ))
        if status not in {"OPEN", "RESOLVED", "DEVIATION_ACCEPTED"}:
            findings.append(Finding(
                "DISCREPANCY_STATUS_INVALID",
                f"discrepancy ledger row {row_number}: {status}",
            ))
        if status != "OPEN" and is_missing_evidence(row.get("resolution evidence", "")):
            findings.append(Finding(
                "DISCREPANCY_EVIDENCE_MISSING",
                f"discrepancy ledger row {row_number}: resolution evidence is missing",
            ))
        if stage in VISUAL_ACCEPTANCE_STAGES and status == "OPEN":
            findings.append(Finding(
                "DISCREPANCY_OPEN", f"discrepancy ledger row {row_number} remains OPEN",
            ))
        if status == "DEVIATION_ACCEPTED":
            deviations.update(extract_contract_ids(row.get("contract ids", "")))
    return deviations


def validate_optional_profile_table(
    document: ContractDocument,
    section: str,
    columns: set[str],
    required: bool,
    findings: list[Finding],
) -> list[dict[str, str]]:
    rows = document.tables.get(section, [])
    if rows:
        require_columns(section, rows, columns, findings)
        require_populated_rows(section, rows, columns, findings)
    elif required or not section_declares_na(document, section):
        findings.append(Finding(
            "TABLE_EMPTY", f"{section}: table has no data rows or explicit N/A reason",
        ))
    return rows


def validate_inventory_tables(
    document: ContractDocument,
    stage: str,
    findings: list[Finding],
) -> tuple[list[dict[str, str]], set[str], set[str], set[str], dict[str, set[str]]]:
    tables = document.tables
    profile_contract = uses_profile_contract(document.frontmatter)
    element_rows = tables.get("design elements", [])
    element_ids, required_data_ids, human_required = validate_elements(
        element_rows, stage, findings,
    )
    dimension_ids = {dimension: set() for dimension in VALID_DIMENSIONS}
    for row in element_rows:
        dimension = clean_cell(row.get("dimension", "")).upper()
        element_id = clean_cell(row.get("id", ""))
        decision = clean_cell(row.get("decision", "")).upper()
        if dimension in dimension_ids and element_id and decision != "OUT_OF_SCOPE":
            dimension_ids[dimension].add(element_id)
    data_rows = tables.get("data contracts", [])
    require_columns("data contracts", data_rows, DATA_COLUMNS, findings)
    require_populated_rows("data contracts", data_rows, DATA_COLUMNS, findings)
    actual_data_ids = validate_unique_values("data contracts", data_rows, "id", findings)
    validate_bidirectional_ids(
        required_data_ids, actual_data_ids, element_ids,
        "DATA_CONTRACT_MISSING", "DATA_ELEMENT_MISSING", "data contracts", findings,
    )
    if not profile_contract:
        interaction_rows = tables.get("interaction contracts", [])
        interaction_ids = validate_unique_values(
            "interaction contracts", interaction_rows, "id", findings,
        )
        validate_bidirectional_ids(
            dimension_ids["INTERACTION"], interaction_ids, element_ids,
            "INTERACTION_CONTRACT_MISSING", "INTERACTION_ELEMENT_MISSING",
            "interaction contracts", findings,
        )
    state_rows = tables.get("state matrix", [])
    state_columns = PROFILE_STATE_COLUMNS if profile_contract else STATE_COLUMNS
    require_columns("state matrix", state_rows, state_columns, findings)
    require_populated_rows("state matrix", state_rows, state_columns, findings)
    requirements = PROFILE_TABLE_REQUIREMENTS if profile_contract else TABLE_REQUIREMENTS
    for section, columns in requirements.items():
        if profile_contract and section in {"action legitimacy", "content ownership"}:
            continue
        rows = tables.get(section, [])
        require_columns(section, rows, columns, findings)
        populated = columns - {"resolution evidence"} if section == "discrepancy ledger" else columns
        require_populated_rows(section, rows, populated, findings)
    if profile_contract:
        profile_rows: dict[str, list[dict[str, str]]] = {}
        for spec in table_specs(
            document.frontmatter, element_ids, dimension_ids["INTERACTION"],
        ):
            rows = validate_optional_profile_table(
                document, spec.section, spec.columns, spec.required, findings,
            )
            profile_rows[spec.section] = rows
            if spec.section != "action legitimacy":
                validate_contract_references(
                    spec.section, rows, "contract ids", element_ids, findings,
                )
        action_ids = validate_unique_values(
            "action legitimacy", profile_rows["action legitimacy"], "id", findings,
        )
        validate_bidirectional_ids(
            dimension_ids["INTERACTION"], action_ids, element_ids,
            "ACTION_CONTRACT_MISSING", "ACTION_ELEMENT_MISSING",
            "action legitimacy", findings,
        )
    validate_input_manifest(tables.get("input manifest", []), findings)
    return element_rows, element_ids, required_data_ids, human_required, dimension_ids


def validate_no_active_blockers(
    rows: list[dict[str, str]],
    findings: list[Finding],
) -> None:
    active = substantive_rows(
        rows, ("blocker id", "contract ids"), BLOCKER_PLACEHOLDER,
    )
    for row_number, row in enumerate(active, start=1):
        blocker_id = clean_cell(row.get("blocker id", "")).upper()
        if blocker_id:
            findings.append(Finding(
                "BLOCKER_UNRESOLVED",
                f"blockers and recovery row {row_number}: {blocker_id}",
            ))


def validate_stage_readiness(
    document: ContractDocument,
    element_rows: list[dict[str, str]],
    stage: str,
    findings: list[Finding],
) -> None:
    tables = document.tables
    if stage == "contract":
        require_resolved_rows(
            "design elements", element_rows,
            DESIGN_COLUMNS - {"evidence", "status"}, findings,
        )
    if stage in {"implementation", *VISUAL_ACCEPTANCE_STAGES}:
        resolved_tables = {
            "data contracts": DATA_COLUMNS,
            "display identity": TABLE_REQUIREMENTS["display identity"],
            "visual contract": TABLE_REQUIREMENTS["visual contract"],
            "implementation slices": SLICE_COLUMNS,
            "viewport matrix": {
                "contract ids", "viewport", "structure", "content", "interaction", "overflow",
            },
        }
        if uses_profile_contract(document.frontmatter):
            for section, columns in {
                "query transactions": QUERY_COLUMNS,
                "action legitimacy": ACTION_COLUMNS,
                "content ownership": CONTENT_COLUMNS,
                "fixture contract": FIXTURE_COLUMNS,
            }.items():
                if tables.get(section, []):
                    resolved_tables[section] = columns
        else:
            resolved_tables["interaction contracts"] = TABLE_REQUIREMENTS[
                "interaction contracts"
            ]
        for section, columns in resolved_tables.items():
            require_resolved_rows(section, tables.get(section, []), columns, findings)
        require_resolved_rows(
            "input manifest", tables.get("input manifest", []),
            INPUT_COLUMNS - {"dimensions"}, findings,
        )
        require_resolved_rows(
            "discrepancy ledger", substantive_rows(
                tables.get("discrepancy ledger", []),
                ("discrepancy id", "contract ids"), DISCREPANCY_PLACEHOLDER,
            ),
            DISCREPANCY_COLUMNS - {"resolution evidence"}, findings,
        )
        require_resolved_rows("design elements", element_rows, DESIGN_COLUMNS, findings)
        require_resolved_rows(
            "state matrix", tables.get("state matrix", []), {"contract ids", "region"}, findings,
        )
        state_columns = (
            PROFILE_STATE_COLUMNS if uses_profile_contract(document.frontmatter) else STATE_COLUMNS
        )
        require_resolved_rows(
            "state matrix", tables.get("state matrix", []), state_columns - {"contract ids", "region"},
            findings, allow_na_reason=True,
        )
        validate_no_active_blockers(tables.get("blockers and recovery", []), findings)
    if stage == "accepted":
        for row_number, row in enumerate(tables.get("human decisions", []), start=1):
            for column in ("decision", "reviewer", "evidence ref"):
                value = clean_cell(row.get(column, ""))
                if is_missing(value) or is_unresolved(value) or (
                    column == "evidence ref" and is_missing_evidence(value)
                ):
                    findings.append(Finding(
                        "HUMAN_DECISION_INCOMPLETE",
                        f"human decisions row {row_number}: {column} is pending",
                    ))


def validate_verification_evidence(
    rows: list[dict[str, str]],
    required_layers: set[str],
    strict_all: bool,
    findings: list[Finding],
) -> None:
    for row_number, row in enumerate(rows, start=1):
        layer = clean_cell(row.get("layer", "")).upper()
        if not strict_all and layer not in required_layers:
            continue
        if strict_all and clean_cell(row.get("result", "")).upper() != "PASS":
            findings.append(Finding(
                "VERIFICATION_INCOMPLETE",
                f"verification status row {row_number}: result is "
                f"{clean_cell(row.get('result', '')).upper()}",
            ))
        for column in ("command or evidence", "artifact"):
            if is_missing_evidence(row.get(column, "")):
                findings.append(Finding(
                    "VERIFICATION_EVIDENCE_MISSING",
                    f"verification status row {row_number}: {column} is missing",
                ))


def validate_verification_status(
    tables: dict[str, list[dict[str, str]]],
    stage: str,
    findings: list[Finding],
) -> None:
    rows = tables.get("verification status", [])
    validate_unique_values("verification status", rows, "check id", findings)
    layers: dict[str, list[str]] = {}
    for row_number, row in enumerate(rows, start=1):
        layer = clean_cell(row.get("layer", "")).upper()
        result = clean_cell(row.get("result", "")).upper()
        layers.setdefault(layer, []).append(result)
        if result and result not in VALID_VERIFICATION_RESULTS:
            findings.append(Finding(
                "VERIFICATION_RESULT_INVALID",
                f"verification status row {row_number}: result is {result}",
            ))
    for layer in sorted(REQUIRED_EVIDENCE_LAYERS - set(layers)):
        findings.append(Finding(
            "VERIFICATION_LAYER_MISSING", f"verification status: {layer} is missing",
        ))
    required = {
        "contract": {"CONTRACT"},
        "implementation": {"CONTRACT", "FOCUSED", "AFFECTED"},
        "acceptance-ready": REQUIRED_EVIDENCE_LAYERS - {"MANUAL"},
        "accepted": REQUIRED_EVIDENCE_LAYERS,
    }[stage]
    allowed = {"PASS"} if stage in VISUAL_ACCEPTANCE_STAGES else {"PASS", "DEVIATION_ACCEPTED"}
    for layer in sorted(required):
        results = layers.get(layer, [])
        if not results or any(result not in allowed for result in results):
            findings.append(Finding(
                "VERIFICATION_INCOMPLETE", f"verification status: {layer} results are "
                f"{results or ['missing']}",
            ))
    validate_verification_evidence(
        rows, required, stage == "accepted", findings,
    )


def validate_coverage(
    bodies: dict[str, list[str]],
    stage: str,
    findings: list[Finding],
    *,
    profile_contract: bool = False,
) -> None:
    fields, duplicates = parse_bullet_fields(bodies.get("coverage", []))
    for field in sorted(duplicates):
        findings.append(Finding(
            "COVERAGE_DUPLICATE", f"coverage: {field} appears more than once",
        ))
    required = {
        "inventory coverage", "decision coverage", "ownership coverage",
        "assertion coverage", "viewport coverage",
    }
    if profile_contract:
        required |= PROFILE_COVERAGE_FIELDS
    for field in sorted(required):
        value = fields.get(field, "")
        if is_missing(value):
            findings.append(Finding("COVERAGE_MISSING", f"coverage: {field} is missing"))
        elif field != "viewport coverage" and not coverage_is_complete(value):
            findings.append(Finding(
                "COVERAGE_INCOMPLETE", f"coverage: {field} is not 100%",
            ))
    filter_coverage = fields.get("active-filter consumption", "")
    if is_missing(filter_coverage):
        findings.append(Finding(
            "COVERAGE_MISSING", "coverage: active-filter consumption is missing",
        ))
    elif stage in {"implementation", *VISUAL_ACCEPTANCE_STAGES} and not coverage_is_complete(filter_coverage):
        findings.append(Finding(
            "COVERAGE_INCOMPLETE", "coverage: active-filter consumption is not 100%",
        ))
    if stage in VISUAL_ACCEPTANCE_STAGES and not coverage_is_complete(fields.get("viewport coverage", "")):
        findings.append(Finding(
            "COVERAGE_INCOMPLETE", "coverage: viewport coverage is not 100%",
        ))


def validate_human_decisions(
    tables: dict[str, list[dict[str, str]]],
    element_ids: set[str],
    human_required: set[str],
    findings: list[Finding],
) -> None:
    human_rows = substantive_rows(
        tables.get("human decisions", []),
        ("decision id", "contract ids"), HUMAN_PLACEHOLDER,
    )
    for row_number, row in enumerate(human_rows, start=1):
        if clean_cell(row.get("decision id", "")).upper() in {"", "N/A", "NONE"}:
            findings.append(Finding(
                "HUMAN_DECISION_ID_INVALID",
                f"human decisions row {row_number}: decision id is missing",
            ))
    validate_unique_values("human decisions", human_rows, "decision id", findings)
    validate_contract_references(
        "human decisions", human_rows, "contract ids", element_ids, findings,
    )
    decision_ids: set[str] = set()
    approved_ids: set[str] = set()
    row_counts: Counter[str] = Counter()
    for row in human_rows:
        row_ids = extract_contract_ids(row.get("contract ids", ""))
        decision_ids.update(row_ids)
        row_counts.update(row_ids)
        approval = re.match(
            r"^APPROVED:\s*(\S.*)$", clean_cell(row.get("decision", "")), re.IGNORECASE,
        )
        if approval and not has_unresolved_marker(approval.group(1)):
            approved_ids.update(row_ids)
    for element_id, count in sorted(row_counts.items()):
        if element_id in human_required and count > 1:
            findings.append(Finding(
                "HUMAN_DECISION_CONFLICT",
                f"{element_id} appears in {count} human decision rows",
            ))
    for element_id in sorted(human_required - decision_ids):
        findings.append(Finding(
            "DEVIATION_DECISION_MISSING", f"{element_id} has no matching human decision",
        ))
    for element_id in sorted(human_required - approved_ids):
        findings.append(Finding(
            "HUMAN_APPROVAL_MISSING",
            f"{element_id} requires a human decision beginning with APPROVED:",
        ))


def validate_dimension_references(
    tables: dict[str, list[dict[str, str]]],
    element_ids: set[str],
    dimension_ids: dict[str, set[str]],
    findings: list[Finding],
) -> None:
    assignments = {
        "STATE": validate_contract_references(
            "state matrix", tables.get("state matrix", []), "contract ids", element_ids, findings,
        ),
        "VISUAL": validate_contract_references(
            "visual contract", tables.get("visual contract", []),
            "contract ids", element_ids, findings,
        ),
        "RESPONSIVE": validate_contract_references(
            "viewport matrix", tables.get("viewport matrix", []),
            "contract ids", element_ids, findings,
        ),
    }
    validate_contract_references(
        "display identity", tables.get("display identity", []),
        "contract ids", element_ids, findings,
    )
    blocker_rows = substantive_rows(
        tables.get("blockers and recovery", []),
        ("blocker id", "contract ids"), BLOCKER_PLACEHOLDER,
    )
    validate_unique_values(
        "blockers and recovery", blocker_rows, "blocker id", findings,
    )
    for row_number, row in enumerate(blocker_rows, start=1):
        if clean_cell(row.get("blocker id", "")).upper() in {"", "N/A", "NONE"}:
            findings.append(Finding(
                "BLOCKER_ID_INVALID",
                f"blockers and recovery row {row_number}: blocker id is missing",
            ))
    validate_contract_references(
        "blockers and recovery", blocker_rows, "contract ids", element_ids, findings,
    )
    for dimension, assigned_ids in assignments.items():
        for element_id in sorted(dimension_ids[dimension] - assigned_ids):
            findings.append(Finding(
                "DIMENSION_CONTRACT_MISSING",
                f"{element_id} has no {dimension.lower()} contract row",
            ))


def validate_decisions_and_references(
    document: ContractDocument,
    element_ids: set[str],
    dimension_ids: dict[str, set[str]],
    human_required: set[str],
    stage: str,
    findings: list[Finding],
) -> set[str]:
    viewport_rows = document.tables.get("viewport matrix", [])
    for row in viewport_rows:
        if clean_cell(row.get("verdict", "")).upper() == "DEVIATION_ACCEPTED":
            human_required.update(extract_contract_ids(row.get("contract ids", "")))
    human_required.update(validate_discrepancy_ledger(
        document.tables.get("discrepancy ledger", []), element_ids, stage, findings,
    ))
    validate_human_decisions(document.tables, element_ids, human_required, findings)
    found_viewports = validate_viewports(
        viewport_rows, stage, document.required_viewports, findings,
    )
    validate_dimension_references(
        document.tables, element_ids, dimension_ids, findings,
    )
    return found_viewports


def validate_slice_row(
    row: dict[str, str],
    row_number: int,
    element_ids: set[str],
    out_of_scope_ids: set[str],
    stage: str,
    findings: list[Finding],
) -> set[str]:
    references = extract_contract_ids(row.get("contract ids", ""))
    unknown = references - element_ids
    if unknown:
        findings.append(Finding(
            "SLICE_ID_UNKNOWN",
            f"implementation slices row {row_number}: unknown IDs {sorted(unknown)}",
        ))
    excluded = references & out_of_scope_ids
    if excluded:
        findings.append(Finding(
            "SLICE_ID_OUT_OF_SCOPE",
            f"implementation slices row {row_number}: OUT_OF_SCOPE IDs {sorted(excluded)}",
        ))
    status = clean_cell(row.get("status", "")).upper()
    if status and status not in VALID_ELEMENT_STATUSES:
        findings.append(Finding(
            "SLICE_STATUS_INVALID", f"implementation slices row {row_number}: {status}",
        ))
    if stage == "contract" and status == "DRAFT":
        findings.append(Finding(
            "SLICE_INCOMPLETE", f"implementation slices row {row_number} has status DRAFT",
        ))
    if stage in {"implementation", *VISUAL_ACCEPTANCE_STAGES} and status in {"DRAFT", "BLOCKED", "FAILED"}:
        findings.append(Finding(
            "SLICE_BLOCKED", f"implementation slices row {row_number} has status {status}",
        ))
    if stage in VISUAL_ACCEPTANCE_STAGES and status != "PASS":
        findings.append(Finding(
            "SLICE_INCOMPLETE",
            f"implementation slices row {row_number}: acceptance requires PASS",
        ))
    return references


def validate_implementation_slices(
    rows: list[dict[str, str]],
    element_rows: list[dict[str, str]],
    element_ids: set[str],
    stage: str,
    findings: list[Finding],
) -> None:
    require_columns("implementation slices", rows, SLICE_COLUMNS, findings)
    require_populated_rows("implementation slices", rows, SLICE_COLUMNS, findings)
    validate_unique_values("implementation slices", rows, "slice", findings)
    out_of_scope_ids = {
        clean_cell(row.get("id", ""))
        for row in element_rows
        if clean_cell(row.get("decision", "")).upper() == "OUT_OF_SCOPE"
    }
    assignment_counts: Counter[str] = Counter()
    for row_number, row in enumerate(rows, start=1):
        assignment_counts.update(validate_slice_row(
            row, row_number, element_ids, out_of_scope_ids, stage, findings,
        ))
    implemented_ids = element_ids - out_of_scope_ids
    for element_id in sorted(implemented_ids - set(assignment_counts)):
        findings.append(Finding("SLICE_ID_MISSING", f"{element_id} has no implementation slice"))
    for element_id, count in sorted(assignment_counts.items()):
        if element_id in element_ids and count > 1:
            findings.append(Finding(
                "SLICE_ID_DUPLICATE", f"{element_id} appears in {count} implementation slices",
            ))


def validate_contract(path: Path, stage: str) -> tuple[list[Finding], dict[str, object]]:
    stage = "accepted" if stage == "acceptance" else stage
    document = parse_contract_document(path)
    findings: list[Finding] = []
    validate_metadata(document, stage, findings)
    element_rows, element_ids, data_ids, human_required, dimension_ids = (
        validate_inventory_tables(document, stage, findings)
    )
    validate_stage_readiness(document, element_rows, stage, findings)
    validate_verification_status(document.tables, stage, findings)
    validate_coverage(
        document.bodies, stage, findings,
        profile_contract=uses_profile_contract(document.frontmatter),
    )
    found_viewports = validate_decisions_and_references(
        document, element_ids, dimension_ids, human_required, stage, findings,
    )
    validate_implementation_slices(
        document.tables.get("implementation slices", []),
        element_rows, element_ids, stage, findings,
    )
    metrics: dict[str, object] = {
        "page_family": document.frontmatter.get("page_family", "LEGACY"),
        "crud_archetype": document.frontmatter.get("crud_archetype", "LEGACY"),
        "contract_depth": document.frontmatter.get("contract_depth", "LEGACY"),
        "sections": len(document.sections),
        "design_elements": len(element_rows),
        "unique_design_ids": len(element_ids),
        "data_contracts": len(document.tables.get("data contracts", [])),
        "required_data_contracts": len(data_ids),
        "query_transactions": len(document.tables.get("query transactions", [])),
        "actions": len(document.tables.get("action legitimacy", [])),
        "viewports": sorted(found_viewports),
        "required_viewports": sorted(document.required_viewports),
        "structural_coverage_percent": 100 if element_rows and not findings else 0,
    }
    return findings, metrics


def main() -> int:
    args = parse_args()
    if not args.contract.is_file():
        payload = {
            "contract": str(args.contract),
            "stage": args.stage,
            "valid": False,
            "error": "ContractNotFound",
        }
        if args.json_output:
            print(json.dumps(payload, ensure_ascii=False, indent=2))
        else:
            print(f"contract not found: {args.contract}", file=sys.stderr)
        return 2
    try:
        findings, metrics = validate_contract(args.contract, args.stage)
    except (OSError, UnicodeError) as error:
        payload = {
            "contract": str(args.contract),
            "stage": args.stage,
            "valid": False,
            "error": f"{type(error).__name__}: {error}",
        }
        if args.json_output:
            print(json.dumps(payload, ensure_ascii=False, indent=2))
        else:
            print(f"contract could not be read: {error}", file=sys.stderr)
        return 2
    payload = {
        "contract": str(args.contract),
        "stage": args.stage,
        "valid": not findings,
        "findings": [finding.__dict__ for finding in findings],
        "metrics": metrics,
    }
    if args.json_output:
        print(json.dumps(payload, ensure_ascii=False, indent=2))
    else:
        verdict = "PASS" if not findings else "FAIL"
        print(f"[{verdict}] {args.contract} ({args.stage})")
        for finding in findings:
            print(f"- {finding.code}: {finding.message}")
        print(json.dumps(metrics, ensure_ascii=False, sort_keys=True))
    return 0 if not findings else 1


if __name__ == "__main__":
    raise SystemExit(main())
