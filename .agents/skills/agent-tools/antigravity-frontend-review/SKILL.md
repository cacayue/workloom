---
name: antigravity-frontend-review
description: Use when the user requests a structured, read-only Antigravity or Gemini second opinion on a Vue/Vben page, UI diff, visual design, responsive or accessibility behavior, frontend architecture, API adapters, routes, permissions, tenant state, or test seams. Prepare sanitized evidence, run the isolated frontend-review adapter with `gemini-3.8-flash-high`, and return an evidence-based ResultEnvelope for primary-agent verification.
---

# Antigravity Frontend Review Subagent

Use Antigravity as an independent read-only frontend reviewer. The primary agent
owns repository governance, source inspection, testing, runtime evidence, and
final acceptance. The reviewer's exit code or verdict never replaces primary
verification.

## Route direct tasks

Use `$antigravity-agent-cli` for direct coding, debugging, planning, arbitrary
Gemini consultation, interactive sessions, or caller-selected native `agy`
options. This Skill owns the structured frontend-review adapter only.

## Role and permission boundary

The reviewer is evidence-only: it receives a sanitized evidence bundle, runs in
an isolated sandbox (`.gos/runs/antigravity-frontend-review/<runId>/attempts/<n>/sandbox/`),
and never receives repository `--add-dir`, write, or escalation permissions.
Implementation requests route to a separate authorized task. Unrestricted
escalation is a distinct future task requiring explicit user authorization and a
disposable worktree; the default path always refuses.

## Review modes and evidence classes

| Mode | Scope | Required evidence |
| --- | --- | --- |
| `page-static` | Vue templates, styles, composables, diff, page states | Target paths and diff |
| `page-visual` | Hierarchy, density, spacing, responsive, a11y | `page-static` plus viewport-tagged screenshot descriptions |
| `architecture` | Module boundaries, adapters, state, routes, permissions, tests | Relevant source excerpts and diff |
| `combined` | Page and architecture | All applicable evidence |

Mark a missing evidence class as a limitation. Static inspection never supports
runtime, E2E, or manual-acceptance claims.

## Invoke the review

1. Read repository `DESIGN.md`, frontend standards, and the nearest `AGENTS.md`.
2. Build the sanitized evidence bundle with [references/review-prompt-template.md](references/review-prompt-template.md): source excerpts with paths and line numbers, diff hunks, governance rules, visual descriptions, and explicit limits. Exclude credentials, tokens, `.env` content, generated dependencies, and unrelated files.
3. Run:

```powershell
pwsh -NoProfile -File .agents/skills/agent-tools/antigravity-frontend-review/scripts/run-antigravity-review.ps1 `
  -PromptFile <review-prompt.md> `
  -EvidenceFile <sanitized-evidence.md> `
  -Mode combined `
  -Model gemini-3.8-flash-high `
  -TimeoutSec 900 `
  -RunId <stable-run-id>
```

Prompt and evidence reach `agy` through a single-line NDJSON stdin message
(`{"event":"user","message":{"content":[{"type":"text","text":"..."}]}}`), never
through concatenated command-line arguments. The runner uses `--sandbox --model
<model> --output-format stream-json --input-format stream-json --json-schema
<review-schema>` (verified against agy 1.1.23, where stream-json modes imply
print mode and `--json-schema` applies to the final result). Local validation
in `review-runner-core.mjs` fully enforces the bundled schema:
`additionalProperties: false` at the top level and per finding, required
fields, string/array types, and non-empty values. Fenced-JSON recovery from
prose responses still runs the same schema check. `--dangerously-skip-permissions`,
accept-edits, unrestricted modes, and `--add-dir` are forbidden by default.

## Preflight and model policy

The runner records `agy` path, version, capability flags, and model listing into
`capability.json`. Default model is `gemini-3.8-flash-high`; an explicit
`-Model` wins. A missing model returns `MODEL_UNAVAILABLE` with the available
model summary, never a silent fallback. Auth missing returns `AUTH_REQUIRED`
with the sign-in hint and zero credential exposure.

## Route the ResultEnvelope

stdout's last line is the envelope. The reviewer's `changedFiles` is always
empty; `COMPLETED` requires evidence refs, explicit limitations, and findings
(empty array when zero findings). Failure codes: `BINARY_UNAVAILABLE`,
`MODEL_UNAVAILABLE`, `AUTH_REQUIRED`, `HEADLESS_PERMISSION_REQUIRED`,
`TIMEOUT`, `RESULT_MISSING`, `RESULT_INVALID`, `SCOPE_VIOLATION`,
`PROCESS_EXITED`. Permission markers (`jetski`, auto-denied, cannot prompt)
outrank exit code 0. A repository delta appearing during the review fails with
`SCOPE_VIOLATION`.

## Verify and report

1. Verify every cited file, symbol, and claim locally in the primary agent.
2. Keep findings with repository evidence inside the user scope.
3. Report static, visual, runtime, E2E, and manual-acceptance status separately.
4. Run repository-native checks only when source changes are in scope.

Scenario matrix and grading checks live in [evals/evals.json](evals/evals.json).
