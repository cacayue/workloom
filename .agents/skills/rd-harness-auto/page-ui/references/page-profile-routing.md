# Page Profile Routing

Select the page profile before inventory, planning, implementation, or review.
The profile defines the page grammar. The shared contract defines truth,
interaction, implementation, and evidence.

## Core decisions

Record these decisions in contract frontmatter:

```text
page_family: GENERAL | ANALYTICAL | CRUD
crud_archetype: LIST | TREE | N/A
contract_depth: FULL | DELTA
target_basis: DESIGN_REFERENCE | REPOSITORY_CONTRACT | USER_REQUIREMENTS | CURRENT_PRODUCT
```

Use `GENERAL` for forms, detail pages, settings, focused workflows, and other
frontend pages without an analytical or governed CRUD grammar.

Use `ANALYTICAL` for read-first pages that aggregate, compare, explain, or drill
into facts through KPI, chart, matrix, ranking, exception, or inspector regions.

Use `CRUD` only after the repository CRUD preflight supplies the lane and
archetype. Set `crud_archetype` to the preflight result. Keep it `N/A` for the
other families.

## Contract depth

Use `FULL` for a new page, a first reconstruction, an unclear information
architecture, a shared-contract change, or a change spanning several page
regions.

Use `DELTA` when an accepted or implementation-ready contract already exists at
the confirmed Git ref and the latest request changes a bounded set of Contract
IDs. Preserve verified rows, reopen affected rows and discrepancies, and scope
viewport evidence to affected regions at every required viewport.

## Target basis

`DESIGN_REFERENCE` uses supplied screenshots, HTML, Figma, Stitch, or another
visual target. `REPOSITORY_CONTRACT` uses repository design and frontend Source
of Truth documents. `USER_REQUIREMENTS` uses explicit requirements plus the
repository contracts. `CURRENT_PRODUCT` uses the accepted current page as the
baseline for a bounded correction.

At least one `TARGET` input is required. Visual inputs record dimensions.
Documents, requirements, and source inputs use `N/A: non-visual input`.

## Required profile references

- `GENERAL`: read [general-page-profile.md](general-page-profile.md).
- `ANALYTICAL`: read [analytical-workspace-profile.md](analytical-workspace-profile.md).
- `CRUD/LIST`: read [crud-list-profile.md](crud-list-profile.md).
- `CRUD/TREE`: read [crud-tree-profile.md](crud-tree-profile.md).

Read only the selected profile reference. Record any page-specific Source of
Truth that refines its required regions, states, viewports, or evidence.

## CRUD handoff

Use this ownership sequence:

```text
crud:preflight
  -> crud-dual-template-governor / crud-archetype-selector
  -> page-profile contract
  -> design_review_context
  -> crud-page-remediation
  -> profile parity and repository evidence
```

The CRUD chain owns lane and archetype. This skill owns the page contract,
query transaction, action legitimacy, content ownership, visual decisions, and
acceptance evidence. The remediation skill owns implementation orchestration.

The `design_review_context` handoff contains the selected profile, contract
depth, target path, target inputs, shell/content/token decisions, query
transactions, action inventory, state requirements, responsive assertions,
open discrepancies, and required evidence.
