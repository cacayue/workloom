# 09 研发工作台可选步骤编排器

目标架构；尚未实现。本文定义 Workloom 研发工作台显式启用的 **Host 步骤编排器（Orchestrator）**，核心取舍与内核边界见 [ADR 0020](../decisions/0020-workbench-step-orchestrator-and-interaction-boundaries.md)。

编排器是架在现有单车道运行内核（[ADR 0018](../decisions/0018-inbox-continuation-and-causal-timeline-kernel.md)）之上的**确定性 Host 控制面**，不是第二套运行内核：编排器只决定“哪一步有资格执行、何时门禁回炉、何时停下来问人”，输入幂等、单车道执行、续跑与因果序继续由现有内核承担。

---

## 定位与架构公理边界

严格遵守 [总览全局公理](README.md#全局架构公理architectural-invariants)：

- **INV-01（单协调中心）**：Host 独占编排状态机、队列调度、看门狗与权限裁决；前端仅为无状态视图与交互壳，刷新或重连只拉全量快照并按 `seq` 追平增量。
- **INV-02（按需显式启用）**：普通对话直接由 Provider 执行，不经过编排门禁；仅当用户在研发工作台显式发起多步交付时启用编排器。
- **INV-03（真相源分工，取消 `plan.md` 双写）**：编排期不维护每步反向回写的 `plan.md`。**`host-state.db` 是唯一调度、步骤状态、交接摘要与父子交互真相源**；**Git 工作区是唯一代码产物真相源**（按 `HEAD + diff + untracked` 计算三段式 SHA-256 指纹 `worktree_fingerprint`）。消除 SQLite 与磁盘计划文件之间的双写对账窗口。
- **INV-04（不把聚焦卡变成知识审批）**：聚焦卡仅承接业务分歧、熔断挂起与高危硬红线，常规知识维护继续遵循零审批边界。
- **INV-05（步骤完成 ≠ 业务验收）**：单步 `completed` 仅表示通过确定性 `verifying` 门禁并产出有效 `EvidenceRef`，不自动触发业务验收、关闭 Issue 或发布。

---

## 总体架构与底座集成

```mermaid
flowchart TB
    D["Desktop：步骤抽屉 / 1-N 聚焦卡 / 人工接管"]
    H["Host 接入：oRPC + Zod 命令与快照 / 单向 SSE 增量"]
    D -->|"提交动作（幂等键 + version / fingerprint）"| H
    H -->|"全量快照 + 递增 seq 增量 + 按需展开日志"| D

    subgraph C["可选研发工作台：Host 编排器控制面（目标架构）"]
        Q["同功能串行队列（maxConcurrency = 1）/ 自动接棒"]
        V["verifying 确定性门禁 / 回炉计数（上限 2 次）"]
        G["执行期看门狗 / 角色工具裁剪 / 执行前硬红线"]
        A["父代理提问仲裁 / 三域聚焦卡（ask / approve / gate）"]
        Q --> V
        V -->|"通过 → 提取 git diff --stat 落库接棒"| Q
        V -->|"第 3 次失败 → 保现场挂起"| A
        G -->|"熔断或硬红线拦截"| A
        A -->|"按有效裁决恢复"| Q
    end

    H <--> C
    K["现有单车道运行内核：thread_inputs / runs / thread_events / Outbox"]
    Q <--> K
    K <--> G
    K <--> DB["host-state.db：steps / events / outbox_effects / interactions"]
    K <--> W["功能 Worktree：代码事实与 worktree_fingerprint"]
    K --> R["两层外置路由：父代理强推理 / 子代理主力编码"]
    R --> E["获准的 Agent Provider 执行器"]
```

---

## 单步状态机与自动接棒

```mermaid
stateDiagram-v2
    [*] --> queued
    queued --> running : 单车道接棒
    running --> verifying : 编码完成，提交当前工作区校验
    verifying --> completed : 门禁通过，落库回执与 git diff 摘要
    verifying --> running : 第 1 / 2 次失败，携报错自动回炉
    verifying --> awaiting_user : 第 3 次失败，保留现场推聚焦卡
    running --> awaiting_user : 看门狗熔断或执行前命中权限硬红线
    running --> awaiting_user : 父代理无法依据现有上下文自解
    awaiting_user --> running : 有效答复 / 批准 / 补提示（带人工 diff）
    awaiting_user --> verifying : 人工手改后选择跳过推理直接校验
    queued --> cancelled : 父取消或重规划
    running --> cancelled : 父取消或重规划
    verifying --> cancelled : 父取消或重规划
    awaiting_user --> cancelled : 父取消或重规划，撤回待决卡片
    completed --> [*]
    cancelled --> [*]
```

- **终态不可逆**：`completed`、`failed`、`cancelled` 均为不可逆终态，**严禁自动复活**；重做须显式派生 `attempt + 1` 或新步骤。
- **自动接棒（Auto-Advance）**：单步 `completed` 后，编排器自动提取真实 `git diff --stat` 与截断 `<= 200` 字回执写入 `host-state.db`，随即把最新工作区事实与上步回执注入下一步并自动启动；队列顺利推进时**父代理全程休眠**，仅在全员终态或关键失败/需仲裁时汇合唤醒。

---

## 核心机制设计

### 1. 隔离粒度与串行队列

- **跨功能 / 顶层主线程**：使用独立 Git Worktree 物理隔离并发。
- **同功能 Worktree 内部**：由控制面写死单 Worktree 互斥锁（`maxConcurrency = 1`），纯串行推进，**不采用静态 `targetPaths` 白名单与共享目录并发文件锁**；子代理可自由修改工作区内任意必要文件，单步结束时的 `git diff` 100% 归属明确。
- **按需临时隔离扩展位**：步骤契约预留 `isolation?: "shared" | "worktree"`（默认 `"shared"`）。高污染步骤显式启用 `"worktree"` 时，强制从当前 `HEAD` 切出临时分支，退出裁决经串行锁与 `.git` 为文件硬断言保护：无改动自动清理，有改动保留分支路径交由父代理或用户裁决。

### 2. Step 与 Run 绑定及取消竞态裁决

- **复用单车道内核**：每个 Step（含递增 `attempt`）通过 `thread_inputs` 绑定到底层单车道 `Run` / 子线程，记录 `(bound_thread_id, bound_run_id, attempt, cancelled_at, cancelled_run_id)`，派发与唤醒统一携带幂等键 `(step_id, attempt)`。
- **父取消绝对优先**：父线程取消或重规划时，严格按 **`parentThreadLock → childThreadLock`** 固定锁序原子写入取消锚点与终态 `cancelled`，撤回全部待决聚焦卡，**保留已 `completed` 步骤及其工作区/落盘产物**。
- **迟到回执降级护栏**：取消后迟到的子任务成功回执到达时，对照 `cancelled_run_id` 与 `thread_events.seq` 因果序，强制降级结算为 `interrupted / disposed`，仅留审计，绝不复活步骤或唤醒父线程；同时由 `thread_inputs` 出队二次校验作废残留的 `subagent_wake`。

### 3. 确定性门禁、执行期看门狗与工具裁剪

- **`verifying` 门禁与回炉**：运行步骤约定的确定性检查命令；失败时携报错自动回炉，**最多自动回炉 2 次**；第 3 次失败保留代码与报错现场切入 `awaiting_user`（此计数与 [ADR 0017](../decisions/0017-optional-restart-continuation.md) 的 Host 重启崩溃熔断相互独立）。
- **三道执行期看门狗**：
  1. **空闲超时**：连续 `60s` 无流式输出且无运行中命令，自动重连 1 次，仍无进展则熔断；
  2. **工具死循环检测**：对非只读工具调用计算 `toolName + argsHash`，相同循环模式连续重复 `>= 4` 次即中断；
  3. **单步轮次硬上限**：单步最多 `25 Turns` 到限强制收口。
  触发后一律保留现场切入 `awaiting_user` 推聚焦卡。
- **角色工具裁剪与权限边界**：
  - 子代理按角色在工具执行器层做白名单裁剪，**默认剥离递归派生子代理的工具**，防止无限嵌套。
  - 子代理权限继承父权限且**只缩不扩**（受 [ADR 0010](../decisions/0010-provider-policy-live-stream-and-host-instructions.md) `PolicyResolver` 与只读槽位上限硬拦截）；仅对**工作区外写盘、破坏性 Git/DB 命令、高危外部副作用**三类硬红线在执行前拦截转审批卡。

### 4. 父代理仲裁、三域正交聚焦卡与人工接管

- **父代理优先自解**：子代理抛出业务疑问时，先由父代理基于当前上下文与已有步骤回执尝试自解，命中则直接恢复子代理；无法自解时**直接发聚焦卡**（不额外派生只读检索子代理）。
- **三域正交授权（严禁单一“继续”统包放行）**：
  1. **`ask`（业务问答）**：仅提交文本/选项答案，**零动作放行效力**，不改变 `RuntimeMode`；
  2. **`approve`（高危动作审批）**：严格绑定 `(request_id, provider_session_id, run_id, attempt)`，**禁止 Agent 代答**，服务端单次原子消费；进程重启或断线即标为 `not_resumable / cancelled`，**绝不自动重试高危动作**；
  3. **`gate`（人工手改后继续 / 直接校验）**：强制携带工作区版本指纹 `(expected_worktree_fingerprint, step_seq, expected_thread_seq)`，服务端锁内重算指纹失配即返回 `409 Conflict` 刷新重签；选择“跳过推理直接 `verifying`”只跑已授权检查，不顺带重试先前被拦截的高危操作。
- **队列热编辑与防覆盖续跑**：支持在抽屉中热编辑/增删尚未启动的 `queued` 步骤；挂起期间用户在 IDE 手改代码后，编排器以磁盘 `git diff` 为真源（恢复推理时高优先级注入人工 diff 严禁回滚，或直接跳至 `verifying`）。

### 5. 协议、同步、模型路由与验证对齐

- **协议与同步**：跨进程快照、聚焦卡与命令统一定义在 `packages/contracts` 的 **oRPC + Zod**（[ADR 0009](../decisions/0009-orpc-zod-protocol-contracts-and-boundaries.md)），`Effect` 仅用于 Host 内部组合根与状态机（[ADR 0008](../decisions/0008-host-dual-sqlite-and-layer-boundaries.md)）。控制态走 `Snapshot + 单向 SSE (seq) + 带 version 乐观锁命令`；高频日志仅按需订阅当前展开步骤（100ms 批渲染 + 虚拟列表，不逐 token 写库）。
- **两层外置路由与渐进披露**：父代理（强推理模型）与实现子代理（主力编码模型）采用外置路由配置，先经权限/槽位/预算过滤再选模型；单步启动仅注入目标、前序 SQLite 回执摘要与 Skill/知识索引，正文经 Host 本地 MCP（[ADR 0019](../decisions/0019-knowledge-flags-hash-verifications-and-host-mcp.md)）按需读取。
- **验证边界**：Desktop 抽屉与聚焦卡严格遵循 [ADR 0012](../decisions/0012-desktop-verification-without-test-suite.md) 与 [ADR 0015](../decisions/0015-ui-engineering-contract-and-isomorphic-storybook.md) 的 **4A 流程**（静态检查 → 同构 Story → `ui:inspect` 无断言离屏观测 → 实页验收）；后端编排控制面与 SQLite 恢复逻辑保留精简确定性核心测试能力（具体编写按任务授权）。

---

## 实施验收场景（目标）

1. 普通对话不触发编排队列或 `verifying` 门禁；显式启用研发工作台多步任务后进入单 Worktree 串行队列。
2. 同功能内连续 3 步自动接棒，前一步 `git diff --stat` 与回执摘要准确落入 `host-state.db` 并供下一步消费，期间父代理保持静默。
3. 某步 `verifying` 连续失败 2 次自动回炉、第 3 次挂起保留现场推聚焦卡；用户在 IDE 手改代码后点击“直接校验”，若提交瞬间再次改盘则返回 `409` 重签，指纹一致则直接跑检查并通过接棒。
4. 父线程取消后，非终态步骤级联置 `cancelled`、待决卡片撤回、已 `completed` 产物保留；迟到的子任务成功回执强制降级为 `disposed`，不复活步骤、不唤醒父线程。
5. 高危动作命中硬红线前被拦截并弹出 `approve` 卡片，Agent 侧工具无法代答；Host 重启后该未决审批标为 `not_resumable`，绝不自动重试。

> 参考讨论溯源（非规范性背景）：[Workloom 多代理任务编排讨论专题](../refs/2026-12-03-workloom-orchestration/README.md)。
