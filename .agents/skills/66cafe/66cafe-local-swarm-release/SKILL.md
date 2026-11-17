---
name: 66cafe-local-swarm-release
description: Inspect, release, observe, or roll back the current 66Cafe test Swarm deployment through deploy/swarm2. Use whenever a user asks about test Swarm readiness, Registry image deployment, Swarm release manifests, release verification, rollback, or inspection URLs. Use the legacy dev-cli release route only when the user explicitly requests a Docker Desktop local image-release rehearsal.
---

# 66Cafe Swarm Release

Use the current `deploy/swarm2` lifecycle for the test Swarm deployment. It
creates the fixed service databases during a release, deploys immutable image
references, then records route and migration evidence. Business data is
maintained by its data owner through normal authorized business operations.

Treat these files as command and operational truth:

- `deploy/swarm2/swarm_cli/main.py`
- `deploy/swarm2/swarm_lifecycle/constants.py`
- `deploy/swarm2/swarm_cli/adapters/databases.py`
- `deploy/swarm2/swarm_cli/adapters/verify.py`
- `deploy/swarm2/assets/config/.env.example`
- `.gitlab/ci/release.yml`

## Select The Route

Choose one route before changing state.

| User intent | Route | Entry point |
| --- | --- | --- |
| Read test Swarm readiness, active state, or a prior release | `inspect` | `swarm2 self-check` and `preflight` |
| Deploy selected or full immutable images to the test Swarm | `release` | `swarm2 release` |
| Recheck one release with its manifest and built-image artifact | `observe` | `swarm2 observe` |
| Restore the digests recorded by one release manifest | `rollback` | `swarm2 rollback` |
| Create service databases and apply migrations | `release` | Release-owned database gate and service migrations |
| Explicit Docker Desktop local image-release rehearsal | `legacy-local` | `dev.py release` |

Keep release and rollback as separate explicit
authorizations. Preserve manifests and evidence after every failure.

## Inspect

Read the runtime control plane before deriving endpoints or local topology:

```powershell
python tools/dev-cli/dev.py runtime status --json
python -m deploy.swarm2.swarm_cli.main self-check
python -m deploy.swarm2.swarm_cli.main preflight
```

Report `READY` only when `preflight` exits `0`. A failed preflight reports the
missing variable or Swarm resource name and remains `BLOCKED`.

The current preflight requires these release inputs:

- `IMAGE_PREFIX`, `CI_COMMIT_SHA`, `STACK_NAME`
- `REGISTRY_HOST`, `REGISTRY_USERNAME`, `REGISTRY_PASSWORD`
- `66cafe-openiddict-pfx-v20260728` as an existing Swarm Secret

The database lifecycle additionally requires `POSTGRES_HOST`, `POSTGRES_PORT`,
`POSTGRES_USER`, and `POSTGRES_PASSWORD`. Use hostnames that are reachable
from both the Swarm Tasks and the Docker PostgreSQL client.
`POSTGRES_BOOTSTRAP_HOST` may override `POSTGRES_HOST` for the
physical-database gate. Keep all values in protected environment storage;
report key names and failure classes only.

## Release

`release` consumes the CI-built immutable image artifact. It has the fixed
lifecycle:

```text
preflight -> ensure_databases -> take_baseline -> deploy
-> wait_convergence -> verify_routes -> verify_migrations
```

`ensure_databases` idempotently creates and probes these ten physical
databases: `backend_Administration`, `backend_BlobStoring`,
`backend_Identity`, `backend_Language`, `backend_Saas`, `coffee_device`,
`coffee_order`, `coffee_organization`, `coffee_product`, and
`coffee_settings`. Application-owned migrators create schemas during service
startup. Never replace this with manual schema SQL.

Use the CI-equivalent command, passing a real artifact and a run-scoped
manifest path:

```powershell
python -m deploy.swarm2.swarm_cli.main release `
  --selected "<space-separated-targets>" `
  --built-images "<absolute-path-to-built-images.json>" `
  --manifest "deploy/swarm2/manifests/releases/release-v2-<run>.json"
