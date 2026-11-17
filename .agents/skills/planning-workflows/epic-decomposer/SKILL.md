# epic-decomposer

## Purpose

EPIC 拆解工作流（W1）：将 EPIC 拆解为 Journey + Story Backlog，生成符合 DoD v2 标准的任务文件。支持骨架模式（SKELETON）和分批模式（STORY_BATCH），确保生成即合规。

## When to Use

- 收到 EPIC 拆解请求时（明确提供 Phase/EPIC/验收目标）
- 需要生成 Journey 和 Story 文件时
- 需要将大型 EPIC 拆解为可执行的纵向切片时
- 与 `dod-verify` 配合：生成后自动验证合规性

## Inputs

### Required
- `phase`: Phase 编号（如 `0`, `1`, `2`）
- `epic_code`: EPIC 代码（如 `TENANT`, `AUTH`）
- `acceptance_criteria`: 验收目标（明确的业务目标）
- `source_paths`: 事实源路径列表（blueprints/decisions/capabilities/constraints/roadmaps）

### Optional
- `output_mode`: 输出模式
  - `SKELETON`: 只生成 Journey + Story index（默认）
  - `STORY_BATCH`: 基于已有 index，生成指定范围的 story 文件
- `story_batch_size`: 单轮最多生成 story 数量（默认 3，最大 5）
- `story_batch_range`: 生成范围（如 `1-3`, `4-6`）

## Execution Contract

### Mode 1: SKELETON（首轮拆解）

**输入要求**:
```yaml
phase: 0
epic_code: TENANT
acceptance_criteria: |
  - 租户 CRUD 功能完整
  - 支持多租户数据隔离
  - 管理员可管理租户状态
source_paths:
  - docs2/decisions/blueprints/phase-0/tenant-management.freeze.md
  - docs2/decisions/adr/phase-0/adr-001-multi-tenancy.md
output_mode: SKELETON
```

**输出产物**:
1. Journey 文件: `docs2/corpus/06-journeys/phase-0/epic-TENANT/epic-TENANT.decomposition.md`
   - 包含 Story Backlog index（仅标题+链接，无完整字段块）
2. Story index 文件: `docs2/corpus/07-stories/phase-0/epic-TENANT/index.md`
   - 列出所有 story 的元信息（ID/标题/任务类型/优先级）

**禁止行为**:
- ❌ 在 Journey 的 Story Backlog 章节写入完整 story 字段块
- ❌ 生成任何 story 正文文件（story-*.md）
- ❌ 写入事实源目录（blueprints/decisions/capabilities/constraints/roadmaps）

### Mode 2: STORY_BATCH（分批生成）

**输入要求**:
```yaml
phase: 0
epic_code: TENANT
output_mode: STORY_BATCH
story_batch_range: "1-3"  # 生成 story-001.md ~ story-003.md
```

**前置条件**:
- ✅ Journey 文件已存在
- ✅ Story index 文件已存在

**输出产物**:
1. Story 文件: `docs2/corpus/07-stories/phase-0/epic-TENANT/story-001.md` ~ `story-003.md`
   - 基于 `story.v2.md` 模板生成
   - 包含完整的 DoD v1 证据章节（第10节）
   - 自动标注任务类型（[后端]/[前端]/[纵向切片]）

**自动验证**:
- 生成后自动调用 `dod-verify` 验证每个 story 文件
- 验证失败则停止，修复后重新生成

### Mode 3: 迭代更新（UPDATE）

**输入要求**:
```yaml
phase: 0
epic_code: TENANT
output_mode: UPDATE
update_type: JOURNEY  # 或 STORY_INDEX
patch: |
  # unified diff 格式的补丁
```

**输出产物**:
- 更新指定文件，输出 unified diff

## W1 Execution Flow（7步流程）

基于 `docs2/handbook/workflows/w1-dod-v2/rules/W1.rules.md`：

1. **定位路线图** → 确认 Phase/EPIC 在冻结路线图中存在
2. **定位域** → 从事实源中提取领域边界
3. **生成旅程** → 创建 Journey 文件（包含 Fact/Ref/Intent 映射）
4. **Fact/Ref/Intent 映射** → 建立事实源引用关系
5. **不可逆动作表** → 识别关键操作（删除/迁移/发布）
6. **异常降级矩阵** → 定义失败处理策略
7. **Story Backlog index** → 生成 story 索引（仅索引，无正文）

## W1 Self-Check Checklist（8大类断言）

基于 `docs2/handbook/workflows/w1-dod-v2/checks/validator.checklist.md`：

### 1. Deliverable Mode
- [ ] `skeleton_no_story_files`: SKELETON 模式下未生成 story 正文文件
- [ ] `story_batch_size_respected`: STORY_BATCH 模式下生成数量 ≤ story_batch_size
- [ ] `story_batch_range_respected`: STORY_BATCH 模式下生成范围匹配输入

### 2. Story Index 硬门禁
- [ ] `story_index_touched_in_run_output`: 本次 RUN 输出中 CREATE/PATCH 了 index.md

### 3. Journey 边界
- [ ] `journey_backlog_index_only`: Section 3.6 仅索引/链接，无完整字段块

### 4. Story 完整性
- [ ] `story_has_four_anchors`: Story 包含幂等性/审计/不可变/验收标准章节
- [ ] `story_has_source_of_truth_refs`: Story 引用了事实源文件
- [ ] `journey_ref_anchor_exists`: Journey 中引用的锚点在事实源中存在
- [ ] `story_sections_present`: Story 包含必需章节（任务类型/改动清单/验证命令/测试结果/真实用户路径证据）

