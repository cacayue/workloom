---
milestone: M1.10
feature: foundation
arch:
  - docs/decisions/0021-arch-driven-local-pm.md#一个项目事实只写一处
status: done
ref: https://github.com/cacayue/workloom/issues/554
---

# [Docs] 取消里程碑 Feature 数量限制，校准 M1.11 规划

2026-12-24 用户确认取消 Feature 数量限制，保留[知识与记忆工作台原规划](memory-workbench-design.md)的九项能力和四批验收。仅修订治理文档和产品规划；M1.11 保持草案，不启动开发。

## 验收标准

- [x] 里程碑按一个用户目标划分可独立验收的能力，不设数量上下限。单活跃里程碑、架构引用、独立验收和人工签字边界不变。
- [x] F1 体现用户控制，工具装配归工程计划。F7、F8 共用整理逻辑但分开验收；用户或前台 Agent 无需运行 Dream 就能发起 F9，独立验证、授权和后续真实采用仍必验。

## 执行步骤（Tasks）

- [x] 修订 ADR、流程、M1.11 与关联架构、产品、计划和验收口径。
- [x] 刷新路线图和图文资料，检查工程映射、链接和实际渲染。

## 验收证据

基线 `fe466c83`。本项只记录规划与文档核对，产品实测另行验收。

- [ADR 0037](../decisions/0037-feature-boundaries.md) 修订 [ADR 0021](../decisions/0021-arch-driven-local-pm.md#一个项目事实只写一处) 的开期数量条款；[交付流程](../handbook/workflows/issue-driven-development.md#按复杂度实施)按独立结果划分能力。
- [M1.11](../milestones/M1.11.md) 与[工程映射](../plans/2026-12-19-project-memory/PLAN.md#交付顺序)保留 F1–F9。[效果评价](../plans/2026-12-19-project-memory/04-evaluation.md#同一场景内分开判断)区分查读与控制、保存与复用、整理与调度、提案与真实采用。
- 从[规划概览](../plans/2026-12-19-project-memory/review.html)和[架构图](../architecture/diagrams/context-and-knowledge.svg)核对直接提案、整理提案及反例回流。前台路径无需 Dream 批次。

## RC.16 复核 · 已关闭

ADR 0037 与交付流程已取消数量限制并保留独立验收。复核 PR #653 后的 M1.11 草案：F1 是用户控制，工具装配归 P5；F7、F8 分验，F9 可绕开 Dream 提案，仍要求独立验证、授权和真实采用。
