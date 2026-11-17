# Design Reconstruction Contract Schema

Use this schema to make design reconstruction mutually exclusive, collectively
exhaustive, and traceable. A contract is complete when every observed design
element has one primary owner and one production decision, and every production
element traces to a design element or repository contract.

## Contents

- Element dimensions and production decisions
- Contract decisions and input identity
- Page data, query, action, content, fixture, state, visual, and viewport tables
- Implementation, verification, discrepancy, and human-decision tables
- Coverage and stage promotion rules

## Element dimensions

Assign exactly one primary dimension to each element:

| Dimension | Owns | Assignment rule |
| --- | --- | --- |
| `SHELL` | App-level sidebar, topbar, tabbar, global navigation | Use when the element belongs to the application frame |
| `STRUCTURE` | Page regions, order, hierarchy, and layout | Use for placement and reading sequence |
| `DATA` | Values, identifiers, sources, filters, and display rules | Use for what the page says and where facts come from |
| `INTERACTION` | Submit, reset, refresh, export, switch, and deep link | Use for user-triggered behavior |
| `STATE` | Loading, empty, partial, stale, error, and permission | Use for lifecycle and availability expressions |
| `VISUAL` | Tokens, type, color, spacing, radius, shadow, and icons | Use for appearance independent of layout order |
| `RESPONSIVE` | Viewport-specific rearrangement and overflow | Use for width-dependent behavior |
| `EVIDENCE` | Tests, screenshots, requests, and human decisions | Use for proof requirements |

Cross-reference IDs when a behavior spans dimensions. Preserve one primary
owner so the same obligation cannot disappear between lists.

## Production decisions

| Decision | Meaning | Required follow-up |
| --- | --- | --- |
| `DIRECT` | Reproduce the approved design behavior and appearance | Link target code and visual assertion |
| `ADAPT` | Preserve intent while using production shell, data, route, or component constraints | Record the adaptation and acceptance rule |
| `INHERIT` | Consume an existing repository or App Layout contract | Link the owning contract and regression evidence |
| `DATA_STATE` | Preserve the designed information position with a governed unavailable or partial state | Define source readiness and state copy |
| `OUT_OF_SCOPE` | Exclude through an explicit user-approved scope decision | Record the decision owner and reference |

`OUT_OF_SCOPE` is a visible product decision. It requires explicit approval.
Silently omitted elements fail coverage.

Human-decision rows that authorize `OUT_OF_SCOPE` or
`DEVIATION_ACCEPTED` begin the Decision cell with `APPROVED:` and cite a named
reviewer plus a concrete evidence reference. Each affected Contract ID appears
in exactly one human-decision row, and the approval text is terminal. Every
substantive human-decision and blocker row has a non-placeholder unique ID.
The all-clear placeholder row uses `N/A` identity cells plus the template's
neutral values; a changed decision, blocker evidence, recovery condition, or
command makes the row substantive.

## Contract tables

### Contract decisions

Required frontmatter fields:

```text
page_family: GENERAL | ANALYTICAL | CRUD
crud_archetype: LIST | TREE | N/A
contract_depth: FULL | DELTA
target_basis: DESIGN_REFERENCE | REPOSITORY_CONTRACT | USER_REQUIREMENTS | CURRENT_PRODUCT
shell_mode: ALIGN | INHERIT | OUT_OF_SCOPE
content_mode: PRODUCTION_FACTS | DESIGN_FIXTURE | HYBRID
token_scope: PAGE | SHARED
```

`crud_archetype` is `LIST` or `TREE` only for `page_family: CRUD`; other
families use `N/A`. The CRUD value comes from the repository preflight and
governor chain. `FULL` covers the complete page. `DELTA` covers every affected
Contract ID while retaining verified rows and evidence from the established
contract at the confirmed Git ref.

`OUT_OF_SCOPE`, production design fixtures, and shared-token changes with
additional consumers require an explicit human decision and evidence.

### Feedback delta

For follow-up feedback, reuse verified unaffected contract rows and add one row
per changed decision:

```text
Feedback ID | User decision | Contract IDs | Production fact | Intended correction | Evidence to recapture
```

Classify the user decision as `PRESERVE`, `CHANGE`, or `RETIRE`. The production
fact cites the source, permission, route, token, or data constraint that governs
the correction. Reopen only the listed IDs and their discrepancy rows.

### Input manifest

```text
Input ID | Role | Original path | Resolved path | Reference scope | Dimensions | Evidence
```

