# OpenApiV1 scenario workflows

Read only for an explicitly requested integration scenario. Select the requested
operation and preserve its authorization boundary. Sections 0-6 describe scenario
setup; reuse verified current setup and execute only prerequisites needed for
the selected scenario. Runtime/FRP mutations and replacement orders require
their existing authorization.

For protocol compatibility runs, compare the tracked protocol with
`E:/work/SG/66Cafe/素材/open-api-v1.md` when available. The tracked protocol
remains the repository authority.

## 0. Inputs and safety

Require these user inputs before the transition:

- exact business order identifier, or an explicit instruction to select an
  order from the current Mock list;
- operation: normal terminal transition (`SUCCESS` or `FAILED`), cancellation
  confirmation (`CANCELED`), or silent device completion followed by the
  66Cafe management forced-completion (`manual-complete`) operation;
- failure reason when the target is `FAILED`, or cancellation reason when the
  target is `CANCELED`;
- whether the callback and logged-in UI verification are required.

Before a 66Cafe integration run, verify that the Mock itself continues to
implement the device-platform contract:

- platform inbound requests use `apiSecret` and the four protocol headers;
- documented platform order states include `PROCESSING`, `SUCCESS`,
  `PARTIAL_SUCCESS`, `CANCELED`, and `FAILED`;
- `CANCELED` is a published cancellation state. The Mock-only
  `/admin/openapi-v1/*` transition endpoint remains a test driver and does not
  replace the signed public cancel operation;
- terminal callbacks use `callbackSecret`, include `X-Callback-Event-Id`, and
  preserve one `eventId` across retries;
- Mock-only `/admin/openapi-v1/*` endpoints remain Development/Test drivers
  and are never presented as device-platform production endpoints.

Do not print or commit `.config/services.json`, generated private env files, FRP tokens,
client secrets, callback secrets, or browser storage state. For FRP evidence,
record only `serverAddr`, proxy name/type, `remotePort`, target host/port, and
container/network identities. Never run an unredacted `sed`, `cat`,
`docker compose config`, or file backup against a configuration containing an
FRP token. Preserve unrelated dirty worktree changes.


## 1. Discover the current worktree and runtime contract

Run from the repository root. Prefer the repository virtual environment when it
exists; otherwise use the configured Python interpreter:

```bash
DEV_PYTHON=python
test -x .dev-cli-venv/bin/python && DEV_PYTHON=.dev-cli-venv/bin/python
test -x tools/dev-cli/.venv/bin/python && DEV_PYTHON=tools/dev-cli/.venv/bin/python
"$DEV_PYTHON" tools/dev-cli/dev.py runtime status --json
git worktree list --porcelain
git status --short
```

Record `currentWorktree.wtId`, `runtimeContract.runId`, and
`runtimeContract.artifacts.portMapJson`. Read that JSON file and use its values
for every service address. For the current repository, the observed contract
has been `WT_ID=1`, Gateway `6110`, and Mock service `6210`; these are examples
only and must be refreshed on every run.

Require a non-conflicting WT_ID and a present, internally consistent
`port-map.json`. A missing or stale contract is `BLOCKED`; recover through
`runtime prepare` or `runtime ensure` using the `66cafe-runtime-startup` skill.

Before signed Mock requests or a transition, pass the read-only
runtime/dependency and actual-caller [identity preflight](preflight.md).
Limited authenticated discovery of an existing order/binding to obtain the
profile ID is permitted as specified there. Require `auth.status=passed`, then
separately prove safe credential
association and exact profile/callback ownership. Reuse passing evidence only
within the unchanged runtime and identity. A failed/missing prerequisite is
BLOCKED. Runtime prepare, rebuild and recovery are separately authorized setup;
do not run them as preflight or replace this gate with token acquisition.


## 2. Check service health and resolve endpoints

```bash
"$DEV_PYTHON" tools/dev-cli/dev.py service health --service gateway --json
"$DEV_PYTHON" tools/dev-cli/dev.py service health --service mock-production-platform --json
```

Require Gateway `availability=ready` and `health.status=healthy`. Require the
Mock to be ready before querying or transitioning an order. Use the Mock health
response `endpoint` as `MockBaseUrl`; do not use a hard-coded port. The normal
integration route is:

