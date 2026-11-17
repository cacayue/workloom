---
name: 66cafe-runtime-startup
description: Prepare missing worktree configuration from an approved source and start the complete 66Cafe backend and requested frontends. Use for local startup, image rebuilds, restarts, runtime readiness, and service addresses. Reconcile configuration isolation, Git/image freshness, Infra and same-WT Compose ownership. Stop at runtime readiness; exclude E2E, business-data and browser workflows.
---

# 66Cafe Runtime Startup

Use the dev-cli runtime control plane as the only startup orchestrator. The
runtime contract and service registry returned by the command are the live
truth for WT_ID, runId, health, availability, and URLs.

## Contract

- Default requested frontends are `backoffice-admin` and `touch-console`.
- An unqualified project startup includes required backends and those frontends.
  Frontend-only startup requires an explicit frontend-only request.
- Docker Compose owns every backend service.
- The command reuses healthy services and starts only missing or unhealthy
  required layers.
- For `infra-profile external`, `runtime prepare` selects PostgreSQL, Redis,
  and RabbitMQ host/port, container-network and connection fields from
  `.config/services.json` → `environments.local.variables`. Explicit shell
  variables retain higher priority; an explicit `RUNTIME_EXTERNAL_INFRA_ENV_FILE`
  retains the external env-file input contract. Use `.config/README.md` as
  the configuration entry point and never print credential values.
- `runtime prepare` records the resolved external PostgreSQL, Redis, and
  RabbitMQ values in the runtime contract. Incremental `stack up` reuses those
  recorded values.
- The dependency probe runs from WSL against the contract host and published
  host port. Backend containers use the contract container network host and
  port when supplied. `host.docker.internal` remains the compatibility route
  for contracts that do not supply a container network address.
  Backend-to-backend traffic stays on the Compose network through service names
  such as `gateway` and `authserver`.
- Runtime readiness is separate from browser acceptance.

## Configuration Preparation

Resolve the supported interpreter from `tools/dev-cli/README.md` before using the
commands below; `python` in snippets denotes that interpreter, not an assumed
system alias. On Linux prefer `tools/dev-cli/.venv/bin/python` when available.

Read `.config/README.md`. When managed inputs are missing or another worktree is
the approved reference, follow [configuration preparation](references/configuration-preparation.md)
before image builds. Use `dev.py config prepare-runtime` to select and validate
inputs, then `config prepare-compose` for the existing private projections.
Do not stop at a missing file when an approved reference is available. Missing
credentials, conflicting values or unknown physical isolation block only the
dependent actions; report the field, owner and recovery condition without values.

Retain a before-operation inventory of unrelated Docker containers (IDs, start
times and restart counts). Compare it after startup; preserve other projects and
all data/signing volumes. A WT namespace alone does not establish database isolation.

## Git and Image Reconciliation

Before deciding whether a service can be reused, collect live Git evidence. Include
both committed changes and the dirty worktree; a healthy old container does not
prove that it contains the current source.

```powershell
git status --short
git log -15 --format="%h|%ad|%s" --date=iso-strict
git diff --name-only HEAD~15..HEAD
git diff --name-only
git diff --cached --name-only
```

Treat `HEAD~15..HEAD` as a recent-change summary only. For every backend service
requested by the user, and for every required backend when the user requests the
full runtime, compare the newest commit across that service's source/build inputs
with its current image. This catches an image that predates a relevant commit
outside the 15-commit window.

Use the repository's Compose service names as the mapping authority. Apply this
default mapping, then confirm unfamiliar paths against
`src/backend/host/_infra/docker/containers/backend-services.yml` and the dev-cli
service registry:

