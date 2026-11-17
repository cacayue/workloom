---
name: c1-invariants-extractor
description: 从 Blueprint 真值源中抽取不变量（Invariant），按领域拆分生成不变量清单。
---

# C1 Invariants Extractor

从 Blueprint 真值源中抽取"不变量（Invariant）"，按领域拆分生成不变量清单。

## 派生产物位置与历史输入

新生成结果写入 `.gos/work/spec-governance/`。历史原件位于 `docs2/archive/98-codex-outputs/`，保持只读。读取本技能允许的派生文件时，显式记录选用当前工作目录或历史归档，以及对应版本/Phase；仅允许同一相对文件族，不混用两批产物。缺文件或既有指纹校验失败时停止依赖步骤，不自动改读另一批。历史路径和原文不重写。

## 允许读取（只读）

- `docs2/decisions/blueprints/00 - 新系统蓝图设计总分析.freeze.md`
- `docs2/decisions/blueprints/**/blueprint.freeze.md`
- `docs2/decisions/blueprints/14 - Appendix/*.freeze.md`

## 禁止读取

- `docs2/decisions/adr/**`
- `docs2/decisions/capabilities/**`
- `docs2/decisions/constraints/**`
- `docs/09-references/**`
- `docs2/references/specifications/**`（同一迁入参考范围）
- 以及任何未在 Truth Index 列表中的文件

## 约束（必须遵守）

1. 只能抽取"违反即系统不成立/必须拒绝/必须 Fail-Closed"的规则；不能抽取理念、建议、动机。
2. 不得推断实现方式；不得补全缺失信息；没有证据就写"未覆盖"。
3. 每条不变量必须按以下 5 行模板输出（缺一不可）：
   ```
   Invariant:
   If:
   Then:
   Scope:
   Source:
   ```
4. Source 必须使用 Truth Index 的 Key（例如 BP-D11），不得直接写文件路径。
5. Then 必须是可判定态度：Reject / Fail-Closed / Not Allowed（三选一），不得出现 should / recommend 等措辞。
6. 输出只允许"不变量清单"，不得输出解释性文字。
7. 如果某条规则无法明确写出 Then（三选一），该条不得输出。
8. 使用 Truth Index 前必须检查其指纹字段（`generated_at` / `generator` / `generator_version` / `source_commit` / `source_manifest` / `source_backlinks`）齐全；缺失视为无效并停止输出。

Truth Index 输入为所选批次的 `truth_index.md`，其 Key 与 Freeze/Phase 含义保持。

## Truth Index 引用（仅使用 Freeze=Yes 的 Blueprint 条目）

- `Blueprint:D1:00 - 新系统蓝图设计总分析.freeze`
- `Blueprint:D1:blueprint.freeze`
- `Blueprint:D2:blueprint.freeze`
- `Blueprint:D3:blueprint.freeze`
- `Blueprint:D4:blueprint.freeze`
- `Blueprint:D5:blueprint.freeze`
- `Blueprint:D6:blueprint.freeze`
- `Blueprint:D7:blueprint.freeze`
- `Blueprint:D8:blueprint.freeze`
- `Blueprint:D9:blueprint.freeze`
- `Blueprint:D10:blueprint.freeze`
- `Blueprint:D11:blueprint.freeze`
- `Blueprint:D12:blueprint.freeze`
- `Blueprint:D13:blueprint.freeze`
- `Blueprint:Appendix:00 - 附录1 人工介入的系统设计原则.freeze`
- `Blueprint:Appendix:00 - 附录2 系统降级原则与判定表.freeze`
- `Blueprint:Appendix:00 - 附录3 系统责任转移点（Liability Handoff）.freeze`

## 输出文件

每个领域单独输出一个文件（按领域编号/名称拆分）：

- `.gos/work/spec-governance/invariants/D1.page.md`
- `.gos/work/spec-governance/invariants/D2.page.md`
- `.gos/work/spec-governance/invariants/D3.page.md`
- `.gos/work/spec-governance/invariants/D4.page.md`
- `.gos/work/spec-governance/invariants/D5.page.md`
- `.gos/work/spec-governance/invariants/D6.page.md`
- `.gos/work/spec-governance/invariants/D7.page.md`
- `.gos/work/spec-governance/invariants/D8.page.md`
- `.gos/work/spec-governance/invariants/D9.page.md`
- `.gos/work/spec-governance/invariants/D10.page.md`
- `.gos/work/spec-governance/invariants/D11.page.md`
- `.gos/work/spec-governance/invariants/D12.page.md`
- `.gos/work/spec-governance/invariants/D13.page.md`
- `.gos/work/spec-governance/invariants/Appendix.page.md`

### 输出合规（必须）

- 文件头部必须包含指纹字段：`generated_at` / `generator` / `generator_version` / `source_commit` / `source_manifest` / `source_backlinks`
- 文件头部必须包含：`This file is a derived artifact and has no governing authority.`

## Invariant 模板

```yaml
Invariant: <不变量描述>
If: <触发条件>
Then: Reject | Fail-Closed | Not Allowed
Scope: <领域>
Source: <Truth Index Key>
```

## Usage

当需要从 Blueprint 中抽取不变量清单时，调用此 Skill。
