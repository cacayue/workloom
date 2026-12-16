---
id: truth-sync-and-adr-hygiene
domain: engineering
baseline: Workloom / 架构与产品文档
triggers: 术语 glossary ADR 修订 amends supersedes 反链 词典 i18n 撞号 worktree 架构边界 DOCUMENTATION
enforced_by: DOC-LINK check:conventions skills:check review
---

# 让决策、术语与实现保持一致

新 ADR 用 git worktree list 查各树含未跟踪草稿和未合分支防撞号。修订用 Amends/Supersedes，旧条款反链，往返核对身份、批准、实现、验收。
共享概念按[术语表](../../../../../docs/product/glossary.md#如何收录)，组件位置归模块、实施条件归计划。查双语同义键和设计。包、门禁或运行变化查技术栈、运行契约、模块说明与卡片，沿实际入口核对正文和锚点。
