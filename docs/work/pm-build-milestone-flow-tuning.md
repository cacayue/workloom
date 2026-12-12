---
milestone: M1.5
feature: foundation
arch:
  - docs/decisions/0021-arch-driven-local-pm.md#一个项目事实只写一处
status: done
ref: https://github.com/cacayue/workloom/issues/303
---

# 调整构建型里程碑推进限制与本地 closePolicy 判定

## 验收标准

- [x] 保留 UI 设计 Story 人工签字、4B 写测授权、修改治理/放宽门禁、合入 `dev`/发布 `main`、破坏性操作及 `A1`/`A2` 终审签字红线不动。
- [x] 在 [AGENTS.md](../../AGENTS.md)、[plan](../../.agents/skills/plan/SKILL.md)、[build](../../.agents/skills/build/SKILL.md)、[verify](../../.agents/skills/verify/SKILL.md) 与[交付手册](../handbook/workflows/issue-driven-development.md)中统一构建型里程碑（`M1.x`）结项规则：独立 Verifier 完成 L2 与 4A 验真并归档证据即可转 `done` 并 `Closes #N`，常规切片支持一揽子切片交付授权，已合入且干净闲置的切片 worktree 可随 `pnpm delivery sync --cleanup` 自动清理。
- [x] 更新 [scripts/delivery.mts](../../scripts/delivery.mts)，使 `pnpm delivery pr create` 优先按本地工作项状态与所属里程碑判定 `Closes #N` / `Refs #N`（无本地工作项时回退旧 `close_policy` 字段）。
- [x] 通过 `pnpm pm:scan | pnpm pm:check`、`pnpm skills:check` 与全量 `pnpm run check && pnpm test`。

## 执行步骤（Tasks）

- [x] 更新 `AGENTS.md`、`.agents/skills/{plan,build,verify}/SKILL.md` 与 `docs/handbook/workflows/issue-driven-development.md`。
- [x] 在 `scripts/delivery.mts` 中接入本地工作项 `resolveLocalClosePolicy` 判定。
- [x] 绑定 GitHub Issue 并运行全量门禁与已有测试套件，补齐验收证据。

## 验收证据

- `pnpm pm:scan | pnpm pm:check` 退出码 0，0 错误（仅 4 条既有工作项架构漂移警告）。
- `pnpm skills:check` 退出码 0：13 SKILL.md = 13 catalog rows，0 broken links，0 legacy terms。
- `pnpm run check` 退出码 0（治理全检、lint、knip、typecheck、build、storybook:build 全通过）。
- `pnpm test` 退出码 0（19 个测试文件、199 项测试全通过，含 `flow-and-delivery.test.mts` 与 `pm-pipeline.test.mts`）。
