---
name: v2-violation-detector
description: 检测输入的 Story / PR 是否违反已编译的不变量（C1）或约束矩阵（C2），并给出可解释的违规报告。
---

# V2 Violation Detector

检测输入的 Story / PR 是否违反已编译的不变量（C1）或约束矩阵（C2），并给出可解释的违规报告。

## 派生产物位置与历史输入

T1/C1/C2/C3 新生成结果位于 `.gos/work/spec-governance/`；本技能仍仅输出违规报告。历史原件位于 `docs2/archive/98-codex-outputs/`，保持只读。读取本技能允许的派生文件时，显式记录选用当前工作目录或历史归档，以及对应版本/Phase；仅允许同一相对文件族，不混用两批产物。缺文件或既有指纹校验失败时停止依赖步骤，不自动改读另一批。历史路径和原文不重写。

## 允许读取（只读）

- `.gos/work/spec-governance/invariants/*.page.md`
- `.gos/work/spec-governance/constraints/constraints.matrix.*.md`
- 当前提供的 Story / PR 文本

## 禁止读取

- `docs2/decisions/blueprints/**`
- `docs2/decisions/adr/**`
- `docs2/decisions/capabilities/**`
- `docs2/decisions/constraints/**`
- `docs/09-references/**`
- `docs2/references/specifications/**`（同一迁入参考范围）

## 约束（必须遵守）

1. 只基于已存在的 Invariant / Constraint 做匹配，不得新增规则。
2. 只有在存在明确证据时才输出违规；不得推断意图。
3. 每条违规必须按以下 7 行模板输出（缺一不可）：
   ```
   ViolationId:
   Target:
   Type:
   Rule:
   Evidence:
   Impact:
   Decision:
   ```
4. Rule 必须引用 Invariant ID（如 BP-D11）或 Constraint ID（如 B-P0-0.1）。
5. Decision 只能是：Reject / Block / Needs Revision。
6. 输出只允许违规报告，不得输出解释性文字。
7. 使用 Invariant / Constraint 前必须检查其指纹字段（`generated_at` / `generator` / `generator_version` / `source_commit` / `source_manifest` / `source_backlinks`）齐全；缺失视为无效并停止输出。

## 违规报告模板

```yaml
ViolationId: <唯一标识>
Target: <目标（PR#/Story ID）>
Type: <Invariant|Constraint>
Rule: <引用的规则ID>
Evidence: <证据>
Impact: <影响>
Decision: Reject | Block | Needs Revision
```

## Usage

当需要检查 Story 或 PR 是否违反已定义的 Invariant 或 Constraint 时，调用此 Skill。
