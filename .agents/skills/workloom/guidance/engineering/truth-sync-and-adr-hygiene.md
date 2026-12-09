---
id: truth-sync-and-adr-hygiene
domain: engineering
baseline: Workloom / 架构与产品文档
triggers: 术语 glossary ADR 修订 amends supersedes 反链 词典 i18n 撞号 worktree 架构边界 DOCUMENTATION
enforced_by: DOC-LINK check:conventions skills:check review
---

# 让决策、术语与实现保持一致

## ❌ 禁止

不要只看当前分支预占 ADR 编号，也不要把已批准的目标标成已实现或已验收。

## ✅ 现代做法

- **选编号**：新建 ADR 前运行 `git worktree list`，检查各工作树（含未跟踪草稿）及未合入分支的 `docs/decisions/`，确认编号可用。
- **修订决策**：新 ADR 用 Amends 或 Supersedes 链到旧 ADR；在旧文受影响条款旁链回新决定，保留旧编号与身份。状态栏按原阶段分别注明批准目标、已实现范围及已验收范围。
- **统一用词**：新增跨层共享概念按[术语收录规则](../../../../../docs/product/glossary.md#如何收录)入表。修改桌面 i18n 前，在同一词典文件检索同概念的动作、分组和状态键，对照[双语词典](../../../../../apps/desktop/src/i18n/resources.ts)与[设计规范](../../../../../ui-design/DESIGN.md)再选词。
- **同步架构**：包结构、C1–C25 门禁或运行时架构变化时，核对[技术栈](../../../../../docs/architecture/01-technology-stack.md)、[运行契约](../../../../../docs/architecture/02-runtime-and-providers.md)、所属模块的 `DOCUMENTATION.md` 和受影响指引卡，只修订已变化的条款。

## 例外边界

纯 UI 组件名不入术语表。实施条件写进计划，组件位置写进模块说明，不为它们单立永久 ADR。

## A→B→C 验证

A. 对照工作树和未合入分支确认编号唯一；逐条打开相对链接及其锚点，确认目标段落存在。

B. 从新 ADR 走到旧条款再返回，按阶段对照实现、验收证据与状态栏。

C. 从实际入口读回术语、双语文案或模块行为，确认与受影响正文一致。
