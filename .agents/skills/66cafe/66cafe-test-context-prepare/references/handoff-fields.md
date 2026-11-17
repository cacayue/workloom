# Test Context Handoff Fields

Use this reference when writing or consuming
`.gos/test-contexts/{contextId}/environment-context.json`.

## Member points refund prerequisites

The `member-points-refund` scenario consumes this existing v2 handoff through
`E2E_TEST_CONTEXT_PATH` (absolute path), plus the existing `touch-full-chain` manifest.
Both bind the current run and tenant. Keep `identity.tenantId` and
`businessData.verifier.datasetId` explicit. Require these capability entries before
marking the context READY:

| semanticIdentity | resolvedIdentifier | Additional proof |
| --- | --- | --- |
| `machine/OrderBenefits` | Actual configured client ID | `source=actual-consumer`, `resourceStatus=200`; tenant point-policy read through the configured Benefits consumer |
| `machine/Settings` | Actual configured client ID | `source=actual-consumer`, `resourceStatus=200`; authorized Settings secret snapshot read; record presence/hash only |
| `payments/mock-alipay` | Selected Mock channel | Verify its signing configuration through the existing Settings path |
| `fulfillment/openapi-v1` | Prepared Mock HTTP origin | `manualTransition=true`, exact manifest `deviceId`, `skuId`, `bindingId`, `channelProfileId`; no automatic completion before the scenario transition |
| `refund/controlled-provider/new-order` | Independent controlled refund provider base URL | `acceptsNewOrders=true`, `signatureVerified=true`; enabled local/Test provider and matching runtime configuration; a prior-order-only oracle is insufficient |

Each capability retains `status=passed` and `{command,artifactPath,observedAt}` evidence.
Use an absolute artifact path. The sanitized JSON artifact contains `status`, `runId`,
`tenantId`, `datasetId`, `gatewayOrigin`, `semanticIdentity`, `resolvedIdentifier` and the
additional fields above. Values come from observed commands/current configuration;
never create positive proof from a template, an E2E client token or old-run evidence.
Machine probes require the actual consumer's secure configuration and existing
read-only resource path; skip them when credentials/runtime are deferred.

The manifest must select `fulfillment.profile=adapterRef=openapi-v1`,
`channelCode=openapi-v1-http`, a bound channel profile and the selected SKU. The scenario
rechecks the device binding and SKU mapping before writes. It also checks the ordinary
member's Active relationship, effective point policy and the operator's
`Order.RefundApproval.Read/Approve`, `Benefits.PointPolicy.View`,
`FulfillmentIntegration.Channel.View` and `FulfillmentIntegration.PlatformBinding.Manage`.
The binding read currently requires the last permission. These are scenario-specific
checks; the reused `rewards-operator` profile's ten original required permissions
remain unchanged. Missing preparation is `BLOCKED_ACCOUNT` or `BLOCKED_DATA` before
any transaction. Provider health alone does not establish signing or settlement readiness.

Use `test:control mutate prepare-test-identities --app backoffice-admin --profile
rewards-operator --run-id <current-run> --scenario member-points-refund --ownership-record
<task-scoped-record>` for the approved permission union. The ownership receipt must
contain all fifteen role permissions; preserve zero direct user grants and a distinct
preparation caller. PermissionManagement updates replace the role permission set:
send the complete approved union and read it back before using the operator.

The task provider is `tools/mocks/controlled_refund_provider.py`. Supply `--rule`,
`--ledger`, `--audit`, `--bind` and `--readiness`; read its actual port from readiness.
Its signing key comes only from `Order__ControlledRefundProvider__SigningKey`.
Pin the settlement rule to the selected tenant, channel, currency and independently
observed amount. A different rule cannot reopen an existing ledger. Preserve provider
signature self-test receipts separately from the product refund's evidence.

## Required top-level fields

| Field | Required content |
| --- | --- |
| `schemaVersion` | `2` |
| `contextId`, `generatedAt`, `contextPath` | Invocation identity and proposed or actual handoff path |
| `environment`, `request` | Resolved request, including `runtimeFrontends`, `requiredApps`, and requested capabilities |
| `runtime` | `status`, `runId`, frontend results required by the selected surface and actual executor, required application results, safe endpoints, and evidence |
| `identity` | Normalized semantic identity, execution profile, tenant context/name, status, and safe auth-state reference |
| `businessData` | Mode, verifier inputs, status, capabilities, missing capabilities, and evidence |
| `browserControl` | Status, `checkedAt`, setup or command evidence, and recovery |
| `browserSession` | Status, managed reference, `verifiedForRunId`, `checkedAt`, and optional `expiresAt` |
| `readiness` | Terminal status, `reasonCode`, blocker, and next action |
| `executionScope`, `e2eStatus` | `PRECONDITION_ONLY` and `E2E_DEFERRED_BY_REPOSITORY_POLICY` |

## Component status and evidence

Use `passed`, `blocked`, `missing`, `unknown`, or `not_run` as appropriate. A terminal
short-circuit keeps later components at `not_run`. Each evidence entry is:

```json
{
  "command": "repository command or browser operation",
  "artifactPath": "sanitized local evidence path",
  "observedAt": "UTC timestamp"
}
```

The handoff may expose operational fields such as service state, run ID, endpoint, profile
name, tenant name, safe identifiers, and artifact paths. It excludes connection strings,
credentials, tokens, cookies, headers, and storage-state content.

For Local browser preparation (including an omitted `request.verificationSurface`), `runtime.frontends` includes `backoffice-admin` and `touch-console`. Each entry
records `availability`, HTML/Vite health, endpoint, and `verifiedForRunId`. A failed Local
frontend adds `readiness.failedFrontends` and uses
`reasonCode=REQUIRED_FRONTEND_UNHEALTHY`.

For explicit `request.verificationSurface=api`, record only the declared runtime dependencies; browser components may remain `not_run` with `reasonCode=NOT_REQUIRED_FOR_API` when the actual executor has no browser dependency. Runtime, protected-resource identity and requested data/capability evidence remain mandatory. API READY proves no browser session; a browser consumer must prepare its missing components before use. Existing browser-based executors retain their actual frontend and session requirements.

## Minimal blocked handoff

```json
{
  "schemaVersion": 2,
  "contextId": "ctx-local-20260909T010203Z",
  "runtime": { "status": "not_run", "runId": null, "evidence": [] },
  "identity": { "status": "not_run" },
  "businessData": { "status": "not_run", "capabilities": [] },
  "browserControl": { "status": "blocked" },
  "browserSession": { "status": "not_run" },
  "readiness": {
    "status": "BLOCKED_BROWSER_CONTROL_PLANE",
    "reasonCode": "CDP_UNAVAILABLE",
    "nextAction": "Restore the bundled Browser same-tab CDP capability and repeat the capability check."
  },
  "executionScope": "PRECONDITION_ONLY",
  "e2eStatus": "E2E_DEFERRED_BY_REPOSITORY_POLICY"
}
```
