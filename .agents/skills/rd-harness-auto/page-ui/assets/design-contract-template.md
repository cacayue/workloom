---
contract_status: DRAFT
task_type: FRONTEND
target_route: TODO
target_module: TODO
design_ref: TODO
git_ref: TODO
required_viewports: 1440x900,1280x800,1024x768
page_family: TODO
crud_archetype: TODO
contract_depth: TODO
target_basis: TODO
shell_mode: TODO
content_mode: TODO
token_scope: TODO
---

# Design Reconstruction Contract

## Page profile

- Family: `TODO`
- CRUD preflight/archetype evidence: `TODO`
- Contract depth and retained baseline: `TODO`
- Target basis: `TODO`
- Selected profile reference: `TODO`

## Authority and inputs

### Design inputs

- `TODO`

### Input manifest

Allowed roles: `TARGET`, `CURRENT`, `CANDIDATE`, `SUPPORTING`.
Allowed scopes: `FULL_SHELL`, `PAGE`, `CROP`, `SUPPORTING`.

| Input ID | Role | Original path | Resolved path | Reference scope | Dimensions | Evidence |
| --- | --- | --- | --- | --- | --- | --- |
| `INPUT-001` | TARGET | TODO | TODO | TODO | TODO | TODO |

### Production constraints

- Repository `DESIGN.md`: `TODO`
- Frontend Source of Truth: `TODO`
- App Layout owner: `TODO`
- Route and permission owner: `TODO`
- Data/API owner: `TODO`

### Latest user decisions

| Decision ID | Decision | Evidence ref |
| --- | --- | --- |
| `DEC-001` | TODO | TODO |

### Feedback delta

For an initial contract, record `N/A: initial contract`. For a follow-up,
reuse unaffected verified rows and record each changed decision.

| Feedback ID | User decision | Contract IDs | Production fact | Intended correction | Evidence to recapture |
| --- | --- | --- | --- | --- | --- |
| `FDBK-001` | TODO | TODO | TODO | TODO | TODO |

## Scope

### Included

- TODO

### Inherited

- TODO

### Approved outside scope

- TODO

## Region tree

```text
SHELL
└── TODO

PAGE
└── TODO
```

## Design elements

| ID | Region | Design anchor | Dimension | Decision | Owner | Acceptance assertion | Evidence | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `SHELL-001` | App Shell | TODO | SHELL | INHERIT | TODO | TODO | TODO | DRAFT |
| `STRUCTURE-001` | Page | TODO | STRUCTURE | DIRECT | TODO | TODO | TODO | DRAFT |
| `DATA-001` | Page | TODO | DATA | ADAPT | TODO | TODO | TODO | DRAFT |
| `INTERACTION-001` | Page | TODO | INTERACTION | ADAPT | TODO | TODO | TODO | DRAFT |
| `STATE-001` | Page | TODO | STATE | ADAPT | TODO | TODO | TODO | DRAFT |
| `VISUAL-001` | Page | Canvas | VISUAL | ADAPT | TODO | TODO | TODO | DRAFT |
| `VISUAL-002` | Page | Surface | VISUAL | ADAPT | TODO | TODO | TODO | DRAFT |
| `VISUAL-003` | Page | Typography | VISUAL | ADAPT | TODO | TODO | TODO | DRAFT |
| `VISUAL-004` | Page | Status | VISUAL | ADAPT | TODO | TODO | TODO | DRAFT |
| `VISUAL-005` | Page | Iconography | VISUAL | ADAPT | TODO | TODO | TODO | DRAFT |
| `VISUAL-006` | Page | Spacing | VISUAL | ADAPT | TODO | TODO | TODO | DRAFT |
| `RESPONSIVE-001` | Page | TODO | RESPONSIVE | ADAPT | TODO | TODO | TODO | DRAFT |

## Data contracts

| ID | Source | Scope key | Consumers | Empty rule | Acceptance |
| --- | --- | --- | --- | --- | --- |
| `DATA-001` | TODO | TODO | TODO | TODO | TODO |

## Query transactions

| Contract IDs | Draft state | Commit trigger | Committed snapshot | Reset result | Refresh input | URL sync | Consumers | Acceptance |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `FILTER-001` | TODO | TODO | TODO | TODO | TODO | TODO | TODO | TODO |

## Action legitimacy

| ID | User goal | Trigger | Workflow owner or destination | Context propagation | Permission | Visibility | Success behavior | Failure behavior | Acceptance |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `INTERACTION-001` | TODO | TODO | TODO | TODO | TODO | TODO | TODO | TODO | TODO |

## Content ownership

| Contract IDs | Fact or copy | Canonical region | Allowed secondary mention | Duplication rule | Acceptance |
| --- | --- | --- | --- | --- | --- |
| `DATA-001` | TODO | TODO | TODO | TODO | TODO |

