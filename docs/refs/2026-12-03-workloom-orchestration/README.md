---
title: Workloom 多代理任务编排讨论专题（2026-12-03）
status: graduated
non_normative: true
source: Gemini Chat & Canvas (2026-12-03)
domains: [orchestration, runtime, workspace, verification]
open_questions: []
adopted_by:
  - docs/architecture/09-orchestrator.md
  - docs/decisions/0020-workbench-step-orchestrator-and-interaction-boundaries.md
---

# Workloom 多代理任务编排讨论专题

> **已毕业声明（`graduated`）**：本专题核心讨论已对齐本仓现行架构并沉淀至正式正文 [09 研发工作台可选步骤编排器](../../architecture/09-orchestrator.md) 与 [ADR 0020](../../decisions/0020-workbench-step-orchestrator-and-interaction-boundaries.md)（正式定稿已取消“每步反向回写 `plan.md`”，收敛为 SQLite 单一编排真源 + Git 工作区唯一代码真源，并按 ADR 0012 / 0015 裁掉 `ariaSnapshot` 断言门禁）。本目录此后仅作历史溯源，冲突时以正式正文为准。  
> **原文件名勘误**：原始导出因沿用旧聊天窗口标题被命名为 `Gemini-AI黑话解析-2026-12-03.md` 与 `Gemini-Canvas_AI黑话解析-2026-12-03.md`，实际全文均为 Workloom 多代理任务编排架构讨论，不包含 AI 黑话词典。

---

## 一、专题导航（按架构关注点 MECE 划分）

| 分篇文档 | 核心关注点 | 覆盖内容 |
| --- | --- | --- |
| [01-principles-and-paradigms.md](01-principles-and-paradigms.md) | 系统概念模型与运行范式 | 4 条核心铁律、从“DAG Wave + `targetPaths` 并行”向“同功能纯串行自动接棒”的演进、两层模型路由与渐进式上下文披露 |
| [02-contracts-and-state-machine.md](02-contracts-and-state-machine.md) | 共享领域契约与状态模型 | `SubtaskState` 演进（砍掉 `preparing_question` 后收敛）、`TaskSpec`、`FocusedQuestionCard`、`ChildWakeupReceipt` |
| [03-control-plane-orchestration.md](03-control-plane-orchestration.md) | 核心编排控制平面 | 波次/串行队列调度、父代理优先的提问仲裁、`verifying` 2 次回炉与熔断、级联取消、三类权限硬红线、三道执行期看门狗、人工接管与 SSE+Snapshot 同步 |
| [04-workspace-and-persistence.md](04-workspace-and-persistence.md) | 工作区隔离与持久化载体 | 跨功能独立 Worktree vs. 同功能共享 Worktree、`isolation: "shared" | "worktree"` 骨架与避坑要点、单一 `plan.md` 真源回写 |
| [05-verification-strategy.md](05-verification-strategy.md) | 质量门禁与多层验证思路 | 四层验证金字塔、Effect `TestLayer` 核心用例矩阵与 `TC-02` 示例（附与本仓现行测试规范的对齐提示） |

### 原始只读归档（`raw/`）
> 仅供溯源核查，**禁止正式文档直接引用或默认拖入 Agent 上下文**：
- `raw/gemini-chat-2026-12-03.md`：完整 32 轮问答与 11 题 Grill-with-me 拍板原稿（120KB）。
- `raw/gemini-canvas-2026-12-03.md`：同场对话导出的早期/中期 Canvas 架构图与 Effect 伪代码副本（27KB，原稿含 10 组奇偶重复块）。

---

## 二、11 项 Grill-with-me 讨论收敛总览

| 序号 | 决策维度 | 讨论收敛结论 | 详述位置 |
| --- | --- | --- | --- |
| 1 | **状态真源** | 单一 `plan.md` 真源，编排器在每步结束后提取真实 `git diff --stat` 串行回写，避免多入口漂移 | [01](01-principles-and-paradigms.md) · [04](04-workspace-and-persistence.md) |
| 2 | **校验与回炉** | `verifying` 确定性门禁最多自动回炉 **2 次**；第 3 次失败保留现场切入 `awaiting_user` 推聚焦卡片 | [02](02-contracts-and-state-machine.md) · [03](03-control-plane-orchestration.md) |
| 3 | **谱系取消** | 父线程取消/重规划时，级联取消所有非终态子任务并撤回待决聚焦卡片，**保留已 `completed` 产物** | [02](02-contracts-and-state-machine.md) · [03](03-control-plane-orchestration.md) |
| 4 | **交互与唤醒** | 聚焦卡片 `1/N` 按阻塞度优先排序，逐题提交（带 `version` 乐观锁）立即唤醒子代理；无异常时父代理静默，全员终态或关键失败再汇合唤醒 | [02](02-contracts-and-state-machine.md) · [03](03-control-plane-orchestration.md) |
| 5 | **权限红线** | 工作区内默认放行、子代理继承（只缩不扩）；仅拦截工作区外写盘、破坏性 Git/DB 命令、高危外部副作用三类硬红线，转聚焦卡审批 | [03](03-control-plane-orchestration.md) |
| 6 | **自动化测试** | 讨论构想三层闭环：`@effect/vitest` + `TestLayer` → 临时 SQLite 重启恢复与锁测试 → Storybook + `ariaSnapshot`（落地前须对齐本仓 ADR 0012） | [05](05-verification-strategy.md) |
| 7 | **工作区隔离** | 跨功能用独立 Worktree；**同功能内纯串行队列**（`maxConcurrency = 1`），废弃 `targetPaths` 硬白名单，预留 `isolation?: "shared" | "worktree"` | [01](01-principles-and-paradigms.md) · [04](04-workspace-and-persistence.md) |
| 8 | **执行期看门狗** | 三道硬熔断：60s 空闲超时（重连 1 次）、非只读工具死循环 `>= 4` 次中断、单步上限 25 Turns；触发后保留现场推聚焦卡 | [03](03-control-plane-orchestration.md) |
| 9 | **人工接管** | 磁盘工作区即真源：支持热编辑未执行的 `queued` 步骤；挂起手改代码后恢复时注入人工 `git diff` 防覆盖，并支持“跳过推理，直接重跑 `verifying`” | [03](03-control-plane-orchestration.md) |
| 10 | **前后端同步** | 控制面走“全量 `Snapshot` + 递增 `eventId` 的 SSE 增量流 + 带 `version` 乐观锁 HTTP POST”；高频日志按需只订阅当前展开步骤（100ms 节流 + 虚拟列表） | [03](03-control-plane-orchestration.md) |
| 11 | **路由与上下文** | 砍掉 15 秒只读检索子代理与 `preparing_question` 态；收敛为父代理（强推理）+ 子代理（主力编码）两层外置路由，单步采用渐进式上下文披露 | [01](01-principles-and-paradigms.md) · [02](02-contracts-and-state-machine.md) |
