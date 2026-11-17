---
name: t1-truth-index-builder
description: 将新系统的真值目录编译为可引用、不可歧义的 Truth Index，供后续 Skills 作为唯一引用入口。
---

# T1 Truth Index Builder

将新系统的真值目录（Blueprint / Decision / Capability Freeze / Constraint）编译为一张**可引用、不可歧义、不可推断的 Truth Index**，供后续所有 Skills 作为唯一引用入口。

## 派生产物位置与历史输入

新生成结果写入 `.gos/work/spec-governance/`。历史原件位于 `docs2/archive/98-codex-outputs/`，保持只读。读取本技能允许的派生文件时，显式记录选用当前工作目录或历史归档，以及对应版本/Phase；仅允许同一相对文件族，不混用两批产物。缺文件或既有指纹校验失败时停止依赖步骤，不自动改读另一批。历史路径和原文不重写。

## 允许读取（只读）

- `docs2/decisions/blueprints/**`
- `docs2/decisions/adr/**`
- `docs2/decisions/capabilities/**`
- `docs2/decisions/constraints/**`
- `docs2/decisions/roadmaps/**`

允许读取的文件类型：
- `README.md`（仅用于理解目录用途）
- `*.md`

## 输出

- 生成文件：`.gos/work/spec-governance/truth_index.md`
- 形式：单一 Markdown 表格，每一行代表一个可被引用的 Truth 条目

### 输出合规（必须）

- 文件头部必须包含指纹字段：`generated_at` / `generator` / `generator_version` / `source_commit` / `source_manifest` / `source_backlinks`
- 文件头部必须包含：`This file is a derived artifact and has no governing authority.`

## 约束

1. 本 Skill 不得总结、解释、合并任何蓝图或决策内容。
2. 本 Skill 不得推断 Domain、能力关系；仅允许基于目录名或文件名中的显式信息。
3. Domain 允许来自任意目录名；若目录名包含数字前缀（如 "14 - Appendix"），需去除数字前缀后作为 Domain（例：Appendix）。
4. 若 Domain 仍为 Unspecified，允许从文件内容中提取显式标记（仅限 D1–D13 形式），不得进行语义推断。
5. 若文件名包含 "ChangeLog"，Domain 必须为 Unspecified，不得从路径或内容提取。
6. 标记为 `*.freeze.md` 的文件，必须在输出中标记 Freeze = Yes。
7. `ChangeLog.md` 仅作为时间线，不得作为 Truth 条目。
8. `README.md` 不得作为 Truth 条目。
9. 若某条目无法确定 Domain，必须填写 "Unspecified"，不得猜测。

## Procedure

1. 扫描 Inputs 中的五个目录，识别所有 `*.md` 文件。
2. 根据目录路径，确定条目 Type：
   - `docs2/decisions/blueprints` → Blueprint
   - `docs2/decisions/adr` → Decision
   - `docs2/decisions/capabilities` → Capability
   - `docs2/decisions/constraints` → Constraint
   - `docs2/decisions/roadmaps` → Roadmap
3. 从目录名或文件名中提取 Domain（如 D1–D13，或任意目录名；目录名需去除数字前缀）。
4. 若 Domain 仍为 Unspecified，则从文件内容中匹配显式标记（D1–D13）。
5. 判断是否为 Freeze 条目（文件名包含 `.freeze.md`）。
6. 生成唯一 Key：
   - 若 Domain 为 Unspecified，则 `Key = Type:Title`
   - 若 Domain 有值，则 `Key = Type:Domain:Title`
   - 若出现重复 Key，在 Title 末尾追加 `__dupN`（N 从 2 开始）以保证唯一
7. 为每个条目写入 Truth Index 表。

## Truth Index 字段

| Key | Type | Domain | Freeze | Source |

## Usage

当需要更新或重建 Truth Index（真值索引）时，调用此 Skill。