## Fixture contract

For `PRODUCTION_FACTS`, replace the table with
`N/A: content_mode PRODUCTION_FACTS`.

| Contract IDs | Activation | Environment | Provenance label | Deterministic source | Filter behavior | Real-data isolation | Leak check |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `DATA-001` | TODO | TODO | TODO | TODO | TODO | TODO | TODO |

## Display identity

| Contract IDs | Entity | Stable key | Primary label | Secondary label | Fallback | Duplicate handling |
| --- | --- | --- | --- | --- | --- | --- |
| `DATA-001` | TODO | TODO | TODO | TODO | TODO | TODO |

## State matrix

| Contract IDs | Region | loading | ready | empty | partial | stale | unknown | error | permission | overflow |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `STATE-001` | Page | TODO | TODO | TODO | TODO | TODO | TODO | TODO | TODO | TODO |

## Visual contract

| Contract IDs | Role | Shared token or component | Design anchor | Acceptance |
| --- | --- | --- | --- | --- |
| `VISUAL-001` | Canvas | TODO | TODO | TODO |
| `VISUAL-002` | Surface | TODO | TODO | TODO |
| `VISUAL-003` | Typography | TODO | TODO | TODO |
| `VISUAL-004` | Status | TODO | TODO | TODO |
| `VISUAL-005` | Iconography | TODO | TODO | TODO |
| `VISUAL-006` | Spacing | TODO | TODO | TODO |

## Visual-expression decisions

Record the user-visible result where reference state, fixture state, or runtime
data differ. Inspect target HTML, SVG, and assets before selecting an icon.

| Contract IDs | Region | Reference state | Runtime data state | Render state | Icon spec | Mark spec | Focused assertion |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `VISUAL-005` | TODO | TODO | TODO | TODO | TODO | TODO | TODO |

## Viewport matrix

| Contract IDs | Viewport | Structure | Content | Interaction | Overflow | Evidence | Verdict |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `RESPONSIVE-001` | 1440x900 | TODO | TODO | TODO | TODO | TODO | DRAFT |
| `RESPONSIVE-001` | 1280x800 | TODO | TODO | TODO | TODO | TODO | DRAFT |
| `RESPONSIVE-001` | 1024x768 | TODO | TODO | TODO | TODO | TODO | DRAFT |

## Implementation slices

| Slice | Contract IDs | Files | Verification | Status |
| --- | --- | --- | --- | --- |
| S1 | TODO | TODO | TODO | DRAFT |

## Verification status

Allowed results: `PENDING`, `RUNNING`, `PASS`, `FAILED`, `BLOCKED`,
`DEVIATION_ACCEPTED`. Repeat a layer with a new Check ID.

| Check ID | Layer | Command or evidence | Result | Artifact |
| --- | --- | --- | --- | --- |
| `CHECK-CONTRACT-001` | CONTRACT | TODO | PENDING | TODO |
| `CHECK-FOCUSED-001` | FOCUSED | TODO | PENDING | TODO |
| `CHECK-AFFECTED-001` | AFFECTED | TODO | PENDING | TODO |
| `CHECK-RUNTIME-001` | RUNTIME | TODO | PENDING | TODO |
| `CHECK-AUTH-001` | AUTH_FLOW | TODO | PENDING | TODO |
| `CHECK-VISUAL-001` | VISUAL | TODO | PENDING | TODO |
| `CHECK-MANUAL-001` | MANUAL | TODO | PENDING | TODO |

## Discrepancy ledger

Allowed statuses: `OPEN`, `RESOLVED`, `DEVIATION_ACCEPTED`.

| Discrepancy ID | Contract IDs | Category | Target evidence | Current evidence | Status | Resolution evidence |
| --- | --- | --- | --- | --- | --- | --- |
| `DISC-001` | TODO | TODO | TODO | TODO | OPEN | TODO |

## Coverage

- Inventory coverage: `TODO`
- Decision coverage: `TODO`
- Ownership coverage: `TODO`
- Assertion coverage: `TODO`
- Active-filter consumption: `TODO`
- Query-transaction coverage: `TODO`
- Action-legitimacy coverage: `TODO`
- Content-ownership coverage: `TODO`
- Viewport coverage: `TODO`

## Blockers and recovery

| Blocker ID | Contract IDs | Evidence | Owner | Recovery condition | Next command |
| --- | --- | --- | --- | --- | --- |
| `BLOCK-001` | TODO | TODO | TODO | TODO | TODO |

## Human decisions

Use `APPROVED: <decision>` for every `OUT_OF_SCOPE` or
`DEVIATION_ACCEPTED` element.

| Decision ID | Contract IDs | Decision | Reviewer | Evidence ref |
| --- | --- | --- | --- | --- |
| `HUMAN-001` | TODO | TODO | TODO | TODO |
