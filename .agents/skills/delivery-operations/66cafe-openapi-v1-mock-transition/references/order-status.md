# Order status Mock

## Scope and inputs

Use the existing Mock order to simulate a requested production result, verify
the signed callback and 66Cafe fulfillment readback, then hand off a report.
Page testing and final acceptance belong to the human tester.

- Resolve the exact supplied order. An instruction to select an order must
  identify the permitted selection scope. Missing or ambiguous identity is
  `NEEDS_CONTEXT` before mutation.
- "Complete this order" means `SUCCESS`. Use `FAILED` or `CANCELED` only when
  requested, with the supplied failure or cancellation reason. Ask for a
  missing required reason; preserve the existing transition rules.
- The current development scope uses HTTP. Record `transportDeviation=HTTP`
  and HTTPS as outside this run's scope. Preserve the protocol's HTTPS
  requirement for vendor/production compatibility. Reuse an existing HTTPS
  endpoint when present; never downgrade it.
- Preserve HMAC signing, callback verification, authentication, tenant/owner
  authorization, and event idempotency. Use approved test credentials and
  redact secrets, tokens, cookies, and personal data from all evidence.
- Operate on the specified order. Creating replacement/probe orders, changing
  runtime or FRP configuration, rebuilding/deploying services, and restarting
  Mock each require their own authorization. Mock restart destroys in-memory
  orders, nonces, and callback history; report a missing order without replacing it.
- Business code fixes and broader test suites follow their own task scope.
  Use the existing status driver and supported read APIs for this workflow.

The only business mutation in this mode is the Mock admin transition below.
An existing cancellationStatus of Unknown or Accepted is readback context;
keep this mode and preserve the user's requested target. Customer/operations
cancel, Device cancel, and signed public cancel belong to explicit scenario
requests. Authentication or authorization failure ends this run as BLOCKED.

## Runtime and order discovery

Read `docs2/handbook/standards/testing-standards.md` and
`docs2/testing/ai-first/index.md`. From the repository root, use the configured
Python interpreter using the candidate order in `tools/dev-cli/dev.py`.
For WSL, prefer `tools/dev-cli/.venv/bin/python`, then `.venv/bin/python`,
then `.dev-cli-venv/bin/python`; otherwise use the configured interpreter.
Resolve it once and use it for both dev-cli and helper imports:

```bash
DEV_PYTHON=python
for candidate in tools/dev-cli/.venv/bin/python .venv/bin/python .dev-cli-venv/bin/python; do
  if test -x "$candidate"; then DEV_PYTHON="$candidate"; break; fi
done
"$DEV_PYTHON" tools/dev-cli/dev.py runtime status --json
"$DEV_PYTHON" tools/dev-cli/dev.py service health --service gateway --json
"$DEV_PYTHON" tools/dev-cli/dev.py service health --service mock-production-platform --json
"$DEV_PYTHON" tools/dev-cli/dev.py dependency probe --json
```

Record `wtId`, runtime `runId`, and the current `portMapJson`. Require consistent
runtime addresses, healthy/ready services and successful dependency checks.
Then run [read-only identity preflight](preflight.md) for the actual machine or
manual session caller and require `auth.status=passed`. The credential
association and target permission checks in that reference remain separate gates. A failed prerequisite is `BLOCKED`; retain its evidence
and recovery condition. Keep runtime recovery within its existing authorization.
Retain each command's exit status and structured output; reuse successful
preflight results within the unchanged runtime and identity. Re-read saved
output for missing fields instead of repeating the command. In a PowerShell
host, pass Bash scripts literally so PowerShell cannot expand Bash variables.

1. Resolve `MockBaseUrl` from current service health. Read its `/health`,
   `/admin/openapi-v1/state`, `/admin/openapi-v1/orders`, and
   `/admin/openapi-v1/callback-deliveries` with GET requests.
2. Correlate the supplied identifier to `externalOrderNo`, platform `orderSn`,
   66Cafe order and batch IDs, tenant, actual cup count, and current per-cup
   states. Use current responses and existing creation evidence.
3. Resolve the binding's `channelProfileId`, then read authenticated
   `GET /api/device/fulfillment/channel-profiles/{channelProfileId}`. Require an
   active `adapterRef=openapi-v1` profile and its exact `profilePublicKey`.
   Use the approved credential preflight to confirm ClientId and callback
   credential compatibility using references and match/mismatch results only.
4. Read the effective `PartnerCallbackUrl` safely from current runtime
   configuration. Record whether it targets internal Gateway or public FRP,
   and verify the selected route's Gateway health and exact profile path.
   Gateway health alone proves reachability; callback acceptance needs the
   matching event's delivery and processing evidence. A public-ingress request
   requires an actual callback through that public route. An internal callback
   only supports the internal-route verdict.
5. Query the existing order through the signed public
   `GET /openApi/v1/orders/{externalOrderNo}` using the existing Mock client or
   66Cafe adapter. Reuse its original creation evidence. New-order creation,
   create retries, conflict probes, and standalone cancel probes belong to
   separately requested protocol tests.

### Exact order mapping and read APIs

Use `tools/dev-cli/core/http_client.py` for approved
`resolve_machine_bearer_token` (configured E2E machine identity only),
`auth_headers(token, tenant_id)`, and `http_get(..., follow_redirects=False)`.
For manual sessions use the approved in-memory session bearer directly; never
call the resolver default, which can choose another identity.
Import through the configured repository interpreter with `tools/dev-cli` on
`sys.path`. Keep tokens in memory. Resolve tenant from the authorized task,
session, or existing order-creation evidence; missing tenant is NEEDS_CONTEXT.

Use GatewayBaseUrl from current health and URL-encode query values:

