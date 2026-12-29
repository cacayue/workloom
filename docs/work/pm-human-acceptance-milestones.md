---
milestone: M1.5
feature: foundation
arch:
  - docs/decisions/0021-arch-driven-local-pm.md#一个项目事实只写一处
status: done
ref: https://github.com/cacayue/workloom/issues/301
---

# 规划专门人工验收里程碑（A1 / A2）并更新路线图与启动规范

## 验收标准

- [x] 在 `docs/milestones/` 中按当前功能设计新增专门人工验收里程碑 [A1](../milestones/A1.md)（M1.6 后单线程主力开发 Dogfood 验收）与 [A2](../milestones/A2.md)（M1.7 后只读委派实机复核验收与 M1.8 决策闸门），并调整 [M1.7](../milestones/M1.7.md) `order` 使路线图阶段顺序清晰。
- [x] 运行 `pnpm pm:roadmap` 刷新 [ROADMAP.md](../../ROADMAP.md)，并通过 `pnpm pm:scan | pnpm pm:check` 零错误校验。
- [x] 在[交付手册](../handbook/workflows/issue-driven-development.md#里程碑收口)与[规划技能](../../.agents/skills/plan/SKILL.md)中明确构建型里程碑与专门人工验收里程碑的分工，要求后续启动新里程碑前核对下游人工验收里程碑已挂载。

## 执行步骤（Tasks）

- [x] 新增 `docs/milestones/A1.md` 与 `docs/milestones/A2.md`，更新 `docs/milestones/M1.7.md` 的 `order`。
- [x] 更新 `docs/handbook/workflows/issue-driven-development.md` 与 `.agents/skills/plan/SKILL.md` 的里程碑启动与收口规则。
- [x] 运行 `pnpm pm:roadmap`、`pnpm pm:scan | pnpm pm:check` 与 `pnpm skills:check`，记录验收证据。

## 验收证据

- `pnpm pm:roadmap` 在工作树 `.worktrees/docs-human-acceptance-milestones` 生成 `ROADMAP.md`，`Later` 序列按 `A1 → M1.7 → A2 → Orchestrator → ...` 渲染，所有架构锚点解析正确。
- `pnpm pm:scan | pnpm pm:check` 退出码 0，0 错误（仅 4 条既有工作项架构漂移警告）。
- `pnpm skills:check` 退出码 0：13 SKILL.md = 13 catalog rows，0 broken links，0 legacy terms。
- `pnpm run check` 退出码 0（治理全检、lint、knip、typecheck、build、storybook:build 全通过）。
- `pnpm test` 退出码 0（19 个测试文件、199 项测试全通过）。
- 交付合入：[PR #302](https://github.com/cacayue/workloom/pull/302)（`d18d466c`）已合入 `milestone/m1.5`。
