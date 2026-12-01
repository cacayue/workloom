---
type: dev-plan
issue: 56
milestone: M1.2
track: flow
code_status: merged
verify_status: verified
prs: [60]
updated_at: 2026-11-30
created_at: 2026-11-27
task_type: 统一对话页与端到端闭环
status: archived
---

# #56 / #61 统一对话页、Unified Composer 联调与首屏 Provider 展示（历史验收归档）

所属 [Issue #56](https://github.com/cacayue/workloom/issues/56)（已关闭，关联体验缺陷修复单 [Issue #61](https://github.com/cacayue/workloom/issues/61)）。依据：[设计规范](../../../../ui-design/DESIGN.md) · [工作台与工具架构](../../../architecture/03-workbench-and-tools.md)。

> 本归档依据 `#119` 去假绿证据口径，基于 `#56` 与 `#61` 已完成的 PR、真实 Codex 浏览器端到端验收及人工确认记录补录。

## 目标与交付范围

1. **统一对话页与 Unified Composer 联调闭环（#56 / PR #60）**：
   - 替换 M1.1 调试壳，落地居中 `max-w-[760px]` 统一对话流、折叠运行状态行、Base UI 站内待核对确认弹层与 `14px` 圆角 Unified Composer（含项目/Worktree 选择与运行中停止按钮）。
   - 合并提交：`0eba55dcdbfcbe6c84be11b6330642da6b160ceb`（[PR #60](https://github.com/cacayue/workloom/pull/60)）及收口提交 `82ae37a350774a89d101275682f802e725b049bf`。
2. **对话列表首屏展示最新 Provider（#61）**：
   - 在 `ThreadSummary` 增加 `latestProvider`，消除未点击对话前显示“Provider 未知”的异常，并支持未点开前按最新 Provider 搜索。
   - 提交：`4f0c6566938f95b9ea8589824f28ce8f7d82cf93`。

## 验收与证据

- **源码检查与既有测试**：`pnpm run check`（`check:conventions`、`oxlint`、`check:knip`、`typecheck`、`build`、`guidance validate`）与 `pnpm test`（9 个文件、65 个用例）均通过；PR #60 CI `check` 绿灯合入 `dev`。
- **真实 Codex 0.172.0 浏览器端到端闭环（#56）**：
  1. 项目与隔离 Worktree（`feat/thread-acceptance`）绑定发送、运行中刷新恢复同一 Run（Codex `app-server` 启动 = 1、`turn/start` = 1）；
  2. `git worktree move` 令槽位失效后拦截发送并保留草稿与历史消息（新增启动 = 0）；
  3. 运行中点击停止触发 `turn/interrupt` 并将 Run 推进为 `cancelled`，随后可正常发起新回合；
  4. 断连触发 `needsReconciliation` 经 Base UI 确认弹层人工解除且不重发原回合。
- **人工验收与结单记录**：[Issue #56](https://github.com/cacayue/workloom/issues/56)（2026-11-29 人工验收确认关闭）、[Issue #61](https://github.com/cacayue/workloom/issues/61)（2026-11-29 人工截图确认关闭）。
