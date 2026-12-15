# 00 Workloom 目标架构

**面向 Agent 驱动的 ToB 单人/小团队（1–3 人）全流程交付工作台：Agent 生产，人类做决策、批注与验收。**
一个 Host 承担运行协调，默认对话直接执行，研发流程显式启用。先跑通本地交付与 Git 分支协作，不提前建设多人实时服务。

本文是架构地图，专题是各模块的唯一架构正文。本目录描述**目标架构**（局部能力是否已落地以对应模块源码、ADR 状态栏与 [工作项的验收证据](../work/) 为准）。本机对话已有可用底座：Desktop 通过 oRPC HTTP 与两条 SSE 流连接 Host；Host 以 SQLite 输入队列调度运行。[M1.6](../milestones/M1.6.md) 已接入 Codex、Pi RPC、Antigravity ACP 的独立线程与按目标发现 Skill 的入口。单个驱动的实际能力以目标工作区查询与执行回执为准，不能从独立运行推断委派可用。

### 三类查阅入口
- **查现行实现**：先看[代码库 MECE 领域、功能与模块全景图](codebase-domain-map.md)，再读源码模块下的 `DOCUMENTATION.md` 与 [工作项的验收证据](../work/)；
- **查目标契约**：读本目录下各领域专题正文（见下表）；
- **查决定理由与演进取舍**：读 [架构决策索引（ADR）](../decisions/README.md)。

## 面向 Agent 的交付工厂

Agent 承担分析、生产、验证与资料整理；人类集中处理业务取舍、成果批注与验收结论。界面以“统一 Thread；项目管理左侧派发，右侧处理决策与验收”为核心入口，而不是要求人逐项操作工具。优先复用 Agent 可调用的本地工具与可移植文件，减少对传统 GUI 商业 SaaS 席位订阅及反复投喂全文的依赖；所选工具仍遵守各自许可与费用约束。

