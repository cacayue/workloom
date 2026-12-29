---
title: 工作区隔离、Git Worktree 骨架与持久化载体
status: distilled
non_normative: true
source: Gemini Chat & Canvas (2026-12-03)
domains: [workspace, git-worktree, persistence]
open_questions:
  - SQLite 持久化表结构（Task、Step、FocusedCard、EventLog）与迁移方案待立项细化
  - 单一 plan.md 串行写锁的锁粒度与进程崩溃后悬挂态（running/verifying）的启动恢复策略待设计
  - 保留脏 Worktree 分支后的合入、冲突裁决与延迟回收机制待明确
adopted_by: []
---

# 04. 工作区隔离与持久化载体

> 覆盖原 Canvas 内容块 `19/20` 及完整对话第 1、7、24 轮（Claude Code / T3 Code / Codex Worktree 对比与 Effect 隔离骨架）。

## 一、Worktree 隔离粒度共识（第 7 题）

对比 T3 Code（顶层 Thread 级 Worktree）、Claude Code（默认共享 + 按需 `isolation: "worktree"`）与 Codex（顶层 Task 级沙盒）的共同结论：

1. **跨功能 / 跨主线程**：必须使用独立 Git Worktree 实现物理隔离，互不干扰分支与 `git status`。
2. **同一功能内部（3～5 个模块）**：默认**共享同一个功能 Worktree**（共用 `node_modules` 与增量构建缓存，零嵌套 `git merge` 冲突），通过控制面纯串行队列保证 `git diff` 归属 100% 干净。
3. **按需升级扩展位**：在任务契约中预留 `isolation?: "shared" | "worktree"`，仅在修改依赖、数据库迁移或实验性探索等高污染操作时显式启用临时子 Worktree。

---

## 二、临时子 Worktree 生命周期骨架（Effect）

对应原 Canvas 内容块 `19/20`（`withTaskWorkspace` 伪代码骨架）：

- **`isolation: "shared"`**：直接以 `mainWorktree` 执行 `runTask`，返回 `{ result, worktree: null }`，零 Git 开销。
- **`isolation: "worktree"`**：
  1. **创建与锚定基准**：读取 `baseSha = gitRevParseHead(mainWorktree)`，在 `${mainWorktree}/.workloom/worktrees/${taskId}` 上强制从当前 `HEAD` 切出临时分支 `wl-sub-${taskId}`。
  2. **受控执行**：使用 `Effect.exit(runTask(wtPath))` 捕获正常结果或异常，确保必定进入收口裁决阶段。
  3. **退出裁决**：通过 `isWorktreeDirtyOrCommitted(wtPath, baseSha)` 检查未跟踪/未提交脏改与相对 `baseSha` 的新提交：
     - **无变更（Clean）**：执行 `safeRemoveWorktree` 清理目录与临时分支，返回 `{ result, worktree: null }`。
     - **有变更（Dirty / New Commits）**：保留目录与分支不删，返回 `{ result, worktree: { path: wtPath, branch } }` 交由父代理或用户裁决合入或丢弃。

### 需避开的 3 个已知工程坑（参考 Claude Code 实践）
1. **基准提交必须取当前 `HEAD`**：不可默认从 `origin/main` 拉取，避免子代理看到落后于当前本地开发分支的旧代码。
2. **清理前硬断言 + 串行加锁**：销毁链接 Worktree 前必须校验目标目录内的 `.git` 是**文件**而非**目录**（防止路径异常或并行竞态误删主仓 `.git/`），并串行加锁执行清理。
3. **`.gitignore` 产物不计入变更**：如 `.env` 等被忽略文件不会触发脏判定，自动清理时会随临时目录一并移除。

---

## 三、单一 Plan 真源与持久化载体（待立项细化）

讨论中明确了持久化边界原则，具体 Schema 留待后续立项设计：
- **单一 `plan.md` 真源**：编排器在每步 `verifying` 通过后，执行 `git diff --stat` 提取真实变更与落地契约，经编排层串行锁回写同一份 `plan`，且必须区分“原始计划预期”与“实际已落地变更”，避免覆盖原始目标。
- **控制面状态持久化**：使用 SQLite 存储状态机流转、串行队列、聚焦卡片（含 `version` 乐观锁）与递增 `eventId` 事件日志，支撑断线重连 `Snapshot + SSE` 追平与进程重启恢复。
- **执行产物落盘（`persistArtifact`）**：完整日志、验证输出与变更列表独立落盘，仅通过 `artifactRef` 附在 `ChildWakeupReceipt` 中回传给父线程。
