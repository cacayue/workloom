---
name: c3-gatekeeper-rules-compiler
description: 将 Phase 0-3 的约束矩阵（C2 输出）编译为 Gatekeeper Rules，用于 PR / CI 阻断。
---

# C3 Gatekeeper Rules Compiler

将 Phase 0 - 3 的约束矩阵（C2 输出）编译为 Gatekeeper Rules，用于 PR / CI 阻断。

## 派生产物位置与历史输入

新生成结果写入 `.gos/work/spec-governance/`。历史原件位于 `docs2/archive/98-codex-outputs/`，保持只读。读取本技能允许的派生文件时，显式记录选用当前工作目录或历史归档，以及对应版本/Phase；仅允许同一相对文件族，不混用两批产物。缺文件或既有指纹校验失败时停止依赖步骤，不自动改读另一批。历史路径和原文不重写。

## 允许读取（只读）

- `.gos/work/spec-governance/constraints/constraints.matrix.P0.md`
- `.gos/work/spec-governance/constraints/constraints.matrix.P1.md`
- `.gos/work/spec-governance/constraints/constraints.matrix.P2.md`
- `.gos/work/spec-governance/constraints/constraints.matrix.P3.md`

## 禁止读取

- `docs2/decisions/blueprints/**`
- `docs2/decisions/adr/**`
- `docs2/decisions/capabilities/**`
- `docs2/decisions/constraints/**`
- `docs/09-references/**`
- `docs2/references/specifications/**`（同一迁入参考范围）
- 任何非 C2 输出文件

## 约束（必须遵守）

1. 每条 Gatekeeper Rule 必须来源于一条约束矩阵记录，不得新增规则。
2. Rule 必须可判定，Condition 只能使用：
   - 文件路径
   - 关键字
   - 明确的代码模式（if/else、switch 等）
3. Action 必须是工程动作：Reject PR / Fail CI / Block Deploy。
4. Source 必须指向原约束编号（如 B-P0-0.1）。
5. 若无法形成可判定 Condition，则该约束不得生成 Gatekeeper Rule。
6. 输出只允许 Gatekeeper Rules，不得输出解释性文字。
7. 使用约束矩阵前必须检查其指纹字段（`generated_at` / `generator` / `generator_version` / `source_commit` / `source_manifest` / `source_backlinks`）齐全；缺失视为无效并停止输出。

## 输出文件

- `.gos/work/spec-governance/gatekeeper/rules.P0.md`
- `.gos/work/spec-governance/gatekeeper/rules.P1.md`
- `.gos/work/spec-governance/gatekeeper/rules.P2.md`
- `.gos/work/spec-governance/gatekeeper/rules.P3.md`

### 输出合规（必须）

- 文件头部必须包含指纹字段：`generated_at` / `generator` / `generator_version` / `source_commit` / `source_manifest` / `source_backlinks`
- 文件头部必须包含：`This file is a derived artifact and has no governing authority.`

## Gatekeeper Rule 模板

```yaml
RuleId: GATE-P0-001

Phase: Phase-0 | Phase-1 | Phase-2 | Phase-3

Trigger: PR | CI | Deploy

Condition: <可判定的条件>

Action: Reject PR | Fail CI | Block Deploy

Source: <原约束编号，如 B-P0-0.1>
```

## Usage

当需要将约束矩阵编译为可用于 PR/CI 阻断的 Gatekeeper Rules 时，调用此 Skill。
