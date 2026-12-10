---
name: workloom-pm
description: 用本地里程碑和工作项校准下期目标、按 Feature 拆票开工、核对待验收项与架构漂移。需要联网协作时单向同步到 GitHub。
---

# 用本地工作项推进交付

看当前待验收项和告警，运行 `pnpm pm:status`。
看各里程碑的目标和 Feature，读 [ROADMAP.md](../../../../ROADMAP.md)。
按当前需求选择下面一段；只问进展或拆分建议时，留在对话里。

## 验收本期，校准下期

1. 从待验收项回到对应工作项，核对证据与尚未解决的问题。
2. 请人实际走通本期价值闭环；Issue 全部完成不能替代这个结果。
3. 复盘真实使用中最影响交付的一件事。它会改变下期目标，还是只需补一个工作项？
4. 据此提出下期的一句价值闭环、明确不做项和 2–5 个 Feature。
   每个 Feature 指向一个架构章节，写出用户或工程师如何验收。
5. 经确认，在本期里程碑记录交付标记并改为 `shipped`。
   将方案写入 `docs/milestones/<Next>.md`，只激活这一个里程碑。
   更远的里程碑保留 `draft`，不提前拆票。

## 重塑当前里程碑、裁减远期与清理技术债

1. 里程碑按**可独立实机验收的价值闭环**划分，遵循近细远粗：只维护当前 `active` 里程碑与下一期 `draft` 愿景，不为更远领域预编细粒度子里程碑（远期架构意图留在 `docs/architecture/`，待上期复盘后再立项）。
2. 中途发现范围过宽时：把尚未开工的独立大 Feature 整体移至下一期 `draft`，将本阶段实机暴露的细节打磨与遗留技术债按域收拢到现有 Feature、`bugfix` 或 `foundation` 轨道集中清零。
3. 获确认修改 `docs/milestones/` 后，运行 `pnpm pm:roadmap` 刷新 `ROADMAP.md`，同步修正受影响的故事板 `milestone` / `capabilityIds`（如 `ui-design/storyboards/stories/*.story.json`），再执行 `pnpm pm:scan | pnpm pm:check` 与 `pnpm run check:fast`。

## 选一个 Feature，拆出现在能验收的一张票

先读 Feature 引用的架构章节，再提出一个会话、一个 PR 能交付的切片。
说明验收动作、依赖和不包含项。小 Feature 能一次交付就不再拆。
基础设施和故障可分别使用 `foundation` 和 `bugfix`。

获本地建单授权后：

```sh
pnpm pm:new example-slice --feature workspace-branch-management
```

把示例参数换成当前里程碑的 Feature slug 和本次工作项 slug。
填写 `docs/work/<slug>.md` 的验收标准和执行步骤。
GitHub 网页已有单时，改用 `pnpm pm:gh import <N> --slug <slug> --feature <feature>` 绑定原单。

需要 GitHub 协作且已获同步授权时，先取号，再按开工授权绑定工作树：

```sh
pnpm pm:gh sync <slug>
pnpm delivery start --issue <N> --slug <slug>
```

从工作项的 `ref:` 取号。已分配工作树时直接核对复用；
分支类型不明确时，按[接入流程](../../../../docs/handbook/workflows/issue-driven-development.md#选择-worktree)传入 `--type`。

## 核对验收与架构漂移

从 `pnpm pm:status` 选择一个 `verifying` 项，逐条对照验收标准。
需要人工实机验收时，PR 写 `Refs #N`，合入后保持开放。
有架构漂移时，回读变更章节：原验收结论仍成立，还是需要补一张变更单？

通过后，把候选版本、实际动作和结果写入 `## 验收证据`，获确认再改为 `status: done`。
未通过就退回 `open` 并记录差距。证据不齐时保留 `verifying`。

```sh
pnpm pm:scan | pnpm pm:check
pnpm pm:gh sync <slug> --dry-run
```

确认关单授权后再执行 `pnpm pm:gh sync <slug>`。遇到已关闭的远端单，先核实是谁、为何关闭；只有确认应重开才用 `--force`。
同步只维护 Issue 正文托管区，不从 GitHub 回写本地验收状态。
