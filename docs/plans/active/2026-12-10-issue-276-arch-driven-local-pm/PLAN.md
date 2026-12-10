---
type: dev-plan
issue: 276
related_issues: []
milestone: Governance
track: foundation
status: active
code_status: in-progress
verify_status: pending-e2e
prs: []
created_at: 2026-12-10
updated_at: 2026-12-10
---

# #276 从根因重构架构文档驱动的本地项目管理与旧账本迁移体系（Arch-PM）

## 目标边界与授权

- **合同入口**：[Issue #276](https://github.com/cacayue/workloom/issues/276)（Milestone: `Governance` / `track:foundation` / `type:refactor`）。
- **核心目标**：拒绝补丁式修补，从第一性原理、奥卡姆剃刀与 Unix 管道哲学重建「架构文档驱动的本地项目管理（Arch-PM）」体系——确立 `Milestone → Feature → Issue → Task` 四层精准职责与里程碑间滚动校准（验收 → 头脑风暴 → 定下个里程碑）闭环，消灭四重状态漂移与目录搬迁热区，实现零 GitHub 强依赖且可通过 `pm-gh` 管道可插拔接入，并同步完成存量账本与脚本的完整迁移退役，同时作为产品 [05-project-management.md](../../../architecture/05-project-management.md) 的 Dogfooding 内核。
- **本轮授权**：仅在独立 Worktree 交付完整计划工作包并通过 `pnpm run check:fast`；实施、ADR 落盘、存量迁移、旧脚本删除、提交与推送均须计划审定后按切片分别授权。
- **不包含项**：不复刻 Jira/Linear 看板与燃尽图；不做 GitHub ↔ 本地双向平权同步；不把高频执行态（Thread/Run/Worktree 租约）写入 Git；未经 Data Destruction Guard 定向确认前不删改历史 `docs/plans/archive/` 真值文件。

## 设计与分析索引

- 根因解剖与存量资产全盘点：[analysis.md](analysis.md)
- 新体系完整架构、四层契约、Unix 管道与迁移蓝图：[design.md](design.md)
- 方案对比、Backlog.md/Groma.md 借鉴对照与待拍板清单：[options.md](options.md)

## 开发前检查

完整四项检查答案见 [design.md](design.md#开发前检查)，此处仅列核心锚点：
1. **归属**：新建正交模块 `scripts/pm/{scan,check,view,new,gh,types}.mts`（唯一内部模型在 `types.mts`，外部唯一 Seam 为标准 JSONL 文本流）；不往 540 行的 `scripts/sync-progress.mts` 继续堆分支。
2. **实现选择**：本地核心自建轻量零依赖 Node 24 `.mts` 工具链；跨分支聚合与单文件分段借鉴 `Backlog.md`；架构联动协议借鉴 `Groma.md`（纯 CLI/JSONL 解耦）；GitHub 接入复用 `gh` CLI 作为可选外挂过滤器。
3. **多阶段状态**：工作项仅保留 3 态互斥状态机 `open → verifying → done`（允许 `verifying → open` 退回，禁止 `open → done` 跳过验收，禁止缺证据迁 `done`）；里程碑仅 `draft → active → shipped`（`shipped` 冻结，不回溯重算）。
4. **旧入口退役**：同切片 `delete-first` 退役 `scripts/archive-plan.mts`、`scripts/lib/plan-frontmatter.mts`、`scripts/lib/plan-outputs.mts` 与单体 `scripts/sync-progress.mts`；先迁 `storyboard-build.mts`、`storyboard-governance.mts`、`flow-context.mts`、`docs-and-plans.mts`、`docs/progress.base` 消费者再撤旧；历史 `docs/plans/archive/` 按 `persistent-state` 原地只读封存。

## 实施步骤（待审定后按垂直切片分批授权执行）

- **Slice 1 · 正式决策与契约落盘**：基于 [options.md](options.md#已拍板决策全量确认) 全部锁定决策（`1 / 1b / 2A / 3A / 4A`），撰写 `ADR 0021`、更新 [05-project-management.md](../../../architecture/05-project-management.md) 与交付规范文档 → `pnpm run check:fast`。
- **Slice 2 · 纯文本真源与存量迁移**：建立 `docs/milestones/`（从 `docs/roadmap.json` 提纯 M1.1–M1.4 已交付摘要、锁定 M1.5 Feature 清单、M1.6+ 收回 `draft` 假说，原 `PROGRESS.md` 治理索引迁入 `Governance.md`）与 `docs/work/`（将已关闭滞留的 `#265` 归档封存，为当前开放 Issue `#242/#261/#276/#277/#142` 建 `docs/work/*.md` 并绑定 `ref:`；50 份历史 `docs/plans/archive/` 原地只读封存）。
- **Slice 3 · Unix 核心管道上线**：实现 `pm-scan`（含 `--branches` 跨分支只读感知与歧义 Fail-Closed）、`pm-check`（复用 `createAnchorChecker` 做锚点断链、架构漂移与验收证据门禁）、`pm-view`（输出确定性战略 `ROADMAP.md`、终端实时驾驶舱 `pnpm pm:status` 与架构覆盖度矩阵）及 `pm-new`（一键按 Feature 生成工作项）；经授权补核心边界单测（4B）。
- **Slice 4 · 全量消费者切换与旧入口彻底退役**：将 `storyboard-build.mts` / `storyboard-governance.mts`、`flow-context.mts`、`check-fast.mts`、`docs-and-plans.mts`、`docs/progress.base` 切到新真源；历史治理索引迁至 `docs/milestones/Governance.md` 后退役根目录 `PROGRESS.md`；同切片删除 `archive-plan.mts`、`sync-progress.mts` 旧单体、旧 `plan-frontmatter.mts` 与 `docs/roadmap.json`（确认无残留引用）；新增 `pm:status`、`pm:roadmap`、`pm:new` 命令。
- **Slice 5 · GitHub 单向同步、`workloom-pm` Skill 与既有技能瘦身**：实现 `pm-gh sync`（幂等 `arch-pm-id` 锚点防重、首次回填 `ref:`、单向状态/Milestone 映射、托管区保护评论区、漂移告警）、`pm-gh import <N>`、`pm-gh enrich` 及 `.github/workflows/pm-sync.yml` 合入自动保底；CLI 齐备后同切片交付极薄 `.agents/skills/workloom/workloom-pm/SKILL.md`（封装里程碑校准、Feature 拆票开工、验收与漂移收口 3 条闭环）并同步瘦身 `workloom-guide` / `clean-branches-and-worktrees`，跑 `pnpm run skills:sync && pnpm run skills:check` 验证。

## 验收与坐标

- **计划基线**：分支 `refactor/issue-276-arch-driven-local-pm`，已快进同步至 `milestone/m1.5` (`56557412`)，Worktree `.worktrees/arch-driven-local-pm`；同步关注并行治理单 `#277`（scripts / `.agents/skills` 重构）文件边界协同。
- **本轮计划包检查**：在 Worktree 执行 `pnpm run check:fast`（验证 PLAN frontmatter、Markdown 相对链接与锚点全绿）。
- **后续实施终态验收**：
  1. 离线无 `gh` 环境下 `pm-scan | pm-check` 与 `pm-scan | pm-view` 全量通过且字节级确定性输出；
  2. 人为破坏架构锚点、修改已落地架构或跳过 `## 验收证据` 标 `done`，均被 `pm-check` 精准拦截；
  3. 根目录仅保留纯函数生成的战略版 `ROADMAP.md`（零 `updated_at`/手写区噪音），`PROGRESS.md` 已退役改由 `pnpm pm:status` 实时计算且 `pnpm run check && pnpm test` 全绿；
  4. `git grep` 确认已退役旧脚本、`docs/roadmap.json` 与旧字段零残留引用；
  5. `pm-gh sync` 重复执行零重单、不破坏 Issue 评论区，PR `Refs/Closes` 合入后远端 Issue 状态与本地 `docs/work/*.md` 一致。
- **未决事项**：Slice 1–5 与双轴 Review 均已收口，待授权推送、提 PR 合入 `milestone/m1.5` 并验证 `.github/workflows/pm-sync.yml` 实网执行。
