# Dev CLI

Unified development and testing CLI for 66cafe.

## Backend command environment

`stack up/down` and port-conflict recovery use the current dev-cli Python interpreter
and `compose_runtime.py`, reusing managed Compose configuration and operation logs.
They do not invoke host PowerShell. Docker remains a required, authorized host
capability; failure does not select another executor or install tools. Builds retain
serial image preparation before container replacement. Identity migrations remain
inside the selected Identity image; this entrypoint does not run host `dotnet-ef`.
Legacy PowerShell scripts retain their existing direct invocation contract.



## Frontend process lifetime

Use `dev.py service restart --service <frontend> --wait --json`, then
`service health --service <frontend> --json`; stop with `service stop`.
On Linux, frontends require a reachable user systemd manager, `systemd-run`,
`systemctl`, `systemd-escape` and `pnpm`. Preflight runs before replacing an
existing listener. Each canonical worktree path/service pair owns one escaped
`dev-cli-frontend@…service` unit; startup errors are surfaced without falling back
to an Agent child. The unit runs the frontend directly with no automatic restart
or boot enablement. Only PATH is explicitly forwarded; project configuration
continues to load through the existing frontend scripts.

Health retains PID, worktree and resource probes and checks the recorded unit's
MainPID and both process cgroups. `spawn.lifecycle` records the owner; reconciliation
reports verified ownership or a concrete failure. Existing unowned/legacy and
non-Linux processes retain their prior health behavior with lifecycle evidence
unverified. Restarting a legacy Linux frontend adopts the managed path; this does
not migrate an already running process automatically. Logs remain in the existing
run-scoped paths and append for managed starts.

