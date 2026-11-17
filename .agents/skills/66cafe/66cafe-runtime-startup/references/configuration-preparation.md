# Prepare a worktree before starting its full runtime

## Choose the source and target

Use current-worktree configuration first. When files or required fields are
missing, use the reference worktree explicitly approved by the user or owning
Issue. Do not hard-code a worktree name or search historical backups for secrets.

The target must already have an allocated `.worktree-id`. Read `runtime status`
first. If this worktree has no claim, use `dev.py runtime allocate --json` before
configuration preparation; retain an existing claim and stop on ownership conflicts.
Do not hand-edit another worktree's ID. An existing target contract must be valid,
isolated and bound to that ID.
Without a contract, configuration preparation plans the control plane's isolated
`core` Infra for that ID; it does not create containers or a runtime contract.
Confirm this Infra choice and existing volume/version ownership before starting it.

The preparation command uses the existing service and Compose key sets. It:

- Selects startup credentials and the limited startup identity fields only.
- Rebinds service PostgreSQL connections to the target contract (or planned
  isolated core endpoint), preserving database names and connection options.
- Reconstructs an existing external target's host/port, credential and namespace
  inputs from that target contract, so a subsequent prepare retains its bindings.
- Excludes reference callbacks, store serials, tenant authorization lists,
  scoped-tenant bindings and payment-signing initialization inputs.
- Uses the internal managed refund-provider URL when that managed mode is selected;
  an external provider needs an explicit target binding.
- Preserves unrelated target fields. Different selected values fail with field
  names only; connection strings are compared semantically.
- Validates required service inputs and private Compose projections before
  publishing configuration. Source files remain unchanged.

The command rejects an observable shared PostgreSQL endpoint, but distinct DNS
names/ports alone do not prove physical isolation. Verify the actual Docker
container, database target, volumes and labels before any backend migrations.
Do not generate new credentials to hide an absent approved source.

## Prepare and check the plan

Run from the target root. Substitute the approved source path and supported
Python interpreter. These commands never print credential values:

```bash
tools/dev-cli/.venv/bin/python tools/dev-cli/dev.py --json config prepare-runtime \
  --from-worktree /absolute/approved/reference --dry-run
tools/dev-cli/.venv/bin/python tools/dev-cli/dev.py --json config prepare-runtime \
  --from-worktree /absolute/approved/reference
```

For a bounded backend request, pass the same comma-separated `--services` to
both commands. Empty service selection prepares the full backend configuration.
`planned`/`prepared` describe configuration, not runtime readiness.

Dry-run leaves both worktrees unchanged. Apply creates owner-only target
configuration directories and atomic private JSON/env files; only caller-owned,
non-symlink directories can have their permissions tightened. Existing unsafe
files or generated-file targets are rejected before configuration publication.
Each file is replaced atomically; an I/O failure is a failed preparation and
requires inspecting the affected paths before an idempotent rerun.

Preserve the JSON result with the owning operation. It contains added/excluded key
names, selected services and the target namespace/profile, without values.
Missing keys, conflicts and invalid source permissions require the configuration
owner; never bypass them with shell-wide imports or complete directory copies.

## Start the chosen Infra and complete both backend and frontend readiness

- **Existing external Infra:** compare current published and container-network
  mappings with the target `services.json`; then use `runtime prepare`, same-WT
  reconciliation and `dependency probe` from the main Skill.
- **New isolated core Infra:** after volume/version and ownership checks, use
  `runtime prepare --infra-mode isolated --infra-profile core`. Use `stack up`
  with that same mode/profile to create the owned Infra. The core contract reads
  managed Redis/RabbitMQ credentials; shell credentials retain precedence.
  Require successful dependency probes before declaring readiness. Keep this
  profile through subsequent `stack up` and `runtime ensure` commands.
- **Changed Infra profile:** make the ownership/configuration decision explicit,
  prepare again and require a new dependency probe; record the change. Do not
  silently redirect a missing target to another project's running Infra.

Use the service registry and managed refund mode to determine required backends;
the default frontends are `backoffice-admin` and `touch-console`. Apply Git/image
checks and AuthServer signing-epoch ordering from the main Skill. An explicit
full rebuild covers all required backends even when their source is current;
an explicit full restart also restarts existing requested frontends. Then run
`runtime ensure` with the chosen profile. Check required backend health plus both
frontends' HTML and Vite transforms. A frontend-only result leaves full startup
incomplete. Business profiles/callbacks remain a separate owner's work.

## Retain failures and protect other projects

RabbitMQ management may lag container startup; the control plane waits for its
listener with a bounded budget and fails authentication errors immediately.
Keep failed probes and build logs. Use `stack up --detach` only with its
operation ID and terminal result; `accepted` alone proves dispatch only. An
import failure or dead supervisor remains a failed operation; retain evidence
and resolve the cause or use the synchronous control-plane command.

Archive logs and Compose metadata per phase/operation before the next command
replaces run-scoped paths. Compare the protected-container inventory after the
final same-WT scan. Do not stop unrelated containers or remove data/signing volumes.
