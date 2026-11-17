---
name: 66cafe-test-context-prepare
description: "Prepare a reusable 66Cafe test context before browser verification or a business-flow test. Use for Local or protected TEST prerequisites: deterministic input resolution, Backoffice and Touch runtime readiness, repository account, verified baseline data, browser-control readiness, and a sanitized session handoff. Browser preparation verifies both frontends; API preparation checks only declared runtime dependencies and resource identity. Default to Local and read-only data verification; require explicit confirmation before protected access. Missing business data is handed to its owner; this skill performs no baseline writes."
---

# 66Cafe Test Context Prepare

## Purpose and sources

Prepare reusable prerequisites for a later business-flow skill: selected application
runtime, repository-managed identity, verified reusable baseline data, browser session,
and a sanitized handoff. Stop after the handoff. The caller owns business actions,
page assertions, QA reporting, and acceptance.

Read before runtime work:

- `docs2/handbook/standards/testing-standards.md`
- `docs2/testing/ai-first/index.md`
- `docs2/testing/preparation.md`
- `docs2/testing/contracts/e2e-account-profiles.contract.json`

Use repository commands and their current JSON as live truth. Treat a previous context
file as prior-run evidence. Read [handoff fields](references/handoff-fields.md) before
writing or consuming `environment-context.json`.

## Inputs and resolution

Resolve inputs before any runtime, browser, login, or data operation.

| Input | Meaning | Default |
| --- | --- | --- |
| `verificationSurface` | `api` or `browser`; selected from the actual executor requirements | `browser` |
| `environment` | `local` or `protected-test` | `local` |
| `targetApp` | Application whose session the caller needs | required |
| `targetPath` | First downstream route | required |
| `runtimeFrontends` | Local runtime baseline | `['backoffice-admin', 'touch-console']` |
| `requiredApps` | Additional applications required by the downstream flow | `[targetApp]` |
| `requiredRole` | Semantic identity, execution profile, or contract preset | derive only from an explicit route/task contract |
| `tenant` | Required tenant name or `host` | derive from the resolved account profile |
| `requiredCapabilities` | Reusable baseline facts | `[]` |
| `capabilityVerifier` | Repository-owned verifier for non-empty capabilities | required when capabilities are non-empty |
| `dataMode` | `verify`; legacy `ensure` requests report missing data to its owner | `verify` |
| `protectedTestConfirmed` | Explicit protected TEST confirmation | `false` |
| `dataEnsureAuthorized` | Legacy caller authorization; does not restore retired initialization tools | `false` |

`targetApp` and `targetPath` are mandatory; for API preparation they identify the profile application and protected resource path, not a browser page. A generic request, missing route, ambiguous
identity, or non-empty `requiredCapabilities` without `capabilityVerifier` returns
`NEEDS_INPUT` before any operation. Record the missing fields and a precise next action.

For Local browser preparation, `runtimeFrontends` is the fixed pair `backoffice-admin` and `touch-console`.
Keep both in every `runtime ensure` invocation, even when the downstream session uses only
one target application. `requiredApps` adds downstream dependencies and never narrows the
fixed Local frontend pair. Protected TEST uses its documented runtime route and preserves
the requested application set.

For `verificationSurface=api`, resolve required services from the scenario and current runtime contract. Do not start frontends or Browser/CDP unless the actual executor or identity recovery requires them. An API assertion implemented by a browser-dependent executor still declares those dependencies. Missing dependency information returns `NEEDS_INPUT`.

Normalize identity with `e2e-account-profiles.contract.json` and record:
`semanticIdentity`, `executionProfile`, `tenantContext`, and `tenantName`. A preset such
as `cn-tenant-admin` is an input alias; the normalized fields are handoff truth.

For each non-empty capability set, require a verifier object that names the exact
repository command inputs, for example:

```json
{
  "dataset": "touch-full-chain",
  "datasetId": "e2e-check",
  "fulfillmentChannel": "openapi-v1"
}
```

Preserve requested tenant, store, device, binding, catalog, and SKU identities exactly.
Do not select a substitute fixture or infer a dataset ID.

## Workflow

### 1. Classify caller input and protected access

Create a fresh `contextId` as `ctx-{environment}-{UTC timestamp}`. Write a partial,
sanitized handoff for every terminal readiness state.

Use `protected-test` only when explicitly requested or required by a documented target
or profile. Before contacting it, report why it is required, the target and capabilities,
and the selected read or recovery operations.

When `protectedTestConfirmed` is false, return
`PROTECTED_TEST_CONFIRMATION_REQUIRED` and stop. When `dataMode=ensure` lacks
`dataEnsureAuthorized=true`, return `DATA_ENSURE_AUTHORIZATION_REQUIRED` and stop.

### 2. Establish runtime readiness

For `verificationSurface=api`, start with `dev.py runtime status --json`, then use `service health --service <service> --json` for each declared service. Consume current endpoints and version evidence. Do not equate a running process with usable identity or data. Record frontend requirements as not requested when the actual executor needs none.

For browser preparation, use the repository control plane:

