"""Pure rules for profile-aware frontend page contracts."""

from __future__ import annotations

from dataclasses import dataclass


VALID_PAGE_FAMILIES = {"GENERAL", "ANALYTICAL", "CRUD"}
VALID_CRUD_ARCHETYPES = {"LIST", "TREE", "N/A"}
VALID_CONTRACT_DEPTHS = {"FULL", "DELTA"}
VALID_TARGET_BASES = {
    "DESIGN_REFERENCE", "REPOSITORY_CONTRACT", "USER_REQUIREMENTS",
    "CURRENT_PRODUCT",
}
PROFILE_FIELDS = {
    "page_family", "crud_archetype", "contract_depth", "target_basis",
}
PROFILE_SECTION_NAMES = {
    "page profile", "query transactions", "action legitimacy",
    "content ownership", "fixture contract",
}
QUERY_COLUMNS = {
    "contract ids", "draft state", "commit trigger", "committed snapshot",
    "reset result", "refresh input", "url sync", "consumers", "acceptance",
}
ACTION_COLUMNS = {
    "id", "user goal", "trigger", "workflow owner or destination",
    "context propagation", "permission", "visibility", "success behavior",
    "failure behavior", "acceptance",
}
CONTENT_COLUMNS = {
    "contract ids", "fact or copy", "canonical region",
    "allowed secondary mention", "duplication rule", "acceptance",
}
FIXTURE_COLUMNS = {
    "contract ids", "activation", "environment", "provenance label",
    "deterministic source", "filter behavior", "real-data isolation",
    "leak check",
}
PROFILE_COVERAGE_FIELDS = {
    "query-transaction coverage", "action-legitimacy coverage",
    "content-ownership coverage",
}


@dataclass(frozen=True)
class ProfileTableSpec:
    section: str
    columns: set[str]
    required: bool


def uses_profile_contract(frontmatter: dict[str, str]) -> bool:
    return bool(PROFILE_FIELDS & set(frontmatter))


def required_sections(base: set[str]) -> set[str]:
    return (base - {"interaction contracts"}) | PROFILE_SECTION_NAMES


def metadata_choices() -> dict[str, set[str]]:
    return {
        "page_family": VALID_PAGE_FAMILIES,
        "crud_archetype": VALID_CRUD_ARCHETYPES,
        "contract_depth": VALID_CONTRACT_DEPTHS,
        "target_basis": VALID_TARGET_BASES,
    }


def metadata_combination_error(frontmatter: dict[str, str]) -> str | None:
    family = frontmatter.get("page_family", "").strip().upper()
    archetype = frontmatter.get("crud_archetype", "").strip().upper()
    if family == "CRUD" and archetype not in {"LIST", "TREE"}:
        return "page_family CRUD requires crud_archetype LIST or TREE"
    if family in {"GENERAL", "ANALYTICAL"} and archetype != "N/A":
        return f"page_family {family} requires crud_archetype N/A"
    return None


def table_specs(
    frontmatter: dict[str, str],
    element_ids: set[str],
    interaction_ids: set[str],
) -> tuple[ProfileTableSpec, ...]:
    query_required = any(
        element_id.upper().startswith(("FILTER-", "QUERY-"))
        for element_id in element_ids
    )
    fixture_required = frontmatter.get("content_mode", "").strip().upper() in {
        "DESIGN_FIXTURE", "HYBRID",
    }
    return (
        ProfileTableSpec("query transactions", QUERY_COLUMNS, query_required),
        ProfileTableSpec("action legitimacy", ACTION_COLUMNS, bool(interaction_ids)),
        ProfileTableSpec("content ownership", CONTENT_COLUMNS, True),
        ProfileTableSpec("fixture contract", FIXTURE_COLUMNS, fixture_required),
    )
