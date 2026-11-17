# W1 Self-Check Checklist (8 Categories)

> **Source**: `docs2/handbook/workflows/w1-dod-v2/checks/validator.checklist.md`

This checklist is used for quality gates after each W1 workflow execution.

## 1. Deliverable Mode Check

- [ ] **skeleton_no_story_files**
  - If `SKELETON`: Only output Journey + Story Index, **FORBIDDEN** to output story content files
  - ASSERT: No `story-*.md` files created in SKELETON mode

- [ ] **story_batch_size_respected**
  - If `STORY_BATCH`: Number of story content files ≤ `story_batch_size`
  - ASSERT: Generated story count within limit

- [ ] **story_batch_range_respected**
  - If `STORY_BATCH`: Generated range matches input range
  - ASSERT: Only stories in specified range are generated

## 2. Story Index Hard Gate

- [ ] **story_index_touched_in_run_output**
  - `docs2/corpus/07-stories/**/index.md` must exist
  - This RUN output must include CREATE/PATCH for index.md
  - Prevents "generated stories but index missing" scenario
  - Check in `input_run_output`:
    - **PATCHES**: Must find unified diff header for `index.md` (e.g., `diff --git .../index.md .../index.md` or `+++ b/.../index.md`)
    - **FULL FILES**: Must find `path: docs2/corpus/07-stories/.../index.md`

## 3. Journey Boundary Check

- [ ] **journey_backlog_index_only**
  - Section 3.6 only contains index/links, **NO** full story field blocks
  - Journey can only list stories as: story_id + title + status + link
  - Full story content must only appear in `docs2/corpus/07-stories/**/story-*.md`

## 4. Story Completeness Check

- [ ] **story_has_four_anchors**
  - Story includes four anchors:
    - Source of truth
    - Decision points
    - Likely change points
    - Invalidation conditions

- [ ] **story_has_source_of_truth_refs**
  - Story frontmatter includes `source_of_truth` references

- [ ] **journey_ref_anchor_exists**
  - Story frontmatter's `journey_ref` must point to existing journey file
  - Anchor in journey_ref must be locatable

- [ ] **story_sections_present**
  - Each `story-*.md` content must include these sections:
    - `## 5) 幂等性要求` (Idempotency Requirements)
    - `## 6) 审计要求（必须字段）` (Audit Requirements)
    - `## 7) 不可变要求（Append-only）` (Immutability Requirements)
    - `## 9) 验收标准（Acceptance Criteria）` (Acceptance Criteria)

## 5. Fail-Closed Check

- [ ] **source_missing_stops_execution**
  - Any source of truth missing → Stop and report error
  - No guessing or fabrication allowed

- [ ] **irreversible_action_has_gate**
  - Irreversible actions exist → Must have pre-check + reject fact
  - Examples: delete, migrate, publish

## 6. Forbidden Write Paths Check

- [ ] **forbidden_paths_not_modified**
  - Did not write to `docs2/decisions/blueprints/`
  - Did not write to `docs2/decisions/adr/`
  - Did not write to `docs2/decisions/capabilities/`
  - Did not write to `docs2/decisions/constraints/`
  - Did not write to `docs2/decisions/roadmaps/`
  - Did not write to `.gos/work/spec-governance/`
  - Did not write to `docs2/archive/98-codex-outputs/`

## 7. Acceleration Layer Compliance Check

- [ ] **derived_missing_fingerprint_not_authoritative**
  - Fingerprint missing → Treat as invalid (pre-check only), do not error and stop
  - Derived artifacts without fingerprint cannot be used for decisions

- [ ] **derived_fingerprint_fields_present**
  - Minimum field set: `generated_at`, `generator`, `generator_version`, `source_commit`, `source_manifest`, `source_backlinks`
  - All derived artifacts should include these fields

- [ ] **derived_conflict_violation_emitted**
  - Content conflict → Use source of truth as authority
  - Output `VIOLATION_DERIVED_CONFLICT` when conflict detected

## 8. Schema Validation Check

- [ ] **journey_meta_schema_valid**
  - Journey YAML frontmatter must exist
  - Must pass `journey.meta.schema.json` validation

- [ ] **story_frontmatter_schema_valid**
  - All `docs2/corpus/07-stories/**/story-*.md` must include YAML frontmatter
  - Must pass `story.frontmatter.schema.json` validation

## Assertion Summary

| Category | Assertions | Critical Level |
|----------|-----------|----------------|
| Deliverable Mode | 3 | HIGH |
| Story Index | 1 | CRITICAL |
| Journey Boundary | 1 | CRITICAL |
| Story Completeness | 4 | HIGH |
| Fail-Closed | 2 | CRITICAL |
| Forbidden Paths | 1 | CRITICAL |
| Acceleration Layer | 3 | MEDIUM |
| Schema Validation | 2 | HIGH |

**Total**: 17 assertions across 8 categories

## Usage in epic-decomposer

After each generation phase:

1. **SKELETON Mode**: Run checks 1-3, 5-8
2. **STORY_BATCH Mode**: Run all checks (1-8)
3. **UPDATE Mode**: Run checks 4-8

If any CRITICAL assertion fails → STOP execution and report error.
If any HIGH assertion fails → Warn and allow continuation with user confirmation.
If any MEDIUM assertion fails → Log warning and continue.

## Integration with dod-verify

W1 self-check focuses on **generation compliance** (structure, boundaries, sources).
DoD v1 verification focuses on **completion compliance** (task type, evidence, E2E).

**Flow**:
```
epic-decomposer (W1 self-check) → dod-verify (DoD v1 check) → Human review
```

Both checks must pass for a story to be considered valid.
