---
milestone: M1.5
feature: foundation
arch:
  - docs/architecture/05-project-management.md#本地台账与执行记录各有真相
status: verifying
ref: https://github.com/cacayue/workloom/issues/276
---

# [Refactor][Foundation] 从根因重构架构文档驱动的本地项目管理与旧账本迁移体系（Arch-PM）

## 验收标准

- [x] 离线可从里程碑和工作项得到确定性视图；检查能指出断链、架构漂移和缺少验收证据的完成记录。
- [ ] 所有消费者切换后退役旧账本，单向同步不重复建单、不覆盖评论、不提前关闭待验收项；全仓检查与已有测试通过，且合入后验证 `.github/workflows/pm-sync.yml` 实网运行。

## 执行步骤（Tasks）

- [x] 确定四层模型、滚动规划与单向镜像边界（ADR 0021，commit `6d0ffbb6`）。
- [x] 迁移历史数据；实现 scan、check、view、new，切换故事板、门禁与进度视图（commits `5d7d6e25`、`c975ce6d`、`66d0fcc4`）。
- [x] 归档滞留计划并退役旧入口；接入可选 GitHub 同步、里程碑工作流与 `workloom-pm` Skill（commit `dc7b0f42`）。

## 验收证据

- [ADR 0021](../decisions/0021-arch-driven-local-pm.md) 与 Slice 1–5 均已落地并完成双轴 Review（`antigravity/gemini-4-hydrogen`：`PASS WITH MINOR FINDINGS`，0 Blocker / 0 Major，Minor/Nit 已同分支收敛）。
- 本地 L2 全仓验证通过：`pnpm run check`（`conventions`、`storyboards:check`、`lint`、`check:knip`、`typecheck`、`build`、`storybook:build`、`guidance validate`、`skills:check`）与 `pnpm test`（26 个测试文件 / 232 项测试全绿）；`pm:gh sync --dry-run` 已在真实仓库验证冲突防呆跳过，待合入 `milestone/m1.5` 后确认 `.github/workflows/pm-sync.yml` 实网触发。
