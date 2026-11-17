---
name: verify
description: |
  Run the minimum repository verification chain with command truth from project scripts/config.
---

# verify

## Purpose

Run the minimum repository verification chain with command truth from project scripts/config.

## Inputs

- `scope`: `frontend` | `backend` | `full` (default: `full`)
- `include_e2e`: `true|false` (default: `false`)

## Execution Contract

Read `docs2/handbook/standards/testing-standards.md` first. Resolve
commands from current scripts/config and the owning task's delivery phase.
`scope=full` selects both source domains; report its actual source/runtime/E2E
coverage separately. Ordinary single-file feedback uses native FOCUSED commands.

### frontend
```bash
pnpm -C src/web check
pnpm -C src/web test:unit
```

### backend
```bash
dotnet build src/backend/backend.Master.slnx
python scripts/backend-tests/run_all.py --execution source
```

The build alone does not discover/run all test projects. The above composite is
`FULL_SOURCE`, suitable for source verification and applicable work-branch
checks. When the owning phase requires the complete Native/runtime collection
(MR, protected merge, relevant release or business acceptance closure), use the
existing runner with `--execution all` instead of `--execution source`, after
its real environment, identity and action authorization are satisfied. Missing
preconditions or authority leave that required collection unrun and Delivery
blocked. Never label source-only results as complete runtime acceptance.

### full
Run the selected frontend + backend chains, reusing evidence that remains valid
for the same candidate, inputs and required assertions under the test standard.

### include_e2e=true
Treat this input as a requested test selection. Before execution, check current
task E2E authority, any explicit deferral, required admission and Credential
Bridge preflight under Testing Standards. Scope/type triggers (ports, Gateway,
auth-state or Journey changes) require a coverage decision; they do not grant
E2E execution. Missing authority records `NOT_AUTHORIZED` and
`E2E_DEFERRED_BY_REPOSITORY_POLICY`; an unmet required check keeps Delivery
blocked while independently authorized checks may continue.

After authorization and prerequisites pass, use the existing control-plane entry:
```bash
python tools/dev-cli/dev.py test run
```

If the control plane is unavailable, preserve the failure and recovery owner as
`BLOCKED`; do not substitute direct gate/Playwright execution to bypass its
preconditions. Diagnostics retain their scoped verdict and original authority.

## Outputs

- Selected scope, owning delivery phase, actual source/runtime/E2E coverage and unrun/blocked requirements
- Exit code summary
- Failed command + reproducible command line
- If e2e involved, attach artifacts path under `test-reports/web/runs/{runId}/gate`
- If e2e involved, prefer `artifact-index.json` and `test-reports/web/runs/{runId}/playwright-report/index.html` as the derivative artifact discovery surfaces

## Must Not

- Do not mutate business code.
- Do not bypass strict checks.
- Do not claim E2E completion from `debug`, `report`, or `test:e2e:critical` outputs.
