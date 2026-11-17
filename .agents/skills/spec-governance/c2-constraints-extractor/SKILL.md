---
name: c2-constraints-extractor
description: 从 Phase 0-3 的约束冻结文档中，抽取并规范化约束矩阵（Constraint Matrix）。
---

# C2 Constraints Extractor

从 Phase 0 - 3 的约束冻结文档中，抽取并规范化"约束矩阵（Constraint Matrix）"。

## 派生产物位置与历史输入

新生成结果写入 `.gos/work/spec-governance/`。历史原件位于 `docs2/archive/98-codex-outputs/`，保持只读。读取本技能允许的派生文件时，显式记录选用当前工作目录或历史归档，以及对应版本/Phase；仅允许同一相对文件族，不混用两批产物。缺文件或既有指纹校验失败时停止依赖步骤，不自动改读另一批。历史路径和原文不重写。

## 允许读取（只读）

- `docs2/decisions/constraints/*/constraints.freeze.md`

## 禁止读取

- `docs2/decisions/blueprints/**`
- `docs2/decisions/adr/**`
- `docs2/decisions/capabilities/**`
- `docs/09-references/**`
- `docs2/references/specifications/**`（同一迁入参考范围）
- 任何未在允许列表中的文件

## 约束（必须遵守）

1. 只抽取"禁止项 + 门禁点 + 退出 Gate（一票否决）"。
2. 不得推断或补全未明确写出的 Gate 或 Exit；不明确则写 Unspecified。
3. 每条约束必须输出为单行矩阵记录，字段固定为：
   ```
   Constraint | Phase | Prohibition | Gate | Exit | Source
   ```
4. Phase 必须来自目录名（Phase-0/1/2/3），不得猜测。
5. Source 必须使用 Truth Index 的 Key，不得写文件路径。
6. 输出只允许约束矩阵，不得输出解释性文字。

Truth Index 输入为所选批次的 `truth_index.md`，其 Key 与 Freeze/Phase 含义保持。

## Truth Index 引用

- `Constraint:Phase-0:constraints.freeze` = `docs2/decisions/constraints/Phase-0/constraints.freeze.md`
- `Constraint:Phase-1:constraints.freeze` = `docs2/decisions/constraints/Phase-1/constraints.freeze.md`
- `Constraint:Phase-2:constraints.freeze` = `docs2/decisions/constraints/Phase-2/constraints.freeze.md`
- `Constraint:Phase-3:constraints.freeze` = `docs2/decisions/constraints/Phase-3/constraints.freeze.md`

## 输出文件

- `.gos/work/spec-governance/constraints/constraints.matrix.P0.md`
- `.gos/work/spec-governance/constraints/constraints.matrix.P1.md`
- `.gos/work/spec-governance/constraints/constraints.matrix.P2.md`
- `.gos/work/spec-governance/constraints/constraints.matrix.P3.md`

### 输出合规（必须）

- 文件头部必须包含指纹字段：`generated_at` / `generator` / `generator_version` / `source_commit` / `source_manifest` / `source_backlinks`
- 文件头部必须包含：`This file is a derived artifact and has no governing authority.`

## 约束矩阵字段

| Constraint | Phase | Prohibition | Gate | Exit | Source |

## Usage

当需要从约束冻结文档中抽取约束矩阵时，调用此 Skill。
