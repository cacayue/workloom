---
name: external-skill-updater
description: Investigate, update, document, and verify external or vendored project skills. Use for upstream syncs and source/ref matrices; preserve project adapters and distinguish project skills from global installations.
---

# External Skill Updater

Use the repository Skill lifecycle with the current host's `skill-creator`.
Recover the management Issue before repository writes. Keep existing WIP and
`agents/openai.yaml` policy/dependencies. An update request covers the selected
project skills; global installations and host configuration retain their own scope.

## Investigate before planning

From the repository root, run the existing cross-platform ref collector:

```bash
powershell -NoProfile -File .agents/skills/external-skill-updater/scripts/collect-skill-refs.ps1
```

Use `pwsh` when that is the installed PowerShell executable. Read the collector
before running it; it must exclude dependencies and generated/test fixtures.

Read `.agents/skills/SKILLS_INDEX.md`, applicable `AGENTS.md`, `.pi/settings.json`
and `.pi/agent/settings.json` when present. Inspect `git status`, local source
notes and install shapes. Run `npx skills list -g --json` to inventory global
skills; inventory does not authorize updating them. Record missing tooling.

The index's source matrix identifies upstream URLs and previous revisions.
Resolve current upstream revisions from their real repositories or packages.
Download public source into the task evidence directory; never upload local
source, credentials or configuration. Do not invent a source or reuse obsolete
machine-specific checkout paths.

## Review and update by source

- **Vendored skill collections:** compare the previously recorded source, current
  local files and a fixed new upstream revision. Update installed skills and
  their referenced resources; preserve invocation names and project adapters.
  Keep a recoverable local snapshot. Resolve conflicts before applying the candidate.
- **GStack:** preserve its canonical checkout and platform distributions. Retain
  `CODEX_BROWSER`, `browse/references/codex-browser.md`, evidence/CDP code and tests,
  lifecycle fixes and project metadata. Merge generation sources, then regenerate
  with the new release's actual CLI. Validate aliases remain relative. Check the
  new Bun/package/lock requirements in isolation; never overwrite another task's
  runtime dependencies or restart its browser. New page-replacement paths must
  preserve retained evidence or reject the operation before changing state.
- **talk-normal:** preserve the local compact `prompt.md`. Review upstream changes
  before updating it; use the existing installer only when the prompt changes.
  Verify the generated block is unique and content outside it is preserved.
- **OpenSpec:** retain the historical-use adapter. Generate in an isolated project
  only after version, profile, delivery and workflows are known. Inspect the
  actual output path before syncing; apply the repository's history adapter.
- **AIDLC:** keep Core non-callable and preserve the Host Adapter. A release that
  introduces a mandatory engine needs its scripts, state paths, recovery and
  approval flow integrated together. The old document-only route cannot import it.
- **CLI-bundled skills:** export into an isolated directory with the installed
  CLI's supported path option, review the diff, then sync the project copy.
  Index refresh commands such as `gitnexus analyze --index-only` do not update skills.
- **Unknown source:** retain current files and record the missing source evidence.

Never bulk-delete flat directories. Remove only confirmed obsolete, task-owned
copies after checking links, host discovery and recovery; retain canonical roots.

## Synchronize and verify

Refresh allowlists and `.agents/skills/CATALOG.md` through
`local-skills-manifest` and `skills-index-updater`. In
`.agents/skills/SKILLS_INDEX.md`, maintain the external source matrix, execution
matrix, readiness and disk-derived ref matrix. `AGENTS.md` points to that matrix;
edit only when its routing becomes inaccurate.

Run `node scripts/skills/validate-skills.cjs` and the affected skill checks.
For GStack, include Codex browser routing, evidence/CDP, lifecycle and generation
checks. For scripts, run their existing behavioral tests. Select documentation
and instruction checks from the current lifecycle standard; do not copy commands
from another repository. Static discovery does not prove runtime or host loading.

Report per-source revision, changed paths, actual checks, retained adaptations
and blockers in the existing Issue and evidence record. Use `UPDATED` only after
sync and validation; use `READY_WITH_DIFF_REVIEW`, `BLOCKED_SOURCE_UNKNOWN`,
`BLOCKED_FOR_GENERATION_PARAMS` or `BLOCKED_FOR_PI_VISIBILITY_DECISION` when applicable.
An unchanged selected source is reported as checked/unchanged, with its revision.