| Read | Purpose |
|---|---|
| `GET /api/order/operations/search?keyword=<businessOrderNo>&skipCount=0&maxResultCount=10` | Select the exact matching order in the authorized tenant; inspect results for ambiguity |
| `GET /api/order/operations/{orderId}` | Persisted order summary and cancellation state |
| `GET /api/device/fulfillment/remote-orders/batches?orderId={orderId}` | Resolve batchId, externalOrderNo, channelProfileId and local cup states |
| `GET /api/device/fulfillment/remote-orders/{batchId}/snapshot` | Signed provider query via the existing adapter; reuse for discovery step 5 |
| `GET /api/device/fulfillment/remote-orders/{batchId}/events?limit=100` | Provider events enriched with persisted receipt/processing evidence |

Multiple candidate orders or batches require explicit selection before writing.
Zero exact matches is BLOCKED; preserve the supplied identifier. Never select
an order solely because it is the only current Mock order.

If a read contract differs, inspect only
`src/backend/services/Coffee.Order/src/Coffee.Order.HttpApi/Orders/Operations/OrderOperationsController.cs`
and `src/backend/services/Coffee.Device/src/Coffee.Device.HttpApi/Controllers/RemoteOrderController.cs`
and their directly referenced query DTOs/services. Bound searches to those
paths; a missing route or 401/403 ends discovery with the actual error.

## Transition and readback

Immediately before mutation, read the exact current Mock order:

| Current state | Action |
|---|---|
| Non-terminal | Submit the requested transition once |
| Already at requested terminal state | Read existing deliveries and business results; zero transition calls |
| Opposite terminal state | BLOCKED with current and requested states |
| Missing/ambiguous state | Stop before mutation and report the missing evidence |

For a non-terminal order, use the existing Development/Test driver:

```text
POST <MockBaseUrl>/admin/openapi-v1/orders/{externalOrderNo}/transition
Content-Type: application/json
body: {"status":"SUCCESS"|"FAILED"|"CANCELED","reason":"<reason>","sendCallback":true}
```

For SUCCESS/FAILED, `tools/mocks/transition-openapi-v1-order.ps1` is also an
existing driver; inspect its settings and supported shell before use.
Stage/pickup operations are needed only for a requested cup-lifecycle scenario.
Preserve all 404/409/5xx, timeouts, and callback errors.

For an already-terminal order, compare its terminal state with the requested
target, then inspect existing callback deliveries and Device receipts. A
same-state transition creates no new callback. An opposite terminal target is
`BLOCKED` under the current transition rules. Failed/exhausted callbacks
end this status run as `BLOCKED` with the original event identity and receipt.
Recovery is a separately requested scenario. Never change `eventId`, fabricate events, or edit database records.

Verify these layers independently for the exact order and event:

| Layer | Required evidence |
|---|---|
| Mock | Requested status/phase, terminal flag, actual cup count and every cup state |
| Delivery | Matching eventId, actual callback URL, delivery outcome and HTTP status |
| Receiver | Signature validation and actual processing result, including errors |
| Device | Per-cup external-to-local mapping and batch reconciliation result |
| Order | Persisted fulfillment summary/read model matching the requested outcome |

HTTP 2xx and delivery `Completed` establish transport acknowledgment. Require
the receiver's business processing result and downstream readback as well.
For multiple cups, use the actual creation lines/quantities, callback items,
and local bindings; cupId suffixes alone cannot identify a faulty component.
Check distinct expected cups and consistent totals. For SUCCESS, all expected
cups and the batch must converge to success; for FAILED/CANCELED, compare each
layer against that scenario's defined outcome, retaining any partial results.

Use existing bounded retry/timeout behavior and record the observation window
before polling. Re-read only unresolved layers and stop once all required
results pass. At timeout, preserve the latest results and report the unresolved
layer as BLOCKED. A write timeout has an unknown outcome: inspect current state
and the original receipts, and report BLOCKED if the outcome remains uncertain.
Repeat mutations, credential recovery, and alternate cancel endpoints are
outside this mode. HTTP 2xx with failed business processing is BLOCKED.

## Report and human testing

Always write the result, including partial/blocked runs, using
[the report template](../assets/order-status-report.md) under
`test-reports/webhook-evidence/<runId>-<externalOrderNo>-<executionTimestamp>.md`.
Use safe filename components, preserve prior reports, and follow repository
artifact hygiene. Include redacted evidence
paths, actual commands/results, and observed timestamps. Missing evidence stays
explicitly unknown; existing failures remain listed when handed to a human.

Use the existing verdicts for the automated scope:

- `DONE`: the requested Mock result, signed callback processing, Device/Order
  convergence, and report are complete within the selected transport scope.
- `DONE_WITH_CONCERNS`: required layers pass; a genuinely optional evidence
  item is unavailable and identified. HTTP and planned human testing alone
  are normal scope choices.
- `BLOCKED`: a required prerequisite, transition, callback, or business
  readback fails or lacks evidence. Record the affected layer and recovery need.
- `NEEDS_CONTEXT`: order identity, target, required reason, or identity context
  needed for safe execution is missing.

Resolve Backoffice/Touch entry URLs from current health/runtime and known
application routes. Record the required tenant and order-owner login context
without credentials. Supply manual steps and expected results, with tester,
time, actual result, and evidence fields left for the human. Preserve known
page/auth failures in the report. Unverified URLs must be labeled unresolved.

Finish after handing over the report. Keep human acceptance pending until the
human supplies a result; do not perform browser login, refresh auth state, or
launch browser/E2E tests in this report-handoff workflow. Record E2E as
`NOT_AUTHORIZED / E2E_DEFERRED_BY_REPOSITORY_POLICY` when applicable. HTTP
business completion, HTTPS protocol compatibility, and human acceptance are
separate conclusions; an automated DONE never implies full E2E acceptance.
