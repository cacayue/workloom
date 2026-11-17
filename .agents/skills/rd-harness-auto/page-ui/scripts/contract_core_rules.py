"""Shared constants and unresolved-value rules for contract validation."""

from __future__ import annotations

import re


VALID_DIMENSIONS = {
    "SHELL", "STRUCTURE", "DATA", "INTERACTION",
    "STATE", "VISUAL", "RESPONSIVE", "EVIDENCE",
}
VALID_DECISIONS = {"DIRECT", "ADAPT", "INHERIT", "DATA_STATE", "OUT_OF_SCOPE"}
VALID_SHELL_MODES = {"ALIGN", "INHERIT", "OUT_OF_SCOPE"}
VALID_CONTENT_MODES = {"PRODUCTION_FACTS", "DESIGN_FIXTURE", "HYBRID"}
VALID_TOKEN_SCOPES = {"PAGE", "SHARED"}
VALID_INPUT_ROLES = {"TARGET", "CURRENT", "CANDIDATE", "SUPPORTING"}
VALID_REFERENCE_SCOPES = {"FULL_SHELL", "PAGE", "CROP", "SUPPORTING"}
VALID_DISCREPANCY_CATEGORIES = {
    "SHELL", "STRUCTURE", "CONTENT", "DATA", "INTERACTION", "STATE", "VISUAL",
    "TYPOGRAPHY", "COLOR", "ICON", "RESPONSIVE",
}
VALID_ELEMENT_STATUSES = {
    "DRAFT", "READY", "BLOCKED", "PASS", "FAILED", "DEVIATION_ACCEPTED",
}
VALID_CONTRACT_STATUSES = {
    "DRAFT", "CONTRACT_COMPLETE", "IMPLEMENTATION_READY", "IMPLEMENTED",
    "ACCEPTANCE_READY", "ACCEPTED",
}
VISUAL_ACCEPTANCE_STAGES = {"acceptance-ready", "accepted"}
DEFAULT_REQUIRED_VIEWPORTS = {"1440x900", "1280x800", "1024x768"}
REQUIRED_EVIDENCE_LAYERS = {
    "CONTRACT", "FOCUSED", "AFFECTED", "RUNTIME",
    "AUTH_FLOW", "VISUAL", "MANUAL",
}
VALID_VERIFICATION_RESULTS = {
    "PENDING", "RUNNING", "PASS", "FAILED", "BLOCKED", "DEVIATION_ACCEPTED",
}
REQUIRED_SECTIONS = {
    "authority and inputs", "input manifest", "scope", "region tree", "design elements",
    "data contracts", "interaction contracts", "display identity",
    "state matrix", "visual contract", "viewport matrix",
    "implementation slices", "verification status", "coverage",
    "discrepancy ledger", "blockers and recovery", "human decisions",
}
REQUIRED_PROSE_SECTIONS = {"authority and inputs", "scope", "region tree"}
DESIGN_COLUMNS = {
    "id", "region", "design anchor", "dimension", "decision", "owner",
    "acceptance assertion", "evidence", "status",
}
DATA_COLUMNS = {"id", "source", "scope key", "consumers", "empty rule", "acceptance"}
STATE_COLUMNS = {
    "contract ids", "region", "loading", "ready", "empty", "partial", "stale",
    "error", "permission", "overflow",
}
PROFILE_STATE_COLUMNS = STATE_COLUMNS | {"unknown"}
SLICE_COLUMNS = {"slice", "contract ids", "files", "verification", "status"}
INPUT_COLUMNS = {
    "input id", "role", "original path", "resolved path", "reference scope",
    "dimensions", "evidence",
}
DISCREPANCY_COLUMNS = {
    "discrepancy id", "contract ids", "category", "target evidence",
    "current evidence", "status", "resolution evidence",
}
TABLE_REQUIREMENTS = {
    "input manifest": INPUT_COLUMNS,
    "interaction contracts": {
        "id", "trigger", "preconditions", "result", "permission",
        "failure behavior", "acceptance",
    },
    "display identity": {
        "contract ids", "entity", "stable key", "primary label", "secondary label",
        "fallback", "duplicate handling",
    },
    "visual contract": {
        "contract ids", "role", "shared token or component", "design anchor", "acceptance",
    },
    "verification status": {
        "check id", "layer", "command or evidence", "result", "artifact",
    },
    "discrepancy ledger": DISCREPANCY_COLUMNS,
    "blockers and recovery": {
        "blocker id", "contract ids", "evidence", "owner",
        "recovery condition", "next command",
    },
    "human decisions": {
        "decision id", "contract ids", "decision", "reviewer", "evidence ref",
    },
}
HUMAN_PLACEHOLDER = {"decision": {"NO DEVIATIONS", "NONE", "N/A"}}
BLOCKER_PLACEHOLDER = {
    "evidence": {"NONE", "N/A"},
    "recovery condition": {"NONE", "N/A"},
    "next command": {"NONE", "N/A"},
}
DISCREPANCY_PLACEHOLDER = {
    "category": {"NONE", "N/A"},
    "target evidence": {"NONE", "N/A"},
    "current evidence": {"NONE", "N/A"},
    "status": {"RESOLVED", "N/A"},
    "resolution evidence": {"NONE", "N/A"},
}

UNRESOLVED_PREFIX = re.compile(
    r"^(?:NONE|N/A|TODO|TBD|UNKNOWN|PENDING|DRAFT|BLOCKED|FAILED)"
    r"(?:$|\s*[:：]\s*|\s+[-–—]\s+)",
)
UNRESOLVED_MARKER = re.compile(
    r"(?<![A-Z0-9_])(?:NONE|N/A|TODO|TBD|UNKNOWN|PENDING|DRAFT|BLOCKED|FAILED)"
    r"(?![A-Z0-9_])",
)


def normalize(value: str) -> str:
    return value.strip().strip("`").strip().upper()


def has_unresolved_prefix(value: str) -> bool:
    return bool(UNRESOLVED_PREFIX.match(normalize(value)))


def has_unresolved_marker(value: str) -> bool:
    return bool(UNRESOLVED_MARKER.search(normalize(value)))
