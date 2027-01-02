# 02 运行核心、可选研发流程与 Agent Provider

运行核心负责受理、派发与恢复；[09](09-orchestrator.md)解释成员关系，[03](03-workbench-and-tools.md)解释工作台交互，[05](05-project-management.md#候选检查与证据契约)定义专业流程的验收依据。
[返回总览](README.md) · [现行运行代码入口](codebase-domain-map.md#运行与恢复) · [运行时模块说明](../../apps/server/src/runtime/DOCUMENTATION.md)。

## 默认直接执行，工作台按需启用

普通对话默认直接由 Agent Provider 执行，不创建阶段合同或强迫绑定工作项（遵循 [INV-02](README.md#全局架构公理architectural-invariants)）。Bug 排查、验证、解释与调查均可直接完成；根线程默认允许[按需委派](09-delegation.md#会话角色与对象范围)，研发流程另行启用。项目规则、文件权限、凭据保护与危险动作确认在所有模式下统一生效。

**约束（Non-Goals）**：
- 打开文档、切换视图或使用检查器不启动研发流程；
- 只授权验证时不执行修复，请求修复时不强迫进入完整阶段流。

## 领域对象与身份

先分清**当前已落地对象**与**后续目标对象**：

| 阶段 | 对象 | 身份与职责边界 |
| --- | --- | --- |
| **当前实现（As-Is）** | `Project` / `WorktreeSlot` | 登记的本地项目范围与检出目录槽位；通用对话（`project = null`）运行于独立非 Git 目录 `<stateDir>/scratch`（[ADR 0014](../decisions/0014-lazy-thread-launch-draft-reuse-and-settle.md)） |
| **当前实现（As-Is）** | `Thread` / `ThreadInput` | 持续对话单元（首发受理后晋升为线程）与持久化输入（用户输入、续跑指令或成员结果通知 `delegation_result`）；事件流以单线程 `thread_events.seq` 为唯一游标（[ADR 0018](../decisions/0018-inbox-continuation-and-causal-timeline-kernel.md)） |
| **当前实现（As-Is）** | `Run` / `Attempt` | `Run` 记录 Host 编排执行（同线程至多 1 个活跃 Run）；`Attempt` 记录该 Run 的一次具体派发及可空的原生回合引用。**显式重试提交新输入，排队时可暂时没有 Run；不向旧 Run 追加 Attempt** |
| **当前实现（As-Is）** | `ProviderInstance` / `ThreadProviderBinding` | 驱动实例与按 `(threadId, instanceId)` 独立登记的原生会话引用（`providerThreadId`）；对话正文归执行器原生会话（[ADR 0007](../decisions/0007-knowledge-and-native-session-ownership.md)） |
| **当前实现（As-Is）** | `PendingRequest` / `Delegation` | 执行器等待人/父级处理的 `approval` 或 `user_input` 请求；M1.7 托管父子委派账本（详见 [09 编排底座](09-orchestrator.md)） |
| **当前实现（M1.8）** | `WorkingBoard` / `AgentPreset` / `Crew` | [底稿](09-collaboration.md#共享工作底稿)按主线程和可见范围读取；[预设与组合](09-delegation.md#执行预设与计划派发)按稳定 ID 引用，不授予执行权限 |
| **目标扩展（Later）** | `Environment` / `WorkItem` / `DevelopmentFlow` / `DocumentRef` / `CandidateRef` / `CheckExecution` / `EvidenceRef` / `Decision` | 多执行机 `Environment` 归 Later 协作；阶段流、候选证据与结构化决定归 Later Workbench/Knowledge。当前回环 Host 的 `local` 作用域不是成员或 `Environment` 认证主体 |

## 发送、原生回合与中断恢复

![输入、执行与恢复状态流：命令判重受理、单车道排队与插话、Run/Attempt 派发、断线补读与重启收口](diagrams/runtime-execution-recovery.png)

[运行机制图](diagrams/runtime-execution-recovery.svg) · [Mermaid 源](diagrams/runtime-execution-recovery.mmd) · [核心图示总览](diagrams/index.html)

### 1. 命令受理与幂等判重（当前实现）

Host 在固定 `local` 作用域内按 `commandId` 查 `command_receipts`：
- **载荷指纹**：[续发](../../apps/server/src/runtime/send-message.ts)覆盖 `threadId`、原始 `prompt`（含空白）、归一化 `deliveryMode`（默认 `auto`）、有序 `attachments`、显式 `policy`（`runtimeMode`、`interactionMode`）、显式 `selection`（`instanceId`、`model`、有序 `options`）、显式 `collaborationEnabled`、有序 `references[].threadId` 与 `delegationTarget`，指定插话目标时还包含 `expectedRunId`。[首发](../../apps/server/src/runtime/launch-thread.ts)若选主预设还包含 `mainPresetId`，以 `launch` 标记及原始 `binding`（`projectId`、`worktreeId`、`isolateWorktree`）替代 `deliveryMode`。两者都计入非空 `promptFragments` 与有序 `executionMentions`（含整组重试的 `expectedPresetIds`）。同文不同点名不是同一载荷。均不把 Host 解析后的默认模型、有效策略或实际 checkout 写入指纹。
- **重放与冲突**：回执未知时，必须以原 `commandId` 与冻结载荷重放：已受理返回原回执或已记录的插话错误，不重复派发；同键异载荷报 `commandConflict`。
- **显式重试不是重放**：用户明确要求对已失败回合“再执行一次”时，提交的是**新的意图、新 `commandId` 与新 `ThreadInput`**，由 Host 调度新 Run；Attempt 只记录某次 Run 的派发事实，不得向旧 Run 追加 Attempt 冒充重试。整组 Crew 重试需要原名单，缺失时只允许核对已受理命令的回执。客户端保存边界见 [thread/DOCUMENTATION.md](../../apps/desktop/src/features/thread/DOCUMENTATION.md#刷新前后还能重放同一命令吗)。

### 2. 排队、插话与取消（当前实现）

- **单车道受理**：Host 先在事务外核对绑定、模型、权限与待确认请求（有未决 `PendingRequest` 时阻止新发送，已排队项保留），再在 `BEGIN IMMEDIATE` 写事务内复核。真实排队写入 `thread_inputs`，回执返回 `inputId` 和 `runId: null`，轮到队首再预检并创建 Run。首发与空闲续发直接在受理事务中创建 Run，回执带运行编号。尚未启动的 Run 不属于可编辑待发输入；重放旧命令仍返回原始回执。
- **插话（Steer）与送达未知**：支持插话且策略匹配时，可将新输入投向当前活跃 Run（不建新 Run）。显式 `steer` 无可用目标时拒绝（`Runtime:SteerUnavailable`），不静默转排队；`auto` 无插话目标时，仅在存在真实排队条件时落入队列。明确未送达时直接插话标取消、队列提拔项解除目标绑定保持排队；**超时、断连或重启时发现送达未知，Host 保留 `targetRunId`、标 `Runtime:OutcomeUnknown` 并暂停队列**，原 Run 结束不会自动重发，须由用户核对后取消暂存，或在允许恢复的普通线程显式恢复队列，解除原目标绑定后按队首重新调度。取消暂存不撤销可能已发生的投递；历史仍记 `unknown`，不记 `withdrawn`。
- **成员通知队列边界**：父线程队列中的 `delegation_result` 禁止按普通消息编辑或提拔为插话（返回 409 `Runtime:QueueConflict`）。
- **取消投递 ≠ 原生终态**：取消投递 ACK 只代表中断请求已发出，不等于执行器已停下；Host 仍等待原生终态或超时/重启收口。

### 3. Run / Attempt 与原生回合（当前实现）

Run 描述 Host 编排状态，Attempt 记录单次派发并挂接可空的原生回合引用与观察字段（当前单 Attempt 对应单回合；未确认结束不写原生结束时间）。原生回合结束不自动等于 Run 结束（必要结算/后处理完成后 Run 才终结）；编排失败或事件通道断开不反推外部动作失败，也不新增 `Run.unknown` 状态。

**领取有两条路径**：已有 queued Run 经 [claimNext](../../apps/server/src/persistence/runtime/execution-store.ts) 领取；尚无 Run 的队首输入（含合格的自动续跑）经 [finishPreflight](../../apps/server/src/persistence/runtime/queue-store.ts) 建 Run，资源可用时直接 dispatched，否则等待领取。两处都可能认领通知。插话进入已有 Run。原轮确认新建的专用续跑 Run 可单独领取，原暂停队列不参与领取。

[会话](../../apps/server/src/runtime/session-entry.ts)可跨 Attempt 复用，但每次调用都重查当前活动绑定。需要工具时，打开 Provider 前申请[挂载资源](../../apps/server/src/shared/ports/session-mount.ts)，成功后绑定会话，打开失败或会话关闭时撤销凭据。复用还要求挂载角色一致、凭据仍绑定当前线程、实例和 Provider 会话。[前缀去重](../../apps/server/src/mcp/mcp-session-registry.ts)限同一 Host、同一注册表内匹配的原生线程和指纹；重启不保证沿用。

### 4. 断线重连与 Host 重启恢复（当前实现）

- **界面断线补读**：单线程快照与游标取自同一数据库读事务；单线程 SSE 按 `afterSeq = throughSeq` 补读，差距超过 500 序号、载荷解码失败或收到 `sync.resync_required` 时重拉快照。对话正文按绑定读回原生历史，高频流式 delta 不逐 token 落库。**刷新与重连只同步事实，绝不重发命令。**
- **Host 重启收口与可选续跑（[ADR 0013](../decisions/0013-t3-restart-recovery-and-process-cleanup.md) · [ADR 0017](../decisions/0017-optional-restart-continuation.md)）**：启动时保留可证实未派发的原排队 Run：输入仍在队列、未预留派发、零 Attempt，且线程和委派仍有效。开关开启时按原顺序重新检查工作区和写锁，关闭时暂停，用户可继续队列或停止原 Run。其余活动 Run 收口为 `cancelled`，缺原生终态的 Attempt 记通道丢失。自动续跑默认关闭；开启后仅对符合资格的原 `running` Run 新建 `continuation: { kind: "restart_auto", sourceRunId }` 输入；遇队列暂停、待处理输入、待答请求、已请求取消、5 分钟 3 次熔断或受管旧进程未确认退出（按工作目录隔离；目录不明时阻断全部）则不续跑。

恢复先结算失联执行、判断自动续跑，再恢复委派。后台消费可早于 HTTP 地址发布。需要 MCP 的任务在地址发布前不领取、不把队首输入提升为 Run。消费跳过该线程，其他无 MCP 的线程仍可执行。发布后重新扫描并核实权限；若监听失败，下次启动核对原排队输入，不重放旧 Run。显式恢复队列放行保留项或队首；确认继续原轮只受理该取消轮的新续跑，不改变原队列暂停。旧的无目标继续仍优先处理队列、无队列才检查最近的失败或取消轮；不能指定[因模块停用受阻的动作](03-workbench-and-tools.md#启停配置在-host-重启后生效)。

## Agent 接入采用 T3 Code 的多驱动路线

Workloom 参考 T3 Code 的多驱动架构，由 Host 通过 `ProviderAdapter` 统一编排会话启动、事件流与中断，各驱动映射到执行器原生协议。执行器直接按自身凭据调用模型服务，Workloom 不建模型网关或模型 API Proxy。

| 阶段 | 驱动 | 接入协议与边界（详细排障见 [providers/DOCUMENTATION.md](../../apps/server/src/providers/DOCUMENTATION.md)） |
| --- | --- | --- |
| **M1.6 已交付** | **Codex** | 原生 `app-server`；支持原生会话恢复、分叉、`auto_review`（[ADR 0029](../decisions/0029-codex-auto-review.md)）与 MCP |
| **M1.6 已交付** | **Pi** | 每活动线程独立 `pi --mode rpc` 进程，显式加载审批策略扩展，会话隔离存于 Host 状态目录 `pi-sessions`；只读/审批属客户端策略而非 OS 沙箱 |
| **M1.6 已交付** | **Antigravity（`agy` / ACP）** | 复用通用 ACP 客户端栈对接 `agy acp`；按实例登记原生 ID 核对 `session/resume`，不开放只读委派执行 |
| **后续按需** | 其他 ACP / SDK 驱动 | 复用同一 `ProviderAdapter` 与能力协商契约，不嵌入第二套宿主运行循环 |

## 能力协商

### 动态驱动能力与策略交集（当前实现）

Composer 与委派派发均动态读取实例快照与适配器 `getCapabilities()`，不硬编码静态模型表：
- **选项与显式拒绝**：仅开放目标真实支持的模型、推理档位与运行/交互模式；显式请求不可用模型或非法选项返回 `Runtime:ModelUnavailable`，不静默降级或顶替。
- **权限交集**：`read-only` 禁写、`approval-required` 写入前询问、`full-access` 仅为本回合授权上限；有效权限始终取 **用户权限 ∩ 项目/槽位约束 ∩ 本次授权 ∩ 适配器能力** 的交集。Codex 的“自动编辑”与“自动”均走 `workspace-write` + `on-request`，差别在于额外权限由人审批或 Codex `auto_review` 裁决（[ADR 0029](../decisions/0029-codex-auto-review.md)）。
- **用量与限额**：Usage 按 Attempt 去重汇总 Run 的输入、缓存读取与输出 Token，区分实报、API 估算与未知（缺失不补零）；账户级 rateLimits 不按线程累加。
- **收尾（Settled）与归档（Archived）**：无活跃 Run 时可标 `settledAt` 释放空闲会话，发新消息即取消收尾；`archivedAt` 线程不可靠发新消息唤醒。
- **独立运行与委派分别协商**：驱动可在独立线程运行，不代表支持 MCP 挂载或强制只读委派；委派能力由 [09 委派与执行](09-delegation.md#3-权限两步强制边界与运行隔离) 单独核验。

### 换驱动与现有绑定的现状差异（重要澄清）

当前 `thread_provider_bindings` 按 `(threadId, instanceId)` 保留原生身份。存在旧绑定不等于覆盖最新讨论。按[上下文选择](#任务恢复与上下文选择)核对复用、补入来源和缺口，再查[投递事实](11-facts.md)。

### Skill 发现与多级目录对齐

*（M1.6 已交付独立线程按实例和目录发现 Skill；空列表只表示本次查询无匹配项。）*

1. **忠实镜像各驱动扫描边界**：Codex、Pi 等原生支持递归或协议上报的驱动直接消费原生结果；Antigravity/Claude Code 等默认单层扫描 `<root>/<skill>/SKILL.md` 的运行时不私自递归伪造可用性。
2. **多级目录清单投影**：对单层扫描驱动支持通过项目清单（如 `.agents/skills.json`）显式暴露二级领域目录或精选 Skill。
3. **流式 Frontmatter 预算保护**：文件系统扫描设条目与字节预算，读至第二个 `---` 即停，不加载整篇正文。

### 委派目标与方法重验

- **M1.7 已实现**：首次探测带超时，重启续跑先等探测完成再核对原模型，不把空快照当模型移除；委派目标列表按父运行模式与适配器能力过滤，派发前在 Host 复核（[ADR 0028](../decisions/0028-delegation-runtime-mode.md)）。
- **M1.8 当前实现**：[执行预设](09-delegation.md#执行预设与计划派发)复用同一校验入口，按真实目标工作树重验模型、档位与 Skill 来源。项目 Skill 使用 checkout 相对路径；旧版绝对路径仅在确认属于父 checkout 时换算。目标驱动须在实际目录发现对应名称、作用域与路径，文件须可读且未越界；父目录未提交、目标驱动不可见或仅同名时均不能替代。用户点名的目标缺项时保留草稿，列明原因与修复入口，不静默删项、安装或改派。父 Agent 自选的目标尚未受理时，可在原授权内重选并记录变化，不替换已受理任务；受理后区分可选、已选择与实际采用，无可靠回执标未知。

### 多模型成本路由（可选策略）

*（Later 目标，尚未实现）*

未来允许按项目为任务类型配置模型倾向（如文档整理用轻量模型、复杂排障用主力模型），但须先按权限、数据出口、必要能力与预算过滤候选，不放宽验证门禁，不静默跨出口换模，不引入模型网关。

## 项目选择与执行绑定

- **当前实现（M1.5–M1.7）**：
  - `project = null` 可直接发起通用对话（`<stateDir>/scratch`）；接入已有目录、新建本地目录（可选 `git init`）、改名、绑定与改绑 WorktreeSlot 均已实现。
  - 槽位当前分支取自 `WorktreeSlotView.git.branch`（非 Git 或分离 HEAD 时可为空）；首发可从选定基准分支创建隔离 Worktree；主目录切换分支拒绝被其他槽位占用的分支；同步分支仅更新本地登记，不执行 `git fetch`；设置页按单槽位定向清理，活跃 Run 期间禁止清理或归档。
  - 线程改绑后，前端先取消在途 `turn-diff` / `inspector-diff` 再失效刷新，防止旧响应覆盖新目录视图。
- **软归档与物理删除**：项目 `status = 'archived'` 与线程 `archived_at` 独立，保留历史引用。撤回窗口过后仍可[从侧栏恢复原线程](../product/README.md#对话与归档)。Host 另有[独立物理删除路径](codebase-domain-map.md#归档与删除)，与软归档目标的差异仍待产品与架构裁决。

## 执行与恢复契约

| 场景 | 必须遵守的契约 |
| --- | --- |
| 正常刷新或重开 Thread | 仅同步 Host 快照、游标与原生历史，**绝不重发上一条消息**（INV-01） |
| 断线或进程中断后重开 | 如实展示中断状态与原生历史缺口；重开页面不等于恢复执行 |
| 回合失败或主动停止后重试 | 显式重试是新输入与新 Run，保留既有成果与检查点 |
| 外部写入或插话结果未知 | 保留未知判断并先对账，严禁因超时或空快照自动重发 |
| 运行期撤权 | 立即拒绝受影响动作并记录撤权，不自动续跑或切驱动绕过 |
| 线程内换模型/实例/驱动 | [重验目标与原生会话](#任务恢复与上下文选择)，不移交旧审批或改变历史归属 |

## 线程历史索引与回查

*（M1.8 F1 `history-lookup` · Host 和 agent_read_thread 已接入，[F1-A](../work/m1.8-f1-a-history-lookup.md) 与 [F1-B](../work/m1.8-f1-b-history-lookup.md) 本地候选已通过独立验真）*

在 [ADR 0018](../decisions/0018-inbox-continuation-and-causal-timeline-kernel.md) 线程账本上提供统一的按需回查接口（不另建聊天全文主库，不依赖 Later Knowledge 索引）：
1. **先看轮次**：按线程分页列出用户请求、实际运行、结果可读性、任务关联与材料入口，区分用户输入、委派说明与系统续跑；`seq` 仅在单线程内有序。
2. **再看输入**：按线程、Run、Attempt 与 `inputId` 取回首条指令及实际送达补充，区分受理顺序与送达顺序，分别呈现排队、拒绝、撤回、送达未知与已送达（送达不等于采纳）。
3. **最后查来源**：在对应驱动实例、原生会话与回合范围内回读原文；缺失或撤权时如实标明可读范围与缺口，不用摘要或界面缓存冒充原文。读取按调用者当前权限裁剪，不启动执行。

[读取入口](../../apps/server/src/runtime/DOCUMENTATION.md#mcp-目标发现与结果读取)的轮次页仅标明原生结果是否可定位，不为列表加载正文。委派首发按子线程首个 Run 识别，追问按独立输入 ID 关联。历史通知保留当时整批绑定，任务列表另报当前绑定。展开时按 Run 内已记录的助手消息 ID 核对正文，已知消息缺失或正文为空时返回缺段。

## 任务恢复与上下文选择

[M1.9](../milestones/M1.9.md) 已实现切换和恢复；以下为恢复要求，第二驱动、压缩与缺段等复验仍归 [A2](../milestones/A2.md)。

主线程与托管子线程均可原地换执行者，但同一线程仍至多 1 个活跃 Run：
- **生效边界**：明确切换从哪次输入生效；未结算运行先等结束或由人中断核对退出，待发输入保留原目标，原 Run/Attempt 与委派归属不变，其他线程照常运行。同人追问、换人新委派；[旧接管](09-orchestrator.md#交付责任接管)只供追溯。
- **目标重验**：即使同驱动调整模型/档位也须复核原生会话兼容性、checkout、权限、Skill 与材料；不满足时留住草稿，不继承旧审批。
- **原生会话复用优先于盲目新建**：
  - 同问题继续且驱动实例、工作副本、原生身份与范围兼容时，**优先复用原生会话**，只补充变化与下一步；
  - 跨驱动、原生会话不可恢复、独立复核或旧方案已被否定且干扰判断时，在授权内新建会话并明确告知用户是新上下文（不复制原生私有推理）。
- **增量上下文装配与压缩差异**：重建上下文时先查原任务与未决动作，再读适用[共享工作底稿](09-collaboration.md#共享工作底稿)，按各线程已核对位置补读遗漏与更正，最后回查关键原话与候选证据；无底稿则直查线程索引。日常维护不依赖压缩通知。可用的上下文用量只作提前整理提示，不推断精确压缩时点。区分驱动压缩能力：仅在驱动证实支持阻塞式压缩前时机时才可趁机整理，仅发事后通知或无通知/断线时均从持久记录重建，不为补摘要擅开模型回合。

## 本次任务采用记录

*（M1.8 F3-B 已接线目标/预设快照与逐项 Skill 采用回执；Later Workbench `DocumentRef`/`EvidenceRef` 扩展仍待落地）*

随 Run 记录本次实际采用的目标与规则 `DocumentRef`、Skill 来源/修订及选择理由、必要检查及缺项、执行前提（不含凭据明文）。默认方法变更从下一回合生效，不改写历史 Run；采用记录不替代业务决定或权限裁决。

## 候选、检查与证据契约

见 [05 · 候选、检查与证据契约](05-project-management.md#候选检查与证据契约)。

### CandidateRef 标识实际被检查的输入

见 [05 · CandidateRef 标识实际被检查的输入](05-project-management.md#candidateref-标识实际被检查的输入)。

### 检查复用现有工具执行

见 [05 · 检查复用现有工具执行](05-project-management.md#检查复用现有工具执行)。

### 证据适用性与完成时校验

见 [05 · 证据适用性与完成时校验](05-project-management.md#证据适用性与完成时校验)。

## 研发工作台中的开发流程

见 [05 · 研发工作台中的开发流程](05-project-management.md#研发工作台中的开发流程)。

### 结构化决策卡片

见 [05 · 结构化决策卡片](05-project-management.md#结构化决策卡片)。

### Dev 完成以必要检查证据为门禁

见 [05 · Dev 完成以必要检查证据为门禁](05-project-management.md#dev-完成以必要检查证据为门禁)。

> 历史流程图 `diagrams/delivery-flow.*` 已退出默认架构入口并留存于 [图示目录](diagrams/README.md#历史图存档保留证据退出默认入口)，当前执行与恢复语义以本文图与正文为准。
