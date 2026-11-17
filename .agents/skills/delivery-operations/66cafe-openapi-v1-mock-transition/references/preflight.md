# Read-only preflight and identity contract

Run from the **execution worktree**, using its configured Python interpreter.
A Skill loaded by absolute path from another checkout does not move execution
or synchronize that checkout's files. Record both paths and revisions; never
copy/merge a different Skill or runtime implicitly.

## Runtime and dependency gate

Use `runtime status --json`, then `service health --service gateway --json`
and `service health --service mock-production-platform --json`. Record current
`wtId`, `runId`, `portMapJson`, endpoint and command exit codes. Require one
consistent contract and ready/healthy services. Run `dependency probe --json`
or reuse its passing evidence for that unchanged runtime. A stale contract,
failed probe or missing required service is BLOCKED. `runtime prepare`, recovery,
rebuilds, restarts and FRPC setup remain separately scoped actions; they are
absent from this read-only preflight.

## Choose the actual caller

The retired `test-data preflight` combined dataset/runtime and machine auth.
The supported replacement separates runtime/dependency observations from
resource authorization. Select the identity used by the requested operation;
record it in the report. This revises the former universal machine gate for
manual user-session operations (Bug #433). Machine callers and E2E retain
machine credential and authorization gates; a user session cannot replace them.
`business-data auth-check` is a protected-test-v2 bootstrap gate and does not
substitute for either path.

### Machine / Credential Bridge consumers

```bash
"$DEV_PYTHON" tools/dev-cli/dev.py auth preflight --identity machine --json
```

Requires explicit `E2E_TEST_DATA_CLIENT_ID=E2E_TestData` and
`E2E_TEST_DATA_CLIENT_SECRET` from the approved environment or
`.config/services.json` at `environments.local.variables`. Explicit environment
inputs take precedence; the loader selects only these machine identity keys. No development-default secret,
bearer override, password grant or alternate identity is used in this mode.
The existing resolver requests the unchanged `TEST_DATA_CLIENT_SCOPES` from the
runtime AuthServer. It then GETs Gateway
`/api/saas/tenants?MaxResultCount=1` without a tenant override. Require HTTP 200
and an `items` array, including an empty array. Token issuance alone fails the
gate. `Saas.Tenants` resource authorization has the same meaning as the former
auth probe; target profile/order permissions still need their own reads.

### Existing manual operator session

For a manual browser workflow, keep the approved session inside the application.
Use its normal authenticated request client to read application-configuration,
then the exact target profile, in that same tenant context. Require the HTTP 200,
authenticated user/GUID, currentTenant, profile ID and tenant ID checks below.
Persist only those safe fields, statuses and runtime/tab identity; do not export
the bearer, cookies, full response bodies or diagnostic captures. Record this as
`manual-session-resource-read`; it does not claim a CLI preflight was run.
Missing fields, redirects or 401/403 block the path. This browser route applies
only to the manual caller; machine/E2E callers retain their own gate.

For a CLI consumer, inject the already approved session bearer into `TEST_DATA_BEARER_TOKEN` through
the approved credential/session bridge. Keep it in memory/environment; never
put the token in arguments, reports or source, or extract it from diagnostic
captures. Missing/expired session requires the existing authorized login flow;
this preflight never logs in or falls back to a machine/password grant.

Resolve the exact tenant and `channelProfileId` from the authorized binding or
existing order evidence before calling. When only an order identifier is known,
allow bounded authenticated GETs of that exact order/batch/binding to resolve the
profile ID. Use the approved session bearer directly, preserve tenant context,
reject redirects and stop on 401/403, missing or ambiguous ownership. These
reads do not authorize signed platform requests, transitions or replacement
orders. CLI consumers run the profile preflight immediately after resolution:

```bash
"$DEV_PYTHON" tools/dev-cli/dev.py auth preflight --identity session \
  --tenant-id <tenantId> --channel-profile-id <channelProfileId> --json
```

First require HTTP 200 application-configuration with an authenticated user,
a valid user GUID and the requested currentTenant ID. Then require HTTP 200
on the exact profile GET with `__tenant`, matching returned
profile ID and tenant ID. The server enforces
`FulfillmentIntegration.Channel.View`. This proves the selected read permission;
subsequent order reads and owner operations keep their endpoint-specific
permission checks. A successful profile read does not authorize a transition.

## Output and failure contract

The command supports the prepared **local loopback runtime** only. Remote or
protected TEST execution retains its existing supported control plane.
Both paths return JSON with `auth.status=passed|failed`, `auth.mode`, runtime
`wtId/runId`, and resource status/path/required permission when reached.
Exit 0 requires `auth.status=passed`; exit 1 blocks a failed prerequisite;
invalid CLI arguments exit 2. No resource body, bearer, secret, cookie or OAuth
error body is emitted. Redirects are rejected. Repeating the command is read-only
for business data; the machine path issues a short-lived token. It writes no
files; redirect sanitized stdout to run-scoped evidence if needed.

## Credential association and callback ownership stay separate

`credentialAssociation=NOT_VERIFIED` always. This command never reads, prints,
hashes or compares Mock/profile secrets. Require a secure-store attestation or
an existing approved check binding the actual Mock process credential-set
reference/version and ClientId to the target profile's ApiCredentialRef,
CallbackCredentialRef and credential version. A reference's spelling, a masked
secret, a healthy port or unrelated historical callback cannot prove a match.
Without such a safe check/evidence, block signed Mock requests and transitions;
name the credential owner and missing association evidence. Do not create an
order, rotate credentials, restart Mock or switch channels to obtain proof.

Read the target profile: active `adapterRef=openapi-v1`, exact profilePublicKey,
base URL and approved client/credential references. Read effective Mock callback
configuration through a secret-safe projection. Correlate its exact receiver
path/profile with the target binding, tenant, store and existing order/batch.
Callbacks from another tenant/profile/order do not satisfy this run. An actual
matching event must prove signed receiver processing and downstream Order/Device
convergence before a callback-success verdict. Preserve HTTPS scope, eventId,
terminal idempotency, HMAC and existing failure-closed rules.