| Changed path | Compose service | Required action |
| --- | --- | --- |
| `src/backend/services/Coffee.Device/**` | `device` | Rebuild |
| `src/backend/services/Coffee.FulfillmentIntegration/**` | `device` | Rebuild; Device hosts the runtime adapter |
| `src/backend/services/Coffee.Organization/**` | `organization` | Rebuild |
| `src/backend/services/Coffee.Product/**` | `product` | Rebuild |
| `src/backend/services/Coffee.Order/**` | `order` | Rebuild |
| `src/backend/services/Coffee.Administration/**` | `administration` | Rebuild |
| `src/backend/host/gateway-web/**` | `gateway` | Rebuild |
| `src/backend/host/_infra/**` | runtime contract / Compose | Reconcile contract; rebuild affected services |
| `src/backend/shared/**`, `Directory.*`, `NuGet.Config`, Dockerfiles | dependent backend services | Rebuild every dependent service |
| `src/web/apps/<app>/**` | matching frontend | Restart the frontend after backend readiness |
| `tools/dev-cli/**` | control plane | Re-read command and registry behavior; do not infer service images |

When a changed API provider and its remote-service consumer are in the same
request path, rebuild both. For example, an Organization API definition change
requires the `organization` provider and the `order` consumer; a Product facts
definition change requires `product` and its consumer. If a changed path cannot be
mapped to a Compose service, stop with `BLOCKED` and report the path and the
mapping command used.

Derive each running service's selected image tag from the container, then inspect
both the tag and immutable container image ID:

```powershell
docker inspect <container> --format "{{.Config.Image}}|{{.Image}}|{{.State.StartedAt}}"
docker image inspect <config-image-tag> --format "{{.RepoTags}}|{{.Id}}|{{.Created}}"
docker image inspect <container-image-id> --format "{{.RepoTags}}|{{.Id}}|{{.Created}}"
```

For every compared service, read the running immutable image's source identity:

```powershell
python tools/dev-cli/dev.py service deployment --service <service-id> --json
```

`sourceFreshness=current` proves that `sourceFingerprint` matches
`currentSourceFingerprint`, including dirty backend inputs. `stale` requires a
rebuild; `unknown` means the image label or local source identity is unavailable.
For images without this fingerprint (such as the separate Mock build), compare
the newest commit and dirty files across their actual Dockerfile/COPY inputs:

```powershell
git log -1 --format="%ct|%h|%s" -- <changed-path>
```

Force a rebuild when any of these conditions holds:

- `sourceFreshness=stale`, or relevant dirty files lack a matching image fingerprint;
- an image without a source fingerprint predates the newest relevant input commit;
- the image tag or immutable image ID cannot be inspected;
- the requested build did not complete successfully, or container creation/recreation failed.

Healthy status alone authorizes reuse only when the Git-to-image check proves the
image is current. A timestamp is diagnostic evidence: a successful cached build can
retain an earlier `Created` value. Require a matching immutable image ID and source
fingerprint to resolve that case; missing or mismatched source evidence remains
`BLOCKED`. Never change image timestamps to make a check pass.

## Infra Preflight

Inspect the current worktree and read the existing runtime contract before
generating a replacement. For `infra-profile external`, confirm the current
Docker-published host ports before every startup. Use the following order:

1. Read `python tools/dev-cli/dev.py runtime status --json` and the existing
   `.config/runtime/port-map.json` as prior-run evidence only.
2. Read Docker Desktop's current port mapping. Prefer a Docker CLI view when it
   is available in the runtime-owning environment:

   ```powershell
   docker ps --format "table {{.Names}}\t{{.Ports}}"
   ```

   When the mapping is supplied as a Windows screenshot, convert the file with
   `wslpath -u`, verify it is readable, then inspect the converted path. Do not
   infer a replacement port from an unrelated listener.
3. Read the Docker network aliases and internal ports for PostgreSQL, Redis,
   and RabbitMQ. For the current Infra containers, inspect them with:

   ```powershell
   docker inspect <owned-postgres> <owned-redis> <owned-rabbitmq> --format "{{.Name}} {{range $name,$net := .NetworkSettings.Networks}}{{$name}}={{$net.IPAddress}} {{end}}"
   ```

4. Compare the current published PostgreSQL, Redis, RabbitMQ AMQP, management,
   and MQTT ports with `POSTGRES_*`, `REDIS_*`, and `RABBITMQ_*`; compare the
   Docker aliases and internal ports with the matching `*_CONTAINER_HOST` and
   `*_CONTAINER_PORT` entries in `.config/services.json` under
   `environments.local.variables`. Update that ignored local file before running
   `runtime prepare`. Resolve names, addresses and ports from the current ownership
   inventory; never reuse another worktree's mapping as a default.
