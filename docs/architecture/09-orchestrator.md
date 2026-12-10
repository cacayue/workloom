# 09 多 Agent 协作编排底座

**状态分界**：
- **已可依赖（L0 底座）**：[ADR 0018](../decisions/0018-inbox-continuation-and-causal-timeline-kernel.md) 单车道运行内核（`thread_inputs`、`runs`、`thread_events.seq`、SSE）与 `ProviderAdapter`（注：当前服务启动装配见 `apps/server/src/main.ts`，仅注册 Codex 驱动，跨驱动能力随对应驱动装配逐步兑现）。
- **拟实现（L1/L2 目标架构，尚未实现）**：本文定义的 Unix 风格多 Agent 协作微内核、4 组正交本地 MCP 原语、游标唤醒、确定性生命周期信号（`SIGCHLD`）、沙盒隔离与右侧协作抽屉。决策理由与备选取舍见 [ADR 0020](../decisions/0020-workbench-step-orchestrator-and-interaction-boundaries.md)。

**核心设计哲学（Unix：机制与策略分离 / Mechanism, not Policy）**：Workloom 提供**由人掌舵、面向全工作台的极薄多 Agent 协作微内核**，而**不是第二套运行内核，也不是静态流程图/状态机引擎**。Host 内核只负责模型无法自我保证的 **4 组正交物理机制**（进程与资源、信箱与写锁、权限与沙盒、确定性生命周期信号与人类介入通道）；至于要不要拆分、派几个模型、不同环节选哪个模型、聊几轮、交接怎么写，全部放回**用户态（模型 + Skill + 可选预设）**自由发挥。当下一步取决于尚未确认的产品选择时，优先呈现足以判断的最小产物（如同构 Story、截图或交互入口）请人拍板；标准明确时，以**单循环 + 按需 Skill 为默认基线**，按需通过正交工具拼装任意已接入模型协作。

---

## 定位与架构公理边界