```text
66Cafe Device/Fulfillment adapter -> MockBaseUrl
Mock PartnerCallbackUrl -> FRP public ingress -> Gateway -> 66Cafe Device/FulfillmentIntegration
```

If the Mock is stopped, start only that service through the runtime control
plane after checking Git/image freshness:

```bash
"$DEV_PYTHON" tools/dev-cli/dev.py stack up \
  --wt-id <wtId> --infra-profile external \
  --backend-services mock-production-platform \
  --rebuild-backend-images mock-production-platform --json
```

Re-run Mock health and record the new container/image evidence. Do not use
`docker compose down`, port rotation, or process killing.


## 3. Prepare the selected FRPC public ingress

Use [FRPC preparation](frpc.md) for repository Docker FRPC discovery, explicit
public-exposure approval, controlled start/status/stop, and redacted evidence.
Reuse an already verified external FRPC route using its documented owner and
lifecycle. Keep the chosen deployment throughout this scenario.

Host networking permits the loopback Gateway published port; bridge networking
requires an actually shared network/alias or a verified host-gateway route.
Always resolve the Gateway target from the current runtime. FRPC must target
Gateway, and callback credentials/profile/HTTPS checks remain in sections 4–6.


## 4. Resolve profile and callback URL

Resolve the active 66Cafe partner integration configuration through an
authenticated Backoffice session or the approved auth-state flow. Use the
binding result to obtain its `channelProfileId`, then read the exact profile
with authenticated `GET /api/device/fulfillment/channel-profiles/{channelProfileId}`.
Require `adapterRef=openapi-v1`, active status, and the exact non-empty
`profilePublicKey`. This key selects the 66Cafe callback receiver; it is not a
field or behavior of the device-platform protocol. Do not derive it from an
order number or assume the binding endpoint returns it.

Set the ignored Mock env file:

```text
OpenApiV1Mock__PartnerCallbackUrl=https://<public-host>/api/device/fulfillment/webhooks/openapi-v1/<profilePublicKey>
```

The device-platform protocol requires HTTPS for every transport and a fixed
HTTPS partner callback URL. Resolve the public HTTPS host, TLS termination
point, and port from the FRP/front-proxy deployment; verify its certificate,
Host, and callback path before accepting it. A raw TCP FRP mapping may forward
traffic, yet it does not create TLS by itself.

The current `http://<serverAddr>:<remotePort>` endpoint may be used only for an
explicit local-development deviation, recorded as `transportDeviation=HTTP`.
It can verify 66Cafe plumbing, but it cannot produce `DONE` for
device-platform protocol compatibility. Production, test-vendor, and any
protocol-compatible verdict require the HTTPS URL above.

Before restart, run a secret-safe partner-to-platform credential preflight:
verify that the Mock platform `ClientId` matches the 66Cafe partner profile
`ClientId`, and that the Mock platform `CallbackSecret` belongs to the approved
test credential set referenced by the 66Cafe profile `CallbackCredentialRef`.
Use the secure store or an existing preflight that reports only match/mismatch
and credential references. Do not compare or print secret values. A mismatch
or missing safe preflight is `BLOCKED`, because the platform signs terminal
callbacks with its `callbackSecret` and 66Cafe verifies them with its configured
partner credential.

Restart/recreate Mock after changing this env so the callback worker reloads its
configuration. Mock orders, nonces, and delivery history reside in process
memory, so restart this service before creating/selecting the target order. If
the user supplied an order from an earlier Mock process, mark it stale and
create or obtain a fresh order after restart. Query the service health again
afterward.


## 5. Prove the partner-to-platform protocol before terminal transition

Before using any `/admin/openapi-v1/*` test driver, exercise the three public
device-platform endpoints as the 66Cafe partner. Prefer the existing signed
Mock client or 66Cafe Adapter and use the current `MockBaseUrl` plus the
approved partner `ClientId` and `apiSecret`:

```text
GET  <MockBaseUrl>/openApi/v1/stores/{storeSn}/products
POST <MockBaseUrl>/openApi/v1/orders
GET  <MockBaseUrl>/openApi/v1/orders/{externalOrderNo}
```