5. Run `runtime prepare` followed by the dependency probe. The probe is the
   live confirmation that the selected mapping is usable from WSL.

```powershell
python tools/dev-cli/dev.py runtime status --json
python tools/dev-cli/dev.py runtime prepare --infra-profile external --json
python tools/dev-cli/dev.py dependency probe --json
```

Use the resolved `infra.connections` values in `port-map.json` and the
dependency probe result as the runtime Infra truth. When the published mapping
changes, update `.config/services.json`, then repeat `runtime
prepare` and `dependency probe`. Keep passwords and connection strings out of
reports.

Continue only when `preflightVerdict=pass`. A failed probe is `BLOCKED`; report
the `portMapPath` and `outputPath` and keep startup stopped. A warning remains a
warning in the final runtime report.

## Same-WT Compose Runtime Reconciliation

Run this reconciliation immediately after `runtime prepare` and before the
dependency probe or `stack up`. A Compose project is part of the runtime
identity: the expected project is `backend-app-wt{WT_ID}-b{bandBase}` from the
new `port-map.json`. Two projects for the same worktree can share the same
RabbitMQ vhost and consumer queue while their `runId` headers differ. RabbitMQ
then distributes a payment event to one consumer; an earlier run can reject and
acknowledge it before the current Device runtime creates its fulfillment batch.

Use Docker Compose labels as the ownership proof. A cleanup candidate satisfies
all of these conditions:

- `com.docker.compose.project` matches `backend-app-wt{WT_ID}-b<band>`.
- Its band differs from the expected project band.
- `com.docker.compose.project.working_dir` equals this worktree's
  `src/backend/host/_infra/docker/containers` directory.

The working-directory check keeps another worktree with an independently
allocated WT_ID outside this cleanup scope. Treat a missing runtime contract,
missing label, malformed project name, or a candidate that fails the ownership
proof as `BLOCKED`; retain its container IDs and stop before cleanup.

```bash
runtime_contract=.config/runtime/port-map.json
containers_dir="$PWD/src/backend/host/_infra/docker/containers"
worktree_containers_dir="$(cd "$containers_dir" && pwd -P)"
wt_id="$(jq -er '.wtId | select(type == "number")' "$runtime_contract")"
band_base="$(jq -er '.bandBase | select(type == "number")' "$runtime_contract")"
infra_mode="$(jq -er '.infra.mode | select(type == "string")' "$runtime_contract")"
infra_profile="$(jq -er '.infra.profile | select(type == "string")' "$runtime_contract")"
expected_project="backend-app-wt${wt_id}-b${band_base}"

mapfile -t stale_projects < <(
  docker ps -a --filter label=com.docker.compose.project \
    --format '{{.Label "com.docker.compose.project"}}|{{.Label "com.docker.compose.project.working_dir"}}' |
  awk -F'|' -v wt="$wt_id" -v expected="$expected_project" -v workdir="$worktree_containers_dir" '
    $2 == workdir && $1 != expected && $1 ~ ("^backend-app-wt" wt "-b[0-9]+$") { print $1 }
  ' | sort -u
)

for stale_project in "${stale_projects[@]}"; do
  docker ps -a --filter "label=com.docker.compose.project=${stale_project}" \
    --format '{{.ID}}|{{.Names}}|{{.Label "com.docker.compose.service"}}'

  BACKEND_COMPOSE_PROJECT_NAME="$stale_project" \
  pwsh -File src/backend/host/_infra/docker/down.ps1 \
    -InfraMode "$infra_mode" \
    -InfraProfile "$infra_profile" \
    -BackendOnly

  remaining="$(docker ps -a --filter "label=com.docker.compose.project=${stale_project}" -q)"
  test -z "$remaining" || {
    printf 'BLOCKED: residual Compose project remains: %s\\n' "$stale_project" >&2
    exit 1
  }
done
```

