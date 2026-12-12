# 09 多 Agent 协作编排底座

**状态分界**：
- **已可依赖（L0 底座）**：[ADR 0018](../decisions/0018-inbox-continuation-and-causal-timeline-kernel.md) 单车道运行内核（`thread_inputs`、`runs`、`thread_events.seq`、SSE）与 `ProviderAdapter`（注：当前服务启动装配见 `apps/server/src/main.ts`，仅注册 Codex 驱动，跨驱动能力随对应驱动装配逐步兑现）。
- **拟实现（L1/L2 目标架构，尚未实现）**：本文定义的跨驱动上下文交接、Unix 风格多 Agent 协作微内核、4 组正交本地 MCP 原语、游标唤醒、确定性生命周期信号（`SIGCHLD`）、运行隔离与右侧协作抽屉，在 M1.6 多驱动底座稳定后按 [分阶段落地路线](#分阶段落地路线) 逐期兑现（里程碑规划见 [Later-Orchestrator](../milestones/Later-Orchestrator.md)）。决策理由与备选取舍见 [ADR 0020](../decisions/0020-workbench-step-orchestrator-and-interaction-boundaries.md)。

**核心设计哲学（Unix：机制与策略分离 / Mechanism, not Policy）**：Workloom 提供**由人掌舵、面向全工作台的极薄多 Agent 协作微内核**，而**不是第二套运行内核，也不是静态流程图/状态机引擎**。Host 内核只负责模型无法自我保证的 **4 组正交物理机制**（进程与资源、信箱与写锁、权限与运行隔离、确定性生命周期信号与人类介入通道）；至于要不要拆分、派几个模型、不同环节选哪个模型、聊几轮、交接怎么写，全部放回**用户态（模型 + Skill + 可选预设）**自由发挥。当下一步取决于尚未确认的产品选择时，优先呈现足以判断的最小产物（如同构 Story、截图或交互入口）请人拍板；标准明确时，以**单循环 + 按需 Skill 为默认基线**，按需通过正交工具拼装任意已接入模型协作。

---

## 定位与架构公理边界

严格遵守 [总览全局公理](README.md#全局架构公理architectural-invariants)：

- **INV-01（单协调中心）**：Host 独占协作进程谱系、checkout 写租约、并发槽位预留、运行隔离资源分配、单账本消息游标、确定性状态信号与取消生效点；前端仅为无状态观测与交互壳，刷新或重连拉全量快照并按父/子各线程各自的 `throughSeq` 追平增量。
- **INV-02（按需显式启用，单循环优先）**：普通单人对话默认不挂载协作 MCP 原语、不建协作会话；须由用户显式开启协作能力或进入已启用协作的工作台后，Host 才向会话暴露协作工具。
- **INV-03（单一真相源，无 `plan.md` 回写、无平行文件总线）**：**`host-state.db` 是唯一协作会话、成员谱系、消息日志、游标与聚焦卡真相源**；**Git 工作区是唯一代码产物真相源**（按 `HEAD + diff + untracked` 计算三段式 SHA-256 指纹 `worktree_fingerprint`）。不维护 `plan.md` 自动回写，也不另建 `.ndjson` 文件总线。
- **INV-04（不把聚焦卡变成知识审批）**：聚焦卡仅承接真实业务分歧、人工手改后交接及受限模式下的原生审批；常规知识维护遵循零审批边界，知识文件物理删除仍遵守 [07-knowledge-memory.md](07-knowledge-memory.md) 的显式确认规则。
- **INV-05（协作通过 ≠ 业务验收）**：成员复核通过、成员全空闲或运行态 QA 产出 `EvidenceRef` 均不自动代表任务完成、业务验收、关闭 Issue 或发布。

---

## 总体架构与三层分层

```mermaid
flowchart TB
    subgraph L2["L2 · 用户态：工作台、Skill 与可选预设（拟实现 · 零流程引擎 · 按 ADR 0004 启动期注册）"]
        W0["普通对话（核心自带）<br/>单循环优先；显式启用协作后按正交参数自由派生任意已注册模型"]
        W1["研发工作台<br/>Diff / 终端壳 + 运行隔离浏览器工具 + 可选预设别名（@coder / @reviewer / @qa）"]
        W2["UI/UX 工作台<br/>设计画布回嵌（ADR 0022）/ @Node 选区 + 离屏截屏工具 + 可选设计评审预设"]
        W3["项目管理工作台<br/>目标清单 / 待我处理 + 台账工具 + 可选假设澄清 / 拆票预设"]
    end

    subgraph L1["L1 · 内核态：Host 4 组正交机制微内核（拟实现 · 工作台无关 · Mechanism, not Policy）"]
        P1["1. 进程与资源原语（fork / kill / ps + ulimit）<br/>agent_spawn · agent_kill · agent_ps · 活跃并发槽位 · 可配 max_depth（默认 1）· 条件更新级联强杀"]
        P2["2. 信箱与写锁原语（pipe / mailbox + flock）<br/>msg_send · msg_read（极简信封 + 文件引用 · 防自触发 · 分页 ack · idle 复查）· 共享单写租约"]
        P3["3. 权限与运行隔离原语（chmod + 运行隔离）<br/>两步强制权限校验（诚实报错不静默糊弄）· 独立 Worktree · 临时端口/独立数据源/无痕浏览器"]
        P4["4. 生命周期信号与人类通道（SIGCHLD + TTY / Steer）<br/>确定性状态即时上报（completed/failed/interrupted/cancelled/blocked）· 纯观测告警（不暗改路由）<br/>按需拉取 Meter（人与模型共读）· 可选预算阈值信号 · 诚实 Live Steer · ask / gate 聚焦卡"]
    end

    subgraph L0["L0 · 已可依赖底座（已落地 · ADR 0018 + ProviderCore）"]
        K["RuntimeHost · thread_inputs · runs · thread_events.seq · SSE · ProviderAdapter（当前装配 Codex，随驱动扩展）"]
    end

    L2 -->|"统一 Facade（桌面 oRPC / 本地 MCP / 工作台内部 Port）"| L1
    L1 -->|"绑定 childThreadId，单向复用 Runtime Port"| L0
    L1 <--> DB["host-state.db：协作会话 / 成员 / 消息 / 游标 / 交互卡 / Outbox"]
    L1 <--> W["功能 Worktree（代码与文本真相）+ 隔离临时端口/数据源/无痕浏览器"]
```

---

## 协作生命周期与消息游标流转

Host 不写死串行步进状态机、固定回炉次数、内核默认总额度或“按轮数强行劫持路由”，但严格保证**消息可靠送达、进程状态即时回报（`SIGCHLD`）、投递暂缓可见以及交付责任清晰**：

```mermaid
sequenceDiagram
    participant U as 用户（玻璃盒工作台）
    participant P as 根主线程（默认交付责任人）
    participant H as Host 协作微内核（host-state.db）
    participant M as 派生子成员（任意已接入模型）

    U->>P: 发起任务（产品选择未定先出最小产物；标准明确则单循环或按需启用协作）
    P->>H: agent_spawn(model, access, sandbox, prompt | preset)
    H->>H: 校验驱动/MCP/可强制权限边界（不满足直返明确错误码）+ 原子预留并发槽位与深度
    H->>M: 绑定 childThreadId，按父∩预设∩委派落盘有效权限与只读收窄
    P->>H: msg_send(to=@M, body, wake=true, refs=[diff/文档路径], task_id)
    H->>H: 同事务落库；过滤自触发、wake=false 与已终止收件人；合并唤醒；检查收件人未决 gate / 原生审批暂缓
    H->>M: 向 M 的 thread_inputs 投递单条短唤醒指针（subagent_wake）
    M->>H: 醒来调 msg_read(ack_cursor) 获取有界批次与 hasMore，下次确认再推游标
    M->>M: 直读工作区文件与文本原件独立执行（需要时调 agent_ps 拉取 Meter，读数不注入提示前缀）
    alt 正常回报结果
        M->>H: msg_send(to=根主线程, body, wake=true, reply_to=task_id, refs=[证据路径])
        Note over M: 回合正常结束隐式确认已返回批次并入 idle（释放活跃槽位，Host 原子复查 ack_cursor 之后的待办）
    else 异常 / 中断 / 卡在提问或审批（SIGCHLD）
        H-->>U: UI 卡片/抽屉即时提示 failed / interrupted / blocked 与原因
        H-->>P: 向父线程送出确定性状态事件（问题被用户答完则自动撤回过时唤醒）
    end
    opt 需要产品拍板、纠偏或终止
        U->>H: 审签最小产物 / 抽屉发 Live Steer / 动态增删成员 / 条件更新级联 agent_kill
    end
```

### 责任、状态与唤醒三条硬语义
1. **主线程默认持有交付责任**：默认由发起任务的主线程持有交付责任。`msg_send` 可委派工作或直连队友协作，但**不转移最终交付责任**；成员异常、分歧未决、被撤出或全员空闲时，均由主线程基于同一候选汇总结论、明确未决分歧与缺失证据（成员全空闲 ≠ 完成）。
2. **消息可见 ≠ 要求执行（防自触发与礼貌互聊）**：
   - `wake = false`（知会、确认如“收到/谢谢”、频道广播）默认**仅入账供查阅，不触发新模型回合**；
   - **防自触发**：成员发给自己的消息永不唤醒自己；
   - **唤醒只看 `wake` 字段，Host 只做三项确定性过滤**：发给自己、`wake = false`、收件人已处于不可逆终态（`dismissed / cancelled`）的消息仅入账；其余定向给具体收件人的 `wake = true` 消息一律使目标进入可唤醒状态；
   - **`reply_to` 只作关联索引**（供查询、UI 串联与模型自行对账），不参与唤醒判定；Host 不跟踪“发起方是否仍在等待”这类请求状态，是否回应、如何处理迟到回传由收件模型自行判断；
   - Host 对同一成员的多个待派发唤醒做**合并去重**（多条未读待办只触发 1 次唤醒）。
3. **区分 `idle` 与不可逆终态**：成员完成当前 Turn 后进入 **`idle`**（释放活跃运行槽位，可被新待办再次唤醒开启新 Turn）；成员一旦被 `agent_kill` 或父取消即进入 **`dismissed / cancelled` 不可逆终态**，**严禁被迟到消息或迟到回执复活**。

### 交付责任接管

**目标架构。** 交接材料、派生成员或切换驱动都不改变交付责任。主线程暂时离线时，先查原运行记录，能恢复就回到原线程。若确实无法继续，原任务仍显示最后责任线程、未决动作与接管入口；无人接手不算完成，也不默认交给最后发言的成员。

1. 人明确指定接手线程和工作范围。接手者按[任务恢复与上下文选择](02-runtime-and-providers.md#任务恢复与上下文选择)核对候选、未决外部操作、待答请求和仍在运行的成员。原写者状态不明时可以只读核查，不能抢占写租约。
2. Host 以原责任关联和当前基线为条件登记交接，保留原线程、接手线程、范围、操作者和时间。同一范围并发接管只有一次生效；基线已变则返回当前归属，不能覆盖新决定。接管不继承原生审批、不自动重派子任务。
3. 新责任线程汇总后续成果。旧线程迟到的回执只归入原执行，经新责任线程核对后才可引用；不恢复旧写权，也不覆盖新进展。跨 Host 的 Git 交接仍由指定集成人核对，不声称有跨机锁。

验收时让两个线程同时接手同一范围，再送达原线程的迟到成功回执。应能看到唯一的当前责任线程、原回执及尚待核实的工作，且没有第二次写入。

---

## 核心机制设计

### 1. 进程与资源原语：去角色白名单、可配深度与诚实错误码

- **`Role / Crew` 降级为可选 Shell Alias（预设别名），彻底消除角色白名单**：
  - `agent_spawn` 底层只接收**正交参数**：`provider/model`、`access: "read" | "write"`、`workspace`（复用同 Worktree 或新建独立 Worktree）、`sandbox`（无 / 隔离端口与无痕浏览器）与 `prompt / skills`；
  - 各工作台注册的 `Role` 与 `Crew`（如 `@coder / @reviewer / @qa` + 自然语言约定 `conventions`）只是**省打字的快捷预设**，不是准入白名单。模型与用户可覆盖预设中的任意模型槽位，也可以不依赖预设按正交参数临时派生新成员；默认仍以“单循环 + 按需 Skill”执行。
- **最小正交协作工具（复用 [ADR 0019](../decisions/0019-knowledge-flags-hash-verifications-and-host-mcp.md) Host 本地 MCP Server）**：
  - **前置现状**：Host 本地 MCP Server 尚未实现。编排器一期先落地只承载协作工具的最小 Server，ADR 0019 的知识工具随 M2 接入同一 Server；
  - **驱动挂载**：Codex 原生支持 MCP；Pi coding-agent 内置独立 MCP 客户端（本地上游源码 `Reference/agent-runtimes/pi/packages/mcp`，收录说明见 [Pi 参考目录](../../Reference/catalog/agent-runtimes/pi/README.md)），Antigravity（`agy`）经 ACP 支持 MCP 挂载；各驱动的实际挂载路径在编排器一期开工时核实，挂载失败返回 `mcp_unavailable`。

| 原语 | 职责与权限边界 | 核心契约 |
| --- | --- | --- |
| `agent_spawn` | 受 **`max_depth`**（首版默认 `1`，即默认仅根可派生，未来可按配置放开而不改协议）与活跃并发槽位约束；用户抽屉 `+ 添加成员` 视为用户行使根会话控制权 | 先做驱动/MCP/权限可执行前置校验与并发槽位原子预留，再创建/绑定隐藏 `childThreadId`（不进左侧主侧栏，收进右侧协作抽屉）。失败时直返明确错误码，绝不静默伪造成功。 |
| `agent_kill` | 根主线程与用户可终止任意子成员（子成员仅可自撤，不可越权互杀） | 经 `host-state.db` 条件更新置不可逆终态，提交释放锁后再中止子进程、关闭运行隔离资源并归还槽位。 |
| `agent_ps` | 会话内任意活跃成员只读查询（模型按需拉取，Host 不主动推送） | 返回成员 ID、模型、读写权限、当前状态（`running / idle / blocked / failed / interrupted / cancelled`）、暂缓原因、归属工作区与 **Meter 读数**（已耗时；Adapter 实际回报的 token 与费用，未回报标“未知”；已配置预算阈值时附越线状态）。 |
| `msg_send` | 会话内任意活跃成员（含根线程）可直连互发 | 极简 Unix 信封：`{ to, body, wake, refs?, task_id?, reply_to? }`。普通短问答只发 `body`；移交任务或跨阶段交付时按用户态 Skill 习惯写清候选、待办与取舍依据。 |
| `msg_read` | 会话内任意活跃成员（**仅限读取本人收件箱**） | 返回有界批次干净 JSON（稳定消息 ID、本批末位 `end_cursor`、`hasMore`，模型无需写 SQL）；下次调用携带 `ack_cursor` 显式推进已读游标，或在回合正常结束时隐式确认本回合最后一次返回的批次；异常结束不隐式确认，防回包断线丢消息。 |

- **像 Unix `errno` 一样诚实返回前置错误码**：当 `agent_spawn`（或 `Live Steer`）遇到跨驱动能力缺口时，直接向调用方返回明确错误码，由模型或人自主决定换模型、改策略或退回单循环：
  - `driver_not_registered`（目标 Provider 尚未在服务端装配注册）；
  - `mcp_unavailable`（目标驱动/子线程无法接入 Host 本地 MCP 原语）；
  - `scope_not_enforceable`（目标 Provider 无法强制落实所请求的权限/目录范围）；
  - `artifact_unreadable`（目标模型无法读取移交的必需材料，如截图或二进制产物）；
  - `slot_or_depth_limit`（达到根会话活跃并发槽位或 `max_depth` 上限）。
- **物理资源上限（护机，内核不设默认总额度）**：废弃固定 60s 超时、25 Turns 硬看门狗与“每任务总调用次数额度”。Host 只在内核层维护 **活跃并发槽位原子预留**（创建失败、回归 `idle` 或终止即归还，另设总挂起成员软上限防资源泄漏）与 **可配置 `max_depth`**（首版默认 `1`）。
- **可选预算阈值（像 `ulimit` 一样由用户配置，默认不设）**：用户可在协作会话上配置耗时、token 或费用阈值；越线时 Host 仅向 UI 与根主线程发出确定性 `budget_exceeded` 信号，不强杀成员、不改路由，由根主线程或用户决定收敛、换模型还是继续。阈值只按 Adapter 实际回报的读数判定，未回报的维度不参与判定。

### 2. 信箱、文本/文件通用介质、防跨页沉睡与条件更新取消

- **跨模型通用介质（Everything is a file）**：
  - 跨成员、跨厂商交接一律以 **纯文本 `body` + 工作区文件路径 `refs`（Git `HEAD`/diff、文档路径、截图、决策记录）** 为通用介质；
  - Provider 原生 `sessionId / attempt` 指针可作为同厂商或人工排障的补充引用，**严禁作为跨厂商接力的唯一依据**（Codex 原生会话不可直接被其他驱动读取，遵循 [07-knowledge-memory.md](07-knowledge-memory.md)）。四格交接（候选、变化摘要、证据指针、结论）仅作为正式转移责任时的推荐 Skill 写法，不对普通短消息做协议级必填校验。
  - **轨迹按需引用，不默认注入**：审查场景默认只传 `body + refs`，让审查者不受实现历史影响；转移写责任、需要保留隐含决策时，`refs` 可指向 Host 导出的子线程 `thread_events` 区间文件，由接收方按需读取。
- **单账本只追加消息、以游标定义待办、防最后一页待办沉睡**：
  - 协作消息落 `host-state.db` 只追加消息表，满足唤醒语义时同事务向目标 `childThreadId` 的 `thread_inputs` 合并投递单条短唤醒指针（`subagent_wake`），由 `OutboxWorker` 按车道 FIFO 派发；
  - **待办 = 该成员 `ack_cursor` 之后、通过唤醒过滤的 `wake = true` 消息**，不另设逐条“办结”状态；游标由 `msg_read` 携带 `ack_cursor` 显式推进，或在回合**正常结束**时隐式确认本回合最后一次返回批次的 `end_cursor`；`failed / interrupted / cancelled` 不隐式确认，未确认批次在下次读取时重发；
  - 成员车道从运行态切回 `idle` 时，Host 原子复查 `ack_cursor` 之后是否仍有待办（例如前批全是 `wake = false`、待办落在下一页，或读完前崩溃），有则只补发 **1 次** 合并唤醒；**同一游标位置至多补发 1 次**：补唤醒后游标仍未推进即回 `idle` 的，不再循环补发，改在抽屉标出“N 条待办未读”观测提示，交由根主线程或用户处置。
- **以同库条件更新为唯一取消生效点（无跨线程 `seq` 比较、锁外回收进程）**：
  - 每个成员执行绑定 `(bound_thread_id, bound_run_id, status, cancelled_at)`。鉴于 `thread_events.seq` 仅在单线程内单调、不能跨线程比较，父取消或 `agent_kill` 的唯一裁决点是 **`host-state.db` 内的单库条件更新事务**：原子标记目标成员为 `cancelled / dismissed`、作废尚未派发的 `thread_inputs` 唤醒、撤回待决聚焦卡；
  - 子成员成功回执仅在**同一成员、同一 `bound_run_id` 且仍处于可完成状态**的条件更新匹配时才生效，否则强制降级为 `interrupted / disposed`；
  - **提交并释放 SQLite 事务锁之后**，Host 再执行整棵子进程树中止、端口/浏览器关闭与临时目录清理（防持锁等进程退出死锁），并保留已完成代码与已落盘证据；Host 重启时扫描未完成回收记录做幂等补回收；前端断线恢复按父/子各线程各自的 `throughSeq` 独立追平。

### 3. 权限两步强制边界与运行隔离

- **权限透传与两步强制执行边界（对齐 [ADR 0010](../decisions/0010-provider-policy-live-stream-and-host-instructions.md) 与 `policy-resolver.ts`）**：
  - **有效权限上界**：子成员有效权限不超过 **父会话权限 ∩ 预设/角色权限 ∩ 本次委派范围**；在已明确授权且可强制执行的范围内，同类操作直接透传放行，**不再重复弹出二次审批卡死协作流**，也不另建危险命令黑名单；
  - **两步诚实执行**：现有 `policy-resolver.ts` 仅校验 `supportedModes` 与 `hostCeiling`。因此 Host 必须分成两步：① 先计算本次委派允许的操作与资源范围；② 再映射为目标 Provider **确实能强制执行**的模式与工具集合。若目标 Provider 无法强制表达该边界，直接返回 `scope_not_enforceable` 拒绝该次写委派（不靠自然语言提示、`cwd` 字段或不弹窗假装隔离）；**若调用方选择改派只读分析，原写任务并未完成，写责任仍归原责任人**；
  - **当前可强制档位（写实）**：现行 `policy-resolver.ts` 只按 `RuntimeMode` 与 `hostCeiling` 判定，没有目录级控制。因此当前真正可强制执行的委派只有 **{只读, 整个 Worktree 可写}** 两档；按目录、文件或外部发布范围收窄的写委派一律返回 `scope_not_enforceable`，待 Provider 具备可强制的细粒度能力后再放开，协议不变；
  - **语义示例与例外**：① 父会话 `full-access` 下，只读审查成员仍强制收窄为 `read-only`；② 已授权修改目录 A，不推导修改目录 B 或对外发布的权限（当前以 `scope_not_enforceable` 拒绝目录级写委派兑现）；③ 知识文件物理删除继续遵守 [07-knowledge-memory.md](07-knowledge-memory.md) 的显式确认边界；④ 主对话处于 `approval-required` 等受限模式时沿用单笔原生 `approve`。
- **同目录共用单写租约（`flock`）+ 独立 Worktree**：
  - 跨功能/并行主线程使用独立 Git Worktree 物理隔离；
  - 同一 Worktree 内**根主线程、写权限子成员与 Host 写工具共用同一把单写租约**（废弃 `targetPaths` 静态路径白名单；旧租约代次不可写回，外部写进程未终止前不得转授）。共用租约意味着同一 Worktree 内的写入是串行的：租约转授给子成员期间，根主线程只读或等待；只读成员免写锁并发，普通巡检记录候选并在检查前后核对 `worktree_fingerprint`（遵循 [04-collaboration.md](04-collaboration.md#验证期间的候选与资源归属)）；需要严格证明“全过程为同一静态候选”时在冻结副本上巡检；
  - **并行写的合并归属**：需要并行写时为写成员新建独立 Worktree；**合并回目标分支与冲突裁决由交付责任人（默认根主线程）负责**，Host 只提供双方 `worktree_fingerprint`、diff 与冲突事实，不自动合并、不替模型挑选版本；冲突涉及产品取舍时由交付责任人发 `ask` 卡问人。
- **运行隔离：本地端口 / 临时数据源 / 独立无痕浏览器（不是操作系统级隔离）**：
  - 这里的“隔离”仅指 Host 为单次运行分配的临时端口、临时数据目录与独立浏览器上下文，**不是 OS `namespace` 或容器沙盒，不构成运行不可信代码的安全承诺**；
  - 区分**源码目录只读**与**本次运行临时目录可写**：需要启动本地服务与浏览器交互巡检时，由被测服务**直接绑定操作系统分配的空闲临时端口并回传真实地址**（防端口竞争），同时显式注入**独立临时数据目录/数据源**与**独立无痕浏览器上下文（Browser Context）**，启动后核对服务身份；**无法隔离数据源时拒绝启动巡检**（仅停本次巡检，不阻塞研发主线）；
  - 结束或取消时，Host 先将需交付的截图、日志与报错摘录**移出临时目录持久化为 `EvidenceRef`**，再关闭子进程、浏览器会话并清理临时目录，**严禁触碰用户主仓端口与真实 `host-state.db`**；对齐 [ADR 0012](../decisions/0012-desktop-verification-without-test-suite.md)，巡检不向仓库提交脆弱断言套件。

### 4. 确定性生命周期信号（`SIGCHLD`）、纯观测告警与投递暂缓

- **确定性生命周期信号即时上报（借鉴 T3 `DelegatedTaskQuestionReactor` / Unix `SIGCHLD`）**：
  - 子成员发生确定性物理状态变迁——`completed`、`failed`（进程崩溃/驱动异常）、`interrupted`（断连/外部中断/上游限额停机）、`cancelled` 或 `blocked`（等待提问或原生审批请求）——Host 立即向 **UI 抽屉/状态卡片与父线程邮箱** 送出带明确原因的系统事件；
  - **自动撤回过时通知**：若 `blocked` 对应的提问或审批已被用户直接答完或撤回，Host 自动撤回尚未派发的排队父唤醒，不发过时噪音；
  - Host **只报事实、不暗替上层做业务重试或改写路由**，由父线程或用户决定重试、换模型、`steer` 还是 `agent_kill`（仅针对连续进程级崩溃沿用 [ADR 0017](../decisions/0017-optional-restart-continuation.md) 式的宿主保护熔断）。
- **纯观测异常提醒（绝不暗改路由）**：
  - Host 不以固定轮数强行劫持两成员间的消息路由（避免误伤“每轮都在顺畅解决新缺陷”的正常结对协作）；
  - 当内核观测到物理停滞信号（例如：同一对成员就同一待办连续往返多轮且 `worktree_fingerprint` 始终无变化）时，仅在抽屉顶部与主线程侧亮出清晰观测告警（类 `top` 标红），把是否 `steer` 或 `agent_kill` 的决策权完整留给用户与根主线程。
- **单成员投递暂缓（Delivery Hold）只看未决人类请求**：
  - 仅当某成员存在未决 `ask` / `gate` 或原生待确认请求时，Host 暂缓向该单个成员自动投递新唤醒（不影响其他成员推进），请求被答完、撤回或作废后自动解除；抽屉以成员状态标出暂缓原因与积压唤醒数；
  - **不按输入框草稿暂缓**：`thread_inputs` 与输入框草稿天然分离（见[窄腰架构参考](../refs/2026-12-09-multi-agent-orchestration-principles/03-narrow-waist-architecture.md)），用户草稿不会被唤醒覆盖，无需为草稿状态引入暂缓、积压提示与恢复入口。
- **`Meter` 人与模型共读、按需拉取（不污染提示前缀）**：
  - 同一份读数同时服务人和模型：UI 抽屉与状态条面向用户实时展示；模型在需要权衡成本与收敛时主动调 `agent_ps` 拉取。读数包括活跃成员、本轮已运行时长、阻塞/暂缓原因，以及当前 Adapter 对该次运行实际回报的 token、费用与上游账号窗口（**未回报的字段如实标“未知”**；累计输入不冒充当前上下文窗口占用；估价标明“估价”）；
  - **严禁将动态 `Meter` 数字写入稳定系统提示词前缀**（遵守 [ADR 0019](../decisions/0019-knowledge-flags-hash-verifications-and-host-mcp.md) 前缀冻结原则），也**不为刷新读数额外唤醒模型**；唯一主动推送的成本事件是用户配置了预算阈值后的 `budget_exceeded` 信号。

### 5. 产物优先工作面、诚实 `Live Steer` 与聚焦卡边界

- **产物优先 + 诚实 `Live Steer`**：
  - 首屏优先展示“当前需要你决定什么”以及可直接判断的最小产物（同构 Story、截图、Diff 摘要或可操作入口）；右侧协作抽屉承载成员状态、`Meter`、异常信号与消息 Feed，按需展开某成员时再订阅其 `childThreadId` 实时工具时间线（批渲染 + 虚拟列表，具体渲染参数归 UI 设计与性能验收）；
  - 抽屉内 `Live Steer` 入口按目标 `bound_run_id` 与 Provider 实时能力展示，严格对齐 `attempt-control.ts`：把**“可接手下一轮”**与**“此刻可插话”**分开呈现，明确区分**“已受理（不代表模型已采纳纠偏）”**与 **`Runtime:SteerUnavailable`**（Provider 不支持、无活动 Turn、取消中或存在未决原生请求）；不可插话时由用户选择改走排队（`queue`），**严禁静默转投给下一次 run**。
- **清爽聚焦卡边界（单次消费 + 明确基线）**：
  1. **`ask`（真实需求歧义或产品方向问答）**：按所属成员与卡 `version` 单次消费，仅提交结构化文本或选项答案，**零扩权效力**，不改变 `RuntimeMode`；仅暂停等待该答案的成员，不阻断无关并行工作；
  2. **`gate`（人工手改代码后交接）**：按所属成员与卡 `version` 单次消费，携带 `(expected_worktree_fingerprint, expected_thread_seq)`（明确指向被交接目标线程的 `seq`），服务端锁内校验**任一基线失配均返回 `409 Conflict` 触发刷新重签**，可选“携人工 diff 恢复协作”或“直接交由只读成员复验”；
  3. **`approve`（仅受限模式原生审批）**：仅当主对话处于 `approval-required` 等受限模式且命中原生阻塞请求时弹出，严格绑定有效子 attempt 的单笔原生请求（不用父模式推断已批准）、禁 Agent 代答、断线/重启作废不重放。

### 6. 全工作台接入协议、多模型落地路径与验证对齐

- **面向全工作台的插件注册（对齐 [ADR 0004](../decisions/0004-optional-plugin-composition.md)）**：
  - Host 启动装配时，研发、UI/UX 与项目管理工作台仅向本底座注册各自的**可选预设别名（`Role / Crew`）、专属工具包与前端结果呈现器（Presenter）**，不向内核注入业务状态机；[02-runtime-and-providers.md](02-runtime-and-providers.md#研发工作台中的开发流程) 中的 PM/UI/Dev 产品阶段定义交付物，不决定 Host 开几个线程或唤醒顺序；
  - 统一通过 `OrchestrationFacade`（桌面 oRPC / 本地 MCP / 工作台内部 Port）调用，跨工作台交接传递文本说明、文件路径引用与 `correlationId`。
- **多模型务实落地顺序**：架构与协议层对 Provider 完全解耦；当前服务端仅装配 Codex 驱动，Pi 与 Antigravity（`agy` / ACP）驱动随 M1.6 接入。编排器一期不铺四厂商大矩阵：**先验收 Codex 编码 → Codex 新上下文只读 Review**（只依赖已装配驱动，验证派生、只读强制、状态信号与结果回传），再验收 **Codex 编码 → Pi / `agy` 只读 Review** 跨驱动闭环（验证驱动注册、挂载 Host 本地 MCP、跨厂商文本/文件交接与诚实前置错误码）。两者并行记录独有有效发现、耗时与 token，用于判断“同模型新会话”与“异构模型”的实际检出差异。后续新驱动接入同一 `ProviderAdapter` 与 MCP 协议即可平等参与任意环节。
- **协议、同步与验证**：跨进程快照、消息流、生命周期信号、聚焦卡与命令统一定义在 `packages/contracts` 的 **oRPC + Zod**（[ADR 0009](../decisions/0009-orpc-zod-protocol-contracts-and-boundaries.md)），`Effect` 仅用于 Host 内部组合根与资源生命周期（[ADR 0008](../decisions/0008-host-dual-sqlite-and-layer-boundaries.md)）。控制态走 `Snapshot + 单向 SSE (seq) + 带 version 乐观锁命令`，零逐 token 写库。M1.6 前置落地不依赖 M2 知识索引，待 M2 落地后平滑接入 Host MCP 知识渐进披露（历史恢复遵循 [ADR 0007](../decisions/0007-knowledge-and-native-session-ownership.md)）。Desktop 协作抽屉与聚焦卡走 [ADR 0012](../decisions/0012-desktop-verification-without-test-suite.md) / [ADR 0015](../decisions/0015-ui-engineering-contract-and-isomorphic-storybook.md) 的 **4A 流程**；后端微内核的取消与迟到回执、`idle` 复查、唤醒合并等确定性并发行为难以靠人工观测覆盖，各期开工 Issue 应显式申请核心包写测授权，用精简确定性测试锁住这些语义。

---

## 分阶段落地路线

按参考 02 的“第一梯队”原则，先用最少机制验证“单写者开发 ⇔ 独立只读复核”是否真的带来收益，再逐期加信箱、运行隔离与写协作。每期只依赖前序已验收能力，协议字段一次定义、分期兑现；里程碑范围以 [里程碑记录](../milestones/) 为准。

| 期次 | 交付范围 | 前置 | 留给后期 |
| --- | --- | --- | --- |
| **M1.6（前置）** | Pi（RPC）与 Antigravity（`agy` / 通用 ACP）多驱动接入、独立线程可用与能力协商 | — | 不做同线程切驱动交接、终态 `EvidenceRef`、协作原语与 Host 本地 MCP Server |
| **编排期 1 · 交接、只读成员与确定性信号** | 同线程跨驱动往返切换与跨实例上下文交接、终态 `EvidenceRef`；最小 Host 本地 MCP Server（仅协作工具）；`agent_spawn`（只读）/ `agent_ps` / `agent_kill`；活跃槽位与 `max_depth = 1`；`SIGCHLD` 状态上报与最终结果回传父线程；条件更新取消与迟到回执降级；诚实前置错误码；按需 Meter 与可选 `budget_exceeded`；右侧抽屉只读呈现成员与状态 | M1.6 多驱动底座 | 成员间互发消息、`Live Steer`、写权限成员 |
| **编排期 2 · 成员信箱与人类通道** | `msg_send` / `msg_read` 极简信封与只追加消息表；`wake` 三项过滤、合并唤醒、`ack_cursor` 显式/隐式确认与 `idle` 复查；`ask` 聚焦卡与未决请求暂缓；停滞观测告警；诚实 `Live Steer`；抽屉消息 Feed 与动态增删成员 | 编排期 1 | 运行隔离巡检、写协作与 `gate` |
| **编排期 3 · 运行隔离与写权限协作** | 临时端口、临时数据源与无痕浏览器的只读巡检；写权限子成员与两步权限映射（当前只读 / 整 Worktree 可写两档）；同 Worktree 共用单写租约；并行写独立 Worktree 与交付责任人合并；人工手改 `gate` 交接 | 编排期 2 | 跨工作台插件装配与业务验收留 M3.1 |

各期都不建静态流程引擎、不设固定超时/轮次看门狗；编排期 1 验收后按 [ADR 0020 重议条件](../decisions/0020-workbench-step-orchestrator-and-interaction-boundaries.md#代价与重议条件)评估拆分收益，收益不显著时可推迟后续编排期次。具体里程碑编号与切片待 M1.6 验收复盘后在 [里程碑记录](../milestones/) 锁定。

---

## 端到端用户之旅（目标体验）

### 三区 UI 职责分工

| 界面区域 | 承载内容 | 交互与防噪音原则 |
| --- | --- | --- |
| **主对话流（父线程）** | 需求澄清、最小可判断产物（Story/截图/Diff 入口）、交付责任汇总与最终验收 | 优先回答“当前需要你决定什么”；队友协作过程不刷屏污染主对话；左侧主侧栏仅显示父线程，隐藏 `childThreadId`。 |
| **右侧协作抽屉** | 扁平平铺的协作成员列表（模型、读写权限、状态信号、暂缓原因与 `Meter` 读数，已配置预算阈值时附越线标记）、协作消息流（Feed，编排期 2 起）与按需展开的成员实时时间线 | 平时折叠，排障或收到异常/中断/停滞/`budget_exceeded` 信号时再展开订阅 `childThreadId` 日志流；按能力显隐 **`Live Steer` 插话框**（编排期 2 起）与 **`+ 添加 / 终止成员`**；成员因未决 `ask` / `gate` / 原生审批暂缓时标出原因与积压唤醒数，`idle` 补唤醒后游标仍未推进的标出“N 条待办未读”。 |
| **主对话框底部聚焦区** | 固定悬浮的 `1/N` 待决卡片队列 | 顶栏带归属成员徽章（点击定位抽屉对应 `childThreadId`）+ `1/N` 切换器；清晰区分 `ask` / `gate`（及受限模式下的 `approve`），提交带 `version` 乐观锁。 |

### 典型跨工作台路径

以下路径描述全部分期落地后的目标体验，括注标出所依赖的最早期次。

- **路径 A（首要场景：先让人尽早拍板产品选择，再按需拼装多模型实施与实页复核）**：项目管理工作台澄清假设 → UI/UX 工作台在设计画布产出最小可判断原型并签字导出 `design-handoff` 交接包（或开发侧直接产出同构 Story）先请人确认产品方向 → 将交接包（或已签字 Story 路径、截图与决策摘要）交由研发工作台落地同构 Story 并接线实现 → 签字标准明确后按需用 `agent_spawn` 拉起只读代码复核成员（编排期 1）或运行隔离实页巡检成员（编排期 3）核验真实接线；跨工作台插件装配与业务验收归 M3.1。
- **路径 B（研发工作台：单循环起步 → 自由组合模型与确定性异常回报）**：小改动直接主线程单循环完成；需独立复核时显式启用协作，通过正交参数（或预设别名）派生同模型新上下文或异构模型的只读成员（编排期 1），需实机交互巡检时派生运行隔离巡检成员（编排期 3）→ 内核不设默认总额度、不按轮数劫持路由；用户可选配置预算阈值，越线时 Host 只发 `budget_exceeded` 信号，不强杀、不改路由。若某成员报错、中断、等待确认或长时间无进展停滞，Host 即时发出状态信号或观测告警（停滞告警编排期 2 起），由主线程或人决定重试、换模型或终止。
- **路径 C（玻璃盒中途轻纠偏、IDE 手改 `gate` 交接与安全取消）**：一键取消（编排期 1）时先经 SQLite 条件更新落盘终态，再在锁外回收子进程树与运行隔离资源，保留已完成代码与证据；用户在抽屉实时观察子成员，支持插话时直接发 `Live Steer`（编排期 2，不可插话时诚实提示 `SteerUnavailable` 并由用户选择排队）；在 IDE 手改代码后经 `gate` 卡（编排期 3）带 `(expected_worktree_fingerprint, expected_thread_seq)` 交接，任一失配返 `409` 重签。

---

## 实施验收场景（目标）

按 [分阶段落地路线](#分阶段落地路线) 逐期验收，后期验收不替代前期回归。

**编排期 1 · 交接、只读成员与确定性信号**

1. **首条复核闭环按顺序验收**：先验收 **Codex 编码 → Codex 新上下文只读 Review**（只依赖已装配驱动，核对派生、只读强制、`SIGCHLD` 状态与最终结果回传父线程）；再验收 **Codex 编码 → Pi 只读 Review** 跨驱动闭环（核对驱动注册、Pi 挂载 Host 本地 MCP 与跨厂商文本/文件交接）。两者均记录独有有效发现、耗时与 token，交接默认只传 `body + refs`，不注入实现轨迹。
2. **显式启用、零白名单与可选预算信号**：普通单人对话默认不挂载协作原语、不建协作会话；显式启用协作后，既可用预设别名也可按正交参数直接 `agent_spawn`；内核不设默认总额度与固定往返轮数，复杂 Feature 不会被中途掐断或暗改路由。用户配置预算阈值后，越线时 UI 与根主线程只收到 `budget_exceeded` 信号，成员不被强杀；未配置时不触发。模型可调 `agent_ps` 拉取 `Meter`，稳定提示前缀中不含动态读数，未回报的 token 或费用标“未知”。
3. **诚实前置错误码、确定性信号与不可逆取消**：前置能力不足时准确返回 `driver_not_registered / mcp_unavailable / artifact_unreadable / slot_or_depth_limit`，不静默伪造成功；子成员 `failed / interrupted / blocked` 时 UI 与父线程即时收到带原因的系统信号，问题被答完后自动撤回过时父唤醒；并发派生严格受活跃槽位与 `max_depth` 原子约束；父取消经单库条件更新生效，锁外回收进程树并保留已完成产物，迟到回执降级 `disposed` 绝不复活。

**编排期 2 · 成员信箱与人类通道**

4. **极简信封、游标待办与防沉睡**：普通追问无需填固定表格；同一成员积压 10 条 `wake = true` 待办时只触发 **1 次**唤醒；第 1 页全为 `wake = false` 而第 2 页存在待办，或 `msg_read` 回包断线时，`ack_cursor` 与 `idle` 原子复查保证待办不沉睡；同一游标位置至多补发 1 次唤醒，仍未推进时抽屉标出“N 条待办未读”；回合异常结束不隐式确认，未确认批次下次读取重发；发给自己、`wake = false` 或发给已终止成员的消息不启动新回合，`reply_to` 不影响唤醒判定。
5. **未决请求暂缓与诚实 `Live Steer`**：成员存在未决 `ask` 或原生审批时，只暂缓该成员的自动唤醒，请求答完、撤回或作废后自动解除，抽屉标出暂缓原因与积压唤醒数；输入框草稿不触发暂缓；`Live Steer` 准确反馈已受理或 `Runtime:SteerUnavailable`，不可插话时由用户选择排队，绝不静默转投下一次 run；同一对成员往返多轮且 `worktree_fingerprint` 不变时只亮观测告警。

**编排期 3 · 运行隔离与写权限协作**

6. **两档可强制权限与写协作**：当前只开放只读与整个 Worktree 可写两档委派，按目录、文件或外部发布收窄的写委派返回 `scope_not_enforceable`，改派只读分析时不冒充写完成；父会话 `full-access` 下已授权且可强制执行的委派不重复弹窗；根、子与 Host 写工具共用同一 Worktree 写租约；并行写使用独立 Worktree，合并与冲突裁决由交付责任人负责，Host 只提供指纹、diff 与冲突事实；人工手改后经 `gate` 交接，任一基线失配返回 `409`。
7. **运行隔离巡检**：只读巡检成员由被测服务直接绑定空闲临时端口，注入独立临时数据源与无痕浏览器上下文；无法隔离数据源时拒绝启动本次巡检；截图、日志与报错摘录先移出临时目录持久化为 `EvidenceRef` 再清理，不触碰用户主仓端口与真实 `host-state.db`。

> 参考调研溯源（非规范性背景）：[2026-12-09 多 Agent 编排文献蒸馏、现行设计核查与极薄协作蓝图](../refs/2026-12-09-multi-agent-orchestration-principles/README.md) · [2026-12-03 初版多代理任务编排讨论专题](../refs/2026-12-03-workloom-orchestration/README.md)。
