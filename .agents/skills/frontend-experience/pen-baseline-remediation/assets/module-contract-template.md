# OpenPencil Baseline Module Contract

## Authority and scope

- Issue:
- Surface / mode / path:
- Management repository / base ref:
- Issue repository / Issue number:
- Design repository / provider / reviewed ref:
- Delivery repository / provider / base ref:
- Product repository / reviewed ref / `READ_ONLY`:
- Existing OpenPencil:
- Candidate directory:
- Formal library destination:
- Evidence root:
- Initiative ID / uiRef destination:
- PM acceptance outcome / mode / pm_ref:
- Path A decision ref / rationale:
- Delivery boundary:

## Write authority

| Actor | Repository / environment | Allowed paths or item IDs | Allowed operations | Authority source |
| --- | --- | --- | --- | --- |
| Codex |  |  |  |  |
| Antigravity | isolated design worktree |  | OpenPencil edit and preview export |  |
| Pi | all inputs | `READ_ONLY` | inspect and report | reviewer contract |

## Inputs

| ID | Role | Scope | Durable path | Dimensions | Supported claims |
| --- | --- | --- | --- | --- | --- |
| IN-01 | TARGET | MODULE_CROP |  |  |  |

## Module decisions

| Contract ID | Module | Current owner | Evidence | Decision | Candidate assertion | Writer batch | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| MOD-01 |  |  |  | PRESERVE / CHANGE / RETIRE |  |  | OPEN |

## Boards and variants

| Board | State | Viewport | Evidence level | Required modules |
| --- | --- | --- | --- | --- |
|  |  |  | TARGET_CROP / CURRENT_EXACT / CURRENT_PATTERN |  |

## Conflicts and Human decisions

| ID | Affected Contract IDs | Conflict or decision | Required decider | Decision ref | Status |
| --- | --- | --- | --- | --- | --- |
| DEC-01 |  |  |  |  | OPEN |

## Surface and source mapping

| Contract ID | Candidate node / board | Formal library node / board | Surface contract path | Product source owner | Status |
| --- | --- | --- | --- | --- | --- |
|  |  |  |  |  |  |

## OpenPencil route receipt

- executionMode:
- route:
- faultClass:
- observedAttempt:
- consumedAttempt:
- attemptsRemaining:
- Candidate ref:
- exact command:

## Writer boundaries

- Product source: read-only
- Candidate write allowlist:
- Formal library write allowlist after Human approval:
- Git/GitHub mutations: Codex root only
- Shared OpenPencil writer:

## Verification

- [ ] Every input is readable and classified.
- [ ] Every module has one owner and acceptance assertion.
- [ ] Sample facts are coherent across screenshots.
- [ ] OpenPencil JSON and structured reads succeed.
- [ ] Supported structured diagnostics have zero unresolved layout defects.
- [ ] Required previews were visually inspected.
- [ ] Pi review has BLOCKER 0 and MAJOR 0.
- [ ] Codex final review has BLOCKER 0 and MAJOR 0.
- [ ] Human Design Approval binds the final Candidate commit and previews.
- [ ] `ui-acceptance` and `uiRef` pin the approved baseline.