`down.ps1 -BackendOnly` uses the repository's module-aware Compose shutdown
path. It preserves external PostgreSQL, Redis, RabbitMQ, volumes, images, and
other Compose projects. Keep `--remove-orphans`, global Docker cleanup, port
cleanup, and volume deletion outside this workflow.

Run the candidate scan again after `runtime ensure`. The final scan must return
an empty candidate set, while the expected Compose project remains present. A
late residual candidate receives the same scoped cleanup, followed by
`service health --all --json`; a remaining candidate or failed health result is
`BLOCKED`.

## Rebuild and Restart

Run build and restart operations sequentially within this task. Wait for each
operation's final successful result before starting the next; an accepted detached
operation is still running. Do not launch concurrent `stack up` commands. Stop
subsequent builds and deployment on failure and retain the failing operation's logs
and exit code.

The control plane builds requested backend images one service at a time, including
full rebuilds, and completes both Core and Mock builds before starting backend
containers. Preserve the complete requested service set and build cache. After
backend readiness, start/restart and verify each requested frontend in sequence.
This serializes explicit image rebuilds. Partial rebuilds retain Compose's existing
missing-image startup behavior; full rebuild startup uses `--no-build`. Independent
invocations and parallel work inside a single image remain outside this guarantee.

Honor an explicit rebuild/restart scope before applying incremental reuse:

- Ordinary startup may reuse healthy, source-current services.
- An explicit service rebuild includes that service even when its image is current.
- A full rebuild includes every required backend selected by the registry and
  managed provider mode, and starts/restarts all requested frontends (the default two
  when none are named). Include analytics/translation and selected mocks; do not
  reduce this set to only Git-changed services. Use `--force-recreate` for existing
  selected backend containers so a cached build still satisfies an explicit restart.

For ordinary incremental startup, use the smallest affected backend set after
Git/image reconciliation. Keep `--backend-services` and
`--rebuild-backend-images` identical so a requested rebuild cannot silently omit
the service from startup:

```powershell
python tools/dev-cli/dev.py stack up `
  --wt-id <wtId> `
  --infra-profile external `
  --backend-services <service-a,service-b> `
  --rebuild-backend-images <service-a,service-b> `
  --json
```

Do not use `stack down`, global process kills, port cleanup, port rotation, or lock
deletion to force a refresh. `stack up` must return success. A requested rebuild
requires `Built` plus `Created`/`Started` when no container existed, or
`Recreated`/`Started` for an existing container. Record the observed branch;
do not recreate a newly created healthy container merely to obtain that word.
A partial build, omitted service or failed creation/recreation is `BLOCKED`.

## AuthServer Signing-Key Recovery

The worktree AuthServer stores its development OpenIddict certificate in the
worktree-specific Docker volume `authserver_openiddict_keys`. The first rollout
of this mechanism, a removed volume, or an AuthServer signing configuration
change creates a new JWKS signing key. Treat that as a signing-key epoch and
restart resource-service validators only after the new AuthServer is healthy.

`backendAuthServerModule.ResolveRuntimeCertificate` reuses the existing certificate
helper when Development explicitly configures `AuthServer:WorktreeSigningCertificatePath`,
including Compose with `USE_WORKTREE_RUNTIME=0`. Keep the configured path and persistent
volume paired; do not change the global runtime switch to recover a signing key.
Development without an explicit path retains ephemeral certificates; the production
certificate branch stays unchanged. Temporary-directory reload/signature tests prove
the code branch only. Actual volume persistence, restart and old-token resource
acceptance require a separately authorized runtime verification.

Run these phases separately, retaining the same approved Infra configuration:

```powershell
# Phase 1: publish the signing key and wait for AuthServer readiness.
python tools/dev-cli/dev.py stack up `
  --wt-id <wtId> `
  --infra-profile external `
  --backend-services authserver `
  --rebuild-backend-images authserver `
  --json
python tools/dev-cli/dev.py service health --service auth-server --json

# Phase 2: refresh JWT validators and the remaining runtime-owned backend container.
python tools/dev-cli/dev.py stack up `
  --wt-id <wtId> `
  --infra-profile external `
  --backend-services gateway,administration,identity,language,saas,settings,organization,product,order,device,mock-production-platform `
  --json
```