### 5. Fail-Closed
- [ ] 事实源缺失 → 停止执行
- [ ] 不可逆动作 → 必须有前置检查+拒绝事实

### 6. 禁止写入
- [ ] `forbidden_paths_not_modified`: 未修改 blueprints/decisions/capabilities/constraints/roadmaps/codex-outputs

### 7. 加速层合规
- [ ] `derived_missing_fingerprint_not_authoritative`: 派生文件缺失指纹时不作为权威
- [ ] `derived_fingerprint_fields_present`: 派生文件包含指纹字段
- [ ] `derived_conflict_violation_emitted`: 派生文件冲突时发出违规报告

### 8. Schema 校验
- [ ] `journey_meta_schema_valid`: Journey frontmatter 符合 schema
- [ ] `story_frontmatter_schema_valid`: Story frontmatter 符合 schema

## Outputs

### Success (SKELETON Mode)
```
========================================
EPIC Decomposition (SKELETON)
========================================
Phase: 0
EPIC: TENANT
Mode: SKELETON
========================================

✓ Journey created: docs2/corpus/06-journeys/phase-0/epic-TENANT/epic-TENANT.decomposition.md
✓ Story index created: docs2/corpus/07-stories/phase-0/epic-TENANT/index.md
✓ Story count: 8
✓ W1 self-check: PASSED (8/8)

========================================
Next Steps:
1. Review Journey and Story index
2. Run: epic-decomposer with STORY_BATCH mode to generate story files
========================================
```

### Success (STORY_BATCH Mode)
```
========================================
EPIC Decomposition (STORY_BATCH)
========================================
Phase: 0
EPIC: TENANT
Mode: STORY_BATCH
Range: 1-3
========================================

✓ story-001.md created and verified (DoD v1: PASSED)
✓ story-002.md created and verified (DoD v1: PASSED)
✓ story-003.md created and verified (DoD v1: PASSED)

========================================
Next Steps:
1. Review generated stories
2. Run: epic-decomposer with STORY_BATCH mode for next batch (4-6)
========================================
```

### Failure (Fail-Closed)
```
========================================
EPIC Decomposition FAILED
========================================
Phase: 0
EPIC: TENANT
Mode: SKELETON
========================================

✗ FAILED: Source of truth missing
Error: Required blueprint not found: docs2/decisions/blueprints/phase-0/tenant-management.freeze.md

Action Required:
1. Verify source_paths in input
2. Ensure all referenced blueprints/decisions exist
3. Re-run with correct paths

========================================
Execution STOPPED (Fail-Closed)
========================================
```

## Integration with dod-verify

### Automatic Verification Flow

```
epic-decomposer (STORY_BATCH) 
  → Generate story-001.md
  → Call dod-verify story-001.md
  → If PASSED: Continue to story-002.md
  → If FAILED: STOP and report error
```

### Manual Verification

```bash
# After SKELETON mode
epic-decomposer --mode=SKELETON --phase=0 --epic=TENANT

# Verify Journey structure (manual review)
cat docs2/corpus/06-journeys/phase-0/epic-TENANT/epic-TENANT.decomposition.md

# Generate first batch
epic-decomposer --mode=STORY_BATCH --phase=0 --epic=TENANT --range=1-3

# Verify all stories
src/web/scripts/verify-dod.sh docs2/corpus/07-stories/phase-0/epic-TENANT/
```

## Resources

### W1 Rules Reference
- **Path**: `.agents/skills/planning-workflows/epic-decomposer/resources/w1-rules.md`
- **Content**: W1.rules.md 核心规则摘要（输入协议/输出模式/执行顺序/硬禁止）

### Story Template
- **Path**: `.agents/skills/planning-workflows/epic-decomposer/resources/story-template.md`
- **Content**: story.v2.md 完整模板（包含 DoD v1 证据章节）

### Self-Check Checklist
- **Path**: `.agents/skills/planning-workflows/epic-decomposer/resources/checklist.md`
- **Content**: W1 输出自检清单（8大类断言的详细说明）

## Constraints

### Hard Blocks (NEVER violate)
- ❌ 在 SKELETON 模式下生成 story 正文文件
- ❌ 在 Journey 的 Story Backlog 章节写入完整字段块
- ❌ 写入事实源目录（blueprints/decisions/capabilities/constraints/roadmaps）
- ❌ 跨 Phase 推断约束或能力
- ❌ 事实源缺失时继续执行（Fail-Closed）
- ❌ 生成的 story 未通过 dod-verify 验证时继续下一个

### Soft Guidelines
- 优先使用 SKELETON 模式（首轮拆解）
- 单批生成 story 数量 ≤ 3（避免上下文过载）
- 每个 story 生成后立即验证（快速失败）
- 迭代更新时使用 unified diff（可审计）

## Related Skills

- **dod-verify**: DoD v1 合规性验证（生成后自动调用）
- **epic-decomposer-wrapper**: W1 工作流执行封装（多 Agent 编排）
- **v2-violation-detector**: 检测不变量和约束矩阵违规

## References

- **W1 Rules**: `docs2/handbook/workflows/w1-dod-v2/rules/W1.rules.md`
- **DoD v1 Standard**: `docs2/handbook/standards/dod-v1.md`
- **Story Template**: `docs2/handbook/workflows/w1-dod-v2/templates/story.v2.md`
- **Validator Checklist**: `docs2/handbook/workflows/w1-dod-v2/checks/validator.checklist.md`
- **Quick Start**: `docs2/handbook/workflows/w1-dod-v2/quick-start.md`
