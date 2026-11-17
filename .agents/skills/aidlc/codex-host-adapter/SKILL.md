---
name: aidlc-codex-host-adapter
description: Run the reviewed AIDLC Core through the repository Codex host contract. Use when explicitly requested, or when RD Harness selects AIDLC after its integration gate, to route questions in Plan, Default, or headless sessions and persist approved answers inside one authorized Initiative.
license: MIT
---

# AIDLC Codex Host Adapter

This Adapter exposes AIDLC as an RD capability. It does not replace the root
`rd-harness-auto` router. The vendored Core remains under `../core/`; Codex-specific
behavior remains in this Skill.

## Activation

Run this Skill only when one of these conditions holds:

1. the user explicitly invokes `$aidlc-codex-host-adapter`;
2. RD Harness selects it for a stage after the #34 integration contract is
   present.

Keep implicit invocation disabled. Before executing a Core stage, read
`../core/WORKFLOW.md`, the four mandatory common references it names, and the
reference for the selected stage. Apply this Host contract when Core behavior
and Codex host behavior meet.

## Required Inputs

- repository root;
- canonical `initiative-id`;
- selected AIDLC stage;
- host mode: `plan`, `default`, or `headless`;
- current Git and RD authorization context;
- any approved answer supplied by a Human.

The Initiative must already exist at
`.gos/rd/aidlc-docs/initiatives/<initiative-id>/` and satisfy the #32 Artifact
Contract. This Adapter creates no Initiative root and changes no RD governance
state.

## Artifact Mapping

Treat the Initiative directory as Core's `aidlc-docs/` root:

| Core path | Repository path |
| --- | --- |
| `aidlc-docs/aidlc-state.md` | `.gos/rd/aidlc-docs/initiatives/<initiative-id>/aidlc-state.md` |
| `aidlc-docs/audit.md` | `.gos/rd/aidlc-docs/initiatives/<initiative-id>/audit.md` |
| `aidlc-docs/inception/**` | `.gos/rd/aidlc-docs/initiatives/<initiative-id>/inception/**` |
| `aidlc-docs/construction/**` | `.gos/rd/aidlc-docs/initiatives/<initiative-id>/construction/**` |
| Core question files | `.gos/rd/aidlc-docs/initiatives/<initiative-id>/questions/**` |

Application code stays in its normal repository paths. RD authorization,
decisions, timeline, checkpoints and reviews stay under
`.gos/rd/initiatives/<initiative-id>/` and remain outside this Adapter's write
scope.

## Question Contract

Each question has:

- a stable uppercase dash-separated `id`;
- a header of at most 12 characters;
- one prompt;
- two or three mutually exclusive options;
- a label and impact statement for each option;
- exactly one recommended option.

Use `scripts/aidlc_codex_adapter.py route` to validate and render the route.

### Plan

Return `PLAN_NATIVE_INPUT` and call `request_user_input` with the rendered
payload. Pause after the tool request. Continue only with its approved answer.

### Default

Return `DEFAULT_QUESTION_PAUSE`. Present the stable Question ID, all options,
the recommended option and each impact statement. Pause the stage and wait for
the Human answer.

### Headless

Return `HEADLESS_BLOCKED` with blocker
`AIDLC_APPROVED_ANSWER_REQUIRED`. Include the Question ID and recovery fields.
Resume only when an approved answer is supplied by the caller.

## Approved Answer Persistence

Pass question and answer JSON files to:

```bash
python .agents/skills/aidlc/codex-host-adapter/scripts/aidlc_codex_adapter.py \
  persist \
  --repo-root . \
  --initiative-id <initiative-id> \
  --question-file <question.json> \
  --answer-file <approved-answer.json>
```

The command validates the Initiative and option, writes the approved question
record atomically under `questions/`, and appends a sanitized approval event to
`audit.md`. It reuses the #32 audit redaction and safety Interface. Feed
sensitive answers through files so process arguments contain no protected
value.

## Stop Conditions

Return `BLOCKED` with one recovery action when:

- the Initiative contract is absent or incomplete;
- host mode cannot be established;
- a question lacks a stable ID, mutually exclusive options, one recommendation
  or impact statements;
- headless execution lacks a Human-approved answer;
- the requested write resolves outside the authorized Initiative;
- audit safety validation fails.

## Verification

```bash
python .agents/skills/aidlc/codex-host-adapter/tests/test_aidlc_codex_adapter.py
python .agents/skills/aidlc/codex-host-adapter/tests/test_aidlc_package_contract.py
node scripts/skills/validate-skills.cjs
```

Core upgrades replace only `../core/WORKFLOW.md` and `../core/references/**`,
update `../core/SOURCE.md`, then rerun the Adapter focused tests and Skill
lifecycle checks.