Use the phase sequence for signing-key epochs even when only AuthServer source
changed. Do not combine the two phases: each validator must discover the new
JWKS only after AuthServer has published it. Record the AuthServer health result
and the second phase's creation/recreation and `Started` evidence before declaring
recovery ready. Rebuild validator images only when Git-to-image reconciliation
finds relevant source or build-input changes.

Record the stack `runId`, command start time, runtime contract, and evidence paths.
After the stack command returns, verify every affected service with all of the
following:

```powershell
docker image inspect <image-tag> --format "{{.RepoTags}}|{{.Id}}|{{.Created}}"
docker inspect <container> --format "{{.Name}}|{{.Image}}|{{.Config.Image}}|{{.State.Status}}|{{.State.StartedAt}}"
python tools/dev-cli/dev.py service health --service <service> --json
```

Record `Created` and the deployment query's `imageCreatedAtUtc` for diagnosis.
Require `sourceFreshness=current` for the common backend image build, and resolve
the container's immutable `.Image` ID with `docker image inspect <container-image-id>`
to confirm that the expected rebuilt tag is present. Retain successful `Built`,
`Created`/`Recreated`, and `Started` evidence even when Docker reuses an image ID or creation
time. The container `StartedAt` must be after the rebuild command start, and service
health must be `healthy` / `ready`. Missing source proof, an unresolved image ID, or
a tag that does not resolve to the running container is `BLOCKED`. Capture migration
and startup evidence from each changed container:

```powershell
docker logs --since 20m <container> 2>&1 |
  Select-String -Pattern "Migration|migrat|Now listening|Application started|Unhandled exception|Migration failed|42P01" -CaseSensitive:$false
```

The control plane scopes startup log snapshots to this operation's start time,
retains at most 2,000 lines per service, and times out each read after 30 seconds.
Read `composeLogs.logCollection` and the per-service `logStatus` / `logTruncated`
fields in `backend-compose.json`. Live log traces use the same bounded tail and
expose its scope in `liveCollection`. Truncated or unavailable logs cannot prove
an error-free startup window; keep that evidence check `BLOCKED` and collect the
specific missing interval separately. Service health and log completeness retain
their separate verdicts.

Archive each phase's Compose metadata and actual log files under its operation ID
before another stack command can replace run-scoped paths. An earlier AuthServer
start requires its own startup window even when later phases reuse it. Preserve
interrupted/failed operations; an accepted detached operation is not a completed build.

When the change affects a cross-service contract, additionally query the relevant
provider `/api/abp/api-definition` and verify the changed action is present before
calling the consumer ready. A healthy consumer with a stale remote API definition
remains `BLOCKED`.

### Frontend lifecycle

