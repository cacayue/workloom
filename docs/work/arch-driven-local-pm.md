---
milestone: M1.5
feature: foundation
arch:
  - docs/architecture/05-project-management.md#本地台账与执行记录各有真相
status: done
ref: https://github.com/cacayue/workloom/issues/276
---

# [Refactor][Foundation] 从根因重构架构文档驱动的本地项目管理与旧账本迁移体系（Arch-PM）

## 验收标准

- [x] 离线可从里程碑和工作项得到确定性视图；检查能指出断链、架构漂移和缺少验收证据的完成记录。
- [x] 所有消费者切换后退役旧账本，单向同步不重复建单、不覆盖评论、不提前关闭待验收项；全仓检查与已有测试通过，且合入后验证 `.github/workflows/pm-sync.yml` 实网运行。

## 执行步骤（Tasks）

- [x] 确定四层模型、滚动规划与单向镜像边界（ADR 0021，commit `f118215b`）。
- [x] 迁移历史数据；实现 scan、check、view、new，切换故事板、门禁与进度视图（commits `1f45f9a8`、`55de6856`、`bf2f764d`）。
- [x] 归档滞留计划并退役旧入口；接入可选 GitHub 同步、里程碑工作流与 `workloom-pm` Skill（commit `774877a4`）。

## 验收证据

- [ADR 0021](../decisions/0021-arch-driven-local-pm.md) 与 Slice 1–5 均已合入 `milestone/m1.5`（[PR #279](https://github.com/cacayue/workloom/pull/279)，merge commit `aa9bee27`），并完成 `antigravity/gemini-4-hydrogen` 双轴 Review 与全部 Minor/Nit 收口；过渡计划包已归档至 [docs/plans/archive/2026-12-10-issue-276-arch-driven-local-pm/PLAN.md](../plans/archive/2026-12-10-issue-276-arch-driven-local-pm/PLAN.md)。
- 本地 L2 全仓验证通过：`node scripts/gov.mts all --no-cache`、`pnpm run check`（`conventions`、`storyboards:check`、`lint`、`check:knip`、`typecheck`、`build`、`storybook:build`、`guidance validate`、`skills:check`）与 `pnpm test`（29 个测试文件 / 245 项测试全绿）。
- 远端实网验证通过：合并后 [.github/workflows/pm-sync.yml](../../.github/workflows/pm-sync.yml) 自动触发并运行成功（[Run #48508919136](https://github.com/cacayue/workloom/actions/runs/48508919136)，40s），自动将远端 Issue `#276` 同步为 `state:pending-verify`；主仓 `pnpm pm:status` 0 告警实时输出 PR/CI 状态。
