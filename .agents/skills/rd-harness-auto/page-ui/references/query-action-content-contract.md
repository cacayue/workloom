# Query, Action, Content, and Fixture Contracts

Use these contracts for every page profile. They turn visible controls and copy
into observable product behavior before implementation begins.

## Query transaction

Record one row for every independently committed query or selection scope:

```text
Contract IDs | Draft state | Commit trigger | Committed snapshot | Reset result | Refresh input | URL sync | Consumers | Acceptance
```

Define the full transaction:

1. `Draft state` names fields that may change before a request or derivation.
2. `Commit trigger` names manual apply, immediate commit, route change, or
   selection change.
3. `Committed snapshot` names the stable value consumed by requests and visible
   regions.
4. `Reset result` states the restored values and whether reset commits.
5. `Refresh input` identifies the snapshot reused by refresh.
6. `URL sync` defines read/write/none behavior for deep links and navigation.
7. `Consumers` lists requests, KPI, chart, table, tree, workbench, export, and
   deep-link consumers.

An input with no observable consumer stays `BLOCKED`. All regions sharing a
scope consume one committed snapshot.

## Action legitimacy

Record one row for every visible action:

```text
ID | User goal | Trigger | Workflow owner or destination | Context propagation | Permission | Visibility | Success behavior | Failure behavior | Acceptance
```

An action is implementation-ready when it has:

- one concrete user goal;
- a current workflow owner or real destination;
- the query, selection, record, tenant, and return context it propagates;
- a permission and visibility rule;
- observable success and failure behavior.

Classify speculative actions as `BLOCKED`. Classify user-retired actions in the
feedback delta and remove their implementation slice. Generic drawers, exports,
field-definition links, and drill-down controls pass through the same test.

## Content ownership

Record one row for every page-level fact or explanatory copy with repetition
risk:

```text
Contract IDs | Fact or copy | Canonical region | Allowed secondary mention | Duplication rule | Acceptance
```

Before assigning ownership, apply the root [Visible Content](../../../../../DESIGN.md#visible-content)
rule to decide whether the fact or copy is necessary. Assign a canonical region
and permitted secondary mentions only for necessary content, and record that
decision in the existing `Acceptance` field.

Assign a canonical region to query scope, update time, data status, fixture
provenance, title, subtitle, unit, denominator, and operational guidance. Allow
a secondary mention only when it serves a distinct reading task. Tests and
visual review verify the canonical owner and allowed count.

## Fixture contract

Require this table when `content_mode` is `DESIGN_FIXTURE` or `HYBRID`:

```text
Contract IDs | Activation | Environment | Provenance label | Deterministic source | Filter behavior | Real-data isolation | Leak check
```

Resolve each field before implementation:

- `Activation`: explicit route/query control, test harness, story, or another
  approved trigger.
- `Environment`: exact environments where activation is available.
- `Provenance label`: visible label and its canonical content owner.
- `Deterministic source`: stable fixture owner and seed/data identity.
- `Filter behavior`: fixture response to committed query and selection changes.
- `Real-data isolation`: rule preventing fixture and production facts from
  merging silently.
- `Leak check`: focused or affected assertion proving the activation policy.

For `PRODUCTION_FACTS`, keep the section and record
`N/A: content_mode PRODUCTION_FACTS`.