Workloom 自身的技术栈不限制交付项目的技术栈。新建项目与存量项目均通过 **项目静态画像 → 经授权的经验匹配（可选，无匹配也可继续）→ 确认后应用所选配置** 接入，沿用原目录、构建命令和项目规则，不强制套用固定代码模板。机制由[Bootstrap 专题](03-workbench-and-tools.md#项目分析与一键启动bootstrap)维护。

项目接入后，项目管理、研发、普通对话和 UI/UX 按任务提供默认方法。参见[按任务动作选择默认 Skill](03-workbench-and-tools.md#按任务动作选择默认-skill)、[Debug 与 Test 如何选择](03-workbench-and-tools.md#debug-与-test-如何选择)及[从接入项目到复用经验](03-workbench-and-tools.md#从接入项目到复用经验)。

### 从计划到交付（目标架构）

用户在 Thread 里直接找 Agent。主 Agent 可以自己完成，也可在协作启用时安排其他成员。工作方法由 Skill 提供，知识与记忆按任务读取。重复使用的「执行目标 + Skill」保存为 [Agent Preset](09-delegation.md#执行预设与计划派发)，常用预设引用可存为 Crew。未配置团队时仍能任意指定可用目标。

[M1.8](../milestones/M1.8.md) 和 [M1.9](../milestones/M1.9.md) 的目标是让同一项工作在讨论、换模型和交付之间延续。先用[成员索引](09-delegation.md#成员索引与复用)找人，用[线程历史](02-runtime-and-providers.md#线程历史索引与回查)找原话。[工作底稿](09-collaboration.md#共享工作底稿)按需整理决定和证据，获授权后再按 Plan 实施。见 [ADR 0031](../decisions/0031-thread-work-context-and-continuity.md)。

[工作台](03-workbench-and-tools.md#从原线程派发开发)提供工具和成果视图，切换团队不搬迁对话。原线程负责集成和答复；换执行者不自动[移交责任](09-orchestrator.md#交付责任接管)。

项目规则和用户要求决定是否需要审查、是否必须由独立成员执行。审查复用普通委派，Agent 通过 Skill 和项目工具完成。Host 负责权限、结果归属和资源回收，不预设审查岗位或流程。见 [ADR 0026](../decisions/0026-project-review-policy.md)。

### 项目规则、开发方法与证据相连

Workloom 通过三项契约回答本次依据、执行方法和验收范围，不新增规则或任务主库：

| 契约 | 权威位置 | 消费方式 |
| --- | --- | --- |
| 项目绑定 | [Bootstrap 与项目配置](03-workbench-and-tools.md#项目绑定配置) | 引用原规则、Skill、检查入口和运行前提；扫描画像不代表已验证 |
| 本次采用记录 | [Run 上下文](02-runtime-and-providers.md#本次任务采用记录) | 保存实际来源、方法修订、必要检查与缺项，不复制上下文正文 |
| 候选与检查证据 | [CandidateRef、检查记录与 EvidenceRef](02-runtime-and-providers.md#候选检查与证据契约) | 普通 Thread、Dev、偏差视图和待我处理引用同一事实 |

执行是否完成、检查是否通过、证据是否适用于当前候选、人的验收是否接受分别表达。知识保存后立即可读并触发索引刷新（业务效力依决定与范围判定）；适用性变化不改写历史结果；业务验收不自动触发合并、发布或关闭工作项。

### Token 效率是一等架构指标

Host 在本地完成 FTS5 检索、代码 AST 提取与确定性关系筛选，仅向 Agent 提供相关片段及来源。这里的 **0 Token** 指这段确定性处理不调用模型；Agent 阅读结果、经验匹配和业务推理仍消耗 Token，本地处理也有时间与资源成本。CodeGraph 的无模型路径见[代码图谱](06-code-intelligence.md#先由-host-筛选再交给-agent)。

每次 Run 记录实际提供的上下文范围、Provider/模型、可获得的输入/输出 Token、费用与耗时，无法获取的指标标为未知。以相同任务的完成质量、漏检与返工为约束比较成本，不预先承诺节省比例。按任务选择轻量或高能力模型属于[可选路由策略](02-runtime-and-providers.md#多模型成本路由可选策略)，不新增模型网关。

### 一项工作怎样跨会话交付（目标架构）

以“仅全额退款返券”为例：前端可以先改提示，联调要等新接口进入验收环境。若原会话中断，接手者应能查明退款是否已提交；若业务方后来修改返券条件，团队需要知道哪些页面、检查和结论要复核。最终要验证的是**同一套软件里的全额和部分退款行为**，不能只数已完成的工作项。

| 交付问题 | 负责回答的专题 |
| --- | --- |
| 哪一步现在能做，缺什么？ | [工作依赖与就绪判断](05-project-management.md#工作依赖与就绪判断) |
| 原线程不可用，谁接手、从哪里继续？ | [任务恢复与上下文选择](02-runtime-and-providers.md#任务恢复与上下文选择)、[交付责任接管](09-orchestrator.md#交付责任接管) |
| 规则或外部反馈变了，哪些成果要重看？ | [规则变化的影响范围](07-knowledge-memory.md#规则变化的影响范围)、[外部反馈与返工](05-project-management.md#外部反馈与返工) |
| 各项成果组合后是否可交付？ | [Feature 与里程碑验收](05-project-management.md#feature-与里程碑验收) |

这些判断复用工作项、执行记录和证据。Host 提供可核实的事实，人、Agent 和 Skill 选择下一步；普通对话不要求建单或填写交接表。

### 怎样判断是否减少了协调劳动

在里程碑复盘中选取同类任务，对照原生 Agent 直接执行与使用 Workloom 的结果。固定项目基线、验收范围、运行环境与模型条件，注明差异。至少覆盖一次中断接手和一次需求变更，记录以下结果：

- **人的投入**：从提出目标到首次有效执行的人工准备时间；交接时重复解释、搬运资料和重复确认的次数；恢复到能继续工作的人工耗时。必要的业务选择、权限确认和验收另列，不把省略必要确认算作节省。
- **上下文重复率**：同一任务中重复提供未变材料的次数除以提供材料的总次数，按来源与版本识别。跨角色独立复核单列，无法观测的原生输入不纳入统计。
- **交付质量**：对照原验收条件记录遗漏、退回原因和返工次数。区分需求新增与原要求漏做，保留失败、中止和尚未验收的样本。
- **交付代价**：从目标确认到实际验收的总历时，单列等待人或外部环境的时间；按同一交付范围汇总各次尝试和子任务的用量与费用，避免父子重复计数。缺测标未知，不把缺失当零。

优先用已有执行记录、决定和验收材料，缺少人工耗时可由参与者在复盘时补充。只有在验收范围一致、质量未降低时才比较节省量；单次样本不外推为产品收益。

## 按本地开发优先级阅读

先跑通本机对话：发送消息后能看到执行结果，刷新页面后仍能回到原对话。
专题编号用于引用，不表示实施顺序。
本机 Host 仅监听回环地址，统一检查 HTTP Host 与请求来源，首发和续发使用固定 `local` 作用域。成员认证、`actorId` 与多执行机 `Environment` 属于后续协作设计。

| 优先级 | 编号 | 专题 | 回答的问题 |
| --- | --- | --- | --- |
| 先跑通本机 | 01 | [技术栈与构建边界](01-technology-stack.md) | [前端各层如何选型](01-technology-stack.md#前端技术栈)，前后端如何独立构建，版本如何约束 |
| 先跑通本机 | 02 | [运行核心与可选研发流程](02-runtime-and-providers.md) | 默认执行与工作台如何分开，轻量流程如何结束，失败如何恢复 |
| 先跑通本机 | 03 | [工作台、插件与工具](03-workbench-and-tools.md) | 双布局如何共享对话，设计画布回嵌、文档、终端与浏览器如何接入 |
| 完善个人版 | 07 | [知识与记忆](07-knowledge-memory.md) | 知识能力组合、资料生命周期与旧内容停止召回 |
| 完善个人版 | 05 | [项目管理](05-project-management.md) | 项目如何选择工作项来源，计划与运行数据由谁维护 |
| 完善个人版 | 09 | [多 Agent 协作编排底座](09-orchestrator.md) | [委派与执行](09-delegation.md) · [协作与成果](09-collaboration.md) · [子代理对标矩阵](09-subagent-matrix.md) |
| 按需增强 | 06 | [代码图谱](06-code-intelligence.md) | CodeGraph 如何提供源码关系，如何处理过期与权限 |
| 按需增强 | 10 | [UI 设计画布与设计交接管道](10-ui-design-canvas.md) | 纯设计画布 `design-studio` → `design-handoff` 交接包 → 开发侧按栈中间件如何解耦，画布如何单缝回嵌 `[对话 \| 画布]`（目标架构，尚未实现） |
| 最后做协作 | 04 | [协作、评论与审计](04-collaboration.md) | 局域网、多 Agent、Yjs、决定和沟通如何留下可追溯记录 |

[参考采纳索引](08-references.md)按需查阅，不属于实施阶段。

UI 视觉、交互、双主题（Loom Atelier：`Loom Obsidian` / `Loom Vellum`）与令牌契约唯一维护于 [DESIGN.md](../../ui-design/DESIGN.md)，画面与组件在 [Storybook 离线评审包](../../ui-design/README.md)核验。
架构文档只陈述系统边界与契约，不复制视觉尺寸或色值 tokens。
流程选择、文档反链、决策卡片、验收聚合、Bootstrap 与偏差视图均属于目标要求，以对应里程碑与 4A 验收证据为准。

## 用三张图阅读架构

[打开图示总览](diagrams/index.html)。三张图都描述目标设计。

| 图示 | 阅读重点 | 所属正文 |
| --- | --- | --- |
| [图 01 · 研发流程图](diagrams/delivery-flow.svg) | 默认直接执行；工作台内选择轻量后端、轻量 UI 或标准开发 | [运行核心](02-runtime-and-providers.md) |
| [图 02 · 协作泳道图](diagrams/collaboration-swimlane.svg) | 人、Host、Agent、文件之间的增量维护与索引交接 | [协作与审计](04-collaboration.md) |
| [图 03 · 架构堆叠图](diagrams/stack.html) | 前端、Host、原生核心、能力端口与持久化 | 本文下节 |

可编辑源、PNG 和重建方法见[图示目录](diagrams/README.md)。
堆叠图已区分现行通信与后续通道；尚未绘入的契约与分期，阅读时以正文及[待更新项](diagrams/README.md#待更新项)为准。

知识专题另提供[图 04–06：知识架构、维护流程与生命周期](diagrams/knowledge.html)。
正文保存后立即可读，历史只显式追溯；旧片段与摘要停止默认召回。知识效力与原生会话恢复见 [ADR 0007](../decisions/0007-knowledge-and-native-session-ownership.md)，纠偏标记、内容哈希验证凭据与 Host 本地 MCP 知识边界见 [ADR 0019](../decisions/0019-knowledge-flags-hash-verifications-and-host-mcp.md)。

## 系统边界与架构堆叠

![图 03 · Workloom 目标架构：双布局前端、Host 接入、原生核心、能力端口与持久化](diagrams/stack.png)

[交互式架构图](diagrams/stack.html) · [深色预览](diagrams/stack-dark.png) · [可编辑源及导出方法](diagrams/README.md)

图中 PROPOSED 表示目标设计；分层不等于五组微服务。

| 层 | 职责 | 边界 |
| --- | --- | --- |
| 双布局前端 | 导航、持续对话、工具成果、资源配置 | 不持有 Provider 密钥，不直接执行 Shell |
| Host 接入 | 本机命令、订阅与文件访问；后续接入成员身份与协作房间 | 本机 Host/来源检查不认证成员身份 |
| 运行核心与可选流程 | 对话、运行、恢复；工作台内的开发阶段 | 不强迫普通任务创建阶段合同 |
| 能力端口 | Agent Provider、编辑器、浏览器、项目与检索集成 | 可替换实现，不替换核心权限和审计 |
| 持久化 | Markdown、Git、运行记录与派生索引 | 评论、原始证据和私人记忆不是缓存 |

外部系统包括模型服务、所配置的工作项来源、项目仓库与受控执行机器。
Workloom 直接调用 Agent Provider，由执行器按自身配置访问模型服务，不代理正常模型流量。

## 全局架构公理（Architectural Invariants）

专题文档遵循以下五条全局公理，各专题仅在此基础上展开细化契约：

- **INV-01（单协调中心）**：单个 Host 持有运行状态、数据库与权限裁决；前端仅为无状态视图与交互壳，刷新或重连不重发执行命令。
- **INV-02（流程按需显式启用）**：默认直接执行对话；研发阶段与外部项目集成均为显式触发的可选插件，不设全局强制门禁。
- **INV-03（Markdown 唯一正文）**：项目知识以工作区 Markdown 为唯一可写事实源，历史交由 Git，索引与反链均为可随时重建的派生缓存。
- **INV-04（知识维护零审批）**：已有授权和明确结论范围内的文档增改、提炼与缓存重建直接执行，不设审批状态机；未决业务取舍回到讨论由人决定；仅文件删除需一次操作确认。
- **INV-05（工具成功 ≠ 业务验收）**：Provider 回合结束或工具执行成功仅代表动作完成，不自动触发任务验收、Issue 关闭或代码发布。

## 一条任务如何穿过系统

1. 用户在项目对话（Thread）中发送消息。
2. Agent 按任务读取知识并推荐 Skill。
3. Host 检查实际动作所需权限。
4. Provider 在绑定环境中执行。
5. Host 保存实际结果与恢复信息。
6. 有知识变化时更新相关正文。
7. 程序刷新链接与搜索索引。

研发工作台插件启用后，由用户在 Thread 内选择对应阶段动作才创建开发阶段（遵循 INV-02）：轻量后端使用 `PM → Plan → Dev`，轻量 UI 使用 `PM → UI → Plan → Dev`，标准流程沿用现有按需阶段，具体完成条件见[运行核心](02-runtime-and-providers.md)。

讨论、开发、验收和发布各自保留独立授权边界（遵循 INV-05）。页面关闭时后台继续运行，重开 Thread 仅同步消息与执行状态（遵循 INV-01）；结果未知的外部写入须先对账，确认事实后再决定后续动作。

## 约束与边界（Non-Goals）

除上述 `INV-01`~`INV-05` 外，系统边界如下：

- **装配与会话连续性**：UI/UX 工作台、研发工作台与项目管理按需装配，启停配置在 Host 重启后生效；工作台切换保留原对话，新 Skill 从下一回合生效，普通对话可按需绑定任务与 worktree。
- **外部工作项集成**：按 [ADR 0021](../decisions/0021-arch-driven-local-pm.md)，本仓以本地工作项为准，GitHub 是可选的单向镜像与协作入口；其他项目可选择自己的来源或留空。
- **代码图谱与记忆边界**：代码图谱采用 CodeGraph，`groma.md` 仅作阅读参考；记忆参考 Magpie 而不引入模型网关或 Proxy；个人记忆默认私有，须经明确授权才共享。
- **协作真相边界**：生产代码只由目标仓库维护；已签字的设计基准由单次冻结的 `design-handoff` 交接包承载，开发落地后以源码与同构 Story 为准。设计画布不写业务源码，后续多人协作不建立第二份可写设计稿（[ADR 0022](../decisions/0022-unix-ui-design-canvas-and-handoff-boundary.md)）。
- **门禁隔离**：`rd-harness` 的标准方法仅在所选工作台启用，不成为普通对话的前置门禁。


## 质量优先级与部署演进

优先保护可恢复执行、准确状态、权限和文件内容。
随后保证单人/小团队接入简单、工作台连续使用及 Token 效率；不以减少上下文或模型成本牺牲权限、事实依据与必要验证。
不为尚未出现的多 Host 需求提前建设微服务。

当前桌面支持首发创建隔离 worktree、项目主目录分支切换及设置页定向清理；槽位分支来自 `WorktreeSlotView.git.branch`。Host 重启时收口旧活跃 Run，暂停送达未知的插话提拔。可选自动续跑以 `continuation: { kind: "restart_auto", sourceRunId }` 建新输入；旧进程未确认退出时阻断相应工作目录的自动续跑。详见[运行与恢复](02-runtime-and-providers.md#发送原生回合与中断恢复)。

### 分阶段交付路线图（M1–M4）

[里程碑与 Feature](../milestones/) 定义交付范围；[路线图](../../ROADMAP.md) 展示战略快照，`pnpm pm:status` 汇总工作项的实时进度。

各宏观阶段的核心演进与验证焦点如下（每阶段用前序已验收能力开发下一阶段，但不以自用成功替代产品验收；自 M1.2 起，每个体验台阶的 UI 交付均须在深浅双主题 **Loom Obsidian / Loom Vellum**（美学体系 Loom Atelier，保留 `localStorage['workloom-theme']` 键值 `'dark' | 'light'` 兼容）下对照 [DESIGN.md](../../ui-design/DESIGN.md) 与 [离线评审包](../../ui-design/README.md) 核验，未上线空间入口保持隐藏）：

| 宏观阶段 | 核心演进焦点 | 权威架构入口 | 延后边界 |
| --- | --- | --- | --- |
| **M1 · 多驱动与多模型协同开发** | 一键启动、单车道输入信箱与因果流（M1.4/M1.5）；[M1.6](../milestones/M1.6.md) 统一输入与多驱动独立执行（Codex / Pi RPC / Antigravity ACP）；[M1.7](../milestones/M1.7.md) 通用委派 → [M1.8](../milestones/M1.8.md) 预设、成员复用与工作上下文 → [M1.9](../milestones/M1.9.md) 主子线程切换、恢复与接管。满足[编排器完成条件](09-orchestrator.md#编排器完成条件)后进入 [A2](../milestones/A2.md) 人工终审 | [01 技术栈](01-technology-stack.md) · [02 运行核心](02-runtime-and-providers.md) · [09 编排底座](09-orchestrator.md#分阶段落地路线) | 不建静态流程图引擎与平行 `.ndjson` 文件总线；插件配置 UI 与待办聚合留 M3 |
| **M2 · 项目画像、记忆与代码感知** | 静态画像、`knowledge-index.db` 中文 FTS5/双链与 0 Token 召回、在线决定持久化、CodeGraph 代码图谱及可控离线整理（Controlled Dream） | [03 工作台与工具](03-workbench-and-tools.md) · [06 代码图谱](06-code-intelligence.md) · [07 知识与记忆](07-knowledge-memory.md) | 不引入向量检索或全库无人值守裁判 |
| **M3 · 插件装配与项目/研发工作台** | 启动期插件装配骨架（[ADR 0004](../decisions/0004-optional-plugin-composition.md)）、目标清单与待我处理、本地 Markdown 台账及 GitHub 可选适配 | [03 插件装配](03-workbench-and-tools.md#核心始终可用工作台按需装配) · [05 项目管理](05-project-management.md) | 不强制 Backlog.md 或全局研发门禁；画布留 M4 |
| **M4 · UI/UX 设计画布回嵌与验收视图** | 独立 `design-studio` 画布经 `WorkloomThreadStudioAdapter` 回嵌 `[对话 \| 画布]` 原位分屏与 `@Node` 批注，以 `design-handoff` 交接包接入开发侧同构 Story 与 4A，PNG 对比与 `review-diff.md` 收敛最后 10%，Chromium/Playwright 可见预览与验收聚合（[ADR 0022](../decisions/0022-unix-ui-design-canvas-and-handoff-boundary.md) 部分取代 [ADR 0005](../decisions/0005-code-as-canvas.md)） | [10 UI 设计画布](10-ui-design-canvas.md#分期落地路线) · [03 设计编辑器](03-workbench-and-tools.md#设计编辑器边界) · [03 验收视图](03-workbench-and-tools.md#测试与验收视图) | 不引入矢量节点树；画布不做三源切换、生产 Inspector 或 AST 直写；独立画布 Phase 1–3 可先于回嵌推进；多人在线协作留 M5 |
| **M5+ · 局域网多人与多执行机（按需评估）** | 单人/小团队本地与 Git 分支协作稳定后再按真实需求评估局域网多人、Yjs 房间、PostgreSQL 与 Hub/Runner 拆分 | [04 协作与审计](04-collaboration.md#个人--局域网) | 不提前放进首版启动链路 |

本仓的交付约定与进度见[里程碑](../milestones/)和[本地工作项](../work/)，[路线图](../../ROADMAP.md)汇总展示；架构总览不维护第二套状态。

文档维护遵循 [父级规则](../AGENTS.md)、[局部规则](AGENTS.md)和[生命周期](../handbook/standards/document-lifecycle.md)。
