---
milestone: M1.5
feature: foundation
arch:
  - docs/decisions/0021-arch-driven-local-pm.md#一个项目事实只写一处
status: done
ref: https://github.com/cacayue/workloom/issues/281
---

# 补充里程碑中途调整指引

## 验收标准

- [x] [交付手册](../handbook/workflows/issue-driven-development.md#里程碑中途调整)说明如何整体迁出未开工 Feature、按域收拢技术债、同步故事板和路线图，并给出 PM 校验命令；保留远期主题的方向和架构链接。
- [x] [规划技能](../../.agents/skills/plan/SKILL.md)链接到手册中的单一流程入口。
- [x] 本工作项通过 PM 引用校验，且仓库全量检查和已有测试通过。

## 执行步骤（Tasks）

- [x] 将操作规则写入手册，在规划技能中添加入口。
- [x] 运行 PM 引用校验、全量检查和已有测试，记录结果。

## 验收证据

- `pnpm pm:scan | pnpm pm:check` 通过，无错误；报告 4 条既有工作项架构漂移警告。
- `pnpm run check` 通过，含治理、lint、Knip、类型检查、构建与 Storybook 构建。
- `pnpm test` 通过：19 个测试文件、199 项测试。
- 交付合入：[PR #298](https://github.com/cacayue/workloom/pull/298)（`ca9bd14b`）已合入 `milestone/m1.5`。
