---
name: clean-branches-and-worktrees
description: 盘点待提交改动、待合并 PR、已合入未关闭的 Issue、未归档计划包、滞后的里程碑进度台账与残留 worktree/分支，并在明确授权后按安全顺序完成批量收口与清理。适用于“分析还有哪些需要提交/已合并未关闭/未清理”、合并后清理分支与 worktree（含 squash merge 核验）、归档已合入计划包、同步里程碑与进度视图及核验远端分支。
---

# Clean Branches and Worktrees（交付收口与清理）

遵循 [根 AGENTS](../../../../AGENTS.md) 与 [Issue 驱动开发](../../../../docs/handbook/workflows/issue-driven-development.md)。**默认只读盘点；关闭 Issue、合并 PR、归档提交、推送、清理分支/worktree 均须获得当前轮明确授权后再执行。**

> 快路提示：仅做常规分支与 worktree 清理时，可先运行 `pnpm delivery sync --cleanup --dry-run`，获清理授权后再去掉 `--dry-run`。涉及多并行切片、squash merge、已合入未关 Issue 或未归档计划包时，按下方四阶段闭环执行。

## 阶段 1：四合一只读盘点（Audit）

并行收集四类事实，禁止凭记忆假设状态：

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
- **Squash Merge 核验**：若本地分支对应 PR 已 `merged` 且远端显示 `[gone]`，但本地仍 `Ahead: 1`（典型 squash merge），**禁止未核对直接 `-D`**；先核对变更集一致后再列入可清理清单：
  ```bash
  diff -u <(git show --stat <local-commit> | tail -n +5) <(git show --stat <base-squash-commit> | tail -n +5)
  ```
- **盘点汇报与授权确认**：向用户输出结构化清单并停下来等待授权：
  1. 待提交 / 待推送 / 待合并 PR（附未开工或 `state:parked` Issue 说明）
  2. 已合并但未关闭的 Issue、未归档的 `docs/plans/active/` 计划包及滞后的 `docs/roadmap.json` / `ROADMAP.md` / `PROGRESS.md` 台账
  3. 可安全清理的 Worktree、本地分支与远端分支状态
  4. 列出拟执行动作，请用户确认授权范围。

## 阶段 3：按授权顺序执行收口（Closeout）

仅执行用户明确授权的子项，推荐顺序如下：

1. **关闭已合入 Issue**：将已核实合入的 Issue 状态置为 `Completed`（不动未开工或 `state:parked` 项）。
2. **清理已合入 Worktree 与本地分支**（先移 worktree，再 prune，最后删分支）：
   - **严禁盲目使用 `git worktree remove --force`**。若 `git worktree remove <path>` 报错提示存在 modified/untracked 文件，立即用 `git -C <path> status --ignored -s` 与 `git -C <path> diff` 核查；**若发现并行线程或他人刚写入的新改动，立刻停手、完整保全该 worktree 与本地分支并上报**。
   - 常规已合并分支用 `git branch -d <branch>`；已通过阶段 2 PR merged + diff 一致核验的 squash merge 分支用 `git branch -D <branch>`。
   - 默认不删除远端分支；仅在合并/清理后运行 `git fetch --prune origin` 同步远端引用并检查 `git branch -r`。
3. **合并已授权的就绪 PR**：先读取 PR 确认 `mergeability`、`checks` 与 `headSha`，再合并；合并后手动关闭对应 Issue，并按第 2 步安全规则处理其 worktree 与本地分支。
4. **同步主仓、归档计划包并更新里程碑进度台账**：
   - 在主仓 `milestone/<id>` 执行 `git pull --ff-only origin milestone/<id>`。
   - 对已合入仍在 `docs/plans/active/` 的计划包，运行 `pnpm run plan:archive <issue> [pr...]`（若 `docs/plans/README.md` 的 `## 当前计划` 漏登记，先补齐索引行再运行归档脚本）。
   - 若对应能力槽已合入验收，更新 `docs/roadmap.json` 中的 `maturity`（如 `experimental` → `beta`），并运行 `pnpm run progress:sync` 刷新 `ROADMAP.md` 与 `PROGRESS.md`（若遇 GitHub API 瞬断报错，必须重试并核对 diff 完整后再继续）。
   - 运行 `pnpm flow` 与 `pnpm run check:fast`（禁止 `--no-verify`），通过后提交并推送主仓。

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
- 分支既不在 `git branch --merged <base>`，也未通过 PR `merged` + diff 比对证实已合入；
- 未获明确授权的远端分支删除、强制删除或关闭 Issue。
