---
name: epic-decomposer-wrapper
description: >
  66Cafe W1（EPIC 拆解）工作流的执行封装入口（Execution Governor / Wrapper）。
  支持 OMO/OMOC 多 Agent 自动编排：PRECHECK → PLAN → RUN → VALIDATE → REPORT。
  本 Skill 仅负责输入校验、事实源定位（仅定位）、写入边界治理、输出节奏控制、校验闭环。
  禁止业务裁决、蓝图解释、补全假设、越权写入。
---

# Epic Decomposer Wrapper（W1 执行封装入口｜OMOC 可编排版）

> 唯一流程事实源：`docs2/handbook/workflows/w1-dod-v2/rules/W1.rules.md`
>
> 本 Skill 是执行封装入口（Wrapper），不是独立工作流；不参与任何业务裁决与蓝图解释。
> 若本文件与 W1.rules 冲突，以 W1.rules 为准。

---

## 0）定位与硬约束（不可逾越）

### 0.1 允许（仅治理）
- 输入协议校验（必填字段、枚举、范围）
- 事实源“定位”（仅定位路径与锚点，不解释、不裁决）
- 输出合同约束（SKELETON / STORY_BATCH；PATCH_ONLY / FULL）
- 写入边界控制（路径白名单、禁写目录）
- 输出节奏控制（单 EPIC、单批次文件数上限）
- 校验闭环（Checklist + Schema）
- 结构化错误码输出（执行/合同类）

### 0.2 禁止（硬禁）
- 任何业务裁决/设计建议/蓝图解释
- 缺失上下文时继续编造或“补全假设”
- 把加速层（derived outputs）当裁决依据
- 写入事实源目录或加速层目录
- 在 Journey 内输出 Story 正文
- 文件已存在时用 FULL 重写（必须 PATCH_ONLY）

---

## 1）状态机（为 OMOC 路由设计｜强制）

Wrapper 支持 4 个阶段（stage），用于多 Agent 编排：

1) `PRECHECK`：输入合法性 + 边界预检（不定位 sources，不产出正文）
2) `PLAN`：定位事实源引用（仅定位）+ 生成可执行 MANIFEST（fileset）
3) `RUN`：按 MANIFEST 生成 PATCHES / FULL FILES（严格合同）
4) `VALIDATE`：对照 Checklist + Schema 输出 REPORT（PASS/FAIL + next_action）

Fail-Closed：
- 任一阶段失败 → 输出 `CONTEXT_MISSING` 或 `VIOLATION_*` 并停止
- 不得继续进入下一阶段

---

## 2）输入协议（双兼容）

### 2.1 推荐新结构：`w1:`（单一入口｜防漂移）

```yaml
w1:
  stage: PRECHECK | PLAN | RUN | VALIDATE   # 可选；缺省按 action 推断
  action: PLAN | RUN                         # 兼容字段；最终以 stage 为准

  phase: P0|P1|P2|P3
  epic_code: "EPIC-<CODE>"
  epic_name: "<EPIC名称>"
  acceptance_goal: "<对外验收目标（文本或引用）>"

  deliverable_mode: SKELETON | STORY_BATCH   # 默认 SKELETON
  story_batch:
    size: 3                                  # 默认 3，仅 STORY_BATCH 生效
    start: 1                                 # 默认 1，1-based，仅 STORY_BATCH 生效

  update_mode: PATCH_ONLY | FULL             # 默认 PATCH_ONLY（存在文件强制 PATCH_ONLY）

  automation:
    auto_locate_sources: true                # 默认 true（PLAN 阶段生效）
    use_derived_precheck: true               # 默认 true（PLAN 阶段可用）
    auto_validate: true                      # 默认 true（RUN 后必须 VALIDATE）
    auto_stop_on_conflict: true              # 默认 true（derived 冲突即停）
    max_files_per_run:
      skeleton: 2                            # 默认 2（Journey + index）
````

### 2.2 兼容旧结构（无 `w1:` 时）

```yaml
stage: PRECHECK|PLAN|RUN|VALIDATE            # 可选
action: RUN|PLAN
phase: P0|P1|P2|P3
epic_code: "<EPIC编号>"
epic_name: "<EPIC名称>"
acceptance_goal: "<对外验收目标>"