Allowed roles are `TARGET`, `CURRENT`, `CANDIDATE`, and `SUPPORTING`. Allowed
reference scopes are `FULL_SHELL`, `PAGE`, `CROP`, and `SUPPORTING`. At least one
readable `TARGET` is required. Visual inputs use `WIDTHxHEIGHT`; documents,
requirements, and source inputs use `N/A: non-visual input`. Dimensions describe
the artifact and do not imply a capture viewport.

### Design elements

Required columns:

```text
ID | Region | Design anchor | Dimension | Decision | Owner | Acceptance assertion | Evidence | Status
```

Allowed element statuses:

`DRAFT`, `READY`, `BLOCKED`, `PASS`, `FAILED`, `DEVIATION_ACCEPTED`.

### Data contracts

Required columns:

```text
ID | Source | Scope key | Consumers | Empty rule | Acceptance
```

Every `DATA` element and every active `FILTER-*` element must have a matching
data-contract row. The acceptance field describes observable propagation across
dependent options, queries, panels, exports, and deep links.
Every `INTERACTION` element must have a matching Action Legitimacy row. Every
data-contract and action ID maps back to a design-element ID. Missing and orphan
rows fail bidirectional traceability.
Display-identity, state, visual, and viewport rows cite known design-element IDs
through a `Contract IDs` column. Every `STATE`, `VISUAL`, and `RESPONSIVE`
design element appears in its corresponding contract table.

### Query transactions

```text
Contract IDs | Draft state | Commit trigger | Committed snapshot | Reset result | Refresh input | URL sync | Consumers | Acceptance
```

Every active filter, search, pagination, sorting, tree selection, or comparable
query scope maps to a row. The committed snapshot is the single owner consumed
by requests and visible regions for that scope.

### Action legitimacy

```text
ID | User goal | Trigger | Workflow owner or destination | Context propagation | Permission | Visibility | Success behavior | Failure behavior | Acceptance
```

Every active `INTERACTION` element maps to one row. An implementation-ready
action has a concrete user goal, current owner or destination, propagated
context, permission and visibility rule, and observable success/failure result.

### Content ownership

```text
Contract IDs | Fact or copy | Canonical region | Allowed secondary mention | Duplication rule | Acceptance
```

Assign canonical ownership for page-level query context, freshness, status,
fixture provenance, units, denominators, titles, subtitles, and operational
guidance.

### Fixture contract

Required for `DESIGN_FIXTURE` and `HYBRID` content modes:

```text
Contract IDs | Activation | Environment | Provenance label | Deterministic source | Filter behavior | Real-data isolation | Leak check
```

For `PRODUCTION_FACTS`, retain the section with
`N/A: content_mode PRODUCTION_FACTS`.

### Display identity

```text
Contract IDs | Entity | Stable key | Primary label | Secondary label | Fallback | Duplicate handling
```

### State matrix

Required columns:

```text
Contract IDs | Region | loading | ready | empty | partial | stale | unknown | error | permission | overflow
```

Use `N/A: <reason>` only when the state cannot occur for that region. A blank
cell is an omission. The reason contains no unresolved marker.

### Visual contract

```text
Contract IDs | Role | Shared token or component | Design anchor | Acceptance
```

Cite the applicable hierarchy, semantic-copy, color, density, or table check
from `references/visual-diagnosis.md` in the acceptance assertion when feedback
changes the visual result.

### Visual-expression decisions

Use one row for every chart, icon, or stateful visual region. The decision
resolves the visible result when the target reference state and available
runtime data differ.

```text
Contract IDs | Region | Reference state | Runtime data state | Render state | Icon spec | Mark spec | Focused assertion
```

`Icon spec` names the target glyph and production component or icon identifier.
`Mark spec` names the mark kind plus the target-derived geometry or finish, such
as bar count, cap, fill, stroke, grid, or legend treatment. Use `N/A: <reason>`
only when that region has no icon or data mark. A generic visual-token row does
not substitute for this decision.

### Viewport matrix

Required columns:

```text
Contract IDs | Viewport | Structure | Content | Interaction | Overflow | Evidence | Verdict
```

Repository analytical-page defaults are `1440x900`, `1280x800`, and
`1024x768`. Another Source of Truth may define a different `WIDTHxHEIGHT` set.

### Implementation slices

Required columns:

```text
Slice | Contract IDs | Files | Verification | Status
```