Follow [command lifecycle](../../../../docs2/handbook/standards/engineering-behavior-standard.md#18-命令与进程生命周期must)
and [lifecycle verification](../../../../docs2/handbook/standards/testing-standards.md#进程生命周期验证).
Use `dev.py service restart/health/stop`; do not wrap startup in an ad-hoc background
shell or create dated recovery units as the normal workflow. On Linux the frontend
adapter requires the user's systemd manager and binds one unit to the canonical
worktree path and service. Host preflight precedes replacement of an existing process;
there is no silent fallback to an Agent-owned child.

Retain the recorded unit and verify actual spawn/listener cgroup ownership together
with health after the startup command exits. Report missing lifecycle evidence as
`LIFECYCLE_UNVERIFIED`; a healthy HTTP response alone does not establish survival
across an Agent turn. Reuse prior mechanism evidence when applicable. Existing
non-Linux spawning retains its original contract without claiming independently
verified lifetime. Do not enable boot startup or automatic restart by default.

For every changed or explicitly requested-to-restart frontend, record its current health/PID, restart it through the
control plane, and verify the new process before final readiness:

```powershell
python tools/dev-cli/dev.py service health --service <frontend> --json
python tools/dev-cli/dev.py service restart --service <frontend> --wait --json
python tools/dev-cli/dev.py service health --service <frontend> --json
```

For a frontend with no previous PID, a successful initial control-plane start
counts; retain its new PID instead of restarting it again. Require a successful
start/restart action, a new PID when a previous PID existed, and
healthy HTML plus Vite-transform checks. A healthy frontend process that predates
the latest relevant frontend commit remains `BLOCKED` until restarted.

## Start

When the Git-to-image check identifies affected backend services, run the targeted
`stack up` first, then run `runtime ensure` with the same Infra profile to restore
the requested frontend set and obtain final readiness. An explicit rebuild uses
its requested set even when Git/image checks find no stale services. When no
backend rebuild/restart is requested or needed, run `runtime ensure` directly:

```powershell
python tools/dev-cli/dev.py runtime ensure --infra-profile external --json
```

To replace the default frontend set, repeat `--frontend`:

```powershell
python tools/dev-cli/dev.py runtime ensure `
  --frontend backoffice-admin `
  --frontend touch-console `
  --infra-profile external `
  --wait-seconds 120 `
  --json
```

Use the same `--infra-profile` and controlled Infra configuration used during
preflight. `runtime ensure` repeats the external Infra probe before reusing a
healthy runtime, so a stale port map cannot silently authorize startup.

For external dependencies, keep the current Docker-published and container
network mappings in `.config/services.json` under `environments.local.variables`.
Shell values remain
per-run overrides. Keep secret values in that ignored local file, the shell, or
secure storage; the Skill reports only the preflight verdict.

## Report

Read the JSON result and report:

- `status=ready` as `REUSED` when `action=reused` and `STARTED` otherwise.
- `status=blocked` as `BLOCKED`, including `recovery.command` and the evidence
  path present in `recovery.message`.
- Git range/dirty state, changed paths, mapped services, rebuilt services, and
  services intentionally skipped with their reasons.
- Previous and current image tags/digests/creation times, plus `Built`,
  `Created`/`Recreated`, and `Started` evidence for every requested rebuild.
- Configuration source/target paths, selected services, added/conflicting key
  names, private-permission checks and physical-isolation evidence; never values.
- Container image, container start status, health result, migration/startup log
  evidence, and any API-definition probe used for cross-service compatibility.
- Worktree, WT_ID, runId, and infra profile from `runtime`.
- Expected Compose project, every released same-WT residual project, its
  container IDs/services, and the post-clean zero-residual result.
- Preflight status from `preflight.status`.
- Infra evidence from `portMapPath` and `dependencyPreflight.outputPath` when present.
- The external Infra configuration path and resolved non-secret host/port values.
- Required readiness as `readiness.requiredHealthy/readiness.requiredTotal`.
- Frontend lifecycle owner/unit, spawn/listener cgroup verification and the evidence
  level actually checked; keep cross-turn, logout and boot persistence separate.
- Optional frontend warnings from `readiness.optionalUnhealthy`.
- Formal service addresses from `entrypoints.formal`.
- Backoffice operator URL from `entrypoints.operator.backoffice-admin`.
- `E2E: NOT_RUN_BY_CONTRACT`.

Use the exact URLs returned by the command. Preserve the JSON output and any
run-scoped evidence path for follow-up diagnosis.

## Boundaries

Do not run `dev.py test run`, `pnpm -C src/web test:gate`, Playwright,
`test-data`, auth-state setup, browser automation, global `stack down`, port
cleanup, port rotation, or lock deletion from this Skill. The scoped
same-WT Compose cleanup defined above is the startup reconciliation action.

For targeted diagnosis or recovery, retain these lower-level commands. Run
`runtime prepare` again after any controlled host/port change:

```powershell
python tools/dev-cli/dev.py runtime status --json
python tools/dev-cli/dev.py runtime prepare --json
python tools/dev-cli/dev.py stack up --json
python tools/dev-cli/dev.py service health --all --json
python tools/dev-cli/dev.py service restart --service <service> --json
```