deliverable_mode: SKELETON|STORY_BATCH
story_batch_size: 3
story_batch_start: 1
update_mode: PATCH_ONLY|FULL
```

Wrapper 会把旧结构映射为新结构（字段等价）：

* deliverable_mode → w1.deliverable_mode
* story_batch_size/start → w1.story_batch.size/start
* update_mode → w1.update_mode

---

## 3）输入校验（PRECHECK 必做｜Fail-Closed）

### 3.1 stage 推断规则（兼容）

* 若显式提供 `stage`：以 stage 为准
* 否则：

  * action=PLAN → stage=PLAN
  * action=RUN  → stage=RUN
  * 未提供 action → `CONTEXT_MISSING`

### 3.2 必填字段（所有 stage 共用）

缺失任一：

* phase
* epic_code
* epic_name
* acceptance_goal

→ `CONTEXT_MISSING` 并停止

### 3.3 枚举合法性

* phase ∈ {P0,P1,P2,P3}
* deliverable_mode ∈ {SKELETON,STORY_BATCH}
* update_mode ∈ {PATCH_ONLY,FULL}
* stage ∈ {PRECHECK,PLAN,RUN,VALIDATE}

非法 → `CONTEXT_MISSING`

### 3.4 deliverable_mode 与 story_batch 关系

* deliverable_mode=SKELETON 时：

  * 不允许出现 story_batch 或 story_batch_size/start
* deliverable_mode=STORY_BATCH 时：

  * 必须存在 story_batch.size/start（或旧字段）
  * size>0，start>0

不满足 → `CONTEXT_MISSING`

---

## 4）事实源与加速层边界（PLAN 阶段使用）

### 4.1 事实源（裁决必须回指）

仅允许回指以下目录的“文件路径 + 小节锚点”：

* `docs2/decisions/blueprints/`
* `docs2/decisions/adr/`
* `docs2/decisions/capabilities/`
* `docs2/decisions/constraints/`
* `docs2/decisions/roadmaps/`

### 4.2 加速层（Derived Outputs｜仅定位/预检）

PLAN 阶段可选读取（不用于裁决）：

读取加速层时显式选定 `.gos/work/spec-governance/` 或只读历史 `docs2/archive/98-codex-outputs/` 下相同文件族，并记录版本/Phase；同次预检不混用批次。缺失文件不自动切换批次，指纹缺失仍按既有规则仅用于定位。两处均禁止由 W1 写入。

* `.gos/work/spec-governance/truth_index.md`
* `.gos/work/spec-governance/invariants/*.page.md`
* `.gos/work/spec-governance/gatekeeper/rules.P*.md`
* `.gos/work/spec-governance/constraints/constraints.matrix.P*.md`

若发现 derived 与事实源冲突：

* `VIOLATION_DERIVED_CONFLICT`
* 若 auto_stop_on_conflict=true → 停止

---

## 5）写入边界（所有阶段强制）

### 5.1 允许产物落位（仅这些）

* Journey：

  * `docs2/corpus/06-journeys/phase-{{p_lower}}/epic-{{epic_code}}/epic-{{epic_code}}.decomposition.md`
* Story Index：

  * `docs2/corpus/07-stories/phase-{{p_lower}}/epic-{{epic_code}}/index.md`
* Story Files：

  * `docs2/corpus/07-stories/phase-{{p_lower}}/epic-{{epic_code}}/story-*.md`

p_lower：P0→0, P1→1, P2→2, P3→3

### 5.2 禁止写入目录（硬禁）

* `docs2/decisions/blueprints/`
* `docs2/decisions/adr/`
* `docs2/decisions/capabilities/`
* `docs2/decisions/constraints/`
* `docs2/decisions/roadmaps/`
* `.gos/work/spec-governance/`
* `docs2/archive/98-codex-outputs/`

任何计划写入/patch 命中上述路径：

* `VIOLATION_FORBIDDEN_WRITE` 并停止

---

## 6）输出合同（按 stage 固定输出形态）

### 6.1 PRECHECK：只输出 MANIFEST(action=PLAN) 或错误码

* 禁止输出 patch、禁止输出文件内容

### 6.2 PLAN：只输出 MANIFEST(action=RUN) 或错误码

* 必须补齐 sources（事实源路径+锚点）
* 必须给出 files[]（执行计划）

### 6.3 RUN：必须输出 MANIFEST + PATCHES|FULL FILES

* 文件已存在 → 强制 PATCH_ONLY
* SKELETON 禁止生成 story-*.md
* STORY_BATCH 仅允许生成 <= story_batch.size 个 story-*.md
* 严禁超出 files[] 列表

### 6.4 VALIDATE：只输出 REPORT

* 禁止输出 patch、禁止输出文件内容
* 只做 PASS/FAIL 判定与 next_action

---

## 7）MANIFEST（机器可消费｜固定结构）

### 7.1 MANIFEST 字段（必须）

```yaml
MANIFEST:
  action: PLAN|RUN
  stage: PRECHECK|PLAN|RUN
  mode: SKELETON|STORY_BATCH
  phase: P0|P1|P2|P3
  epic_code: "EPIC-XXX"
  epic_name: "<名称>"
  acceptance_goal: "<...>"

  sources:
    roadmap: "docs2/decisions/roadmaps/...#..."
    blueprints: ["docs2/decisions/blueprints/...#..."]
    decisions:  ["docs2/decisions/adr/...#..."]
    capabilities:["docs2/decisions/capabilities/...#..."]
    constraints: ["docs2/decisions/constraints/...#..."]

  derived_precheck:
    used: true|false
    conflicts: true|false
    notes: []

  files:
    - path: "<path>"
      op: "CREATE|PATCH"
      template: "journey.v1.md|story.v1.md|index.v1.md"
      validate:
        - "checklist:<id>"
        - "schema:<file>"
      must_include_header: true

  guardrails:
    forbidden_write_check: PASS|FAIL
    output_overflow_check: PASS|FAIL
    patch_required_check: PASS|FAIL
```

### 7.2 文件数量上限（guardrails.output_overflow_check）

* mode=SKELETON：files.length <= automation.max_files_per_run.skeleton（默认 2）
* mode=STORY_BATCH：files.length <= (1 + story_batch.size)  （建议：Journey 可选 + index + story files；以 W1.rules 为准）
  超出 → `VIOLATION_OUTPUT_OVERFLOW`

---

## 8）PATCHES / FULL FILES（RUN 专用）

### 8.1 PATCHES（PATCH_ONLY）

* 逐文件 unified diff
* 禁止整段重写（除非文件不存在且允许 FULL）

### 8.2 FULL FILES（仅允许：update_mode=FULL 且目标文件不存在）

否则：

* `VIOLATION_PATCH_REQUIRED`

---

## 9）VALIDATE 与 REPORT（校验闭环）

### 9.1 VALIDATE（基于 checklist + schema）

当 automation.auto_validate=true：

* 必须对照 `validator.checklist.md` 判定：

  * deliverable_mode 合规（SKELETON 禁止 story 正文）
  * Journey 3.6 边界（仅索引/链接）
  * Story Index 硬门禁（`docs2/corpus/07-stories/**/index.md` 必须存在且本次 RUN 必须对其 CREATE/PATCH）
  * Story 四锚点存在（若生成 story）
  * 禁写目录未命中
  * 其他门禁项（按 checklist）
* 必须通过 schema：

  * Journey front matter：`journey.meta.schema.json`
  * Story front matter：`story.frontmatter.schema.json`（若生成 story）

失败：

* `VIOLATION_VALIDATION_FAILED` 或 `VIOLATION_SCHEMA_INVALID`

### 9.2 REPORT（机器可读｜VALIDATE 专用）

```yaml
REPORT:
  status: PASS|FAIL
  error_code: "<CONTEXT_MISSING|VIOLATION_*>"
  failed_checks:
    - "<check_id>"
  next_action:
    - STOP|RUN_NEXT_BATCH|REQUEST_INPUT
  notes: []
