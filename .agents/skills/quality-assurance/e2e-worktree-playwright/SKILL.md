---
name: e2e-worktree-playwright
description: |
  Execute explicitly authorized strict Playwright E2E through the repository control plane with worktree isolation and reproducible artifacts.
---

# e2e-worktree-playwright

## Purpose

Execute strict Playwright E2E with worktree port isolation and reproducible artifacts.

## Authorization and readiness

Before any execution, read `docs2/handbook/standards/testing-standards.md` and `docs2/testing/ai-first/index.md`. Consume their current-task E2E authorization, Golden Journey admission and credential requirements. Start runtime discovery with `python tools/dev-cli/dev.py runtime status`.

A worktree status, debugging or implementation request keeps its original scope. Missing E2E authorization uses the canonical deferred status; an explicit user prohibition is recorded with its reason while other authorized work continues. Both gate and critical modes require the same E2E authorization.

## Inputs

- `wt_id`: 1..10
- `mode`: `critical` | `gate` (default: `gate`)

## Execution Contract

### Recommended runtime prep (when you need explicit contract evidence)
```bash
python tools/dev-cli/dev.py runtime prepare --wt-id <wt_id>
python tools/dev-cli/dev.py runtime validate
```

### Gate mode (preferred entry, authoritative verdict delegated)
```bash
WT_ID=<wt_id> python tools/dev-cli/dev.py test run
```

This is the preferred control-plane entry. It owns runtime preparation, stack orchestration,
artifact discovery, and the final repo-native gate verdict.

If `tools/dev-cli/dev.py` is unavailable, report the control-plane failure and recovery needed; preserve unrun evidence.

Recommended diagnostic sequence before rerunning gate:

```bash
WT_ID=<wt_id> python tools/dev-cli/dev.py test debug --json
WT_ID=<wt_id> python tools/dev-cli/dev.py test report --latest
```

### Critical mode (diagnostic-only)
```bash
WT_ID=<wt_id> pnpm -C src/web test:e2e:critical
```

Critical mode helps narrow failures but does **not** produce the authoritative repo-level E2E verdict.

## Truth Sources

- `src/web/scripts/run-gate-judge.mjs`
- `tools/dev-cli/commands/runtime.py`
- `tools/dev-cli/commands/test.py`
- `src/backend/host/_infra/scripts/run-dotnet-worktree.mjs`
- `src/backend/host/_infra/scripts/controlled-stop-owned-ports.mjs`
- `docs2/handbook/standards/testing-standards.md`

## Outputs

### Gate mode

- `test-reports/web/runs/{runId}/gate/gate-result.json`
- `test-reports/web/runs/{runId}/gate/failure-packet.json`
- `test-reports/web/runs/{runId}/gate/dependency-report.json`
- `test-reports/web/runs/{runId}/gate/artifact-index.json`
- `test-reports/web/runs/{runId}/playwright-report/index.html`

### Critical mode

- `test-reports/web/runs/{runId}/gate/critical-e2e-result.json`
- `test-reports/web/runs/{runId}/gate/critical-e2e-failure.json`（失败时）
- `test-reports/web/runs/{runId}/playwright-report/index.html`

## Must Not

- Do not use legacy 5800 fallback strategy.
- Do not run global kill-port.
- Do not treat `critical` mode as a replacement for `dev test run` / `pnpm -C src/web test:gate`.
- Do not skip back to `test:e2e:critical` when the task requires completion evidence.