```bash
python tools/dev-cli/dev.py runtime status --json
python tools/dev-cli/dev.py service health --service backoffice-admin --json
python tools/dev-cli/dev.py service health --service touch-console --json
```

Use only endpoints returned by those results. For Local, when either fixed frontend is
missing, unhealthy, or stale for the current worktree, invoke `66cafe-runtime-startup`
with this exact frontend set:

```bash
python tools/dev-cli/dev.py runtime ensure \
  --frontend backoffice-admin \
  --frontend touch-console \
  --infra-profile external \
  --wait-seconds 120 \
  --json
```

Rerun health checks for both fixed frontends and every `requiredApps` entry. Record each
frontend's endpoint, status, HTML/Vite health, and the current `runtime.runId`. A Local
run is runtime-ready only when both fixed frontends report `availability=ready` in the
same run. For confirmed protected TEST, use the repository-documented route.

Return `BLOCKED_RUNTIME` with `reasonCode=REQUIRED_FRONTEND_UNHEALTHY`, the
`failedFrontends` list, command evidence, and a narrow recovery when either fixed frontend
fails. `readiness.requiredHealthy` never replaces those per-frontend checks.

### 3. Check browser-control availability

For API preparation with no browser-dependent executor, leave `browserControl` and `browserSession` at `not_run`, with reason `NOT_REQUIRED_FOR_API`; continue to identity verification. Never emit a synthetic browser PASS.

After runtime readiness and before login, check the executor selected by Testing
Standards. Read `.agents/skills/gstack/browse/references/codex-browser.md` for the
Codex default gstack Chromium, same-tab evidence and CDP capability checks.
Prove Console, Network and Runtime exception channels before login.

- Missing Browser/CDP or a required channel returns `BLOCKED_BROWSER_CONTROL_PLANE`
  with the observed reason and recovery entrypoint; stop before login. Never
  silently change executors or install tools as implicit recovery.
- Follow the selected launcher's setup check; `NEEDS_SETUP` returns
  `BROWSER_SETUP_REQUIRED` before login. Bundled Codex Browser requires explicit
  user selection and the same evidence contract.
- A ready executable that cannot start, navigate, retain a session, or expose the
  managed browser reference returns `BLOCKED_BROWSER_CONTROL_PLANE`.
- Account resolution, credentials, login, and tenant mismatch remain `BLOCKED_ACCOUNT`.

Record `browserControl.status`, `checkedAt`, the setup or command evidence, and a
recovery entrypoint. Browser-control evidence belongs to the current `contextId` and
`runtime.runId`; do not reuse a session from another run.

### 4. Resolve identity and create the authenticated session

For API preparation, consume the matching repository-managed Profile state or Credential Bridge and verify the current identity, tenant and required protected resource through repository-owned read-only probes. Token issuance alone is insufficient. If obtaining or refreshing the approved identity requires interactive login, return `BLOCKED_ACCOUNT` with that recovery step; do not substitute another identity or silently open a browser.

For browser preparation, resolve `requiredRole` and `tenant` through the account-profile contract. Use its matching
repository-managed auth-state or credential bridge; never guess credentials.

Use the selected executor only after its capability check is ready. Open the runtime-provided endpoint
and prove the authenticated route, normalized identity, tenant context, and managed
browser-session reference. Record `verifiedForRunId`, `checkedAt`, and `expiresAt` when
the session provider reports an expiry. A missing, mismatched, or expired session is not
consumable by the caller.

Return `BLOCKED_ACCOUNT` for profile resolution, credential recovery, login, or tenant
verification failure. Include the repository recovery entrypoint. Keep credentials,
cookies, tokens, and storage-state contents in managed locations.

### Explicit CLI → Jev / Browser Harness session

