# W1 Rules Reference (Core Extract)

> **Source**: `docs2/handbook/workflows/w1-dod-v2/rules/W1.rules.md`

## Input Protocol (Fail-Closed)

### Required Inputs
- **Phase**: Phase number (0, 1, 2, 3)
- **EPIC**: EPIC code + name
- **Acceptance Criteria**: External acceptance goals
- **Source Paths**: Must be able to locate:
  - Roadmap entry (file path + section)
  - Blueprint version (freeze file path)
  - Decision pack version (decision file path)
  - Phase capabilities and constraints (file paths)

### Fail-Closed Rule
- Any missing item or unclear version → Output `CONTEXT_MISSING` and STOP

## Output Modes

### SKELETON Mode (Default)
- **Output**: Journey + Story index ONLY
- **Forbidden**: Any `story-*.md` content files
- **Purpose**: First-round decomposition, establish structure

### STORY_BATCH Mode
- **Prerequisite**: Journey + Story index must exist
- **Output**: Up to `story_batch_size` story files (default: 3, max: 5)
- **Range**: Specified by `story_batch_range` (e.g., "1-3", "4-6")
- **Uncovered Stories**: Remain as TODO in index, no fabricated content

### UPDATE Mode
- **Requirement**: Must output unified diff (patch)
- **Forbidden**: Full rewrite (unless file doesn't exist and is first-round generation)
- **Must Update**: change_log in frontmatter

## Output Paths

### Journey File
- **Path**: `docs2/corpus/06-journeys/phase-{P}/epic-{CODE}/epic-{CODE}.decomposition.md`
- **Template**: `journey.v1.md`

### Story Files
- **Directory**: `docs2/corpus/07-stories/phase-{P}/epic-{CODE}/`
- **Template**: `story.v2.md`
- **Index**: `docs2/corpus/07-stories/phase-{P}/epic-{CODE}/index.md`
- **Schema**: `story.frontmatter.schema.json`

## Hard Constraints

### Story Backlog Boundary (CRITICAL)
- Journey's "3.6 Story Backlog" section **MUST NOT** contain full story field blocks
- Journey can only list stories as: story_id + title + status + link
- Full story content **MUST ONLY** appear in `docs2/corpus/07-stories/**/story-*.md`

### Forbidden Write Paths
- ❌ `docs2/decisions/blueprints/`
- ❌ `docs2/decisions/adr/`
- ❌ `docs2/decisions/capabilities/`
- ❌ `docs2/decisions/constraints/`
- ❌ `docs2/decisions/roadmaps/`
- ❌ `.gos/work/spec-governance/`
- ❌ `docs2/archive/98-codex-outputs/`

## Execution Flow (7 Steps)

1. **Locate Roadmap** → Confirm Phase/EPIC exists in frozen roadmap
2. **Locate Domain** → Extract domain boundaries from source of truth
3. **Generate Journey** → Create Journey file (with Fact/Ref/Intent mapping)
4. **Fact/Ref/Intent Mapping** → Establish source of truth references
5. **Irreversible Actions Table** → Identify critical operations (delete/migrate/publish)
6. **Exception Degradation Matrix** → Define failure handling strategies
7. **Story Backlog Index** → Generate story index (index only, no content)

## Error Protocol

### Error Codes
- `VIOLATION_SEAL_REWRITE`: UPDATE/DELETE after seal or rewrite path exists
- `VIOLATION_FAIL_OPEN`: Prerequisite missing but irreversible action allowed
- `VIOLATION_DOMAIN_OVERREACH`: Domain overreach (e.g., device domain making decisions)
- `VIOLATION_MANUAL_FABRICATION`: Manual fabrication of success/history
- `VIOLATION_DERIVED_CONFLICT`: Acceleration layer conflicts with source of truth
- `CONTEXT_MISSING`: Source of truth context missing or version unclear

### Error Output Format
- **Error Code**: `VIOLATION_*` or `CONTEXT_MISSING`
- **Violation Point**: Explicit reference to "file path + title/section"
- **Impact**: Why it breaks auditability / replayability / governability
- **Correction Requirement**: Must / Must Not (no compromise)

## Manifest Specification

All derived artifacts should include fingerprint in frontmatter:

```yaml
generated_at: "YYYY-MM-DD HH:mm:ss"
generator: "Codex/Sisyphus/..."
generator_version: "vX.Y"
source_commit: "<git_hash>"
source_manifest:
  roadmap: "docs2/decisions/roadmaps/..."
  blueprint: "docs2/decisions/blueprints/..."
source_backlinks:
  - "docs2/decisions/adr/..."
```

If fingerprint is missing, treat as "not usable for decisions, only for pre-check location".

## Allowed Source of Truth

### Primary Sources (Must Reference)
- `docs2/decisions/roadmaps/` (Roadmap and EPIC list)
- `docs2/decisions/blueprints/` (D1–D13 + Appendix freeze)
- `docs2/decisions/adr/` (Decision Pack)
- `docs2/decisions/capabilities/` (Phase capabilities freeze)
- `docs2/decisions/constraints/` (Phase constraints freeze)

### Acceleration Layer (For Location/Pre-check Only)

读取加速层时显式选定 `.gos/work/spec-governance/` 或只读历史 `docs2/archive/98-codex-outputs/` 下相同文件族，并记录版本/Phase；同次预检不混用批次。缺失文件不自动切换批次，指纹缺失仍按既有规则仅用于定位。两处均禁止由 W1 写入。
- `.gos/work/spec-governance/truth_index.md`
- `.gos/work/spec-governance/invariants/*.page.md`
- `.gos/work/spec-governance/gatekeeper/rules.P{P}.md`
- `.gos/work/spec-governance/constraints/constraints.matrix.P{P}.md`

**Rule**: Any decision must reference primary sources, not just acceleration layer.

## Iteration Protocol

### First Round (SKELETON)
- Output Journey + Story index ONLY
- **Forbidden**: Any story content files

### Subsequent Rounds (STORY_BATCH)
- Max `story_batch_size` story files per round
- Remaining stories: TODO links in index only

### Updates/Adjustments
- Must output unified diff (patch)
- Must update change_log
- Forbidden: Full rewrite (unless new file in first round)

## Output Declaration (Mandatory)

Every output file header must include:
```
This file is a derived artifact and has no governing authority.
```
