---
milestone: M1.9
feature: foundation
status: done
ref: https://github.com/cacayue/workloom/issues/446
---

# [Docs] 项目记忆架构修订与 Dream 最佳实践闭环计划

2026-12-19 用户确认本机项目经验与 Git 正式知识分开，要求 Dream 纳入完整方案，本次只整理文档。以当前里程碑 foundation 登记规划，产品归 [Later Knowledge](../milestones/Later-Knowledge.md)，不增加 M1.9 实施范围。

## 验收标准

- [x] [架构](../architecture/07-knowledge-memory.md)与 [ADR 0033](../decisions/0033-project-memory-and-dream.md) 明确修订范围、原件、读写与旧结论失效。
- [x] [开发计划](../plans/2026-12-19-project-memory/PLAN.md)覆盖手动与后台 Dream、最佳实践复用及反例回流，能从现行入口找到。
- [x] 采纳独立评审，补齐项目经验写入、Dream 取证与预算约定，验证按来源恢复、冲突提示和反例回流均进入计划。

## 执行步骤（Tasks）

- [x] 同步决策、专题、技术栈、图示与索引。
- [x] 拆分计划并核对场景、链接和渲染。
- [x] 对齐 ADR 0034、架构、分期计划与图文入口，复查引用和验收场景。

## 验收证据

基线 `67e92f9a`。只验收规划材料，后续开发、测试及实机验收另行安排。

- [ADR 0033](../decisions/0033-project-memory-and-dream.md) 标注修订条款，旧决定与现行目录已回链。[F3–F4](../plans/2026-12-19-project-memory/03-dream.md) 以丢回执为例，列出漏记、验证、复用与反例回流的验收动作。
- 本地检查：`pnpm run check:fast` 通过；核对相对链接与章节锚点。Chrome 查看[架构图](../architecture/diagrams/context-and-knowledge.svg)与[计划概览](../plans/2026-12-19-project-memory/review.html)，独立 SVG 能解析，图文页能打开。
- 2026-12-19 用户采纳独立评审。[ADR 0034](../decisions/0034-memory-scope-and-dream-recovery.md) 明确批次取证与按来源恢复。[F1](../plans/2026-12-19-project-memory/01-knowledge-retrieval.md) 覆盖同名引用，[F2](../plans/2026-12-19-project-memory/02-project-memory.md) 覆盖只读拒写和归档恢复，[Dream](../plans/2026-12-19-project-memory/03-dream.md) 覆盖失败尝试、费用未知与缺证续查。已重新渲染并查看图文概览。