Require the following evidence:

- the signed product request returns `SUCCESS`, and the order uses a returned
  `goodsId` and `skuId`;
- the signed create request returns `SUCCESS` and initial `PROCESSING`, with
  `orderSn` and `verifyCode` recorded;
- a same-body retry with the same `clientId + externalOrderNo` returns the same
  platform order; a changed body returns `409 IDEMPOTENCY_CONFLICT` when the
  scenario covers it;
- signed query with the same `externalOrderNo` returns the current state.

For a standalone protocol contract probe, prove the partner's signed public
cancel request with a fresh current `externalOrderNo`:

```text
POST <MockBaseUrl>/openApi/v1/orders/{externalOrderNo}/cancel
```

Use the existing signed OpenApiV1 client or the 66Cafe adapter so the request
contains the protocol HMAC headers. Do not send an unsigned `curl` request.
The repository client command is:

```powershell
dotnet run --project tools/mocks/Coffee.ProductionPlatform.Mock.Client -- openapi-v1 cancel `
  --base-url <MockBaseUrl> `
  --external-order-no <externalOrderNo> `
  --reason "用户取消"
```

The Mock public cancel handler immediately returns `CANCELED`, marks every cup
canceled, and queues `ORDER_TERMINAL`; it is a standalone protocol probe and
must not be repeated on the same order after the 66Cafe cancellation path.

The local `/admin/openapi-v1/*` API is Development/Test-only. Use it solely to
model the device platform deciding a terminal state after the public protocol
order exists. It never replaces the preceding protocol gate.

### Mock cup lifecycle driver

Creating an OpenAPI V1 order leaves every cup in `QUEUED` and the order phase
as `QUEUED`. The Mock reserves device staging capacity only when the test
driver is called explicitly:

| User intent | Target state | Allowed action |
|---|---|---|
| `接单`, `已接单`, `完成设备接单`, `待制作`, `等待制作`, `queued`, or `waiting` | `QUEUED` | Read back the existing order; make no Mock state-changing request |
| `制作完成并暂存`, `入暂存区`, `可取杯`, or `staged` | `STAGED` | Call the `/stage` driver once after confirming the current order is `QUEUED` |

`/stage` means that device production has finished and the cup has entered the
staging area. It does not acknowledge order acceptance. If the requested phrase
does not determine one target state, ask whether the expected phase is `QUEUED`
or `STAGED` before calling a driver. When a queued/waiting request finds a later
phase, report the mismatch and preserve the existing order; reversal or a
replacement order requires separate authorization.

```bash
curl -fsS -X POST \
  "${MockBaseUrl}/admin/openapi-v1/orders/<externalOrderNo>/stage"
```

The driver fills available staging slots for the same `storeSn` in FIFO order,
up to four cups across all non-terminal orders. It publishes one
`ORDER_STAGED` progress event per cup. Call it after order creation whenever a
scenario needs a cup in `STAGED`; leave it uncalled to test a pure queued
order. The signed public `/pickup` operation then moves one staged cup to
`PICKING_UP`. Advance the current cup through the Development/Test drivers in
this order, reading the response after each call:

```bash
curl -fsS -X POST \
  "${MockBaseUrl}/admin/openapi-v1/orders/<externalOrderNo>/deliver-current-cup"
curl -fsS -X POST \
  "${MockBaseUrl}/admin/openapi-v1/orders/<externalOrderNo>/mark-current-cup-taken"
```

`deliver-current-cup` changes the current `PICKING_UP` cup to `READY`.
`mark-current-cup-taken` changes the current `READY` cup to `COMPLETED`,
promotes the next staged cup to `PICKING_UP`, and fills available staging
capacity. Confirm the per-cup `items` array after each driver call; staging
capacity is shared by all non-terminal orders in the same `storeSn`, so other
cups can remain `QUEUED` when the four-cup capacity is occupied.

Use the following setup matrix before any transition:

| Scenario | Required setup |
|---|---|
| queued / waiting / 接单 / 待制作 | create or read the order; do not call `stage` |
| staged / pickup available / 制作完成并暂存 / 可取杯 | create order; confirm `QUEUED`; call `stage` once |
| capacity FIFO | create orders in store order; call `stage` after each create |
| pickup flow | call `stage`; call signed `/pickup`; verify `PICKING_UP`; call `deliver-current-cup`; verify `READY`; call `mark-current-cup-taken`; re-read `items` |
| terminal callback / manual complete | create order; call `stage` only when the scenario needs staged cups; use the transition driver afterward |

The `stage`, `deliver-current-cup`, and `mark-current-cup-taken` endpoints are
Development/Test drivers and are excluded from the published device-platform
contract. Their responses and callback items are test evidence for the Mock
state machine only.


## 6. Prove public ingress before sending the order callback

Run both checks and preserve status/body/path:

```bash
curl -fsS -i "https://<public-host>/health-status"
curl -fsS -i "${MockBaseUrl}/health"
```

The public response must be the Gateway health response. A response from the
Mock, connection refusal, timeout, or any `4xx/5xx` is `BLOCKED`.

The callback endpoint is:

```text
POST https://<public-host>/api/device/fulfillment/webhooks/openapi-v1/<profilePublicKey>
```

The Webhook requires valid JSON plus `X-Client-Id`, `X-Timestamp`, `X-Nonce`,
`X-Signature`, and `X-Callback-Event-Id`. The final header must exactly equal
the body's `eventId`. Send a signed probe only when a known fresh event and the
exact profile credentials are available. Generate the header and body event id
once from the same fresh value. Do not invent a signature or use a production
credential.


## 7. Select and transition the exact Mock order

Query only through the resolved local Mock endpoint:

```bash
curl -fsS "${MockBaseUrl}/admin/openapi-v1/state"
curl -fsS "${MockBaseUrl}/admin/openapi-v1/orders"
curl -fsS -X POST "${MockBaseUrl}/admin/openapi-v1/orders/<externalOrderNo>/stage"
curl -fsS -X POST "${MockBaseUrl}/admin/openapi-v1/orders/<externalOrderNo>/deliver-current-cup"
curl -fsS -X POST "${MockBaseUrl}/admin/openapi-v1/orders/<externalOrderNo>/mark-current-cup-taken"
curl -fsS "${MockBaseUrl}/admin/openapi-v1/callback-deliveries"
```

Map the supplied 66Cafe partner order to the exact platform
`externalOrderNo` in the current response. Confirm its current protocol status
before transition. The transition endpoint is a local test driver that models
the device platform reaching a terminal production result; it is not part of
the published device-platform contract.

### 7.1 Normal terminal transition

For `SUCCESS` or `FAILED`, configure only the settings block in
`tools/mocks/transition-openapi-v1-order.ps1`, then run:

```powershell
powershell -ExecutionPolicy Bypass -File .\tools\mocks\transition-openapi-v1-order.ps1
```

Use `SendCallback=$true` for public Webhook acceptance and `$false` only for
query-convergence diagnosis. Preserve every `404`, `409`, timeout, `5xx`, and
callback delivery error. `SUCCESS` and `FAILED` are terminal and opposite
terminal states return `409`.

### 7.2 Cancellation confirmation

Use this path for an explicitly requested business-cancel test or recovery of
an existing `Accepted`, `Unknown`, or `取消中` cancellation:

1. Map the supplied business order to the exact current `externalOrderNo` and
   confirm the current Mock order state before acting.
2. For a newly requested business-cancel test, submit once through the selected
   66Cafe owner-authorized endpoint. For recovery of an existing Accepted or
   Unknown request, reuse its request evidence and proceed to state/readback;
   do not resubmit cancellation. A 401/403 ends this path as BLOCKED; stop before
   login recovery or switching to another cancel endpoint. Preserve
   the response as the cancel-request evidence. `Accepted` is a 66Cafe Device
   operation result; this Mock's public cancel response itself is terminal
   `CANCELED`.
3. When the 66Cafe adapter has returned `Accepted` without a terminal callback,
   re-read the current Mock state. An already-CANCELED order proceeds directly
   to step 4 with zero transition calls; an opposite terminal state is BLOCKED.
   Use the Mock-only driver only if the current order is still non-terminal and
   the selected scenario explicitly includes simulated device confirmation:

   ```bash
   curl -fsS -X POST \
     "${MockBaseUrl}/admin/openapi-v1/orders/<externalOrderNo>/transition" \
     -H 'Content-Type: application/json' \
     -d '{"status":"CANCELED","reason":"用户取消","sendCallback":true}'
   ```

   `CANCELED` marks every Mock cup canceled and creates an
   `ORDER_TERMINAL` callback with `status=CANCELED`, `phase=CANCELED`, and
   `terminal=true`. Use `sendCallback=false` only to diagnose query
   convergence; it cannot prove callback acceptance.
4. Verify `/admin/openapi-v1/callback-deliveries` contains the matching event,
   result `Completed`, and an HTTP `2xx` response. A same-state admin
   transition returns idempotent state and does not create a new callback. For
   an already-terminal order whose callback failed or was exhausted, use the
   signed public query/events path or the 66Cafe cancellation confirmation
   operation; do not expect the transition endpoint to resend the callback.
5. Refresh the 66Cafe order projection or call the explicit cancellation
   confirmation endpoint when the prior result was `Unknown`.
6. Confirm the partner projection reaches `Confirmed` / `订单已取消`. For a
   succeeded payment, verify that the refund action appears only after this
   terminal confirmation. A local Mock `CANCELED` result alone is not a
   full-chain pass.

The cancellation transition is one-way. Repeating the same `CANCELED`
transition is state-idempotent and creates no new callback; switching a
canceled order to `SUCCESS` or `FAILED` returns `409 INVALID_TRANSITION`.

### 7.3 Silent device completion and Backoffice forced completion

Use this mode to model the device platform completing an order while the
partner receives no terminal Webhook, then require an operator to force-complete
the 66Cafe batch from Backoffice. This is a two-layer test:

1. Query `/admin/openapi-v1/orders` and record the current order and callback
   delivery history. The order must be non-terminal and the 66Cafe batch must
   retain its `orderSn` and `externalStoreSn`.
2. Drive the Mock-only test transition with no callback:

   ```bash
   curl -fsS -X POST \
     "${MockBaseUrl}/admin/openapi-v1/orders/<externalOrderNo>/transition" \
     -H 'Content-Type: application/json' \
     -d '{"status":"SUCCESS","reason":"设备现场已完成但未通知系统","sendCallback":false}'
   ```

   Require the response to show `status=SUCCESS`, `phase=COMPLETED`, and
   `terminal=true`. Verify that this transition added no new terminal callback
   delivery for the order. `sendCallback=false` is the authoritative control
   for this scenario; `CallbackEnabled=false` is a global callback setting and
   is not a substitute for the per-transition flag.
3. Resolve the current 66Cafe `batchId` from the authenticated order detail and
   call the management forced-completion operation with the existing permission
   boundary:

   ```text
   POST /api/device/fulfillment/remote-orders/{batchId}/manual-complete
   ```

   The request has no body. The backend validates tenant, vendor identity,
   adapter capability, `Processing`/`ReconcilePending` state, and a batch lock,
   then calls the signed device-platform owner endpoint:

   ```text
   POST /openApi/v1/owner/stores/{storeSn}/orders/{orderSn}/complete
   ```

4. Expect the Mock owner-complete call to return idempotent success for the
   already-`SUCCESS` platform order. Verify the 66Cafe batch reaches its local
   success state, the operation audit records forced completion, and no new
   terminal callback was created by this idempotent call.
5. For a browser acceptance run, confirm the Backoffice button was visible
   before the operation, the confirmation was submitted, and the refreshed
   order detail shows the converged terminal state. A Mock `SUCCESS` response
   alone does not prove management forced completion or partner convergence.

If the initial Mock order is already terminal, use a fresh order or record the
run as `BLOCKED`; do not treat an already-terminal response as evidence that
the silent-completion path was exercised.


## 8. Verify Mock, ingress, Device, and Backoffice

First verify Mock callback delivery:

```bash
curl -fsS "${MockBaseUrl}/admin/openapi-v1/callback-deliveries"
```

Require the expected event, `Completed`, and an HTTP `2xx` result. For a
direct public cancel or admin `CANCELED` transition, the expected event is
`ORDER_TERMINAL` with `CANCELED` and all cup items canceled. Scenario-specific
fixtures must be judged against their actual `items` payload. When delivery
fails, use the signed public
`GET /openApi/v1/orders/{externalOrderNo}` protocol endpoint to prove the
partner's allowed query-compensation path, then use the explicit 66Cafe cancel
confirmation operation. Do not infer `Confirmed` from a local Mock query.

If logged-in browser verification was explicitly requested, use the current
supported browser/test-context workflow. Resolve the operator URL from
`service health --service backoffice-admin --json` or the runtime contract;
preserve its exact origin. Reuse the approved existing user session. Login or
auth-state recovery follows its own authorization and supported entry point;
401/403 ends the current path. Do not run retired Web test-control or Playwright
auth-state setup commands. E2E retains its separate machine Credential Bridge
gate and current `src/testing/AGENTS.md` admission requirements.

Initialize the browser binary using the `browse` skill preamble, navigate to
the health endpoint's exact origin, and confirm the authenticated session:

```bash
$B goto <backoffice-admin-endpoint>
$B snapshot -i
$B text
$B console --errors
$B network
```

The persistent browse context may still require interactive login after auth
state refresh. In that case invoke `browse handoff`, wait for the user to
complete login, then invoke `browse resume` and confirm the authenticated page
before continuing. Never put credentials in the skill or command line. After
login, open the Device/Remote Order or fulfillment detail view for the exact
order and capture a screenshot:

```bash
$B screenshot test-reports/webhook-evidence/<runId>-backoffice.png
```

Require UI evidence that the partner received the platform Webhook or that the
partner order reached the expected terminal projection. Also collect API/log
evidence that the 66Cafe Device RemoteOrder/ExecutionAttempt records the
external platform result. A successful Mock transition proves only the
device-platform simulator's terminal behavior; full-chain completion requires
the separate partner ingress and reconciliation evidence.


## 9. Evidence and verdict

Write a run-scoped report containing `wtId`, `runId`, `portMapJson`, Mock/Gateway
endpoints, FRP mapping, exact callback path, order number, transition result,
Mock delivery record, ingress signature/ack evidence, Device reconciliation,
and Backoffice screenshot path. Redact secrets.

Use these verdicts:

- `DONE`: all requested layers pass, including HTTPS public callback and
  browser verification when asked;
- `DONE_WITH_CONCERNS`: transition passes but an optional requested evidence
  layer is unavailable and is explicitly recorded;
- `BLOCKED`: any required runtime, infra, auth, protocol, FRP, credential,
  ingress, order, Device, or browser gate fails;
- `NEEDS_CONTEXT`: exact order, target status, profile key, or login context is
  missing.

Do not claim E2E completion from health checks or a local Mock transition.


## Endpoint reference (GET reads; POST requires scenario authorization)

```text
GET  <MockBaseUrl>/health
GET  <MockBaseUrl>/admin/openapi-v1/state
GET  <MockBaseUrl>/admin/openapi-v1/orders
POST <MockBaseUrl>/admin/openapi-v1/orders/{externalOrderNo}/stage
POST <MockBaseUrl>/admin/openapi-v1/orders/{externalOrderNo}/deliver-current-cup
POST <MockBaseUrl>/admin/openapi-v1/orders/{externalOrderNo}/mark-current-cup-taken
POST <MockBaseUrl>/admin/openapi-v1/orders/{externalOrderNo}/transition
  body: {"status":"SUCCESS"|"FAILED"|"CANCELED","reason":"...","sendCallback":true|false}
GET  <MockBaseUrl>/admin/openapi-v1/callback-deliveries
POST <66CafeBaseUrl>/api/device/fulfillment/remote-orders/{batchId}/manual-complete
GET  <PublicHttpsBaseUrl>/health-status
POST <PublicHttpsBaseUrl>/api/device/fulfillment/webhooks/openapi-v1/{profilePublicKey}
```
