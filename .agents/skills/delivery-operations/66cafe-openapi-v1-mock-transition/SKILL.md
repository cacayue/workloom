---
name: 66cafe-openapi-v1-mock-transition
description: Mock a specified OpenApiV1 order as SUCCESS, FAILED, or CANCELED, or verify that a newly accepted order remains QUEUED for production. Use read-only identity preflight and explicit workflows for cancellation, signed protocol probes, cup pickup, manual-complete, public Webhook validation, and explicitly requested Docker frpc status/start/stop preparation.
---

# OpenApiV1 Mock operations

## Select one workflow

Choose from the user's requested action before discovery. Keep that choice
through failure and readback; changing workflow requires an explicit request.

| Request | Procedure |
|---|---|
| Prepare, start, check, or stop Docker frpc / FRP / a public Gateway tunnel | [FRPC preparation](references/frpc.md) only; no order identifier or business mutation |
| Mock a specified order as SUCCESS, FAILED, or CANCELED; "complete/cancel order <id>" in this skill | [Order status](references/order-status.md) only |
| Accept/receive an order, "完成设备接单", or verify `待制作` / `等待制作` / `QUEUED` | [Scenario workflows](references/scenarios.md), queued/waiting branch; read back the order and leave it `QUEUED` |
| Move a completed cup into the staging area, or verify `STAGED` / `入暂存区` / `可取杯` | [Scenario workflows](references/scenarios.md), staged/pickup-available branch |
| Verify a customer or operations cancellation endpoint | [Scenario workflows](references/scenarios.md), cancellation section; select the authorized business endpoint before mutation |
| Recover an existing cancellation stuck at Accepted, Unknown, or 取消中 | [Scenario workflows](references/scenarios.md), cancellation recovery branch |
| Test signed public cancel, cup pickup, silent completion, manual-complete, or public ingress | [Scenario workflows](references/scenarios.md), requested scenario only |

A cancellationStatus of Unknown in a read model does not select cancellation
recovery. Use the requested mode. Ordinary status Mock ends with its report and
human test checklist. Load scenario details only for a scenario request.

Treat `接单`, `已接单`, `完成设备接单`, `待制作`, and `等待制作` as a
`QUEUED` target. These requests authorize readback only and never authorize the
Mock `/stage` driver. Call `/stage` only when the user explicitly requests
`STAGED`, `入暂存区`, `制作完成并暂存`, or `可取杯`. If the wording can refer to
either phase, ask for the target phase before any state-changing request.

## Shared constraints

- Use [read-only preflight](references/preflight.md) for the actual caller
  identity, runtime and credential-association gates before signed Mock requests
  or transitions; it permits bounded discovery of an existing target profile.
  FRPC-only preparation retains its own runtime-only prerequisites.

- Start FRPC only for an explicit public-tunnel startup request. Ordinary order
  Mock and local runtime startup retain their existing scope and routes.
- Resolve the exact order and current runtime addresses; preserve tenant/owner
  authorization, HMAC verification, event identity, and terminal-state rules.
- A 401/403 ends the selected path as BLOCKED. Record the required identity or
  permission. Login recovery, password grants, alternate write endpoints, and
  runtime repair need their own authorized scope.
- Before a Mock terminal transition, read current state. A matching terminal
  state proceeds directly to readback; an opposite terminal state is BLOCKED.
  Explicit manual-complete scenarios retain their owner-operation checks. After
  an ambiguous write timeout, inspect state and receipts before further action.
- Preserve existing dirty files and keep credentials out of commands/reports.
- The protocol authority is
  `docs2/references/device-platform/openapi-v1.md`.
  66Cafe calls the device platform; the platform sends signed terminal callbacks
  to 66Cafe. Mock admin routes are Development/Test drivers.