严格遵守 [总览全局公理](README.md#全局架构公理architectural-invariants)：

- **INV-01（单协调中心）**：Host 独占协作进程谱系、checkout 写租约、并发槽位预留、沙盒资源分配、单账本消息游标、确定性状态信号与取消生效点；前端仅为无状态观测与交互壳，刷新或重连拉全量快照并按父/子各线程各自的 `throughSeq` 追平增量。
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
        W1["研发工作台<br/>Diff / 终端壳 + 沙盒浏览器工具 + 可选预设别名（@coder / @reviewer / @qa）"]
        W2["UI/UX 工作台<br/>三源画布 / @Node 选区 + 离屏截屏工具 + 可选设计评审预设"]
        W3["项目管理工作台<br/>目标清单 / 待我处理 + 台账工具 + 可选假设澄清 / 拆票预设"]
    end

    subgraph L1["L1 · 内核态：Host 4 组正交机制微内核（拟实现 · 工作台无关 · Mechanism, not Policy）"]
        P1["1. 进程与资源原语（fork / kill / ps + ulimit）<br/>agent_spawn · agent_kill · agent_ps · 活跃并发槽位 · 可配 max_depth（默认 1）· 条件更新级联强杀"]
        P2["2. 信箱与写锁原语（pipe / mailbox + flock）<br/>msg_send · msg_read（极简信封 + 文件引用 · 防自触发 · 分页 ack · idle 复查）· 共享单写租约"]
        P3["3. 权限与物理沙盒原语（chmod + namespace）<br/>两步强制权限校验（诚实报错不静默糊弄）· 独立 Worktree · 临时端口/独立数据源/无痕浏览器"]
        P4["4. 生命周期信号与人类通道（SIGCHLD + TTY / Steer）<br/>确定性状态即时上报（completed/failed/interrupted/cancelled/blocked）· 纯观测告警（不暗改路由）<br/>纯观测 Meter · 诚实 Live Steer · 单成员草稿暂缓提醒 · ask / gate 聚焦卡"]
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

Host 不写死串行步进状态机、固定回炉次数、人工总调用次数额度或“按轮数强行劫持路由”，但严格保证**消息可靠送达、进程状态即时回报（`SIGCHLD`）、投递暂缓可见以及交付责任清晰**：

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
    H->>H: 同事务落库；过滤自触发与 wake=false；合并唤醒；检查单成员投递暂缓
    H->>M: 向 M 的 thread_inputs 投递单条短唤醒指针（subagent_wake）
    M->>H: 醒来调 msg_read(ack_cursor) 获取有界批次与 hasMore，下次确认再推游标
    M->>M: 直读工作区文件与文本原件独立执行（Meter 仅对人观测，不污染提示前缀）
    alt 正常回报结果
        M->>H: msg_send(to=根主线程, body, wake=true, reply_to=task_id, refs=[证据路径])
        Note over M: 回合结束入 idle（释放活跃槽位，Host 原子复查跨页未办待办）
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
   - 仅定向给具体收件人的 `wake = true` 请求，或引用了**有效原请求 ID**（`reply_to`）且发起方仍在等待的结果回传，才使目标进入可唤醒状态；未匹配、重复或迟到的回传仅入账不启动回合；
   - Host 对同一成员的多个待派发唤醒做**合并去重**（多条未读待办只触发 1 次唤醒）。
3. **区分 `idle` 与不可逆终态**：成员完成当前 Turn 后进入 **`idle`**（释放活跃运行槽位，可被新待办再次唤醒开启新 Turn）；成员一旦被 `agent_kill` 或父取消即进入 **`dismissed / cancelled` 不可逆终态**，**严禁被迟到消息或迟到回执复活**。

---

## 核心机制设计

### 1. 进程与资源原语：去角色白名单、可配深度与诚实错误码

- **`Role / Crew` 降级为可选 Shell Alias（预设别名），彻底消除角色白名单**：
  - `agent_spawn` 底层只接收**正交参数**：`provider/model`、`access: "read" | "write"`、`workspace`（复用同 Worktree 或新建独立 Worktree）、`sandbox`（无 / 隔离端口与无痕浏览器）与 `prompt / skills`；
  - 各工作台注册的 `Role` 与 `Crew`（如 `@coder / @reviewer / @qa` + 自然语言约定 `conventions`）只是**省打字的快捷预设**，不是准入白名单。模型与用户可覆盖预设中的任意模型槽位，也可以不依赖预设按正交参数临时派生新成员；默认仍以“单循环 + 按需 Skill”执行。
- **最小正交协作工具（复用 [ADR 0019](../decisions/0019-knowledge-flags-hash-verifications-and-host-mcp.md) Host 本地 MCP Server）**：

| 原语 | 职责与权限边界 | 核心契约 |
| --- | --- | --- |
| `agent_spawn` | 受 **`max_depth`**（首版默认 `1`，即默认仅根可派生，未来可按配置放开而不改协议）与活跃并发槽位约束；用户抽屉 `+ 添加成员` 视为用户行使根会话控制权 | 先做驱动/MCP/权限可执行前置校验与并发槽位原子预留，再创建/绑定隐藏 `childThreadId`（不进左侧主侧栏，收进右侧协作抽屉）。失败时直返明确错误码，绝不静默伪造成功。 |
| `agent_kill` | 根主线程与用户可终止任意子成员（子成员仅可自撤，不可越权互杀） | 经 `host-state.db` 条件更新置不可逆终态，提交释放锁后再中止子进程、关闭沙盒并归还槽位。 |
| `agent_ps` | 会话内任意活跃成员只读查询 | 返回成员 ID、模型、读写权限、当前状态（`running / idle / blocked / failed / interrupted / cancelled`）、已耗时与归属工作区。 |
| `msg_send` | 会话内任意活跃成员（含根线程）可直连互发 | 极简 Unix 信封：`{ to, body, wake, refs?, task_id?, reply_to? }`。普通短问答只发 `body`；移交任务或跨阶段交付时按用户态 Skill 习惯写清候选、待办与取舍依据。 |
| `msg_read` | 会话内任意活跃成员（**仅限读取本人收件箱**） | 返回有界批次干净 JSON（稳定消息 ID、本批末位 `end_cursor`、`hasMore`，模型无需写 SQL）；通过下次调用携带 `ack_cursor` 推进已读游标，防回包断线丢消息。 |

- **像 Unix `errno` 一样诚实返回前置错误码**：当 `agent_spawn`（或 `Live Steer`）遇到跨驱动能力缺口时，直接向调用方返回明确错误码，由模型或人自主决定换模型、改策略或退回单循环：
  - `driver_not_registered`（目标 Provider 尚未在服务端装配注册）；
  - `mcp_unavailable`（目标驱动/子线程无法接入 Host 本地 MCP 原语）；
  - `scope_not_enforceable`（目标 Provider 无法强制落实所请求的权限/目录范围）；
  - `artifact_unreadable`（目标模型无法读取移交的必需材料，如截图或二进制产物）；
  - `slot_or_depth_limit`（达到根会话活跃并发槽位或 `max_depth` 上限）。
- **物理资源上限（护机，不设人工总额度）**：废弃固定 60s 超时、25 Turns 硬看门狗与“每任务总调用次数额度”。Host 只在内核层维护 **活跃并发槽位原子预留**（创建失败、回归 `idle` 或终止即归还，另设总挂起成员软上限防资源泄漏）与 **可配置 `max_depth`**（首版默认 `1`）。

### 2. 信箱、文本/文件通用介质、防跨页沉睡与条件更新取消

- **跨模型通用介质（Everything is a file）**：
  - 跨成员、跨厂商交接一律以 **纯文本 `body` + 工作区文件路径 `refs`（Git `HEAD`/diff、文档路径、截图、决策记录）** 为通用介质；
  - Provider 原生 `sessionId / attempt` 指针可作为同厂商或人工排障的补充引用，**严禁作为跨厂商接力的唯一依据**（Codex 原生会话不可直接被其他驱动读取，遵循 [07-knowledge-memory.md](07-knowledge-memory.md)）。四格交接（候选、变化摘要、证据指针、结论）仅作为正式转移责任时的推荐 Skill 写法，不对普通短消息做协议级必填校验。
- **单账本只追加消息、区分阅读与办结、防最后一页待办沉睡**：
  - 协作消息落 `host-state.db` 只追加消息表，满足唤醒语义时同事务向目标 `childThreadId` 的 `thread_inputs` 合并投递单条短唤醒指针（`subagent_wake`），由 `OutboxWorker` 按车道 FIFO 派发；
  - 严格区分**阅读游标（`read_cursor`）**与**待办办结状态**：`msg_read` 仅在上次调用确认 `ack_cursor` 后推进游标；当成员车道从运行态切回 `idle` 时，Host 原子复查其收件箱是否仍有未处置待办（例如前批全是 `wake = false` 消息、待办落在下一页，或读完未办结前崩溃），若有则只补发 **1 次** 合并唤醒。
- **以同库条件更新为唯一取消生效点（无跨线程 `seq` 比较、锁外回收进程）**：
  - 每个成员执行绑定 `(bound_thread_id, bound_run_id, status, cancelled_at)`。鉴于 `thread_events.seq` 仅在单线程内单调、不能跨线程比较，父取消或 `agent_kill` 的唯一裁决点是 **`host-state.db` 内的单库条件更新事务**：原子标记目标成员为 `cancelled / dismissed`、作废尚未派发的 `thread_inputs` 唤醒、撤回待决聚焦卡；
  - 子成员成功回执仅在**同一成员、同一 `bound_run_id` 且仍处于可完成状态**的条件更新匹配时才生效，否则强制降级为 `interrupted / disposed`；
  - **提交并释放 SQLite 事务锁之后**，Host 再执行整棵子进程树中止、端口/浏览器关闭与临时目录清理（防持锁等进程退出死锁），并保留已完成代码与已落盘证据；Host 重启时扫描未完成回收记录做幂等补回收；前端断线恢复按父/子各线程各自的 `throughSeq` 独立追平。

### 3. 权限两步强制边界与物理/沙盒隔离

- **权限透传与两步强制执行边界（对齐 [ADR 0010](../decisions/0010-provider-policy-live-stream-and-host-instructions.md) 与 `policy-resolver.ts`）**：
  - **有效权限上界**：子成员有效权限不超过 **父会话权限 ∩ 预设/角色权限 ∩ 本次委派范围**；在已明确授权且可强制执行的范围内，同类操作直接透传放行，**不再重复弹出二次审批卡死协作流**，也不另建危险命令黑名单；
  - **两步诚实执行**：现有 `policy-resolver.ts` 仅校验 `supportedModes` 与 `hostCeiling`。因此 Host 必须分成两步：① 先计算本次委派允许的操作与资源范围；② 再映射为目标 Provider **确实能强制执行**的模式与工具集合。若目标 Provider 无法强制表达该边界，直接返回 `scope_not_enforceable` 拒绝该次写委派（不靠自然语言提示、`cwd` 字段或不弹窗假装隔离）；**若调用方选择改派只读分析，原写任务并未完成，写责任仍归原责任人**；
  - **语义示例与例外**：① 父会话 `full-access` 下，只读审查成员仍强制收窄为 `read-only`；② 已授权修改目录 A，不推导修改目录 B 或对外发布的权限；③ 知识文件物理删除继续遵守 [07-knowledge-memory.md](07-knowledge-memory.md) 的显式确认边界；④ 主对话处于 `approval-required` 等受限模式时沿用单笔原生 `approve`。
- **同目录共用单写租约（`flock`）+ 独立 Worktree**：
  - 跨功能/并行主线程使用独立 Git Worktree 物理隔离；
  - 同一 Worktree 内**根主线程、写权限子成员与 Host 写工具共用同一把单写租约**（废弃 `targetPaths` 静态路径白名单；旧租约代次不可写回，外部写进程未终止前不得转授）；只读成员免写锁并发，普通巡检记录候选并在检查前后核对 `worktree_fingerprint`（遵循 [04-collaboration.md](04-collaboration.md#验证期间的候选与资源归属)）；需要严格证明“全过程为同一静态候选”时在冻结副本上巡检。
- **本地端口 / 临时数据源 / 独立无痕浏览器沙盒（`namespace`）**：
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
- **单成员投递暂缓（Delivery Hold）+ 积压可见**：
  - 当用户正在某成员抽屉输入草稿、或该成员存在未决 `gate` / 原生待确认弹窗时，Host **仅暂缓向该单个成员自动投递新唤醒**（不影响其他成员推进）；
  - 若因未发送草稿持续暂缓，抽屉必须显式提示**“有 N 条待投递唤醒因未发草稿暂缓”**并提供一键发送/清空恢复入口，避免静默饥饿。
- **`Meter` 彻底回归纯观测（不污染提示前缀）**：
  - `Meter` 仅在 UI 抽屉与状态条面向用户实时展示：活跃成员、本轮已运行经过时长、阻塞/暂缓原因，以及当前 Adapter 对该次运行实际回报的 token、费用与上游账号窗口（**未回报的字段如实标“未知”**；累计输入不冒充当前上下文窗口占用；估价标明“估价”）；
  - **严禁将动态 `Meter` 数字写入稳定系统提示词前缀**（遵守 [ADR 0019](../decisions/0019-knowledge-flags-hash-verifications-and-host-mcp.md) 前缀冻结原则），也**不为刷新读数额外唤醒模型**。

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
- **多模型务实落地顺序**：架构与协议层对 Provider 完全解耦，但当前服务端仅装配 Codex 驱动；M1.6 首期不铺四厂商大矩阵，**优先打通第一条真实跨驱动闭环（Codex 编码 → 另一已注册驱动只读 Review）**，验证驱动注册、Host 本地 MCP 调用、真实只读权限强制、跨厂商文本/文件交接与诚实前置错误码，后续新驱动接入同一 `ProviderAdapter` 与 MCP 协议即可平等参与任意环节。
- **协议、同步与验证**：跨进程快照、消息流、生命周期信号、聚焦卡与命令统一定义在 `packages/contracts` 的 **oRPC + Zod**（[ADR 0009](../decisions/0009-orpc-zod-protocol-contracts-and-boundaries.md)），`Effect` 仅用于 Host 内部组合根与资源生命周期（[ADR 0008](../decisions/0008-host-dual-sqlite-and-layer-boundaries.md)）。控制态走 `Snapshot + 单向 SSE (seq) + 带 version 乐观锁命令`，零逐 token 写库。M1.6 前置落地不依赖 M2 知识索引，待 M2 落地后平滑接入 Host MCP 知识渐进披露（历史恢复遵循 [ADR 0007](../decisions/0007-knowledge-and-native-session-ownership.md)）。Desktop 协作抽屉与聚焦卡走 [ADR 0012](../decisions/0012-desktop-verification-without-test-suite.md) / [ADR 0015](../decisions/0015-ui-engineering-contract-and-isomorphic-storybook.md) 的 **4A 流程**；后端微内核可观察行为按授权保留精简确定性核心测试能力。

---

## 端到端用户之旅（目标体验）

### 三区 UI 职责分工

| 界面区域 | 承载内容 | 交互与防噪音原则 |
| --- | --- | --- |
| **主对话流（父线程）** | 需求澄清、最小可判断产物（Story/截图/Diff 入口）、交付责任汇总与最终验收 | 优先回答“当前需要你决定什么”；队友协作过程不刷屏污染主对话；左侧主侧栏仅显示父线程，隐藏 `childThreadId`。 |
| **右侧协作抽屉** | 扁平平铺的协作成员列表（模型、读写权限、状态信号、纯观测 `Meter`）、协作消息流（Feed）与按需展开的成员实时时间线 | 平时折叠，排障或收到异常/中断/停滞信号时再展开订阅 `childThreadId` 日志流；按能力显隐 **`Live Steer` 插话框**与 **`+ 添加 / 终止成员`**；草稿暂缓时明确提示积压条数及恢复入口。 |
| **主对话框底部聚焦区** | 固定悬浮的 `1/N` 待决卡片队列 | 顶栏带归属成员徽章（点击定位抽屉对应 `childThreadId`）+ `1/N` 切换器；清晰区分 `ask` / `gate`（及受限模式下的 `approve`），提交带 `version` 乐观锁。 |

### 典型跨工作台路径

- **路径 A（首要场景：先让人尽早拍板产品选择，再按需拼装多模型实施与实页复核）**：项目管理工作台澄清假设 → UI/UX 工作台产出最小可判断产物（如同构 Story 或入口原型）先请人签字确认产品方向 → 将 Story 路径、截图与决策摘要交由研发工作台接线实现 → 签字标准明确后按需用 `agent_spawn` 拉起只读复核或实页巡检模型核验真实接线。
- **路径 B（研发工作台：单循环起步 → 自由组合模型与确定性异常回报）**：小改动直接主线程单循环完成；需独立复核或实机交互巡检时，显式启用协作并通过正交参数（或预设别名）派生异构只读模型或浏览器沙盒成员 → 正常推进无总额度、无轮数劫持；若某成员发生报错、中断、等待确认或长时间无进展停滞，Host 即时发出状态信号/观测告警，由主线程或人自主决策重试、换模型或终止。
- **路径 C（玻璃盒中途轻纠偏、IDE 手改 `gate` 交接与安全取消）**：用户在抽屉实时观察子成员，支持插话时直接发 `Live Steer`（不可插话时诚实提示 `SteerUnavailable` 并由用户选择排队）；在 IDE 手改代码后经 `gate` 卡带 `(expected_worktree_fingerprint, expected_thread_seq)` 交接（任一失配返 `409` 重签）；一键取消时先经 SQLite 条件更新落盘终态，再在锁外回收子进程树与沙盒、保留已完成代码与证据。

---

## 实施验收场景（目标）

1. **显式启用、零白名单与零人工总额度**：普通单人对话默认不挂载协作原语、不建协作会话；显式启用协作后，既可用预设别名也可按正交参数直接 `agent_spawn`；复杂 Feature 正常推进不会因总额度或固定往返轮数被中途掐断或暗改路由。
2. **极简信封、分页防沉睡与跨模型文本交接**：普通追问无需填固定表格；同一成员积压 10 条 `wake = true` 待办时仅触发 **1 次**唤醒；当第 1 页全为 `wake = false`、第 2 页存在待办或 `msg_read` 回包断线时，借助 `ack_cursor` 与 `idle` 原子复查绝不沉睡；双成员互发 `wake = false` 或自触发消息不启动新回合。
3. **确定性 `SIGCHLD` 信号、并发槽位与草稿暂缓可见**：子成员 `failed / interrupted / blocked` 时 UI 与父线程即时收到带原因的系统信号，问题解决后自动撤回过时父唤醒；并发派生严格受活跃槽位与 `max_depth` 原子约束；用户草稿仅暂缓该单个成员唤醒，并清晰显示积压数与恢复入口。
4. **首条跨驱动真实接力、两步权限边界与沙盒隔离**：M1.6 首期打通 **Codex 编码 → 另一已注册驱动只读 Review** 闭环；前置能力不足准确返回 `driver_not_registered / mcp_unavailable / scope_not_enforceable / artifact_unreadable`（写任务改派只读时不冒充写完成）；父会话 `full-access` 下已授权且可强制执行的委派不重复弹窗；根、子与 Host 写工具共用同一 Worktree 写租约；QA 直接绑定空闲临时端口、注入独立临时数据源与无痕浏览器，证据移出临时目录后再清理。
5. **诚实 `Live Steer`、早拍板与不可逆取消**：能区分产品选择早拍板（入口形态先看原型/Story）与签字后独立实页复核；`Live Steer` 准确反馈已受理或 `Runtime:SteerUnavailable`；父取消经单库条件更新生效、锁外回收进程树与沙盒、保留已完成产物，迟到回执降级 `disposed` 绝不复活。

> 参考调研溯源（非规范性背景）：[2026-12-09 多 Agent 编排文献蒸馏、现行设计核查与极薄协作蓝图](../refs/2026-12-09-multi-agent-orchestration-principles/README.md) · [2026-12-03 初版多代理任务编排讨论专题](../refs/2026-12-03-workloom-orchestration/README.md)。