Each design ID whose decision is `DIRECT`, `ADAPT`, `INHERIT`, or `DATA_STATE`
belongs to one primary slice. An approved `OUT_OF_SCOPE` ID belongs to no
implementation slice. Shared regression tests may reference more than one slice.

### Verification and decisions

```text
Check ID | Layer | Command or evidence | Result | Artifact
Blocker ID | Contract IDs | Evidence | Owner | Recovery condition | Next command
Decision ID | Contract IDs | Decision | Reviewer | Evidence ref
```

`Check ID` is unique; `Layer` may repeat. Aggregate a layer as passing only when
all of its applicable checks are terminal and passing. Allowed results are
`PENDING`, `RUNNING`, `PASS`, `FAILED`, `BLOCKED`, and `DEVIATION_ACCEPTED`.

### Discrepancy ledger

```text
Discrepancy ID | Contract IDs | Category | Target evidence | Current evidence | Status | Resolution evidence
```

Allowed statuses are `OPEN`, `RESOLVED`, and `DEVIATION_ACCEPTED`. New user
feedback reopens affected rows and invalidates prior visual and manual verdicts.
Acceptance requires every substantive discrepancy to be resolved or approved.

## Coverage rules

Calculate and report:

- inventory coverage = inventoried visible elements / observed visible elements
  for `FULL`, or affected elements / affected target elements for `DELTA`;
- decision coverage = elements with a valid production decision / elements;
- ownership coverage = elements with one owner / elements;
- assertion coverage = elements with an acceptance assertion / elements;
- active-filter consumption = filters with matching data-contract evidence /
  active filters;
- query-transaction coverage = active query/selection scopes with a complete
  transaction row / active query/selection scopes;
- action-legitimacy coverage = visible actions with a complete legitimacy row /
  visible actions;
- content-ownership coverage = repetition-prone facts and copy with one
  canonical region / inventoried repetition-prone facts and copy;
- viewport coverage = required viewports with evidence and verdict / required
  viewports.

`CONTRACT_COMPLETE` requires the first four values to equal 100%.
`IMPLEMENTATION_READY` also requires filter, query, action, and content coverage
to equal 100% and all required implementation dependencies to be resolved.
Data, action, display identity, state, visual, viewport structure, and
implementation-slice fields contain terminal values, and the blocker table has
no active row. Every input and contract decision is resolved. Every verification
layer required by the current stage cites a concrete command or evidence value
and artifact.
`ACCEPTED` requires viewport coverage to equal 100% and every required element
to be `PASS` or `DEVIATION_ACCEPTED`. Required frontmatter and business fields
in design elements, data, interaction, display identity, state, visual,
viewport, and implementation slices contain terminal values. `N/A: <reason>`
is reserved for state-matrix states that cannot occur.

At acceptance, `none`, `N/A`, `PENDING`, `DRAFT`, and `BLOCKED` are not valid
evidence. Verification layers require a concrete command or evidence reference,
artifact, and final verdict.

Validate viewport verdicts at every stage. Allowed values are `DRAFT`, `READY`,
`BLOCKED`, `PASS`, `FAILED`, and `DEVIATION_ACCEPTED`. Capture progress belongs
in evidence or the evidence manifest.

Bidirectional traceability closes the inventory:

1. every design element maps to a decision and target owner;
2. every visible production element maps to a target ID or repository contract;
3. every test and screenshot cites the IDs it proves;
4. every blocker and human decision cites known design IDs;
5. every accepted deviation cites one unique human decision.

Existing contracts created before the profile fields remain legacy artifacts.
The validator preserves their original table schema. New and revised contracts
use the profile fields and common contract tables above.

## Stage rules

| Stage | Permitted unresolved state | Promotion rule |
| --- | --- | --- |
| `DRAFT` | Missing fields and undecided items | Inventory in progress |
| `CONTRACT_COMPLETE` | Explicit `BLOCKED` dependencies | Structure and decision coverage complete |
| `IMPLEMENTATION_READY` | No required implementation blocker | Data, permission, route, and ownership ready |
| `IMPLEMENTED` | Runtime and visual evidence may remain pending | Source and selected checks complete |
| `ACCEPTANCE_READY` | Human decision pending | Current authorized runtime, regional visual evidence, scoped exploratory QA, and discrepancy closure complete |
| `ACCEPTED` | Accepted deviations only | Required elements and viewports accepted |

Keep source implementation, automated verification, runtime readiness, visual
evidence, and human acceptance as separate status fields in the contract.
