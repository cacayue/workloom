# 09 协作与成果

本篇维护父子协作中的**普通提问与审批/敏感问题分界、父唤醒与状态事件区别、插话资格变化、历史与追问、目标差异提示、结果消费与采纳验收分离、设计与现行实页差距**（M1.7 已交付核心底座），以及 **共享工作底稿**（M1.8 F5-A 读写与 F5-B 主动维护与阅读）。
[编排器总览](09-orchestrator.md) · [委派与执行](09-delegation.md) · [成员协作界面地图](../../ui-design/README.md#成员协作)。

## 成员通信与人工决策

父子通信复用 L0 运行内核的输入队列与 `PendingRequest`，不在内核外另建独立聚焦卡表或人工 `gate` 409 重签流：

### 普通提问 vs 审批与敏感问题（M1.7 已实现）

| 请求类型 | 谁可见 / 谁可裁决 | Host 强制边界（[child-decisions.ts](../../apps/server/src/runtime/child-decisions.ts) · [orchestration-facade.ts](../../apps/server/src/runtime/orchestration-facade.ts)） |
| --- | --- | --- |
| **普通非敏感提问**（`kind: "user_input"` 且所有问题非 `isSecret`） | 桌面用户与父 Agent 均可见；父 Agent 可依据已有明确决定调用 `agent_answer` 回答，缺少决定先问用户 | 仅投影仍匹配当前绑定 Attempt 的请求；可排队唤醒父线程，若已被用户答完或撤回则撤销尚未派发的父唤醒 |
| **原生审批与敏感输入**（`kind: "approval"` 或任一问题 `isSecret: true`） | **仅限有权用户**处理；对父 Agent 的 `agent_ps` 隐藏并标记 `requiresUser` | 父 Agent 调用 `agent_answer` 直接拒绝并返回 `caller_not_authorized`；托管子审批移除整会话与永久授权选项，只允许单次裁决（允许本次/拒绝/取消），重启不重放旧审批 |

- **同号请求路由与单次裁决**：不同成员可同时持有原生请求号 `0`，绝不能单凭 `requestId` 路由，必须完整校验 `(childThreadId, boundRunId, attemptId, requestId)`；[attempt-control.ts](../../apps/server/src/runtime/attempt-control.ts) 在锁内复核请求存活与会话归属，确保只裁决一次，已答或过期请求拒绝重复执行。
- **专用私密输入（`E4`）未纳入**：凭据走环境变量或安全存储，不能用聊天消息或底稿代传秘密。

### 父唤醒与状态事件的区别

| 通道 | 作用对象与机制 | 严格禁令 |
| --- | --- | --- |
| **状态事件（SSE / 投影刷新）** | 经 `thread_events`（如 `delegationUpdated`）实时更新桌面任务行、成员列表与待办计数 | **不触发父模型回合**，不消耗模型 Token；旧通知不替代 Host 有效性复核，收到变化后应以快照为准 |
| **父级队列唤醒（`thread_inputs`）** | 成员终态结果（`delegation_result`）或普通提问写入父线程可恢复输入队列，待父车道空闲时启动/唤醒父 Run（多任务完成可合并唤醒并保留各自身份） | **严禁用 `steer` 强插活跃或待审批的父 Turn**；父队列中的 `delegation_result` 禁止按普通消息编辑或提拔插话（Host 返回 409 `Runtime:QueueConflict`） |

## 5. 产物、插话与人工决定

### 产物优先与插话资格动态变化

- 首屏优先展示待用户决定的事项与可判断产物（差异、文件、结论入口）；展开成员后按该成员 `childThreadId` 独立订阅其 SSE 与历史，避免无关过程刷屏主对话。
- **区分「可追问（`canFollowUp`）」与「此刻可插话（`canSteer`）」**：
  - 托管子线程默认允许追问（`canFollowUp = true`），观察型或不可续写线程禁止输入；存在该成员未决待办或子线程视图快照未就绪（`view?.status !== "ready"`）时，前端锁定输入（`locked = true`，[delegation-workbench.tsx:198,213](../../apps/desktop/src/components/workbench/delegation-workbench.tsx)）并**直接拦截提交、不发往 Host**；Host 侧亦以 `Runtime:PendingRequestBlocksAction` 拒收新发送。
  - `canSteer` 是动态条件，当前成员面板（[delegation-workbench.tsx:191–200](../../apps/desktop/src/components/workbench/delegation-workbench.tsx)）判定条件为：子任务 `running`、视图快照 `ready`、子线程活跃 Run 匹配 `boundRunId` 且目标实例声明 `supportsSteer`；Host 侧（[runtime-host.ts:190,320](../../apps/server/src/runtime/runtime-host.ts)、[runtime-store.ts](../../apps/server/src/persistence/runtime/runtime-store.ts)、[attempt-control.ts:100–124](../../apps/server/src/runtime/attempt-control.ts)）在受理与投递时核验当前活跃可执行目标、队列未暂停、无取消请求、策略一致及无未决请求。
  - **成员追问接口契约边界**：成员追问请求（[thread-contract.ts:147](../../packages/contracts/src/runtime/thread-contract.ts) `followUpBodySchema` 与 [runtime-host.ts:320](../../apps/server/src/runtime/runtime-host.ts) `sendManaged`）**仅支持 `queue` 与 `steer`（省略默认按 `queue` 处理），不提供普通线程 `/send` 的 `auto` 自动退回模式**；同时请求体**不传递预期 `boundRunId`**。
  - **插话三条路径、幂等键与设计保留（实页与未知送达链路待实测）**：
    1. **已选插话、提交前 `canSteer` 失效的两种结果（现行实现与设计差距）**：目标设计要求**不得静默变更用户已选插话意图**。现行 [delegation-workbench.tsx:191–221](../../apps/desktop/src/components/workbench/delegation-workbench.tsx) 中，`canSteer = false` **并不必然**转为 `queue`——若快照未就绪或存在该成员待办，`locked = true` 会直接阻断提交；仅在输入**仍可提交（未 `locked`）**且 `canSteer` 已变 `false`（如任务刚结束、子线程活跃 Run 已不匹配当前任务 `boundRunId` 或实例不支持插话）时，`submit()` 才会按 `canSteer && (mode === "steer") !== invert ? "steer" : "queue"` 重算 `deliveryMode` 并改为发送 `queue`（见下方差距表，保留原设计不迁就实现）。
    2. **显式提交 `steer` 到达 Host（区分“不静默改排队”与“不能保证锁原 Run”）**：
       - **不静默改排队**：请求以 `deliveryMode: "steer"` 到达 Host 后，若该子线程已无可用活跃目标、队列暂停、策略不匹配或驱动明确拒收/未发送（`dispatchDecision` 为 `"rejected"` / `"notSent"`），Host 直接返回 `Runtime:SteerUnavailable`（成员追问无 `auto` 退回，绝不静默改为排队）。前端（[delegation-workbench.tsx:197,218–222](../../apps/desktop/src/components/workbench/delegation-workbench.tsx)、[managed-conversation.tsx:82–96](../../apps/desktop/src/components/workbench/managed-conversation.tsx)）保留草稿并显示错误提示；**仅当用户在当前未卸载组件仍保留该失败尝试时，以相同正文且相同 `deliveryMode` 重试才复用原 `commandId`——改选 `queue` 发送、改动正文或组件重建都会生成新 `commandId`**。
       - **不能保证锁原 Run（现行协议与设计差距）**：因 `followUpBodySchema` 不传预期 `boundRunId`，Host（[runtime-host.ts:190](../../apps/server/src/runtime/runtime-host.ts)、[attempt-control.ts:100–103](../../apps/server/src/runtime/attempt-control.ts)）按 `childThreadId` 选取当前活跃可插话目标；若原 Run A 已结束且同成员的新 Run B 已进入活跃可插话状态，Host 可能把本次 `steer` 投向 Run B，而非必定拒收（见下方差距表，目标设计仍要求避免将针对旧 Run 的插话误投给新 Run）。
    3. **显式提交 `steer` 后送达未知（`Runtime:OutcomeUnknown`）**：Host 已向驱动发起 `steerTurn` 但遭遇 15 秒超时、断连或非明确拒收/未发送错误时，[attempt-control.ts:122](../../apps/server/src/runtime/attempt-control.ts) 抛出 `Runtime:OutcomeUnknown`，[queue-store.ts:38–44,167](../../apps/server/src/persistence/runtime/queue-store.ts) 将该输入记为 `deliveryMode: "queue"` 但**保留 `targetRunId`**、写入 `Runtime:OutcomeUnknown` 错误并**暂停该子线程队列**（详见 [02 中断恢复](02-runtime-and-providers.md#发送原生回合与中断恢复)）。因仍绑定 `targetRunId` 且队列暂停，原 Run 结束不会自动重发，同 `commandId` 重放持续返回 `Runtime:OutcomeUnknown`，须由用户核对后取消该项或显式 `resumeThread` 解除 `targetRunId` 并恢复队列（注意前端改选 `queue` 重发会生成新 `commandId`，改发前须先核对现场）；且“插话已受理”不代表模型已采纳纠偏。
    - *验证边界*：服务端已有单测覆盖 `Runtime:SteerUnavailable`（如 `delegation-control-plane-sse.test.ts`、`sqlite-persistence.test.ts`）；**`Runtime:OutcomeUnknown` 路径尚无已证实的单测覆盖，成员面板上述三条路径的实页端到端行为亦属待实测**。

### 历史与多轮追问

- 解除单子线程单委派限制：用户或父 Agent（经 `agent_follow_up`）可在同一托管子线程连续追问或返工，每次追加建立新的任务与运行关联，**不覆盖旧任务与旧成果**。
- 成员列表按子线程展示最新任务状态；追溯同成员更早的任务与结果须从主对话原任务行进入。
- 用户手动修改工作区文件后，须重新核对实际差异与基线再决定续做或复验，不因此新增审批状态机。

### 目标差异提示契约

每次委派同时保存 `requestedTarget`（发起请求目标）与 `actualTarget`（实际执行目标）。架构契约要求：**当实际目标与请求目标存在差异时应明确向用户提示，目标未知时如实显示未知而不猜测；主界面不常驻句柄、权限徽章或内部消费术语**。

## 消费与采纳

子任务生命周期严格区分五个独立事实，任何一步都不能向前或向后互相推导：

1. **子运行结束**：绑定 Run/Attempt 落终态，结果正文/引用或失败原因落账；
2. **报告可读**：桌面用户可只读查看报告（`readonly_view`），**用户浏览绝不写入 `readAt`，不推进 `consumptionState`（保持 `awaiting_read`）**；
3. **父级已读（`processing`）**：父 Agent 通过 MCP `agent_read_result` 读取后，Host 写入 `readAt` 与 `readByRunId`；
4. **父级已消费（`consumed`）**：[delegation-store.ts](../../apps/server/src/persistence/runtime/delegation-store.ts) 仅在**与 `readByRunId` 相同的那一次父 Run 最终达到 `status = "succeeded"` 时**才核销 `consumedAt` 与 `consumedByRunId`。若该父 Run 读完后失败、取消或中断，结果保持**未消费**并保留重读入口；
5. **主 Agent 采纳与业务验收分开**：即使已消费，也不等于主 Agent 采纳了成员结论，更不等于业务验收通过（[INV-05](README.md#全局架构公理architectural-invariants)）；主 Agent 须核对当前候选并向用户说明采纳情况、未决项与证据。

## 设计与实页差距（不迁就实现）

遵循工程规范，以下保留**目标架构/设计契约与当前实页的已知差距**，不修改契约迁就现有实现；任何涉及布局、默认折叠或待办入口的修正须先经同构 Story 人工签字再接线：

| 事项 | 目标设计 / 契约要求 | 当前实页现状（As-Is） | 归属与依据 |
| --- | --- | --- | --- |
| **已选插话提交前重算退回队列** | 用户显式选择插话后，条件失效时应拒绝或提示由人决定，**不得静默变更发送意图为 `queue`** | [delegation-workbench.tsx:191–221](../../apps/desktop/src/components/workbench/delegation-workbench.tsx) 在快照未就绪或有待办时以 `locked` 直接拦截提交；但若未 `locked` 且 `canSteer` 在提交前变 `false`，`submit()` 会实时重算并改发 `queue`（改选队列亦生成新 `commandId`，仅同文同模式且组件仍保留失败尝试才复用）；实页端到端及 `OutcomeUnknown` 链路均**待实测** | [delegation-workbench.tsx](../../apps/desktop/src/components/workbench/delegation-workbench.tsx) · [managed-conversation.tsx](../../apps/desktop/src/components/workbench/managed-conversation.tsx) |
| **追问插话未锁定原 `boundRunId`** | 显式 `steer` 不静默改排队，也不应将针对原 Run 的插话误投给同成员后续启动的新 Run | 成员追问仅支持 `queue`/`steer`（省略为 `queue`，无 `auto`），Host 无可用目标时返回 `Runtime:SteerUnavailable` 不静默改排队；但 `followUpBodySchema` 不传预期 `boundRunId`，Host（[runtime-host.ts:190](../../apps/server/src/runtime/runtime-host.ts)）按当前活跃 `steerTarget` 选择，原 Run A 结束且同成员新 Run B 已活跃时可能投向 Run B，并非必拒 | [thread-contract.ts:147](../../packages/contracts/src/runtime/thread-contract.ts) · [runtime-host.ts:190,320](../../apps/server/src/runtime/runtime-host.ts) |
| **目标差异提示** | `requestedTarget ≠ actualTarget` 时在界面明确提示差异，未知不猜测 | 成员详情选择器展示 `actualTarget`（缺失标未知），未派发条展示 `requestedTarget`，尚未在任务行或成员头并列高亮两者差异 | [delegation-inline-card.tsx](../../apps/desktop/src/features/thread/delegation-inline-card.tsx) · [delegation-workbench.tsx](../../apps/desktop/src/components/workbench/delegation-workbench.tsx) |
| **父队列成员通知按钮** | 父队列中的 `delegation_result` 不提供普通消息的编辑或提拔插话入口 | [queue-tray.tsx](../../apps/desktop/src/features/thread/queue-tray.tsx) 仍可能渲染普通队列操作；点击后由 Host 返回 409 `Runtime:QueueConflict` 并映射通用提示 `queueChanged` | [runtime/DOCUMENTATION.md](../../apps/server/src/runtime/DOCUMENTATION.md#mcp-目标发现与结果读取) |
| **宽屏浮卡收起与分栏调宽** | 降低协作噪音且不遮挡待办入口 | 宽屏关闭成员详情回成员浮卡，当前不能整体收起浮卡；成员详情分栏固定比例（`42%` / `max-w-[680px]`），不支持像右侧文件检查器那样拖拽调宽 | [ui-design/README.md#成员协作](../../ui-design/README.md#成员协作) |
| **消费状态与 Story 摘要** | 消费核销以 Host 账本为准，桌面不臆测采纳 | 桌面任务行不直接展示消费状态；Story 截图中的「计入上限」等辅助摘要并非实页必现字段 | [m1.8-scenario-knowledge.md](../work/m1.8-scenario-knowledge.md) |

## 共享工作底稿

**当前实现（F5-A / F5-B / F5-C）**：[Host 与 MCP](../../apps/server/src/runtime/DOCUMENTATION.md#working-board-读写与恢复)已接入 SQLite 修订、授权目录、按块读写和只读投影。普通和子线程只获得底稿工具，不能据此调用委派或历史工具。[工作台](../../apps/desktop/src/features/thread/DOCUMENTATION.md#父子线程如何恢复)在单人和协作主对话中展示同一份只读底稿。

每个主线程默认有一份 Working Board，单人可用，授权直属子线程共享同一份。它随主线程保留，不随执行者更换而重建，也不按子线程生成摘要。默认可用不要求每轮填写；空白时仍能直接委派和交付。

| 想回答的问题 | 权威记录 | 严禁据此推断 |
| --- | --- | --- |
| 用户原话与插话送达顺序 | 线程输入、运行事件与可读原生记录 | 底稿提要就是原话、送达就是采纳 |
| 谁在运行、哪次交付了什么 | 委派账本、Run/Attempt 与结果引用 | 成员空闲就是验收通过 |
| 当前共识、被否方案与待答问题 | 可纠正的底稿条目及来源位置 | 写入建议就是用户决定、写底稿就是唤醒 |
| 准备实施的范围与验收 | 用户实施授权及适用的 Plan、工作项版本 | 计划确认就是写授权、底稿自动改写 Plan |

### 谁能读写

用户在[右侧悬浮窗](03-workbench-and-tools.md#从原线程派发开发)只读，通过对话更正。父 Agent 维护授权范围内的全部内容，区分建议、用户决定、反例与待答问题。子 Agent 只能新增和更新自己的贡献，不能覆盖父级决定或他人记录。可见范围分主线程、指定成员和本次协作共用。未分享的子线程材料留在原处。

Host 从当前运行身份和父子关系定位 Board，每次读写及事件分发均检查身份、范围与来源权限。撤权后停止分发并从视图移除受限内容。不得存入凭据、私有推理或整段原生历史。访问 Board 不授予派工权或其他线程历史读取权。

### 分块维护，整篇阅读

- `board_read` 按需读取目录、指定块或游标之后的变化；`board_write` 新建或更新独立 Markdown 块。无固定模板，界面合成一篇文档，不做无限画布。
- Host 在 SQLite 中按请求标识去重，更新按块校验 `baseRevision`（CAS）。不同块可分别提交，同块版本冲突返回当前版本，调用者重读合并后再提交，不用 Yjs。SSE 只刷新授权视图，不广播给模型、不唤醒线程。
- 修订保留作者、可见范围、来源位置、替代关系和各来源线程已核对的位置。决定只引用一个明确的主线程用户输入。即使更正尚未写入底稿，Host 也按已派发用户输入的 F1 受理顺序要求核对；核对到新输入不等于它重新批准了旧决定。已用过的旧依据不能借新块复活，替代决定须有更晚依据。父 Agent 负责核实原意与替代对象，争议并列待核。见[读写与恢复](../../apps/server/src/runtime/DOCUMENTATION.md#working-board-读写与恢复)。
- 底稿游标记录写入和成员权限变化，块修订只记录写入。替代目标转私有或恢复共享时，同时刷新仍可见的关联块。父级跨过协作关闭或恢复时，按当前授权重发涉及成员的块。读者即使看到相同修订号，也要整块替换缓存，并替换各线程的核对位置。

### 何时维护

[MCP 会话指引](../../apps/server/src/mcp/mcp-session-registry.ts)提示 Agent 在目标或决定改变、出现关键证据或反例、准备交接时主动增量整理，不强制逐轮调用。需要对方立即行动时仍通过定向消息或任务结果传达。写入不构成授权、派工或计划变更。

不逐轮注入全文。当前不依赖压缩钩子，也不把用量当作压缩事件。协作主线程恢复时按每个获授权线程自己的核对位置[回查遗漏与更正](02-runtime-and-providers.md#线程历史索引与回查)，单人和子线程不增加历史工具，原话缺失时求证；不另开模型回合补写。
