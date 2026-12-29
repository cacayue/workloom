---
title: 核心编排控制平面（调度、仲裁、熔断、接管与同步）
status: distilled
non_normative: true
source: Gemini Chat & Canvas (2026-12-03)
domains: [orchestration, runtime, control-plane]
open_questions:
  - retry_pending 的错误分类、退避策略与最大重试次数需在立项设计中补充
  - 工具调用死循环检测（Loop Detector）对只读命令白名单的精确判定清单
adopted_by: []
---

# 03. 核心编排控制平面

> 覆盖原 Canvas 内容块 `7/8`、`9/10`、`11/12` 及完整对话第 2、3、4、5、8、9、10 题拍板结论。

## 一、调度机制：从静态波次算法到单 Worktree 串行队列

### 1.1 早期 DAG 波次与路径冲突算法（Canvas 内容块 7/8，保留作多 Worktree 扩展参考）
- `hasPathOverlap(a, b)`：检测两组路径是否存在相等或前缀包含（`pa === pb || pa.startsWith(pb) || pb.startsWith(pa)`）。
- `buildExecutionWaves(tasks)`：按 `dependsOn` 拓扑分层，发现剩余任务无一满足前置依赖时通过 `Effect.fail` 报错“检测到循环依赖或缺失前置任务”；同波次内贪心抽取路径互不重叠的任务，冲突者顺延至下一波。

### 1.2 定稿同功能调度器（第 7 题）
- 控制面按功能 Worktree 绑定单并发串行队列（`maxConcurrency = 1`），对外提供 `execute_serial_plan(steps[])`。
- 每步通过 `verifying` 后自动 `git diff --stat` 回写单一 `plan` 真源并拉起下一步（Auto-Advance），无需父模型中转。

---

## 二、提问仲裁与 `1/N` 聚焦卡片闭环

- **父代理优先裁决（`handleSubtaskQuestion` 演进）**：
  1. 子任务抛出歧义或决策问题时，优先调用 `tryParentAutoResolve(taskId, rawQuestion)` 对照 `plan` 与全局约束自解；命中则直接 `injectAnswerAndResume`，不打扰用户。
  2. 无法自解时，**不再派生 15 秒只读检索子代理**（第 11 题已砍除 `preparing_question` 与 15s 超时降级分支），父代理直接基于已有上下文构造 `FocusedQuestionCard`（带 `version` 乐观锁），切入 `awaiting_user` 并推送到主对话框底部。
- **多卡片排序与唤醒规则（第 4 题）**：
  - 聚焦卡片 `1/N` 按**阻塞关键路径程度优先、同级按到达先后**排序，支持切题与跳过。
  - 用户逐题提交（校验 `version` 乐观锁防重放）后**立即唤醒对应子代理**恢复 `running`；父代理则保持静默，直到整波/整队全员终态或出现关键失败/拒绝再一次性汇合唤醒。

---

## 三、确定性收口门禁、回炉与父线程唤醒

- **`finalizeSubtask` 严格顺序（Canvas 内容块 11/12）**：
  1. 切状态为 `verifying`；
  2. 执行 `runVerificationCommands(verificationCommands)` 获取 `{ ok, outputSummary }`；
  3. 失败则带具体报错自动回炉，**最多自动回炉 2 次**；第 3 次仍失败时（第 2 题定稿），**保留代码与报错现场**，切入 `awaiting_user` 推聚焦卡片（选项：`retry_once` / `adjust_plan` / `mark_failed`）；
  4. 到达终态后先调用 `persistArtifact` 落盘完整产物获取 `artifactRef`，**严格先写终态 `setTaskState(taskId, terminalState)`，再发精简回执 `wakeParentThread`（`summary` 截断 `<= 200` 字）**。

---

## 四、级联取消、权限红线与执行期看门狗

### 4.1 谱系级联取消（第 3 题）
- 父线程取消或重规划时，向所有非终态子任务发送取消信号并置 `cancelled`，同步撤回其待决聚焦卡片；**保留已 `completed` 的子任务及落盘产物**，供重规划复用。

### 4.2 三类权限硬红线（第 5 题）
- 工作区内文件读写、常规构建与单测默认放行，子代理继承父权限（**只缩不扩**）。
- 仅对三类高危操作在工具/执行器层做前置硬拦截：**工作区外路径写入/删除**、**破坏性 Git/数据库/删档命令**、**高危外部副作用**。命中后挂起并推聚焦卡审批（`仅本次允许 / 拒绝并说明原因`），拒绝后立即唤醒子代理按新约束改道。

### 4.3 三道执行期看门狗（第 8 题）
防止子代理在 `running` 阶段假死或原地打转堵死串行队列：
1. **空闲超时（Idle Timeout）**：连续 `60s` 无新流式输出且无正在执行的命令，自动重连 1 次，仍无响应则熔断。
2. **工具死循环检测（Loop Detector）**：对非只读工具调用做 `toolName + argsHash` 签名哈希，相同循环模式连续重复 `>= 4` 次直接中断当前推理。
3. **单步最大轮次（Max Turns）**：单步硬上限 `25 Turns`，到限强制收口。
- **熔断动作**：保留现场切入 `awaiting_user` 推聚焦卡片（标明熔断原因），提供 `补充提示继续 / 标记失败交父代理 / 手动接管`。

---

## 五、中途人工接管与前后端事件同步

### 5.1 人工接管与队列热编辑（第 9 题，吸收 Codeg“磁盘工作区即真源”）
- **热编辑排队项**：允许在右侧抽屉直接编辑/增删尚未启动的 `queued` 步骤，并同步回写单一 `plan` 真源；正在运行的步骤须经“暂停 → 补充提示继续”。
- **防覆盖续跑**：任务暂停或挂起时记录基准快照，用户在 IDE 手改代码后恢复时，编排器以当前磁盘 `git diff` 为真源（自动作为高优先级消息注入子代理上下文严禁回滚），并支持一键**“跳过推理，直接重跑 `verifying`”**，通过后自动接棒下一步。

### 5.2 前后端实时流与断线重连（第 10 题）
- **控制面状态通道（低频、强一致）**：页面加载/断线重连先拉全量 `Snapshot`（队列状态、聚焦卡片 `1/N` 及 `version`、各步状态），再挂接 **SSE** 按递增 `eventId` 追平增量事件；用户提交答案、取消、热编辑走带 `version` 乐观锁的标准 HTTP POST。
- **日志流按需订阅（高频、可丢弃）**：右侧抽屉仅订阅**当前展开步骤**的终端/Token 日志（`100ms` 节流批渲染 + 虚拟列表），折叠步骤不推高频流。
