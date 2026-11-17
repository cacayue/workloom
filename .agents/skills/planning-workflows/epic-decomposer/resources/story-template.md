# Story v2 Template (DoD v2 Compliant)

> **Source**: `docs2/handbook/workflows/w1-dod-v2/templates/story.v2.md`

## Frontmatter (YAML)

```yaml
---
# Note: Schema validates the output file. Template placeholders (e.g. <n>) will not pass schema validation.
created_at: "{{CREATED_AT}}"
created_by: "{{CREATED_BY}}"
last_updated_at: "{{LAST_UPDATED_AT}}"
last_updated_by: "{{LAST_UPDATED_BY}}"
task_type: [后端|前端|纵向切片]  # REQUIRED: Must be one of these three
status: pending
priority: P0|P1|P2|P3

phase: P0|P1|P2|P3
epic_id: EPIC-<CODE>
story_id: Story-<n>-<NNN>
# n=0/1/2/3, NNN=001, etc. slug is for filename only.
journey_ref: docs2/corpus/06-journeys/phase-<n>/epic-<epic_code>/epic-<epic_code>.decomposition.md#<section>

source_of_truth:
  roadmap_ref: docs2/decisions/roadmaps/...#...
  blueprints_ref:
    - docs2/decisions/blueprints/...#...
  decisions_ref:
    - docs2/decisions/adr/...#...
  capabilities_ref:
    - docs2/decisions/capabilities/...#...
  constraints_ref:
    - docs2/decisions/constraints/...#...

anchors:
  decision_points:
    - {{裁决点：为什么这样定}}
  likely_change_points:
    - {{未来最可能改的入口/插件位/配置位}}
  invalidation_conditions:
    - {{何时必须推翻/重做}}

assumptions_unknowns:
  - {{假设/未知点}}

change_log:
  - {{generated_at}}: init

---
```

## Content Structure

### Header
```markdown
This file is a derived artifact and has no governing authority.

# Story-<n>-<NNN>｜<名称>

> **任务类型**: [后端] / [前端] / [纵向切片]  
> **创建时间**: {{CREATED_AT}}  
> **预计工作量**: {{EFFORT}}
```

### Section 1: Business Goal
```markdown
## 1) 业务目标（一句话）

{{BUSINESS_GOAL}}

## 1.1 决策与可维护性（四锚点｜强制）

- 事实源（Source of Truth）：见 front matter 的 source_of_truth
- 裁决点（Decision Points）：见 front matter 的 anchors.decision_points
- 未来修改入口（Likely Change Points）：见 front matter 的 anchors.likely_change_points
- 失效条件（Invalidation Conditions）：见 front matter 的 anchors.invalidation_conditions
```

### Section 2-9: Technical Requirements
```markdown
## 2) 前置条件（Refs）
## 3) 输入/输出（DTO要点）
## 4) 产生事实（Facts）
## 5) 幂等性要求
## 6) 审计要求（必须字段）
## 7) 不可变要求（Append-only）
## 8) Fail-Closed 检查点（闸门清单）
## 9) 验收标准（Acceptance Criteria）
```

### Section 10: Completion Evidence (DoD v1 - CRITICAL)

