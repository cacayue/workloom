---
title: 共享领域契约与子任务状态机模型
status: distilled
non_normative: true
source: Gemini Chat & Canvas (2026-12-03)
domains: [orchestration, contracts]
open_questions:
  - 需将早期 Canvas 的 TaskSpec（含 targetPaths/context_gatherer）更新为定稿后的 SerialStepSpec（含 acceptanceCriteria/isolation）
  - 需补齐 queued 状态（串行队列等待态）与最终 SubtaskState 枚举的精确定义
adopted_by: []
---

# 02. 共享领域契约与状态模型

> 覆盖原 Canvas 内容块 `3/4`、`5/6` 及完整对话中第 2、3、7、11 题对状态机与契约的修正结论。

## 一、子任务生命周期状态机（含演进对照）

### 1.1 早期 Canvas 定义（9 态）与后续收敛修正
早期 Canvas（`SubtaskState`）定义了 9 个状态：
`"created" | "running" | "preparing_question" | "awaiting_user" | "verifying" | "retry_pending" | "completed" | "failed" | "cancelled"`。

经 11 题 Grill-with-me 讨论后，状态模型发生 3 处关键收敛：
1. **移除 `preparing_question`**（第 11 题）：砍掉 15 秒只读检索子代理，父代理自解失败后直接构造聚焦卡片进入 `awaiting_user`。
2. **引入/明确 `queued` 排队态**（第 7 题）：同功能单 Worktree 互斥锁（`maxConcurrency = 1`）下，未启动的后续步骤处于 `queued`（并支持抽屉热编辑）。
3. **闭合 `verifying` 超限与 `cancelled` 迁移边**（第 2、3 题）：
   - `verifying` 连续失败 2 次自动回炉后，第 3 次失败**不再直接进 `failed`**，而是保留现场切入 `awaiting_user` 推聚焦卡片（选项：`retry_once` / `adjust_plan` / `mark_failed`）。
   - 父线程取消/重规划时，所有非终态（`created`/`queued`/`running`/`awaiting_user`/`verifying`/`retry_pending`）统一迁入 `cancelled` 并撤回待决聚焦卡片；已 `completed` 产物保留。

### 1.2 收敛后的状态流转主干

```text
created / queued ──► running
                       ├── (遇歧义 / 权限硬红线 / 看门狗熔断)
                       │       └──► 父代理优先自解 ──► 命中则回 running
                       │                           └── 未命中 ──► awaiting_user（聚焦卡 1/N）
                       │                                             ├── 用户确认/补提示 ──► running
                       │                                             ├── 手改代码跳过推理 ──► verifying
                       │                                             └── 标记失败 ─────────► failed
                       ├── (瞬时故障, 未超限) ──► retry_pending ──► running
                       ├── (编码完成) ─────────► verifying
                       │                           ├── 通过 ──────────────► completed（落盘 + 回写 plan）
                       │                           ├── 失败 (<= 2 次回炉) ─► running（带报错修正）
                       │                           └── 失败 (第 3 次熔断) ─► awaiting_user（保留现场）
                       └── (父线程取消 / 重规划) ──► cancelled（撤回待决卡片，保已完成产物）
```

---

## 二、核心共享契约草案（Effect `Schema`）

> 以下为讨论期 TypeScript / Effect Schema 草案，落地时需结合 `execute_serial_plan` 与 `isolation` 字段做最终定型。

### 2.1 任务规约（`TaskSpec`）
早期草案包含字段：
- `taskId: string`、`title: string`
- `role: "implementer" | "validator" | "context_gatherer"`（注：第 11 题已砍掉 `context_gatherer`）
- `dependsOn: ReadonlyArray<string>`、`targetPaths: ReadonlyArray<string>`（注：第 7 题已废弃 `targetPaths` 硬白名单，串行队列改以有序 `steps` + `acceptanceCriteria` 表达，并预留 `isolation?: "shared" | "worktree"`）
- `goal: string`、`inScope: ReadonlyArray<string>`、`outOfScope: ReadonlyArray<string>`、`contextRefs: ReadonlyArray<string>`、`verificationCommands: ReadonlyArray<string>`

### 2.2 聚焦交互卡片（`FocusedQuestionCard`）
用于主对话框底部 `1/N` 待决问题队列与审批卡片：
- `requestId: string`
- `version: number`（乐观锁版本号，防止并发重复提交与状态错位）
- `taskId: string`
- `attribution: { childAlias: string; role: string; jumpThreadId: string }`（支持一键跳转右侧抽屉对应子任务）
- `question: string`、`evidenceSummary?: string`
- `selectionMode: "single" | "multiple"`
- `options: ReadonlyArray<{ id: string; label: string; recommended?: boolean }>`
- `allowCustomInput: boolean`

### 2.3 子任务唤醒父线程回执（`ChildWakeupReceipt`）
以精简结构化回执代替全量历史透传：
- `taskId: string`
- `terminalState: "completed" | "failed"`
- `summary: string`（严格截断 `<= 200` 字）
- `changedFiles: ReadonlyArray<string>`
- `verificationPassed: boolean`
- `artifactRef: string`（指向完整落盘产物，按需回查）
