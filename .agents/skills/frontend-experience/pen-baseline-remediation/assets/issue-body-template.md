# OpenPencil Baseline Remediation Issue

## Goal

Align the governed OpenPencil baseline with current visual evidence and product truth.

## Routing

- Surface:
- Mode:
- Path:
- Plan Version:
- Target Repository:
- Product reviewed commit:
- Design delivery repository:
- Initiative / uiRef evidence:

Apply the management repository's `UI Feature` template. Set native Issue
Type=`Feature`, Parent, dependencies, Project fields, owner, priority, and other
native metadata through GitHub fields. Keep those values out of this body.
- Product branch / reviewed commit:

## Current facts

- Existing OpenPencil:
- Visible discrepancies:
- Current source owners:
- Evidence limitations:

## In Scope

- Register current screenshots as durable evidence.
- Audit the existing OpenPencil by module.
- Produce a Candidate, previews, mapping, and independent review.
- Promote approved modules into the formal baseline.

## Out of Scope

- Product frontend implementation unless separately authorized and routed to
  `frontend-design-reconstruction`.
- Modules, states, viewports, repositories, and paths outside the module
  contract and write-authority table.

## Boundaries

- Product repository remains read-only during design remediation.
- Candidate and formal library paths remain separate.
- One writer owns each `.fig` file.
- Human Design Approval binds the exact final Candidate commit and previews
  before `uiRef` is fixed.

## Acceptance criteria

- [ ] Inputs, dimensions, and evidence roles are recoverable.
- [ ] Module contract maps every discrepancy to an owner and assertion.
- [ ] Candidate `.fig`, required previews, route receipt, and mapping are readable.
- [ ] Supported OpenPencil diagnostics have zero unresolved layout defects.
- [ ] Independent Pi and Codex reviews have BLOCKER 0 and MAJOR 0.
- [ ] Human Design Approval references the final Candidate commit and previews.
- [ ] `ui-acceptance` and `uiRef` pin the approved baseline.
- [ ] Repository gates and PR checks pass.
- [ ] Merged PR and default-branch assets are read back before closure.

## Current state

`INTAKE`

## Next action

Audit the registered screenshots and existing OpenPencil, then publish the module contract.