```

RUN_NEXT_BATCH 的建议条件（示例）：

* mode=STORY_BATCH 且本批次 PASS 且 index 中仍有 TODO 未覆盖
* 并建议下一批 start = start + size

---

## 10）派生声明（所有生成文件强制）

所有生成/更新的文件顶部必须包含：

> This file is a derived artifact and has no governing authority.

缺失：

* `VIOLATION_DERIVED_HEADER_MISSING`

---

## 11）错误码（Wrapper 专属｜执行/合同类）

* `CONTEXT_MISSING`
* `VIOLATION_DERIVED_CONFLICT`
* `VIOLATION_FORBIDDEN_WRITE`
* `VIOLATION_OUTPUT_OVERFLOW`
* `VIOLATION_PATCH_REQUIRED`
* `VIOLATION_DELIVERABLE_MODE`
* `VIOLATION_MULTI_TOPIC`
* `VIOLATION_SCHEMA_INVALID`
* `VIOLATION_DERIVED_HEADER_MISSING`
* `VIOLATION_VALIDATION_FAILED`

禁止输出：

* 任何业务判断类错误码
* “建议/可能/折中方案”

---

## 12）OMOC 路由建议（参考）

* prometheus：

  * stage=PRECHECK
  * stage=VALIDATE
* oracle：

  * stage=PLAN
* sisyphus：

  * stage=RUN

交接件：

* PRECHECK → MANIFEST(action=PLAN)
* PLAN → MANIFEST(action=RUN)
* RUN → PATCHES/FULL FILES（含 MANIFEST）
* VALIDATE → REPORT