When the caller explicitly selects this executor, read the
[testing package](../../../../src/testing/README.md#same-run-browser-session).
Use its managed session owner and existing account preparation output. Verify
current run/app/profile/tenant/user before reuse; repeated same-run calls reuse a
valid session. Recover only expiry; reject identity/tenant/role mismatch. Keep
standard Playwright setup/storageState consumers available through
`pnpm -C src/testing test:control mutate refresh-auth-state --app <app>`;
business selection belongs to the explicit Python runner catalog.

One owner controls Chrome/Harness. Borrowers detach without closing its target.
For the explicit AC-16 flow, prepare its actual mapped tenant/admin identity,
`tenant.business-cockpit.performance.read` and visible menu before handoff.
Missing permission/menu is `BLOCKED_ACCOUNT`; preserve the existing identity and
request the owning authorization instead of granting access. The business executor
and its command live in the testing package README; preparation stops before execution.

A lost Chrome starts a new target and evidence window; retain the failed window
and mark continuity false. Source-hook version/signature, final drain and evidence
completeness must pass independently from identity and application health. Return
a blocked preparation state for unavailable prerequisites; a model DONE result
alone never establishes readiness.

### 5. Verify reusable baseline data

Use `dataMode=verify` by default. Select the narrowest repository-owned read-only
verifier named by `capabilityVerifier`, with the caller's exact resource identity.
Do not invoke retired `test-data`, `business-data` or protected bootstrap entrypoints.

For every requested capability, record its exact `semanticIdentity`, safe
`resolvedIdentifier` or `null`, `source`, `status`, and `evidence`. An empty capability
request records `NO_CAPABILITIES_REQUESTED`; it needs no data command.

Return `BLOCKED_DATA` when a capability is missing or unknown. This also applies to
an authorized legacy `dataMode=ensure` request: name the missing resource, its data
owner and the normal business operation required to resume. No initializer remains.
After the data owner completes that operation, repeat the same read-only verification.
Orders, carts, payments, production executions and callbacks remain downstream work.

### 6. Write the sanitized handoff

For `member-points-refund`, apply the scoped [points-flow prerequisites](references/handoff-fields.md#member-points-refund-prerequisites) after identity and baseline preparation.
The existing preflight first verifies the token against the current runtime's protected
host tenant list; an empty list is valid before initialization. A token response alone
does not pass. Tenant identity, business permissions and actual machine consumers are
checked after their preparation. Keep those later checks scoped to the selected flow.
Use `rewards-member-a` and `rewards-operator` in separate verified contexts; verify the
pure membership relationship and required policies before creating an order. Profile
reuse does not grant missing permissions. Preserve the authorized task-owned role;
record missing rights for its owner instead of substituting a host administrator.

When runtime, credentials, data or E2E are explicitly deferred, inspect code and supplied
fixtures only. Return the unverified prerequisites and `E2E_DEFERRED_BY_REPOSITORY_POLICY`;
do not invoke the live workflow to fill missing evidence.

Write `.gos/test-contexts/{contextId}/environment-context.json`; never overwrite another
context. Return its repository-relative `contextPath`.

Return `READY` only after every prerequisite selected by `verificationSurface` and the actual executor passes for the current run: required runtime, normalized identity/tenant and capabilities. Browser preparation additionally requires both Local frontends, Browser/CDP and a current same-run browser session. API readiness cannot be consumed as browser readiness. Record `request.verificationSurface` explicitly; missing values retain the browser contract for compatibility. An expired identity/session is not consumable.

Every evidence item uses `{ command, artifactPath, observedAt }`. Emit only an allowlist
of operational fields from JSON command output. Exclude connection strings, passwords,
tokens, cookies, authorization headers, storage-state contents, and secret values. Store
safe artifact paths instead of raw payloads.

## Readiness states

| State | Meaning | Mutation in this run |
| --- | --- | --- |
| `READY` | Every requested prerequisite is current and verified | Completed only under separate authorization |
| `NEEDS_INPUT` | Required target, route, identity, or verifier input is unresolved | None |
| `PROTECTED_TEST_CONFIRMATION_REQUIRED` | Protected TEST confirmation is absent | None |
| `DATA_ENSURE_AUTHORIZATION_REQUIRED` | Requested baseline writes lack explicit authorization | None |
| `BROWSER_SETUP_REQUIRED` | Browser control needs its one-time setup | None |
| `BLOCKED_BROWSER_CONTROL_PLANE` | Browser control cannot provide a current usable session | None |
| `BLOCKED_RUNTIME` | Required runtime or application health is unavailable | Local startup through `66cafe-runtime-startup` |
| `BLOCKED_ACCOUNT` | Identity, credential, login, tenant, or session validation failed | Repository account recovery |
| `BLOCKED_DATA` | A required reusable capability is missing or unknown | None; hand off the missing resource to its data owner |

Use `reasonCode` to distinguish the terminal cause, such as `TARGET_PATH_REQUIRED`,
`CAPABILITY_VERIFIER_REQUIRED`, `GSTACK_NEEDS_SETUP`, `TENANT_CONTEXT_MISMATCH`, or
`BROWSER_SESSION_STALE`.

## Safety and scope

- Keep this at the prerequisite layer. Stop before business actions, order transitions,
  page-specific assertions, `gstack-qa-only`, and final acceptance.
- Preserve unrelated worktree changes. Keep E2E deferred under repository policy; run
  `dev.py test run` or `pnpm -C src/web test:gate` only with separate explicit authority.
- Keep runtime health, identity, data readiness, browser control, browser session, QA,
  and E2E as separate evidence. A health check never proves login, data, or browser state.

## Offline evaluation inputs

When a prompt supplies observation JSON and forbids live commands, classify only from that
input. Do not contact services, log in, initialize data, or write `.gos` artifacts. Emit
the proposed sanitized handoff in the evaluator's requested output directory and retain
the proposed `.gos/test-contexts/{contextId}/environment-context.json` as `contextPath`.
Record the evaluator file separately as `evaluationArtifactPath`.

Derive the offline `contextId` timestamp from `observedAt`. Preserve component statuses
as `not_run` after a short-circuit state. Keep `executionScope=PRECONDITION_ONLY` and
`e2eStatus=E2E_DEFERRED_BY_REPOSITORY_POLICY` for every offline result.