```markdown
## 10) 完成证据 (Completion Evidence - DoD v1)

### 10.1 改动文件清单

#### 新增
- {{NEW_FILES}}

#### 修改
- {{MODIFIED_FILES}}

#### 删除
- {{DELETED_FILES}}

### 10.2 验证命令

**后端验证** (如适用):
\`\`\`bash
dotnet build src/backend/backend.Master.slnx
dotnet test src/backend/tests/Coffee.Domain.Tests
\`\`\`

**前端验证** (如适用):
\`\`\`bash
pnpm -C src/web check
pnpm -C src/web test:unit
\`\`\`

**E2E 验证** (纵向切片必须):
\`\`\`bash
python tools/dev-cli/dev.py test run
\`\`\`

### 10.3 测试结果

**单元测试**:
- ✅ {{TEST_CLASS_1}} 通过 (X/X)
- ✅ {{TEST_CLASS_2}} 通过 (X/X)

**集成测试** (如适用):
- ✅ {{INTEGRATION_TEST_1}} 通过 (X/X)

**E2E 测试** (纵向切片必须):
- ✅ {{E2E_TEST_1}} 通过 (X/X)
- 报告路径: `test-reports/web/runs/{runId}/gate/gate-result.json`

### 10.4 真实用户路径证据 (纵向切片必须)

**选项 1: E2E 测试报告** (推荐)
- Gate 产物目录: `test-reports/web/runs/{runId}/gate`
- 关键文件: `gate-result.json`, `failure-packet.json`
- Playwright HTML 报告: `src/web/apps/*/playwright-report/index.html`

**选项 2: 手动测试录制**
- 视频路径: `test-reports/manual/{story-id}/demo.mp4`
- GIF 路径: `test-reports/manual/{story-id}/demo.gif`

**选项 3: 截图序列**
- 截图路径: `test-reports/manual/{story-id}/screenshots/`
```

### Section 11-12: Additional Info
```markdown
## 11) 已知未完成项 (Known Incomplete Items)

- [ ] {{INCOMPLETE_ITEM_1}} - 原因: {{REASON}} - 计划: {{PLAN}}

## 12) 参考文档 (References)

- {{REFERENCE_1}}: `path/to/doc1.md`
- 相关 ADR: `docs2/decisions/adr/YYYY-MM-DD-decision-name.md`
```

### DoD v1 Checklist (Footer)

```markdown
---

## DoD v1 Checklist (自检清单)

在标记任务完成前,请确认:

- [ ] 任务类型已明确标注 ([后端]/[前端]/[纵向切片])
- [ ] 改动文件清单完整 (新增/修改/删除)
- [ ] 验证命令可直接执行
- [ ] 测试结果已提供 (单元测试 + 集成测试)
- [ ] 纵向切片: 前端文件已交付 (src/web/ 路径)
- [ ] 纵向切片: E2E 测试已通过 (test:gate)
- [ ] 纵向切片: 真实用户路径证据已提供
- [ ] 无空类占位 (无仅空构造函数的类)
- [ ] 无"测试通过即完成"模式 (纵向切片必须有 E2E)
- [ ] 无"只做后端"模式 (纵向切片必须有前端)

**验证命令**:
\`\`\`bash
src/web/scripts/verify-dod.sh <this-story-file>
\`\`\`

---

**变更日志**:
- {{CHANGE_LOG}}
```

## Task Type Decision Matrix

### [后端] - Backend Only
- **Scope**: Only `src/backend/` changes
- **No Frontend**: No UI changes
- **Verification**: Backend build + unit tests
- **DoD Requirements**: Standard (no E2E)

### [前端] - Frontend Only
- **Scope**: Only `src/web/` changes
- **Uses Existing API**: No backend API changes
- **Verification**: Frontend check + unit tests
- **DoD Requirements**: Standard (no E2E)

### [纵向切片] - Vertical Slice
- **Scope**: UI → API → DB complete flow
- **Both Layers**: Frontend + Backend changes
- **Verification**: Backend + Frontend + E2E (test:gate)
- **DoD Requirements**: MUST have E2E test evidence + real user path evidence

## Anti-Patterns (Forbidden)

1. **Empty Class Placeholder**: Creating empty classes with no implementation
2. **Test Pass = Complete**: Vertical slice only has unit tests, missing E2E
3. **Backend Only Progress**: Vertical slice only delivers backend, missing frontend

## Verification Integration

After generating story file:
```bash
# Automatic verification (built into epic-decomposer)
dod-verify <story-file>

# Manual verification
src/web/scripts/verify-dod.sh <story-file>
```

## Key Differences from v1

1. **Frontmatter**: Added `task_type` field (REQUIRED)
2. **Section 10**: Complete DoD v1 evidence section
   - 10.1: Changed files list
   - 10.2: Verification commands
   - 10.3: Test results
   - 10.4: Real user path evidence (vertical slice only)
3. **Footer**: DoD v1 self-check checklist (9 items)
4. **Verification**: Built-in verification command reference
