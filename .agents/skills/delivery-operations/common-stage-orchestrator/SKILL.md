---
name: common-stage-orchestrator
description: Orchestrate repo-level reusable delivery stages using the handbook-defined stage registry and contracts. Use this whenever the user asks to run a common stage such as `prepare-delivery`, integrate delivery prep after verification, or standardize commit/PR draft handoff through the shared stage contract instead of embedding logic ad hoc in a domain skill.
---

# common-stage-orchestrator

Use the repository common stage registry as the only authority for reusable delivery-stage orchestration.

## Required reads

Read these before using the skill:

1. `docs2/handbook/workflows/common-stage-pipeline.md`
2. `.agents/skills/delivery-operations/git-commit-pr-writer/SKILL.md`
3. `docs2/handbook/standards/skill-lifecycle-standard.md` when this run also changes skills

## Purpose

This skill exists to keep reusable delivery logic out of individual domain skills until the shared stage contract is satisfied.

In phase 1, it has one active job:

- orchestrate `prepare-delivery`

And one registered handler:

- `git-commit-pr-writer`

## Phase 1 boundaries

Treat these as hard limits:

- Do not invent new stages beyond the handbook registry.
- Do not auto-run any stage without explicit user intent.
- Do not execute `git commit`, `git push`, PR creation, merge, or deployment.
- Do not claim that business-skill integration already exists when only the stage governance exists.
- Do not wire new callers into the stage system unless the user explicitly asks for that implementation work.

## Supported stage registry

Use only the registry defined in `common-stage-pipeline.md`:

- `plan-review`: reserved, not implemented
- `prepare-delivery`: active for governance definition
- `ship`: reserved, not implemented

If the user asks for `plan-review` or `ship`, explain that those names are reserved but not active in the current implementation and fail closed.

## Phase 1 active handler

`prepare-delivery` may dispatch only:

- `git-commit-pr-writer`

Do not add review, document sync, ship, or other handlers inside this skill unless the handbook registry is updated first.

## Accepted inputs

Expect a normalized `prepare_delivery_context` shaped like this:

```yaml
prepare_delivery_context:
  stage: prepare-delivery
  source_skill: string
  verification_status: passed|incomplete|failed
  verification_evidence:
    commands: string[]
    artifacts: string[]
  git_status: string
  git_diff_stat: string
  changed_files: string[]
  task_context:
    request: string
    target_path: string
    active_change: string|null
    story_or_task: string|null
  risk_summary: string|null
```

If the caller does not provide this contract, collect the missing facts explicitly. Do not silently infer missing verdict fields or stage values.

## Orchestration procedure

### 1. Validate stage

- Confirm `stage == prepare-delivery`.
- If the stage is missing or not registered, stop and report `blocked`.

### 2. Validate activation intent

Only continue when the user is explicitly asking for delivery preparation, such as:

- organize commit groups
- draft commit messages
- draft PR title/body
- prepare delivery after verification

If the user did not ask for delivery preparation, do not enter the stage.

### 3. Validate verification status

Use the handbook verdict table exactly:

| verification_status | stage result | execution_recommendation |
|---|---|---|
| `passed` | allowed | `ready_for_commit` |
| `incomplete` | allowed | `draft_only` |
| `failed` | blocked | `blocked` |

Rules:

- `failed` means do not dispatch the handler.
- `incomplete` means the handler may draft output, but the final recommendation must stay `draft_only`.
- `passed` means the handler may draft output and mark it `ready_for_commit`.

### 4. Validate minimum evidence

Before dispatch, require:

- `verification_status`
- `verification_evidence.commands`
- `git_status`
- `git_diff_stat`
- `changed_files`
- `task_context.request`
- `task_context.target_path`

If any of these are missing, fail closed and list the missing fields.

### 5. Dispatch handler

Dispatch only `git-commit-pr-writer`.

Provide it with:

- `git_status`
- `git_diff_stat`
- `changed_files`
- task context summary
- verification summary
- risk summary when present

Do not let the handler guess readiness. The orchestrator owns `delivery_readiness`.

### 6. Normalize output

Return a normalized `prepare_delivery_output` structure:

```yaml
prepare_delivery_output:
  commit_groups:
    - purpose: string
      file_set: string[]
      suggested_message: string
  commit_messages:
    recommended: string
    short_option: string
  pr_title: string
  pr_body:
    what: string[]
    why: string[]
    how: string[]
    testing: string[]
    impact_risk: string[]
    rollout: string[]|null
  delivery_readiness:
    verification_status: passed|incomplete|failed
    execution_recommendation: ready_for_commit|draft_only|blocked
```

If the downstream handler returns prose in a different shape, normalize it before presenting the final result.

## Preferred output format

When responding in conversation, use this structure:

```markdown
## Stage Verdict
- stage:
- handler:
- verification_status:
- execution_recommendation:

## Commit Groups
- ...

## Commit Messages
- recommended:
- short_option:

## PR Draft
### Title
...

### What
- ...

### Why
- ...

### How
- ...

### Testing
- ...

### Impact / Risk
- ...

### Rollout
- ...
```

If the stage is blocked, replace the commit/PR sections with:

- missing fields
- failing verification evidence
- required next action

## Pilot scope note

In phase 1, the planned pilot caller is `crud-page-remediation`, but this skill must not pretend that the integration already exists.

Use this wording when relevant:

- "The stage contract is defined."
- "The orchestrator can be invoked explicitly."
- "Business-skill integration is not yet wired unless implemented in this change."

## Must not

- Do not bypass `common-stage-pipeline.md`.
- Do not invent stage names, handler names, or verdict aliases.
- Do not mutate business code just because delivery preparation was requested.
- Do not convert `draft_only` into `ready_for_commit`.
- Do not dispatch `git-commit-pr-writer` when verification has failed.
- Do not run ship actions from this skill.
