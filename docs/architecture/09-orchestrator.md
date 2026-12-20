# 09 多 Agent 协作编排底座

**阶段与现状分界**：
- **已交付底座（M1.6 / M1.7 `shipped`）**：[ADR 0018](../decisions/0018-inbox-continuation-and-causal-timeline-kernel.md) 单车道运行内核（L0）与 [M1.7](../milestones/M1.7.md#交付记录) 单 Host、单层（`max_depth = 1`）、纯异步星型托管委派 35 项核心能力（产品候选 `9620271b` 已独立验真交付，含 8 个 Host 本地 MCP 协作工具、共享目录单活跃写 Run 互斥、独立 Worktree 并行开发、子级追问、L0 待办复用与成员协作工作台实页接线）。
- **已交付扩展与前置地基（M1.8 `shipped` + M1.9 R1–R7 地基重构）**：[M1.8](../milestones/M1.8.md) 已完成 [F1 历史回查](02-runtime-and-providers.md#线程历史索引与回查)、F2–F6 核心能力（执行预设与 Crew、两步目标与 Skill 重验、当前父线程内续问、共享 Board 与请求键查账）及阅读位置恢复，6 项长路径实机与体验终审承接至 [A2](../milestones/A2.md)，3 项长期治理议题剥离至 [Governance](../milestones/Governance.md)。[M1.9](../milestones/M1.9.md) 已收口 R1–R7 前置地基重构（SQLite v15 结构化存储、`promptFragments` 单真值、两阶段目标解析拆层、前后端职责边界收敛与 Crew CRUD）；其核心特性（主/子线程执行者切换、上下文恢复与明确责任接管）仍为草案待校准（依据 [ADR 0032](../decisions/0032-agent-led-orchestration.md) 与 [ADR 0031](../decisions/0031-thread-work-context-and-continuity.md)）；[A2](../milestones/A2.md) 为编排器完成后的人工终审（[ADR 0026](../decisions/0026-project-review-policy.md)）。

**从一个人和一个主线程开始。** 人可直接指定执行者，也可授权主 Agent 在限定范围内分工；简单问题直接答，值得并行时才增加成员。Host 管身份、权限、执行、回执、写互斥与恢复；人和 Agent 决定如何调查、何时转实施、用哪些 Skill、如何判断交付。

- 查委派、预设与底稿工具的挂载范围、动态目标、权限边界、文件可读性与取消清理 → [09 委派与执行](09-delegation.md)
- 查提问与审批、父唤醒与状态事件、插话资格、消费采纳、工作底稿与实页差距 → [09 协作与成果](09-collaboration.md)
- 查 M1.7 历史对标（A–G）、M1.8（H/I）与 M1.9（J）分期场景 → [09 子代理验收矩阵](09-subagent-matrix.md)

## 审查复用普通委派

用户和项目规则决定是否需要审查、独立性与通过标准。需要独立判断时，主线程派发新会话交付原要求、待查对象与必要引用；返工交回原成员；不需要审查的普通任务直接交付。预设、Crew 和角色均不插入强制步骤；Host 只核对授权、记录运行与结果，不判定业务合格。Workloom 本仓自身的独立验真、Desktop 4A 与 UI 人工签字要求照常执行。

## 定位与架构公理边界

跨线程协作严格遵守 [总览全局公理](README.md#全局架构公理architectural-invariants)：

- **INV-01（单协调中心）**：Host 持有父子谱系、槽位、写互斥、取消裁决与结果归属；前端重连按父/子各线程各自的 `throughSeq` 独立追平，不重发命令。
- **INV-02（委派按需发生、默认可追溯）**：简单单人问题直接答复、不自动建团队；主线程默认允许按需调用 Workloom 可追溯委派（无需额外设置开关或审批，也不靠关键词强制派发），显式传入 `collaborationEnabled: false` 或托管子线程（`max_depth = 1`）严格禁用委派并隔离驱动原生子代理。M1.8 的线程 Board 默认可用，读写能力与委派权限分开，不自动注入内容。
- **INV-03（事实各有来源）**：`host-state.db`（SQLite v15）保留输入、回执、运行关联、委派账本、待决请求、预设/Crew 与底稿修订；其中 `thread_inputs` 以结构化列（`prompt_fragments_json`、`execution_mentions_json`、`main_preset_json`）持久化提示片段、点名与主预设事实，`delegations` 以结构化列（`preset_source_json`、`adoption_snapshot_json`、`adoption_settled_json`）持久化预设来源与采用账本，不再借用系统事件标记字段保存状态。对话正文归 Provider 原生会话；代码与文档以实际工作区和 Git 为准。不自动改写 Plan，不另建平行文件总线。
- **INV-04（人的决定）**：业务取舍由人决定；原生审批与敏感问题仅由有权用户对单笔有效请求裁决，父 Agent 仅可按已有决定回答非敏感普通提问。
- **INV-05（协作完成 ≠ 业务验收）**：成员空闲、任务返回、复核通过或父级已消费通知均不自动代表任务完成、主 Agent 采纳、业务验收通过、关闭 Issue 或发布。

## 总体架构与三层分层

下图展示完整三层目标架构。普通对话直接走 L0；仅当显式启用协作时经统一门面调用 L1（M1.7 已落地 L0 + L1 核心托管委派，M1.8/M1.9 在同层扩展预设、索引、底稿与续接）：

```mermaid
flowchart TB
    U["L2 · 分工策略<br/>人与主 Agent · 按需用 Skill<br/>（M1.8 扩展：预设 / 计划 / 底稿）"]
    U -->|普通对话（底稿可用，无委派工具）| K
    U -->|显式协作（委派与预设工具 / 桌面入口）| H
    H["L1 · Host 协作编排（OrchestrationFacade / DelegationKernel）<br/>鉴权、槽位、动态目标、单活跃写互斥、取消 CAS 与结果归属"]
    H -->|托管子线程| K
    H <--> D[("host-state.db (SQLite v15)<br/>thread_inputs · runs · attempts · thread_events<br/>delegations · delegation_audit_events<br/>agent_presets · crews · board_revisions · board_access_cursors")]
    K <--> D
    H -->|并行写隔离 & 决策复用| X["独立 Git Worktree + L0 PendingRequest"]
    K["L0 · 单车道运行内核<br/>命令幂等、队列/插话、事件游标与恢复"]
    K --> A["ProviderAdapter（Codex / Pi RPC / Antigravity ACP）"]
    K <--> W["Worktree / 项目工作区"]
```

## 协作生命周期与消息游标流转

以下各细则由专项正文唯一维护（保留原有锚点以便历史 ADR、里程碑与工作项直达）：

| 专题 | 唯一维护位置 |
| --- | --- |
| <a id="执行预设与计划派发"></a>执行预设与计划派发（M1.8） | [09 委派与执行 · 执行预设与计划派发](09-delegation.md#执行预设与计划派发) |
| <a id="成员索引与复用"></a>成员索引与复用（M1.8） | [09 委派与执行 · 成员索引与复用](09-delegation.md#成员索引与复用) |
| <a id="托管任务与原生成员"></a>托管任务与原生成员（M1.7 已交付核心） | [09 委派与执行 · 托管任务与原生成员](09-delegation.md#托管任务与原生成员) |
| <a id="只读委派与结果回传"></a>只读委派与结果回传（M1.7 已交付） | [09 委派与执行 · 只读委派与结果回传](09-delegation.md#只读委派与结果回传) · [消费与采纳](09-collaboration.md#消费与采纳) |
| <a id="共享工作底稿"></a>共享工作底稿（F5-A 读写，F5-B 主动维护与只读界面） | [09 协作与成果 · 共享工作底稿](09-collaboration.md#共享工作底稿) |
| <a id="成员通信与人工决策"></a>成员通信与人工决策（M1.7 已交付） | [09 协作与成果 · 成员通信与人工决策](09-collaboration.md#成员通信与人工决策) |

### 责任、状态与唤醒三条硬语义

1. **责任归属不隐式转移**：主线程默认承担整合、验证与答复责任；派发任务、查看成员或切换执行者均不转移交付责任。
2. **终态单库裁决且不可复活**：状态从 `delegations` 与绑定运行记录读取，区分一次任务结束与子线程能否继续追问；取消终态不可被迟到回执或重连覆盖。
3. **状态事件与父唤醒分离**：生命周期状态变化只刷新视图，不启动模型回合；结果与普通提问通过父线程可恢复输入队列唤醒父级（同批可合并唤醒，各自身份独立），严禁 `steer` 强插活跃或待审批父 Turn；读历史、看报告或写底稿均不触发唤醒。

### 主执行者切换与任务续接

*（M1.9 草案待校准 · 依据 [ADR 0032](../decisions/0032-agent-led-orchestration.md) 与 [ADR 0031](../decisions/0031-thread-work-context-and-continuity.md)）*

用户可在主线程或受托子线程原地更换执行者：按[02 任务恢复与上下文选择](02-runtime-and-providers.md#任务恢复与上下文选择)决定复用兼容原生会话还是显式新建会话，不改写旧任务归属、不重派在途成员、不将只读调查扩权为开发、不迁移旧审批。仅当用户明确把某项交付交给另一线程时才触发下述接管。

### 交付责任接管

*（M1.9 草案待校准）*

主线程离线时优先核对原运行并回到原线程；确需由另一线程接手时：
1. 人明确指定接手线程与工作范围；接手者先核对候选、未决外部操作、待答请求与在途成员（原写者状态不明时只读核查，不启动第二个写者）。
2. Host 以原责任关联与当前基线作条件更新登记交接（记录原线程、接手线程、范围、操作者与时间）；同一范围并发接管仅一次生效，不继承旧审批、不自动重派子任务。
3. 后续成果由新责任线程汇总；旧线程迟到回执只归入原执行，须经新责任线程核对后才可引用，绝不恢复旧写权或覆盖新进展。跨 Host 的 Git 交接由指定集成人核对，不声称跨机锁。

## 核心机制设计

| 机制专题 | 唯一维护位置 |
| --- | --- |
| <a id="1-进程与资源原语去角色白名单可配深度与诚实错误码"></a>1. 进程与资源原语：委派工具、参数纠错、动态目标与错误码 | [09 委派与执行 · 第 1 节](09-delegation.md#1-进程与资源原语去角色白名单可配深度与诚实错误码) |
| <a id="2-交接材料与条件更新取消"></a>2. 交接材料、文件可读性与条件更新取消 | [09 委派与执行 · 第 2 节](09-delegation.md#2-交接材料与条件更新取消) |
| <a id="3-权限两步强制边界与运行隔离"></a>3. 权限两步强制边界与运行隔离 | [09 委派与执行 · 第 3 节](09-delegation.md#3-权限两步强制边界与运行隔离) |
| <a id="4-生命周期信号与父级通知"></a>4. 生命周期信号、父唤醒与撤回 | [09 委派与执行 · 第 4 节](09-delegation.md#4-生命周期信号与父级通知) |
| <a id="5-产物插话与人工决定"></a>5. 产物、插话资格与人工决定 | [09 协作与成果 · 第 5 节](09-collaboration.md#5-产物插话与人工决定) |

### 6. 全工作台接入协议、多模型落地路径与验证对齐

- **统一门面与插件扩展边界（[ADR 0004](../decisions/0004-optional-plugin-composition.md)）**：桌面 oRPC、Host 本地 MCP 与未来可选工作台共享同一 `OrchestrationFacade` 门面。父线程快照携带委派摘要，打开成员时按 `childThreadId` 独立订阅子线程 SSE，手动取消与 `agent_kill` 共用同一 CAS 裁决路径。产品阶段定义交付物，不向内核注入状态机。
- **跨端契约与同步机制（纠正旧称）**：跨端快照、消息、待决请求与命令统一定义于 `packages/contracts` 的 **oRPC + Zod**（[ADR 0009](../decisions/0009-orpc-zod-protocol-contracts-and-boundaries.md)），Effect 仅用于服务端基础设施。**控制态采用「快照 + 单线程 `thread_events.seq` 单向 SSE + 命令幂等键（`commandId` / `requestKey`）与 `host-state.db` 条件更新（SQLite CAS）」——系统并没有跨全部命令的统一 `version` 乐观锁字段**，高频文本 delta 不逐 token 落库。
- **验证边界**：桌面成员协作工作台沿用 [ADR 0012](../decisions/0012-desktop-verification-without-test-suite.md) 与 [ADR 0015](../decisions/0015-ui-engineering-contract-and-isomorphic-storybook.md) 的同构 Story 人工签字 + 4A 流程；后端微内核的取消/迟到回执、同号待办竞答、重连补读与合并唤醒在核心包写测授权下由确定性 Vitest 锁住语义。

## 分阶段落地路线

交付状态以 [ROADMAP.md](../../ROADMAP.md) 与 [里程碑目录](../milestones/) 为唯一来源：

| 阶段 | 状态 | 核心能力边界 |
| --- | --- | --- |
| [M1.6](../milestones/M1.6.md) | 已交付 | 三驱动独立执行、统一输入与按目标发现 Skill；不挂载协作工具 |
| [M1.7](../milestones/M1.7.md) | 已交付（`9620271b`） | 单层纯异步星型托管委派 35 项：8 工具 MCP、自主/点名派发、权限与工作树隔离、追问、L0 审批复用与成员工作台实页 |
| [M1.8](../milestones/M1.8.md) | 已交付（`shipped`，实机/体验项承接 A2） | 线程历史回查、执行预设与 Crew、两步目标/Skill 重验、当前父线程内续问、共享 Board、请求键查账与阅读位置恢复；3 项治理议题转入 [Governance](../milestones/Governance.md) |
| [M1.9](../milestones/M1.9.md) | 地基重构收口 / 草案待校准 | 已收口 R1–R7 前置地基重构（SQLite v15 结构化存储、`promptFragments` 单真值、目标解析拆层与 Crew CRUD）；主/子线程执行者切换、跨压缩上下文恢复与显式交付责任接管待校准 |
| [A2](../milestones/A2.md) | 后续人工终审 | 达到下述完成条件后，由人在真实项目中完成讨论与研发交付两条终审路径 |

### 编排器完成条件

[M1.9](../milestones/M1.9.md) 完成、进入 [A2](../milestones/A2.md) 前，须以可复验集成候选贯穿四条闭环（已有适用证据可复用，候选变更仅重验受影响路径）：
1. 无 Plan 的持续讨论可独立交付；主/子线程换执行者或多次压缩后回到最新指示，旧假设不复活，无底稿仍可续做；
2. 直接派发与按 Plan 派发均可完成授权开发、原成员返工、独立复核与集成，核对[矩阵](09-subagent-matrix.md)全部适用场景；
3. 在途切换或显式移交后，未决请求、活跃写者、成员与迟到回执归属唯一，重连不重复派发；
4. 并行成员权限与结果不串用，结束/失败/取消仅释放本次托管资源，完成不等于检查通过或人工验收。

### 后续能力按收益选择

以下均为**不排期**待讨论项，不作为 M1.7–M1.9 或 A2 的完成条件：
- 网状信箱 / 复核者直返、公共频道与提及唤醒、自动蜂群动态组队；
- 停滞监控、预算告警与自动路由、跨项目长期 Bot 身份与记忆；
- 矩阵延后项：`C13` 远端派发、`D4/D5` 嵌套派发收敛、`E4` 私密输入、`A2–A4/B4` 原生代理与工作流分组；
- **已明确淘汰（不实施）**：`D3` 45s 阻塞等待、外部 CLI 代次写租约（fencing token 物理拒写）、`gate` 双基线 409 重签卡、独立聚焦卡乐观锁表与 `Delivery Hold` 状态机。

## 三区 UI 职责分工

以 [ui-design/README.md · 成员协作](../../ui-design/README.md#成员协作) 与实页 [delegation-workbench.tsx](../../apps/desktop/src/components/workbench/delegation-workbench.tsx) 为准（**不再使用早期“协作抽屉 / 报告抽屉”旧称**）：

| 界面区域 | 现行实页形态与职责 | 交互与防噪音原则 |
| --- | --- | --- |
| **1. 主对话流（父线程）** | 需求澄清、主对话任务行（仅合并同一 Run 同一回合相邻的已匹配委派；失败工具行与未派发警告保留）、交付汇总与最终验收；左侧主侧栏隐藏 `childThreadId` | 优先呈现需要用户决定的信息；单条任务行不可折叠，成组任务行可折叠；不常驻句柄、权限徽章或消费术语 |
| **2. 成员导航与成员详情工作面** | 宽屏为**成员浮卡 + 右侧成员详情分栏**（`42%` / `max-w-[680px]`，关闭详情回到成员浮卡）；窄屏为**全宽成员会话视图**（带「返回上一对话」）。复用聊天流展示指令、工具、变更与回复，按活跃与历史分组 | 托管会话支持直接追问与动态 `steer`/`queue`；只可观察会话隐藏输入框；切换成员独立按 `childThreadId` 订阅，不串写主草稿 |
| **3. 待办与决策入口** | 主对话顶栏「X 项待办」仅计成员待办（父级自身请求另列），点击聚焦到输入框上方成员请求区；宽屏打开成员后仍在父栏统一处理，窄屏成员页仅列该成员待办 | 直接复用 L0 `PendingRequest`（`user_input` / `approval`），不另建独立聚焦卡或 `gate` 重签流 |

> 设计目标与当前实页的已知差距（成员浮卡暂不可整体收起、成员分栏不可拖拽、目标差异并列提示及队列通知按钮限制等）详见 [09 协作与成果 · 设计与实页差距](09-collaboration.md#设计与实页差距不迁就实现)。

## 实施验收场景（目标）

- **M1.7（已交付，证据见 [m1.7-runtime-policy-recovery.md](../work/m1.7-runtime-policy-recovery.md) 与 [m1.7-f4b-delegation-ui-wiring-and-4a-verify.md](../work/m1.7-f4b-delegation-ui-wiring-and-4a-verify.md)）**：覆盖[矩阵 A–G 35 项](09-subagent-matrix.md)的自主/点名派发、跨三驱动实调、共享目录写互斥与独立 Worktree 并行开发、只读禁写、追问返工、L0 审批与同号待办竞答、父级读后中断重读及取消/清理。
- **M1.8（已交付，长路径实机与体验终审承接 [A2](../milestones/A2.md)）**：[H 域](09-subagent-matrix.md#h-执行预设与计划派发) 与 [I 域](09-subagent-matrix.md#i-从讨论到派发) 对应的历史回查、预设起步、两步目标重验、子线程续问、Board 纠偏与请求键查账均已接线并通过切片验真，6 项长路径/人工体验终审承接至 A2。
- **M1.9（草案待校准）**：按 [J 域](09-subagent-matrix.md#j-从切换到接管) 验证主/子线程换执行者、多次压缩、不同驱动压缩通知差异与并发接管。

> 非规范性背景调研：[2026-12-09 多 Agent 编排蓝图](../refs/2026-12-09-multi-agent-orchestration-principles/README.md) · [2026-12-13 同类编排器调研](../refs/2026-12-13-peer-orchestrator-architecture-survey/README.md)。