```

Omit `--selected` only when the artifact deliberately contains the full target
set. Capture the manifest path emitted by the command. `completed` is the only
successful terminal lifecycle state.

When migration verification reports `MIGRATION_VERIFY_FAILED`, keep the
manifest and stop before business-data. Report the failing stage, database,
and artifact path for code repair or environment recovery.

## Observe And Roll Back

`observe` is read-only and requires the manifest and matching build artifact:

```powershell
python -m deploy.swarm2.swarm_cli.main observe `
  --manifest "<release-manifest.json>" `
  --built-images "<built-images.json>" `
  --report "<run-scoped-observation.json>"
```

Use rollback only with the source release manifest explicitly authorized by
the user:

```powershell
python -m deploy.swarm2.swarm_cli.main rollback "<release-manifest.json>"
```

The release manifest determines rollback eligibility and previous digests.
Keep both source and rollback manifests as evidence.

## Business Data Boundary

The business bootstrap CI job, fixed profiles and dedicated initializer are retired.
Release still owns physical database creation, migrations, deployment and verification.
Existing data, member-program receipts and historical evidence remain intact.
Missing business data belongs to its data owner and normal authorized business operations.
Use `auth payment-readiness --tenant-id <tenant-id>` for dedicated-reader signing
checks; it does not prove payment, fulfillment or channel readiness.
See `docs2/operations/dev-cli/business_data.md` for signing recovery and remote retirement.

## Legacy Local Rehearsal

Use this route only for the prior Docker Desktop simulator. Its command truth
remains `tools/dev-cli/commands/release.py` and
`tools/dev-cli/core/delivery/local_release.py`:

```powershell
python tools/dev-cli/dev.py runtime status --json
python tools/dev-cli/dev.py runtime prepare --infra-profile external --json
python tools/dev-cli/dev.py dependency probe --json
python tools/dev-cli/dev.py release preflight --json
python tools/dev-cli/dev.py release run --edge-port 18080 --changed-from <git-baseline> --json
```

The first three commands establish the current local Infra contract. Compare
their `infra.connections` host/port values with the values in
`.config/services.json` → `environments.local-release.variables`. This
rehearsal environment stays separate from `environments.local`; its PFX path
uses `.config/certificates/` or an approved external reference. When values
differ, update only the
controlled local release configuration from the approved Infra inventory, then
repeat `runtime prepare`, `dependency probe`, and `release preflight`. A TCP
probe failure is a configuration gate; do not select a different port by
scanning listeners.

Before `release run`, require these preflight checks:

- `dependencies.postgresql`, `dependencies.redis`, and `dependencies.rabbitmq`
  are `pass` with the intended host and port.
- `pfx_file` is readable and `pfx_secret` is owned by `dev-cli`.
- `overlay_network` is `pass` for
  `66cafe-local-release_66cafe-test-net`. If it is absent, create that exact
  external overlay network after confirming Swarm is active, then rerun
  preflight.
- The Bake contract derives `VITE_GLOB_API_URL`,
  `VITE_GLOB_AUTH_OIDC_AUTHORITY`, and `VITE_GLOB_AUTH_OIDC_SCOPE` from the
  selected `TEST_GATEWAY_URL`. The values are recorded as key names and
  validation results only.

`release run` stops on any failed gate. Preserve its JSON output and the
run-scoped evidence directory before changing configuration. The local release
path creates a fresh immutable digest set; compare it with a package digest
only when a package artifact is explicitly supplied.

This route is a thirteen-target local rehearsal. It reports local runtime and
release evidence separately from the current `deploy/swarm2` test-environment
database and E2E verdicts.

## Required Result Format

Return only observed values:

```text
66Cafe Swarm release: PASSED | BLOCKED | FAILED
Route: inspect | release | observe | rollback | legacy-local
Stack: <stack-name>
Manifest: <path or unknown>
Database gate: PASSED | BLOCKED | FAILED | NOT_REQUESTED
Evidence: <paths>
Next action: <one reproducible command or GitLab job>
```

For releases, include the effective `TEST_GATEWAY_URL`,
`TEST_BACKOFFICE_URL`, and `TEST_TOUCH_URL` only when they appear in the
runtime command output or release configuration. Keep credentials, PFX paths,
and Registry passwords out of reports.