Lifecycle evidence and cross-turn acceptance follow
[Testing Standards](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/handbook/standards/testing-standards.md#%E8%BF%9B%E7%A8%8B%E7%94%9F%E5%91%BD%E5%91%A8%E6%9C%9F%E9%AA%8C%E8%AF%81).
Other long-running CLI entrypoints have not been migrated by this frontend change.

Backend startup, rebuild and detached startup read `.config/services.json`
before runtime preparation or service replacement. Use `schemaVersion: 1` and put
service inputs under `environments.local.variables`. The four shared E2E tenant/admin
identity inputs are selected from `.config/testing.json` using the same structure.
This ignored JSON object may be a
local reference (symlink) to an approved external secure file; on Linux its target must
belong to the caller with no group/other permissions. Only selected services' configuration
keys are loaded. Service bindings come from this source; build/tool defaults may use shell values.
Identity and Order require the managed file and an
explicit refund Provider selection; both available implementations are test-only.
Order additionally requires Settings machine credentials, Identity initializes local identities without BusinessSeed.
For Product's protected Organization facts, configure `OpenIddict__Applications__ProductOrganization__ClientSecret`
in that same secure source. Identity seeds the read-only `ProductOrganization` client; Product uses it for Organization calls.
For a dedicated Mock outside the backend Compose network, Device accepts optional
`FULFILLMENT_WEBHOOK_PUBLIC_BASE_URL` from that managed JSON. Use the Gateway receiver
origin reachable from that Mock. Omit it or leave it empty to retain the `http://gateway`
Compose default; shell values do not replace this Device-only managed binding.
Organization requires `ConnectionStrings__AdministrationService` in the same managed JSON:
provide the complete Npgsql connection string to the existing Administration permission-grant
database, with a host reachable from the Organization container and credentials supplied by the
secure configuration owner. The loader passes this key only when Organization is selected;
Compose injects it into `ConnectionStrings:AdministrationService`. Missing/blank managed input
blocks startup/rebuild before runtime preparation or service replacement, and shell values cannot
replace it. Provision this input before the next authorized Organization startup; no development
password fallback is added. This binding does not provision/migrate the database or grant permissions.
Missing/invalid configuration fails closed without printing values. Backend child processes
inherit platform/tool variables and the selected runtime configuration, excluding unrelated
caller credentials. Frontend restart and read-only runtime queries retain their existing behavior.
RabbitMQ Infra credentials retain explicit shell precedence, matching the runtime
contract; backend service/client credentials continue to use the managed source.

Touch phone and WeChat login reuse `App:CorsOrigins`, the existing request tenant
context and registered `Web_TouchConsole` callbacks. No per-site tenant mapping
is required. Development accepts local HTTP; other environments require HTTPS.
Phone proof, CSRF, active-tenant and registered-client checks remain mandatory.
Local SMS policy is configured through the tenant SMS settings.

Coupon publication and use share the tenant Feature `Benefits.CouponLifecycle.Enabled`.
Host administrators manage it under tenant feature management ("Allow coupon publication
and use"). Existing explicit tenant values are preserved; unconfigured tenants use the
enabled default. Disabling blocks new publications, availability queries, eligibility
checks and reservations, while keeping draft maintenance, historical reads and existing
order recovery available. Policy schema versions remain internal snapshot formats.
Feature changes take effect without restarting Identity. No instance-level V3 publication
configuration is required.

Identity requires a nonempty `ConnectionStrings__CoffeeOrder` in the managed
`.config/services.json` source. It must address the Order database; startup
configuration fails before launching Identity when it is missing, rather than
letting order-number reads fall back to the Identity database. Direct Compose
invocations require the same explicit environment binding.

Compose inputs for Identity/Language, Settings and Mock are generated from
`.config/services.json` into owner-only `.config/runtime/generated/*.env` before
startup/rebuild. Each file contains only its consumers' fields; edit the JSON source,
not the generated files. To prepare files without starting services:

```bash
tools/dev-cli/.venv/bin/python tools/dev-cli/dev.py config prepare-compose --services identity,language,settings,mock-production-platform
```

Settings accepts optional `SettingsDb__StubTenantConnections__<tenant-guid>` entries
and `SettingsDb__DisableDemoTenantConnections` under `environments.local.variables`.
Keep complete connection strings as JSON strings; the generator handles Compose
quoting. This configures the current stub resolver; database provisioning and migrations
remain separate. Explicit Compose entries retain precedence for the three legacy stub
IDs. The optional-file syntax requires Docker Compose 2.24 or later.

Existing explicit `LANGUAGE_TRANSLATION_ENV_FILE` and
`MOCK_PRODUCTION_PLATFORM_ENV_FILE` inputs remain supported as owner-only files.
`SETTINGS_TENANT_CONNECTIONS_ENV_FILE` selects an explicit Settings projection when
needed. Relative Compose override paths resolve from the Compose module directory; use absolute paths for inputs shared with other tools. Missing/invalid Mock
managed inputs fail before startup; optional Translation/Settings fields may be omitted.

## Prepare missing worktree startup inputs

From the target worktree, use an explicitly approved reference:

```bash
tools/dev-cli/.venv/bin/python tools/dev-cli/dev.py --json config prepare-runtime --from-worktree /absolute/approved/reference --dry-run
tools/dev-cli/.venv/bin/python tools/dev-cli/dev.py --json config prepare-runtime --from-worktree /absolute/approved/reference
```

`--services` limits Compose backends. Omit it for the full runtime configuration,
including the refund provider only when managed mode selects it. Preparation
reuses the current service/Compose field sets, validates real consumer inputs,
and generates private projections. Existing selected conflicts fail without
overwriting; unrelated target fields and environments remain intact.
It excludes reference callbacks, scoped tenant grants and signing initialization
inputs. A managed refund provider uses its target Compose service name; an external
provider requires an explicit target URL. Files are individually atomic and private;
dry-run changes neither worktree. Output contains key names, never credential values.

An existing target contract must be isolated and match `.worktree-id`. Without a
contract, the command plans isolated `core` Infra using the existing allocation;
it does not allocate ports, start containers, migrate databases or prepare login
state. Confirm physical isolation and volume versions, then prepare/start that
same profile through the runtime control plane. `prepared` is configuration status,
not runtime or business readiness. See the [configuration entry](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.config/README.md).

## Read-only local authorization preflight

After `runtime status`, `auth preflight --identity machine --json` verifies the
configured E2E_TestData identity against Gateway Saas.Tenants (HTTP 200 and
an items array). It requires explicit approved client credentials, with no
bearer, development-default or password fallback. Other token resolver callers
retain their existing precedence.

Machine inputs `E2E_TEST_DATA_CLIENT_ID` and `E2E_TEST_DATA_CLIENT_SECRET` come from
explicit environment variables, then `.config/services.json` under
`environments.local.variables`. User-password mode reads `E2E_AUTH_MODE`,
`E2E_ADMIN_EMAIL` and `E2E_ADMIN_PASSWORD` from `.config/testing.json` as needed,
with explicit inputs taking precedence. Loading these files does not modify the
process environment. Explicit bearer tokens remain session/environment inputs;
they are not persisted in these configuration files. Missing optional files retain
existing explicit-input behavior; invalid required sources fail without exposing values.

`auth preflight --identity session --tenant-id <id> --channel-profile-id <id> --json`
uses the approved existing `TEST_DATA_BEARER_TOKEN` session. It checks current
user/tenant context and that exact tenant profile's read permission. Both modes
reject redirects, emit secret-free JSON, and exit 1 on failure. This local-only
check issues no business writes; machine mode obtains a token. It never proves
Mock credential association or callback processing. Full prerequisites and
failure/identity semantics: [command options](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/operations/dev-cli/auth.md),
[OpenAPI preflight](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/delivery-operations/66cafe-openapi-v1-mock-transition/references/preflight.md).

## Prepare browser actor inputs

From the intended runtime checkout, prepare only the identities approved for the evidence run:

```bash
tools/dev-cli/.venv/bin/python tools/dev-cli/dev.py config prepare-actors --actors tenant-admin --run review-463
```

This writes `.config/sessions/actors/review-463.json` with owner-only permissions.
Set `TEST_EVIDENCE_RUN=review-463` for the business runner; its default actor file
uses that same name. An explicit `TEST_ACTORS_FILE` keeps its existing precedence
and can point to an approved private file inside or outside the checkout.
Preparation performs no login, identity creation or network request. Actual
identity, tenant, application, relationship and permission checks remain with the runner.

The existing account profile contract selects user/tenant IDs, tenant name,
credentials and role variable names from `testing.json` → `environments.local.variables`.
Missing fields fail without guessing identities. Consumer profiles also require
their approved relationship snapshot in `environments.local.actorContexts.<profile>.relationship`;
optional `expectedMenuPermissions` is a string array in the same context. The
runner compares the snapshot with its live relationship readback. Do not manufacture it.
For `anonymous`, explicitly provide `environments.local.anonymous.tenantId` and
`tenantName`; no authenticated credentials are projected.

Phone profiles require `--input-file /approved/private/current-otp.json`, a private
JSON object keyed by the contract's OTP variable name. Only the OTP is taken from
that file; historical OTP values in long-lived testing configuration are ignored.
Select all profiles for a multi-actor journey in one comma-separated `--actors`
argument. Repeating an identical projection is safe; a changed identity, credential
or selection cannot overwrite an existing run file. Use a new evidence run when
preparing changed inputs, retaining the old run and its evidence.

## Installation

```bash
# From project root; installs runtime and development dependencies
bash tools/dev-cli/setup.sh
tools/dev-cli/.venv/bin/python tools/dev-cli/dev.py --help
```

### Deployment Shell Runner

业务基线初始化 job 与 `setup-deploy.sh` 已退役。部署继续使用 `deploy/swarm2`；独立支付签名诊断使用 `auth payment-readiness`。
旧 Runner 环境由环境 owner 核对消费者后撤销，历史回执与业务数据保留。

## Usage

```bash
# Run these examples from the repository root. The function uses dev.py directly.
dev() { python3 tools/dev-cli/dev.py "$@"; }

# Show help
dev --help

# Runtime / worktree identity
dev runtime allocate
dev runtime status
dev runtime ensure --json
dev runtime ensure --infra-profile external --json
dev runtime prepare
dev runtime prepare --rotate-band
dev runtime validate
dev runtime clean-ports

# Full stack lifecycle
dev stack up
# Explicit recovery: recreate only the selected backend services
dev stack up --backend-services order --force-recreate
dev stack up --rotate-band --json
dev stack up --infra-profile external --dependency-preflight-duration-seconds 30 --json
dev stack down
dev stack down --force-orphans
dev stack status
dev stack build

# Backend build with runtime-bound cleanup
dev backend build
dev backend build --dry-run
dev backend build --skip-cleanup
dev backend clean-artifacts --dry-run
dev backend clean-artifacts --stop-host-processes
dev backend stop --service order
dev backend stop --all

# Local development
dev local build
dev local start
dev local stop
dev local clean

# Testing
dev test run
dev test run --json
dev test run --infra-profile external --dependency-preflight-duration-seconds 30 --json
dev test resolve
dev test debug
dev test report
dev test clean-reports
dev logs trace --run-id <runId> --correlation-id <id>
dev logs trace --run-id <runId> --order-id <id> --live
dev agent trace --run-id <runId> --attempt-id <id> --live

# Session lifecycle
dev session status
dev session ensure
dev session ensure --scope login --lease-mode retain --warm-extra product
dev session prune
dev session down

# Service observation and bounded control
dev service status --json
dev service status --service gateway --json
dev service deployment --service identity --json
dev service health --all --json
dev service health --service backoffice-admin --json
dev service stop --service product --json
dev service restart --service backoffice-admin --json

# External dependency preflight
dev dependency probe --duration-seconds 30 --json
dev dependency probe --service redis --duration-seconds 30 --output .config/runtime/redis-probe.json --json

# Configuration
dev config show
dev config get ports.app
dev config set ports.app 3001 --scope user
dev config validate
dev config init
```

## Standalone H5 projects

The managed `touch-console` service now builds and serves the consumer H5 entry
from `src/clients/consumer-app`. Its existing app ID, port and service commands
remain the control-plane entry. `dev:h5` completes the Touch host and uni-app H5
build before starting Vite preview; a failed build prevents preview startup.
Changes require a managed restart; this path does not provide hot reload.
Health checks validate the HTML and the generated host JavaScript, CSS and runtime
configuration, including their MIME types.

`dev local start` can also start an
independently installed H5 project (for example an external uni-app template or
`src/clients/consumer-app`) without joining the `src/web` workspace:

```bash
# Dev server; endpoint is allocated by the kernel on loopback.
python tools/dev-cli/dev.py local start --detach \
  --project-dir <absolute-project-dir> --app <label> --script dev:h5 --json

# Preview an already-built H5 artifact.
python tools/dev-cli/dev.py local start --detach \
  --project-dir <absolute-project-dir> --app <label> --script preview:h5 --json

# Stop only the task recorded for that project.
python tools/dev-cli/dev.py local stop --project-dir <absolute-project-dir> --json
```

The project must have a `package.json` that declares the selected `dev:h5` or
`preview:h5` script. No arbitrary command is accepted. `preview:h5` also requires
`dist/build/h5/index.html`; missing build output fails before spawning.

Startup is always loopback-only and uses `--strictPort`. If `--port` is omitted,
the CLI asks the kernel for an available loopback port; it does not reuse runtime
app ports or scan/guess. The JSON result includes `sourceKind`, `project`, `script`,
`endpoint`, the listener `pid`, `spawnPid`, port, logs and runtime identity evidence
(cwd, start ticks and process group). A port listener is accepted only when its
cwd, command line and start time belong to the process the CLI just launched; a
preexisting or foreign listener is rejected and is never killed.

A declared `packageManager: pnpm@x.y.z` is run as
`corepack pnpm@x.y.z run <script> -- ...`; an absent manager uses the explicit
compatible pnpm `8.15.9` launcher for the template lock format. Child processes use
`COREPACK_ENABLE_PROJECT_SPEC=0` and `HUSKY=0`, so Corepack does not silently switch
to the root pnpm 12 or mutate project hooks. The CLI does not read `.env` files or
service credentials for standalone H5 startup; absence of the backend runtime does
not block it.

Standalone control currently requires Linux or WSL because process identity uses
`/proc` cwd, start ticks and process groups. Other hosts are rejected before a
detached process is created. Logs and task state are bounded under the Git-ignored
`test-reports/web/local-dev/standalone/` directory. `local stop --project-dir`
verifies the recorded pid, cwd, start ticks, command line and process group, and
only stops that task. It never falls back to the configured ports used by legacy
`local stop`; missing or mismatched state fails closed. The legacy
`dev local start --app <old-web-app>` and global `dev local stop` behavior remain
unchanged.

## Optional Docker FRPC tunnel

Prepare `.config/files/frpc.toml` from an approved config (caller-owned, mode
600, Git-ignored). The sanitized template and pinned official image are in
`deploy/frp/`. This Linux host-network module accepts one TCP proxy targeting
the current Gateway host port. FRPC checks require Python 3.11+; other existing
commands retain their Python support.

```bash
dev runtime frpc status --json
# Only after explicit approval to expose the entire Gateway port:
dev runtime frpc start --confirm-public-exposure --json
dev runtime frpc stop --json
```

Default stack/runtime startup never enables this tunnel. Stop preserves the
config and only acts on the current worktree's owned container. Output is
redacted; startup registration evidence remains separate from public reachability.
TCP forwarding provides no TLS. Public OpenApiV1 callbacks still require the
HTTPS/profile/signature checks in the OpenApiV1 Mock skill.

## Operation Observability (stack up)

`dev stack up` records every long-running Compose / Buildx operation as a durable,
run-scoped operation that humans and Agents can resume after an outer timeout or
session switch.

Artifacts (absolute paths are returned in the JSON payload):

```text
test-reports/web/runs/{runId}/startup/
  command.json          sanitized invocation, env key names / presence / source
  operation-state.json  latest state snapshot and cursor
  progress.jsonl        append-only structured events
  compose-build.log     raw Compose / Buildx build output
  compose-up.log        raw container replacement output
  result.json           final operation summary (redacted)
  failure.json          first classified failure + recovery context
```

State machine: `accepted -> running -> succeeded | failed | blocked | cancelled | timed_out`.
`succeeded` means the requested stages completed; runtime readiness is still judged by
`dev runtime status` / `dev service health`.

### stdout / stderr redirect rule

With `--json`, stdout carries exactly one final parseable JSON document. All live
text and JSONL events go to stderr, so redirection stays clean:

```powershell
python tools/dev-cli/dev.py stack up `
  --wt-id 1 --infra-profile external `
  --backend-services device,product,order `
  --rebuild-backend-images device,product,order `
  --json --progress plain 1> result.json 2> progress.log
```

`--progress auto|plain|jsonl|none`:

- `auto`: compact stage/error summary (JSON mode emits JSONL events to stderr).
- `plain`: relays raw Compose/Buildx lines to stderr; structured events still persist.
- `jsonl`: every stderr line is one legal event JSON.
- `none`: no terminal relay; artifacts are still written completely.

### Agent resume commands (read-only)

```powershell
python tools/dev-cli/dev.py operation status  --operation-id <id> --json
python tools/dev-cli/dev.py operation events --operation-id <id> --after <cursor> --json
python tools/dev-cli/dev.py operation wait   --operation-id <id> --after <cursor> --timeout-seconds 30 --json
python tools/dev-cli/dev.py operation logs   --operation-id <id> --stage compose-build --tail 120 --json
python tools/dev-cli/dev.py operation watch  --operation-id <id> --after <cursor>
```

`events` / `wait` only return events with `sequence > cursor`. `wait` returns the
current status + cursor on timeout and never fabricates a terminal state. All read
commands are read-only; missing/corrupt operations fail closed with recovery context.

### Detached startup

```powershell
python tools/dev-cli/dev.py stack up `
  --wt-id 1 --infra-profile external `
  --backend-services device --rebuild-backend-images device `
  --detach --json
```

Returns `status=accepted` with `operationId`, `runId`, state/event/raw-log paths and
supervisor PID immediately; the supervisor owns the Compose process tree and keeps
writing the same operation artifacts. A detached `accepted` result is never readiness:

```powershell
python tools/dev-cli/dev.py operation wait --operation-id <id> --after 0 --timeout-seconds 60 --json
python tools/dev-cli/dev.py runtime status --json
python tools/dev-cli/dev.py service health --service device --json
```

### Related-service rebuild rule

When an API contract changes, pass provider and consumer together so the runtime
contract env reaches both:

```powershell
python tools/dev-cli/dev.py stack up `
  --wt-id 1 --infra-profile external `
  --backend-services device,product,order,organization,identity,administration `
  --rebuild-backend-images device,product,order,organization,identity,administration `
  --json --progress plain
```

The final payload and `command.json` record `requestedServices` / `selectedServices` /
`rebuiltServices` so the selected set is auditable. `dev.py` remains the only runtime
control plane; direct Compose misses `build_compose_env(port_map)` runtime-contract
variables (`POSTGRES_PORT`, `REDIS_CONFIGURATION`, `RABBITMQ_PORT`, public URLs, CORS
origins, `ABP_CLI_TOKEN_PATH`, ...).

## Configuration

`python tools/dev-cli/dev.py` is the sole human-facing control plane for runtime, stack and E2E
orchestration. Repo-native units such as `pnpm -C src/web test:gate` remain internal verdict /
probe commands that the CLI may call, but they are no longer the recommended manual entrypoint.
Legacy `scripts/test-runner.*`, `scripts/worktree.ps1`, and `scripts/worktree-id.ps1` wrappers
have been removed.

## Manual Page Verification / Port Truth

When you need to open a page manually, diagnose a frontend port, refresh login state, or verify
which app endpoint is current, do not scan listening ports and guess.

Read runtime truth first:

```bash
python tools/dev-cli/dev.py runtime ensure --json
python tools/dev-cli/dev.py test debug --json
```

Recommended order:

1. `runtime ensure --json` to reuse or complete the runtime and get formal/operator entrypoints
2. `runtime status --json` to read the current WT_ID and runtime contract without mutation
3. `test debug --json` to inspect latest run, port-map, and artifact context

`runtime ensure` defaults to `backoffice-admin` and `touch-console`. Repeat
`--frontend` to replace that set. Its `readiness` uses the derived service
`availability` field: healthy is `ready`, unhealthy is `blocked`, and starting,
degraded, or missing probes are `unknown`. Runtime readiness remains separate
from browser acceptance and E2E evidence.

### Translation runtime

`translation` is a core Compose service. Its public port comes from slot 130 in
`src/backend/host/_infra/ports/service-slot-map.json`; container callers use
`http://translation:80`. Preparing an existing runtime adds newly registered
services without changing existing ports. Changed or conflicting slots fail closed.

Language and Identity use a private Compose projection of
`.config/services.json` → `environments.local.variables`; an explicit
`LANGUAGE_TRANSLATION_ENV_FILE` retains the external env-file override.
Supply the same securely generated secret for `TranslationService__ClientSecret`
and `OpenIddict__Applications__LanguageTranslation__ClientSecret` in the managed
variables. Do not commit credentials or generated files. Without credentials, machine-client seeding is skipped
and translation calls fail closed. Identity seeds `LanguageTranslation` with
only the `translation.execute` scope and execution permission. Provider
configuration and paid calls remain separate from runtime startup.

If the private package feed is unavailable but the developer's NuGet package
cache already contains the required versions, set `BACKEND_NUGET_CACHE_PATH`
to that package-cache directory for `stack up`. Compose mounts it read-only as
an additional build context and seeds the builder cache; restore and publish
still run. The default context is empty. Do not point this at a credentials
folder. See [Compose build contexts](https://docs.docker.com/reference/compose-file/build/#additional_contexts).

Compose optional env-file behavior follows the
[Docker documentation](https://docs.docker.com/compose/how-tos/environment-variables/set-environment-variables/).

### Frontend workspace artifact recovery

When a frontend reports `Failed to resolve entry for package`, or a Vite process
reaches `ready` and then exits, obtain the package name from the Vite error and
restore its production entry before restarting the runtime-managed service:

```bash
pnpm -C src/web run build:packages
pnpm -C src/web --filter <package-name> build
pnpm -C src/web --filter @vben/backoffice-admin build
python tools/dev-cli/dev.py service restart --service backoffice-admin --wait --json
python tools/dev-cli/dev.py service health --service backoffice-admin --json
```

`build:packages` is the first recovery action. A package-specific build completes
the dependency chain when the aggregate command exits on another workspace package.
The final health payload must report both `html` and `viteTransform` as `healthy`.
Use `runtime status --json` to inspect the current WT_ID and port contract before
considering an explicit band rotation.

Runtime contract semantics:

- `port-map.json` is the current runtime port truth. `port-map.env` is only a mirror for consumers that need environment variables.
- For the same worktree and the same `WT_ID`, `runtime prepare` reuses the existing band by default until `runtime release` or `stack down` invalidates the current contract.
- `runId` may refresh while the band stays stable, so a "new runId + old band" combination is expected.
- `runtime prepare --rotate-band` is the explicit exception path when you need a new band.
- JSON results from `runtime prepare`, `stack up`, and bootstrap-backed `test run` expose the runtime contract `decision`.
  The implemented visible decisions are `reused-existing-band`, `selected-new-band`, and `rotated-explicit`.

If the browser is blocked by OIDC and you need a fresh Playwright auth state, use the repo-local
preparatory control plane instead of doing a one-off manual login:

```bash
pnpm -C src/testing test:control mutate refresh-auth-state --app backoffice-admin
pnpm -C src/testing test:control read auth-state --app backoffice-admin
```

Manual page verification gotchas:

- Use the `endpoint` returned by `python tools/dev-cli/dev.py service health --service backoffice-admin --json` as the current frontend host.
- `backoffice-admin` development runtime currently uses history routing, so page URLs should look like `http://localhost:7610/saas/editions`, not `http://localhost:7610/#/saas/editions`.
- Playwright `storageState` is origin-bound. If the auth-state summary reports `http://localhost:7610`, opening the same app via `http://127.0.0.1:7610` will not reuse that localStorage-backed login state.

If the repo-local `refresh-auth-state` helper is temporarily unavailable or returns a Playwright project parsing error, use the equivalent low-level command:

```bash
pnpm -C src/testing exec playwright test -c playwright.config.ts apps/backoffice-admin/e2e/auth-state.setup.ts --project setup-backoffice-admin
```

Configuration is resolved in 3 tiers (highest to lowest priority):

1. **Runtime** (`.config/runtime/runtime.yaml`) - Temporary state, not committed
2. **User** (`platformdirs.user_config_dir("dev-cli", "66cafe")/config.yaml`) - Personal preferences; existing platform location unchanged
3. **Project** (`.config/files/dev-cli.yaml`) - Optional native YAML command/port preferences; no credentials

`config init` creates the optional project YAML; `config set --scope project`
updates it. These preferences do not load service/test/integration secrets.
Maintain those inputs through the [managed configuration entry](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.config/README.md).

### Example Project Config

```yaml
project:
  name: "66cafe"

commands:
  test:gate:
    cmd: "pnpm -C src/web test:gate"
    description: "Run E2E test gate"

ports:
  app: 3000
  api: 5000
  test: 3001
```

## Development

```bash
# Install dev dependencies
bash setup.sh
source .venv/bin/activate

# Run tests
pytest

# Run with coverage
pytest --cov

# Type checking
mypy .

# Linting
ruff check .
ruff format .
```

## Session / Failure Read Order

- `dev session ensure` persists a bounded session contract with explicit `leaseMode`,
  pinned services, and optional `--warm-extra` services.
- `dev session prune` shrinks the retained runtime to
  `servicesRequested + servicesPinned + explicitly warm extras`.
- `dev service status` and `dev service health` read
  `.config/runtime/service-registry.json` as the observed service inventory.
- `dev service replica --action start|status|stop --json` operates one acceptance-only
  Identity replica in the current isolated Compose project. Start pins the current
  primary image and reuses its runtime DB/cache/namespace with a dynamic loopback port.
  Stop checks the replica's run/worktree/one-off labels and remains available without
  a live primary. Failed starts retain the named replica for inspection and stop.
- `dev service replay-tenant-created --json` uses the current SaaS image to replay
  creation for its existing configured E2E tenant through the authoritative outbox.
  It skips configured-tenant startup seeding and rejects absent/name-mismatched tenants.
  Both commands require task authorization; they do not provision infrastructure,
  create identities, or replace the normal stack and acceptance gates.
- `dev service deployment --service <backend-service> --json` observes the current
  runtime's single Compose container and returns `runtimeRunId`, `wtId`, `baseUri`,
  `containerId`, `imageId`, `repoDigests`, `sourceRevision`, `containerStartedAtUtc`,
  `logDriver`, `imageCreatedAtUtc`, `sourceFingerprint`, `currentSourceFingerprint`,
  `sourceFreshness` and `observedAtUtc`.
  It reads Docker metadata without changing services or business data; normal registry
  cache refresh may occur. Missing OCI revision is `null`, never the checkout HEAD.
  Missing/stale runtime ownership, ambiguous containers or inspection failure returns
  an error. Repeated calls are read-only observations; credentials and arbitrary labels
  are excluded. This readback does not itself establish deployment health or acceptance.
  Local stack builds and CI bake stamp the revision and the same backend source SHA256.
  The fingerprint includes files under `src/backend`, including Git-ignored source,
  excluding `bin`, `obj` and `.vs` build output; it detects uncommitted changes without
  requiring a clean commit. A missing label remains `null`; the image fingerprint must
  match the current fingerprint to bind a Native run to the checked-out backend tree.
  `sourceFreshness` is `current` for matching fingerprints, `stale` for a mismatch,
  and `unknown` when either fingerprint is missing. Image creation time and OCI
  revision remain diagnostic fields; cached builds may retain an earlier creation time.

Startup snapshots collect logs since the operation began, with at most 2,000 lines
per service and a 30-second timeout per read. `composeLogs.logCollection` and
`backend-compose.json` expose the window, limits, truncated services and unavailable
services; each service also records `logStatus`, `logTruncated` and `logError`.
Live log traces default to the same bounded tail without a start-time filter.
For Native evidence, `dev logs trace --live --since <absolute-timestamp-with-timezone>`
collects the full specified window without a line cap; the 30-second read timeout
remains. The agent trace command accepts the same option. An unavailable service
or an empty collection rejects this explicit window request, with service details
retained in `backend-compose.json`. `liveCollection` records the collection scope;
`max_matches` still limits returned matches and reports truncation separately.
Default diagnostic snapshots cannot prove a complete no-error window when logs
are truncated or unavailable.

- `dev session status --json` augments the session contract with an
  `observedServices` summary derived from the service registry while keeping
  `.config/runtime/session.json` free of runtime-only fields such as `pid`,
  `port`, and `lastCheckedAt`.
- `dev test debug` and `dev test report` follow the canonical failure chain:
  `failure-packet.json -> failureEvidencePath -> failure-evidence.json`.
- `artifact-index.json` remains a derived index only. It is not a competing verdict source.

## External Dependency Probe

### PostgreSQL client availability

The PostgreSQL identity probe uses native `psql` when available. On Linux, when
`psql` is absent, the same control plane runs that query using the locally cached
official `postgres:16.14-bookworm` image. Prepare the image once:

```bash
docker pull postgres:16.14-bookworm
python3 tools/dev-cli/dev.py runtime status --json
python3 tools/dev-cli/dev.py dependency probe --service postgresql --duration-seconds 3 --json
```

Subsequent `stack up` external preflights use it automatically. The fallback never
pulls images, starts a database server, mounts source/data directories, or applies
migrations. Missing image, Docker access, or database authentication remains a
failed probe. Passwords are passed through the process environment, not CLI values.

For the local `Docker/infra/infra-docker-compose.yaml`, the published PostgreSQL
endpoint is `127.0.0.1:5431`. Configure `POSTGRES_HOST=127.0.0.1` and
`POSTGRES_PORT=5431` in `.config/services.json` under `environments.local.variables`;
supply the matching `POSTGRES_CONNECTION_STRING` through that managed source or
the environment. Store JSON variable values as strings.
Explicit shell values take precedence. Use `runtime prepare --infra-profile external`
after changing configuration, then repeat the probe. Other Docker databases work
the same way with their published host/port; no shared Docker network is required
for this host-network client.

This fallback is limited to dependency identity checks. Test-data operations and
other tools keep their existing client requirements and authorization gates.
Non-Linux hosts require native `psql`. A remote Docker daemon is unsupported because
host networking refers to the daemon host. See the official
[Docker host networking](https://docs.docker.com/engine/network/drivers/host/) and
[temporary PostgreSQL client](https://docs.docker.com/guides/postgresql/) documentation.

`dev dependency probe` continuously samples infra dependencies declared in
`.config/runtime/port-map.json`.

Default behavior:

- Duration is 30 seconds, interval is 1 second, per-sample timeout is 2 seconds.
- JSON evidence is written to `.config/runtime/dependency-probe.json`.
- `--service <id>` limits the run to one dependency such as `redis`.
- `--output <path>` writes evidence to a caller-selected JSON path.
- `dev stack up` and `dev test run` run the same preflight automatically when the effective infra profile is `external`.
- Automatic startup preflight writes to `test-reports/web/runs/{runId}/gate/dependency-preflight.json`.
- Startup preflight blocks only when a dependency has no successful sample in the window.
- Transient degraded samples produce `preflightVerdict=warn` and remain visible in the JSON evidence.

Supported dependency adapters:

- `redis`: RESP protocol `AUTH` when a password is present, followed by `PING`
- HTTP-backed dependencies: `GET <url>` for entries such as Elasticsearch, Kibana, Prometheus, and Grafana
- Generic TCP dependencies: connect probe for PostgreSQL, RabbitMQ, and future TCP middleware

Sensitive values:

- Connection strings and passwords are never printed in command output.
- Redis reports `passwordPresent=true|false` only.

## Runtime Service Registry

Observed runtime services are persisted at
`.config/runtime/service-registry.json`.

Top-level fields:

- `schemaVersion`: current service registry schema version
- `runId`: runtime run identifier from `run-namespace.json`
- `startupMode`: current stack startup mode from `processes.json`
- `services`: dictionary keyed by service id

Each service entry includes:

- `layer`: `infra`, `backend-core`, `backend-feature`, or `frontend`
- `kind`: high-level service type such as `infra-service`, `backend-service`, or `frontend-app`
- `ownership`: `runtime-managed` or `local-dev`
- `status`: observed state such as `running`, `healthy`, `degraded`, `unhealthy`, or `stopped`
- `source`: `declared`, `observed`, or `unsupported`
- `pid`: observed listener pid when available
- `port`: runtime-bound port from `port-map.json` or infra connection metadata
- `endpoint`: HTTP/TCP probe target derived from runtime artifacts
- `lastCheckedAt`: latest on-demand probe timestamp
- `health`: latest probe result payload
- `availability`: derived readiness projection (`ready`, `blocked`, or `unknown`)

Fail-closed rules:

- If `service-registry.json` exists but is unreadable or schema-mismatched,
  `dev service status`, `dev service health`, and `dev session status --json`
  error instead of guessing service state.
- `dev session ensure`, `dev session prune`, `dev service stop`, and
  `dev service restart` also reject corrupted registry input before side effects.
- Frontend bounded restart is only available for repo-known apps with explicit
  `runtime-managed` ownership and a verified runtime port binding.

### Initialize the configured local test tenant

After service database migrations and consumer readiness, use
`python3 tools/dev-cli/dev.py service reconcile-tenant --json` to invoke the
existing SaaS `--reconcile-e2e-tenant` seeder with the current deployment image
and managed runtime configuration. This requires an isolated runtime and a
current SaaS source fingerprint. It creates a missing configured tenant or
reconciles that same tenant; a conflicting name/ID fails closed. It performs no
order, payment or refund operations. `service replay-tenant-created` retains its existing-tenant-only
behavior. Both commands retain sanitized initializer failure output and a
nonzero exit code; inspect the original SaaS outbox before retrying.
## 开发／测试支付签名准备

管理员在仓库外安全目录生成并保管32随机字节的Base64密钥（例如系统 `openssl rand -base64 32`，输出重定向到0600文件）；应用不会自动生成。OAuth reader凭据分别保管。三人共享同一物理库时，由一个Owner串行准备，其他开发机复用该库密钥；独立库分别准备。共享Identity库使用同一client ID须复用同一OAuth凭据，也可为不同部署显式登记不同reader ID。

通过现有安全环境注入 `SETTINGS_SERVICE_CLIENT_ID` 与 `SETTINGS_SERVICE_CLIENT_SECRET`；Compose映射Identity专用注册、Settings机器身份准入、Order client_credentials/SettingsService。全局reader仅接受显式 `SETTINGS_SNAPSHOT_SECRET_READER_CLIENT_ID`，未设置或空值均禁用；原依赖机器ID自动回退的部署须显式选择全局reader；单租户读取由租户 Feature `Settings.TenantSnapshotReader.Enabled` 授权，Host 在租户“管理功能”中开关。正常启动不携带初始化密钥；首次Owner准备才给Settings注入 `E2E_PAYMENT_WEBHOOK_SIGNING_SECRET`。同值幂等，已有不同签名值/客户端凭据明确冲突，避免后加入开发机覆盖已有配置。

支付前执行 `python tools/dev-cli/dev.py --json auth payment-readiness --tenant-id <当前租户ID>`，使用独立 reader。只读最新租户快照与其固定ID，缺项非零，禁止HTTP重定向；输出仅状态/client ID/snapshot ID/hash。Mock读取失败或空密钥时停止生成通知。

已明确批准替换时：先核验实际DB/Owner/共享影响、预期全局与目标租户最新ID、无待迁移与其他seed变化；控制面重建相关服务后，以Settings镜像一次性运行 `Coffee.Settings.HttpApi.Host.dll --replace-test-signing-secret <tenantId> <expectedGlobalSnapshotId> <expectedTenantSnapshotId> <secretFile>`，Development/Linux、无初始化secret变量。容器只读挂载仓库外0600普通文件，执行UID与文件Owner一致，内容为32随机字节Base64。命令校验预期ID并同事务创建全局及目标租户后继版本，保留历史及其他字段，结束即退出；随后正常模式重启并新建模拟支付验证。未来首次租户初始化会使用新全局值，其他已有租户版本保持。

控制面服务选择与重建方式按runtime-startup和当前`dev.py stack up --help`；实际HTTP鉴权、匿名/会员脱敏、支付事实和双语页面须分别留证，CLI测试不能替代运行态验收。完整说明：[Testing Standards](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/handbook/standards/testing-standards.md#settings-%E5%BF%AB%E7%85%A7%E6%9C%BA%E5%99%A8%E8%AF%BB%E5%8F%96)。

定向后端重建可加 `--no-cache`，必须同时明确 `--backend-services` 与 `--rebuild-backend-images`。例如 `python tools/dev-cli/dev.py stack up --backend-services language,settings --rebuild-backend-images language,settings --no-cache`。默认保留构建缓存；该选项支持同步及后台启动，不清理镜像或数据。

### 新租户与重新部署的支付准入

受信 SaaS 租户创建事件与 Host `POST /api/settings/snapshots/tenants/{tenantId}/ensure`
共用初始化：先等待租户连接及数据库准备，再生成或复用快照。读取授权由租户 Feature 单独保存，初始化不再写入或重开授权。
租户名称不限于 DEMO-CN；普通租户 ensure 保持原权限及快照合同，不登记机器授权。
失败的创建事件由 Settings inbox 保留并自动退避重试（最多间隔一小时），数据库准备消息可独立推进。
已有租户换 reader 绑定或恢复 Host Administration 数据后，由获准 Host 操作者对目标租户重跑 ensure；不需手填旧 GUID 名单。

支付准入使用受管安全环境中的 `SETTINGS_SERVICE_CLIENT_ID` / `SETTINGS_SERVICE_CLIENT_SECRET`：

```bash
python3 tools/dev-cli/dev.py --json auth payment-readiness --tenant-id <当前租户ID>
# 恢复已有订单时，另验该订单原有固定引用；只读，不替换订单快照。
python3 tools/dev-cli/dev.py --json auth payment-readiness --tenant-id <当前租户ID> --snapshot-id <原快照ID>
# 本机按需读取 .config/services.json 的受管 Settings reader；不修改进程环境。
python3 tools/dev-cli/dev.py --json auth payment-readiness --tenant-id <当前租户ID> --managed-reader
```

此入口按当前 runtime 地址取专用 token，并验证租户、固定ID/hash及签名字段存在性；输出不含密钥。
缺少 reader 配置、身份注册/scope、授权或快照签名会非零退出；先修对应安全配置/基线并重跑受保护 ensure。
租户读取授权由 Host 在“管理功能”中开关；关闭时先由授权 owner 处理。真实机器预检与原订单支付结果独立。
渠道就绪不在该命令范围内：它不检查渠道是否启用、插件集是否包含目标渠道。需要渠道级证据时，另查 `/api/settings/plugins/snapshots/{tenantId}/current` 的 `Bindings` 与 `/api/settings/plugins/bindings/{tenantId}` 的 Accepted 事实；场景与判据见[验收 Runbook](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/product/prd-acceptance-runbook.md#46-%E6%94%AF%E4%BB%98%E6%B8%A0%E9%81%93%E9%85%8D%E7%BD%AE%E4%B8%8E%E6%8F%92%E4%BB%B6%E9%9B%86%E5%BF%AB%E7%85%A7)。
同库部署保留授权；换库须保全历史快照/引用及原密钥，经正常身份初始化和租户恢复流程恢复当前身份和租户后再做上述准入。

## 只验证当前选择的种子商品

会员主线只购买种子门店的热美式 regular 时，可读回该 SKU 当前使用的已发布配方。
此模式保留门店、商品、结算、设备、履约绑定与回调校验；完整八配方目录另行验证。

```sh
# dev.py test-data 系列命令已于 2026-11-04 删除；#428 独立供给已取消。环境由 owner 提供，业务数据随获授权业务操作准备；缺数据交原数据 owner。
```

两次调用均需显式选择此模式。生成清单标记 `product.recipeCatalog.scope=selected-sku`；
验证会重新核对菜单的同一商品/SKU/配方版本、Released 状态、非空步骤及配方身份。
缺参数或未选择只读时，在鉴权和业务探测前拒绝该清单。默认调用继续要求完整八配方目录。
此只读准备结果用于该商品主线的前置，完整目录验收保持未完成。

## 受管退款测试服务

`mock-refund-provider` 是独立、可选择的后端测试服务，端口由 `service-slot-map.json` 分配。
启用受管安全配置 `Order__ControlledRefundProvider__Managed=true` 后，全栈启动包含该服务；普通 Mock/原固定场景保持原合同。
它仅获得退款签名密钥，使用专用持久卷；Identity 与 Order 的受管模式还检查实际连接和签名匹配。
首次启用、共享实例更新、TEST 配置及旧 Unknown 恢复要求见 [Mock 使用说明](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/tools/mocks/README.md#%E6%97%A5%E5%B8%B8-test-%E5%8F%97%E7%AE%A1%E9%80%80%E6%AC%BE-mock416)。

## 业务基线初始化已退役

Identity 保留本地账号、角色及权限初始化；门店与组织范围通过正常业务“分配店长”维护。新店长在分配前没有门店范围权限。
`auth payment-readiness` 保留原 tenant/snapshot/managed-reader/JSON 参数及专用 reader 鉴权。默认用 runtime；远端来源改用成对的 `PAYMENT_READINESS_GATEWAY_ORIGIN` / `PAYMENT_READINESS_AUTH_ORIGIN`。
见[退役与支付签名恢复说明](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/operations/dev-cli/business_data.md)。
