---
name: clean-branches-and-worktrees
description: 盘点待提交改动、待合并 PR、已合入未关闭的 Issue、未归档计划包、滞后的里程碑进度台账与残留 worktree/分支，并在明确授权后按安全顺序完成批量收口与清理。适用于“分析还有哪些需要提交/已合并未关闭/未清理”、合并后清理分支与 worktree（含 squash merge 核验）、归档已合入计划包、同步里程碑与进度视图及核验远端分支。
---

# Clean Branches and Worktrees（交付收口与清理）

遵循 [根 AGENTS](../../../../AGENTS.md) 与 [Issue 驱动开发](../../../../docs/handbook/workflows/issue-driven-development.md)。**默认只读盘点；关闭 Issue、合并 PR、归档提交、推送、清理分支/worktree 均须获得当前轮明确授权后再执行。**

仅盘点时用 `pnpm delivery sync --cleanup --dry-run --json` 查看本地基线下的清单。预览不更新基线，也不授权删除。

## 阶段 1：四合一只读盘点（Audit）

收集以下事实，禁止凭记忆假设状态：

1. **主仓与全部 Worktree 状态**
   ```bash
   git status -sb && git stash list && git branch -vv && git worktree list --porcelain
   for wt in $(git worktree list --porcelain | awk '/^worktree /{print $2}'); do
     echo "=== $wt ==="; git -C "$wt" status -sb
   done
   git branch -r
   ```
2. **GitHub PR 与 Open Issue 交叉核对**
   - 优先用宿主 PR/Issue 工具（如 `pull_request_list`、`list_issues`、`read_issue`），无宿主工具时再退回 `gh`。
   - 重点识别：
     - **待合并 PR**：状态为 `open` 的 PR 及其 CI 状态。
     - **已合入但未关闭的 Issue**：本仓切片 PR 合入 `milestone/<id>`（非仓库默认分支），GitHub **不会**自动触发 `Closes #N`，须核对 open Issue 是否已有对应已合入 PR 或提交。
     - **未开工 / 搁置 Issue**：明确区分无提交项与 `state:parked` 项，不列入关闭建议。
3. **活跃计划包与里程碑台账核对**
   - 检查 `docs/plans/active/`，识别对应 Issue/PR 已合入但尚未归档至 `docs/plans/archive/` 的计划包。
   - 检查 `docs/roadmap.json` 中当前里程碑已合入能力槽的 `maturity`（如已合入验收仍为 `experimental`）以及 `ROADMAP.md`、`PROGRESS.md` 是否滞后。

## 阶段 2：安全性核实（Squash Merge 与基线判定）

- **合并基线**：切片合入核验当前 `milestone/<id>`；里程碑收口合入后再核验 `dev`（`git branch --merged <base>`）。
- **Squash Merge 核验**：以上述预览的 `candidates` 为准。`squashed-match` 表示同仓 PR 已合入目标里程碑、PR 最终 head 与本地分支一致，且合入提交可从里程碑到达。它只是候选：须由人工确认具体分支、提交及清理范围，脚本不会自动删除。远端不可查（`unknown`）、分叉或占用项均保留。
- **盘点汇报与授权确认**：向用户输出结构化清单并停下来等待授权：
  1. 待提交 / 待推送 / 待合并 PR（附未开工或 `state:parked` Issue 说明）
  2. 已合并但未关闭的 Issue、未归档的 `docs/plans/active/` 计划包及滞后的 `docs/roadmap.json` / `ROADMAP.md` / `PROGRESS.md` 台账
  3. 可安全清理的 Worktree、本地分支与远端分支状态
  4. 列出拟执行动作，请用户确认授权范围。

## 阶段 3：按授权顺序执行收口（Closeout）

仅执行用户明确授权的子项，推荐顺序如下：

1. **合并与同步**：仅合并获授权的就绪 PR；核对目标基线、最终 head、检查与评审。合入后用 `pnpm delivery sync` 快进同步，不附清理参数。
2. **验收与关单**：逐项核对 Issue 验收条件、标签和正文的 `close_policy`。有 `human-verify` 时须先取得对应候选的人工验收；只有验收齐备且另有关单授权才关闭。未开工、搁置或仍缺验收的 Issue 保持开放。
3. **归档与进度**：获授权后在当前里程碑主工作树运行 `pnpm run plan:archive <issue> [pr...]`。计划须有有效且非 pending 的 `verify_status`；命令自动重建索引并同步进度，不手工预填索引。能力槽验收后按授权更新 `docs/roadmap.json`；需单独刷新投影时才运行 `pnpm progress:sync`。失败时核查已写入的差量和远端状态再继续。以 `pnpm flow` 判轨，按对应门禁验证；提交与推送分别取得授权。
4. **清理**：仅当有独立清理授权且具体目标闲置，在同步后的基线上复核预览，再运行 `pnpm delivery sync --cleanup`。脚本跳过已登记工作树；需要移除时核实宿主归属、没有使用者及待保全的数据（含忽略文件），再按授权用宿主入口或 `git worktree remove <path>`。发现改动即保留，不用 `--force`。Squash 候选另经人工确认和明确强删授权才可手工删除；删除远端分支也须单独授权。

## 阶段 4：终态核验与汇报

执行收尾核验并按 4 项汇报：

```bash
git status -sb && git worktree list && git branch -vv && git branch -r
```

1. **已完成项**：关闭的 Issue、合并的 PR、归档的计划包、删除的 worktree 与本地分支。
2. **保护性保留项**：所有未删除的 worktree / 分支 / Issue 及具体原因（如并发写入的新增改动）。
3. **验证证据**：`check:fast`、推送提交 SHA、剩余分支与 worktree 列表。
4. **远端与后续提示**：是否残留冗余远端分支及后续待办。

## 拒绝条件（Refusal Conditions）

遇到以下任一情况必须拒绝清理或暂停上报：

- 目标 worktree 正在被运行中的宿主 Agent 使用；
- 移除 worktree 时出现未提交/未跟踪改动且非当前收口范围；
- 分支既不在 `git branch --merged <base>`，也没有经人工确认的 `squashed-match` 候选证据；
- 未获明确授权的远端分支删除、强制删除或关闭 Issue。
