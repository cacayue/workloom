# 00 Workloom 目标架构

**面向 Agent 驱动的 ToB 单人/小团队（1–3 人）全流程交付工作台：Agent 生产，人类做决策、批注与验收。**
一个 Host 承担运行协调，默认对话直接执行，研发流程显式启用。先跑通本地交付与 Git 分支协作，不提前建设多人实时服务。

本文是总览，专题是各模块的唯一架构正文。
本目录描述目标架构。本机对话已有可用底座：Desktop 通过 oRPC HTTP 与两条 SSE 流连接 Host；Host 以 SQLite 输入队列调度 Codex。当前只装配 Codex，能力快照的 `skills` 为空；Pi 与原生 Skill 发现属于后续接入目标。
架构基线见已关闭的 [Issue #4](https://github.com/cacayue/workloom/issues/4)；本轮文档优化见 [Issue #23](https://github.com/cacayue/workloom/issues/23)。产品进度与验收由下述实施 Issue 分别维护，已有局部交付不代表完整目标架构已实现。
插件装配见 [ADR 0004](../decisions/0004-optional-plugin-composition.md)。
其他重要取舍见 [运行边界 ADR 0002](../decisions/0002-optional-flow-and-document-source.md)、[知识库修订 ADR 0003](../decisions/0003-agent-knowledge-without-approval.md) 与 [Provider 权限裁决与实时对话流抽象 ADR 0010](../decisions/0010-provider-policy-live-stream-and-host-instructions.md)。

## 面向 Agent 的交付工厂

Agent 承担分析、生产、验证与资料整理；人类集中处理业务取舍、成果批注与验收结论。界面以“统一 Thread；项目管理左侧派发，右侧处理决策与验收”为核心入口，而不是要求人逐项操作工具。优先复用 Agent 可调用的本地工具与可移植文件，减少对传统 GUI 商业 SaaS 席位订阅及反复投喂全文的依赖；所选工具仍遵守各自许可与费用约束。

Workloom 自身的技术栈不限制交付项目的技术栈。新建项目与存量项目均通过 **项目静态画像 → 经授权的经验匹配（可选，无匹配也可继续）→ 确认后应用所选配置** 接入，沿用原目录、构建命令和项目规则，不强制套用固定代码模板。机制由[Bootstrap 专题](03-workbench-and-tools.md#项目分析与一键启动bootstrap)维护。

项目接入后，项目管理、研发、普通对话和 UI/UX 按任务提供默认方法。参见[按任务动作选择默认 Skill](03-workbench-and-tools.md#按任务动作选择默认-skill)、[Debug 与 Test 如何选择](03-workbench-and-tools.md#debug-与-test-如何选择)及[从接入项目到复用经验](03-workbench-and-tools.md#从接入项目到复用经验)。

### 项目规则、开发方法与证据相连

Workloom 通过三项契约回答本次依据、执行方法和验收范围，不新增规则或任务主库：

| 契约 | 权威位置 | 消费方式 |
| --- | --- | --- |
| 项目绑定 | [Bootstrap 与项目配置](03-workbench-and-tools.md#项目绑定配置) | 引用原规则、Skill、检查入口和运行前提；扫描画像不代表已验证 |
| 本次采用记录 | [Run 上下文](02-runtime-and-providers.md#本次任务采用记录) | 保存实际来源、方法修订、必要检查与缺项，不复制上下文正文 |
| 候选与检查证据 | [CandidateRef、检查记录与 EvidenceRef](02-runtime-and-providers.md#候选检查与证据契约) | 普通 Thread、Dev、偏差视图和待我处理引用同一事实 |

执行是否完成、检查是否通过、证据是否适用于当前候选、人的验收是否接受分别表达。知识保存后立即可读并触发索引刷新（业务效力依决定与范围判定）；适用性变化不改写历史结果；业务验收不自动触发合并、发布或关闭工作项。

### Token 效率是一等架构指标

Host 在本地完成 FTS5 检索、代码 AST 提取与确定性关系筛选，仅向 Agent 提供相关片段及来源。这里的 **0 Token** 指这段确定性处理不调用模型；Agent 阅读结果、经验匹配和业务推理仍消耗 Token，本地处理也有时间与资源成本。Graphify 的无模型路径见[代码图谱](06-code-intelligence.md#先由-host-筛选再交给-agent)。

每次 Run 记录实际提供的上下文范围、Provider/模型、可获得的输入/输出 Token、费用与耗时，无法获取的指标标为未知。以相同任务的完成质量、漏检与返工为约束比较成本，不预先承诺节省比例。按任务选择轻量或高能力模型属于[可选路由策略](02-runtime-and-providers.md#多模型成本路由可选策略)，不新增模型网关。

## 按本地开发优先级阅读

先跑通本机对话：发送消息后能看到执行结果，刷新页面后仍能回到原对话。
专题编号用于引用，不表示实施顺序。
本机 Host 仅监听回环地址，统一检查 HTTP Host 与请求来源，首发和续发使用固定 `local` 作用域。成员认证、`actorId` 与多执行机 `Environment` 属于后续协作设计。

| 优先级 | 编号 | 专题 | 回答的问题 |
| --- | --- | --- | --- |
| 先跑通本机 | 01 | [技术栈与构建边界](01-technology-stack.md) | [前端各层如何选型](01-technology-stack.md#前端技术栈)，前后端如何独立构建，版本如何约束 |
| 先跑通本机 | 02 | [运行核心与可选研发流程](02-runtime-and-providers.md) | 默认执行与工作台如何分开，轻量流程如何结束，失败如何恢复 |
| 先跑通本机 | 03 | [工作台、插件与工具](03-workbench-and-tools.md) | 双布局如何共享对话，设计、文档、终端与浏览器如何接入 |
| 完善个人版 | 07 | [知识与记忆](07-knowledge-memory.md) | 知识能力组合、资料生命周期与旧内容停止召回 |
| 完善个人版 | 05 | [项目管理](05-project-management.md) | 项目如何选择工作项来源，计划与运行数据由谁维护 |
| 完善个人版 | 09 | [研发工作台编排器](09-orchestrator.md) | 可选多步串行自动接棒、门禁回炉、看门狗与三域聚焦卡授权如何架在单车道内核之上 |
| 按需增强 | 06 | [代码图谱](06-code-intelligence.md) | Graphify 如何提供源码关系，如何处理过期与权限 |
| 最后做协作 | 04 | [协作、评论与审计](04-collaboration.md) | 局域网、多 Agent、Yjs、决定和沟通如何留下可追溯记录 |

[参考采纳索引](08-references.md)按需查阅，不属于实施阶段。

UI 行为与视觉规则继续由 [当前设计](../../ui-design/README.md)维护。
架构不复制尺寸和 tokens，也不修改已接受的设计原件。
流程选择、文档反链、决策卡片、验收聚合、Bootstrap 与偏差视图均属于目标要求，尚未回写或验证 UI 原件。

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
- **外部工作项集成**：GitHub 是 Workloom 本仓的 Issue 来源与首版唯一外部集成；其他项目可自主选择适配来源或留空。
- **代码图谱与记忆边界**：代码图谱采用 Graphify，`groma.md` 仅作阅读参考；记忆参考 Magpie 而不引入模型网关或 Proxy；个人记忆默认私有，须经明确授权才共享。
- **协作真相边界**：设计源码只由目标仓库维护；后续多人协作不建立第二份可写设计稿。
- **门禁隔离**：`rd-harness` 的标准方法仅在所选工作台启用，不成为普通对话的前置门禁。


## 质量优先级与部署演进

优先保护可恢复执行、准确状态、权限和文件内容。
随后保证单人/小团队接入简单、工作台连续使用及 Token 效率；不以减少上下文或模型成本牺牲权限、事实依据与必要验证。
不为尚未出现的多 Host 需求提前建设微服务。

当前桌面支持首发创建隔离 worktree、项目主目录分支切换及设置页定向清理；槽位分支来自 `WorktreeSlotView.git.branch`。Host 重启时收口旧活跃 Run，暂停送达未知的插话提拔。可选自动续跑以 `continuation: { kind: "restart_auto", sourceRunId }` 建新输入；旧进程未确认退出时阻断相应工作目录的自动续跑。详见[运行与恢复](02-runtime-and-providers.md#发送原生回合与中断恢复)。

### 分阶段交付路线图（M1–M4）

每个里程碑在前序能力上形成可独立验收的增量，不等待下一阶段即可使用。每阶段都用已验收的 Workloom 能力开发下一阶段（Dogfooding），并留下真实任务与证据；不因自用成功自动替代产品验收。这里维护交付范围，不复制 Issue 的实时状态。

专题 01–09 按职责组织，不写实时完成百分比。实时进度以 GitHub Milestone 和双轨标签为准，由根目录 [PROGRESS.md](../../PROGRESS.md) 自动投影。自 M1.2 起，每个体验台阶的 UI 交付均须在深浅双主题（Orca Dark / T3 Light）下对照 [DESIGN.md](../../ui-design/DESIGN.md) 与 [离线评审包](../../ui-design/README.md)中的已签字 Story 核验，不以临时调试壳替代结单；未上线空间入口保持隐藏，按台阶逐级挂载。

| 体验台阶 | 用户可体验闭环终点 | 消费的架构小节 | 延后边界 |
| --- | --- | --- | --- |
| M1.1 | 桌面完成真实只读 Codex 回合；运行中刷新恢复同一 Run、启动次数 = 1；断连待核对后人工解除 | [01 启动](01-technology-stack.md#前后端分离不等于安装复杂)、[02 恢复](02-runtime-and-providers.md#执行与恢复契约) | 项目绑定、取消与设计稿工作台重构留 M1.2 |
| M1.2 | 按设计稿重构工作台外壳、可折叠线程侧栏、多标签顶栏、统一对话流与 Unified Composer（隐藏未上线空间入口，聚焦对话）；绑定项目与隔离槽位，拒绝失效槽位，取消运行中的 Run | [02 项目选择与执行绑定](02-runtime-and-providers.md#项目选择与执行绑定)、[02 执行与恢复](02-runtime-and-providers.md#执行与恢复契约)、[DESIGN.md](../../ui-design/DESIGN.md) | 工具时间轴留 M1.3；Pi 与底部终端留 M1.5；知识库/待办/PR/画布入口暂隐藏 |
| M1.3 | 对话核心硬化与实时交互闭环：可靠首发、实时回复、审批与项目导航 | [执行与恢复](02-runtime-and-providers.md) | 附件与流控留 M1.4 |
| M1.4 | 对话输入跃升与流控：文件胶囊、两阶段附件、Steer 与 Queue、流内复制与回底 | [对话决策](../decisions/0011-conversation-timeline-hot-switch-and-attachments.md) | 不包含多驱动 |
| M1.5 | 对话流与工作区管理、设置重构及 Pi 多驱动内核：前期完成对话流分界重构、左侧渐进目录与对话分支（#251），落地项目/主目录分支切换、占用感知与隔离 Worktree 管理（#252），并重构设置页面与偏好持久化；随后在同一线程同 checkout 内实现 Codex ↔ Pi 往返切换与跨实例上下文交接，两种驱动终态均产出可核验 `CandidateRef`/`EvidenceRef`，读回工具时间轴与底部终端/文件结果 | [02 项目选择与执行绑定](02-runtime-and-providers.md#项目选择与执行绑定)、[02 多驱动与证据](02-runtime-and-providers.md#候选检查与证据契约)、[03 工具结果](03-workbench-and-tools.md#工具结果契约)、[DESIGN.md](../../ui-design/DESIGN.md) | 图形化推送/开 PR/合并冲突留二期；插件装配留 M3 |
| M1.6 | 可选父子 Agent 步骤编排器与三域聚焦卡闭环：显式发起同功能纯串行多步交付（SQLite 单一真源、无 `plan.md` 回写），支持 `verifying` 2 次自动回炉与第 3 次保现场、三道看门狗、父取消不可逆级联、手改指纹直跑校验及 `ask`/`approve`/`gate` 三域聚焦卡 | [09 编排器](09-orchestrator.md)、[ADR 0020](../decisions/0020-workbench-step-orchestrator-and-interaction-boundaries.md) | 不做同功能 Wave 并行；知识渐进披露留 M2；项目级插件装配与待办聚合留 M3.1 |
| M2.1 | 点亮领域知识库入口，在三栏面板读写文档；按 checkout 落地 `knowledge-index.db`（FTS5 中文全文、显式术语别名、反链与文件监听）与 0 Token 最小载荷召回，建立 20–30 题检索基线 | [03 文档面板](03-workbench-and-tools.md#文档编辑与索引面板)、[07 索引与双链](07-knowledge-memory.md#索引双链与按需检索) | 决定持久化、Lint、对账与回滚留 M2.2；画像与图谱留 M2.3 |
| M2.2 | 在线记忆维护、对账与安全回滚：普通对话持久化人类业务决定，支持两级正文原位维护、在线 0 Token Lint、原文/Git 对账、按 Attempt 回查原话及普通 Thread 规则 Diff 与安全 Git 回滚 | [07 召回与对账](07-knowledge-memory.md#先筛选上下文再调用-agent)、[07 Diff 与回滚](07-knowledge-memory.md#变更观测规则-diff-与-git-回滚) | 画像与图谱留 M2.3；可控 Dream 留 M2.4 |
| M2.3 | 查看带来源的项目画像与一键绑定，从 Graphify 关系定位源码并查看预期规则 vs 当前实现偏差 | [03 Bootstrap](03-workbench-and-tools.md#项目分析与一键启动bootstrap)、[06 图谱接入验收](06-code-intelligence.md#接入验收) | 不引入向量检索 |
| M2.4 | 可控离线整理试点（Controlled Dream）：显式开启后由手动或 Thread 收尾触发，按 checkout 幂等检查点消费终态 Run 与批注，输出晨报 Diff、回滚入口与可选 ADR 回填检查 | [07 可控离线整理](07-knowledge-memory.md#可控离线整理controlled-dream) | 独立验收，不反向阻断 M2.1–M2.3；夜间定时调度留 M3.1 |
| M3.1 | 点亮项目与待办、Pull requests 与内联决策/验收卡片；启用插件后按需走研发阶段，在目标清单派发、待我处理中验收，并复用 Dream 路径接入夜间定时调度 | [03 插件装配](03-workbench-and-tools.md#核心始终可用工作台按需装配)、[02 研发流程](02-runtime-and-providers.md#研发工作台中的开发流程)、[05 待我处理](05-project-management.md#目标清单与待我处理) | 画布留 M4 |
| M4.1 | 点亮顶部 `[对话 \| 画布]` 分屏与组件抽屉，从设计批注定位修改，以快照和浏览器证据完成人工验收 | [03 设计编辑器](03-workbench-and-tools.md#设计编辑器边界)、[03 验收视图](03-workbench-and-tools.md#测试与验收视图) | [04 多人协作](04-collaboration.md#个人--局域网)留在 M5 |

| 里程碑 | 交付范围 | 独立验收与 Dogfooding | 本阶段不做 |
| --- | --- | --- | --- |
| M1 · 极简内核与一键启动 | 单命令拉起 Host + Web；Codex + Pi 驱动；ThreadStore 刷新恢复；终端与基础文件读写；工具执行事实、候选关联与资源归属 | 按声明前置条件从干净检出启动；两个驱动均完成真实 Run；刷新恢复同一 Thread 且不重发；终端和文件结果可读回；失败、取消、未知结果不冒充通过。用普通对话开发 M2 | 插件配置 UI、Yjs、多用户、画布 |
| M2 · 项目画像、记忆与代码感知 | 静态画像与 Bootstrap 雏形；Markdown 双向链接、FTS5 中文索引、文档三栏（目录/搜索 · Markdown 预览/源码/Diff · 出链/反链）；项目知识与全局经验库边界雏形；Graphify CLI；项目规则/检查绑定、基础 Skill 按任务加载与本次采用记录 | 新/老项目均可生成带来源画像，接入时可结合经授权的经验给出启动建议（无匹配也可继续），确认后应用所选索引与 Skill 配置；中文短词、改名反链和重建可核对；两层知识严格隔离（不自动跨仓匹配）；源码/预览切换不改写正文，定位及过期提示可用；原规则与检查可定位，方法可在下一任务复用。用画像、知识和代码线索开发 M3 | 向量检索、实时协作；插件装配留待 M3 |
| M3 · 研发与项目管理工作台 | ABP/DSH 式插件装配骨架；轻量/标准研发流；结构化决策卡片与 Dev 证据门禁；worktree 隔离；本地轻量 Markdown 任务台账与 Thread Checklist；GitHub Issues 可选适配及授权回写；目标清单与待我处理分栏，验收卡附规则变更 Diff | 插件关闭后普通对话可用；必要检查失败、失效或适用性未知时阻断 Dev 完成；普通 Thread 与插件视图使用同一结果；无外部后端也能拆分本地任务并派发 Thread；决策与证据在右侧待我处理聚合，无重复派发；可选外部回写可读回，并行写任务不共享 checkout。用研发流开发 M4 | 强制 Backlog.md、插件市场、全局研发门禁 |
| M4 · UX/UI 批注画布与测试验收 | 双布局切换、原型 / Storybook 组件 / 实页三源切换与多点批注；Agent 修改源码、人类快照验收；Chromium/Playwright 可见面板与截图/录屏；验收聚合视图 | 切换布局保留 Thread；组件上下文进入对话，修改后可预览当前违规候选，仅有效 Lint 0 可交付；批注与快照可定位；API、浏览器和视觉对比证据支持人类记录验收结论；失效评论不漂移。用于下一轮交付 | Yjs 房间、Awareness、多用户在线权限体系、Hub/Runner 拆分 |

M4 面向 Agent，以代码即画布贯通原型探索、Storybook 组件沉淀、实页微调与交付研发；不引入矢量节点树。参见 [ADR 0005](../decisions/0005-code-as-canvas.md)。

M1 的“一键启动”不自动安装系统依赖或代办 Provider 登录；缺项须明确提示。M4 首次接入 UI/UX 工作台不反向成为 M1–M3 的依赖；轻量 UI 流程可引用已有外部设计材料，不要求内置画布。

规则与证据的首个试点先用本仓已有检查及 Host/页面冒烟；Thread/Run 落地后再验证刷新不重发。第二种技术栈或 CLI 项目在单项目完成修复与验证后接入，以真实差异驱动小型报告适配，不在首个试点预建跨项目平台。M4 的 DesignLinter、浏览器与视觉材料消费同一证据契约，必须区分工作区与实际预览候选。

### 与现有 Issue 的衔接

按体验台阶关联任务合同，不把 Issue 开关状态当作里程碑验收：

| 阶段 | 现有任务 | 合同边界 |
| --- | --- | --- |
| M1.1 | [#5 本机运行](https://github.com/cacayue/workloom/issues/5)、[#22 脚手架](https://github.com/cacayue/workloom/issues/22) | #5 仅按首跑三项实机闭环人工结单；[#43 桌面基座](https://github.com/cacayue/workloom/issues/43)提供前端基础；#22 仅覆盖启动与 Host/页面连通，不含真实 Provider、持久恢复或工具，不能代表 M1 完成 |
| M1.2 | [#54 工作台外壳](https://github.com/cacayue/workloom/issues/54)、[#55 项目/槽位/取消](https://github.com/cacayue/workloom/issues/55)、[#56 统一对话与 Composer](https://github.com/cacayue/workloom/issues/56) | #54（前端工作台外壳）与 #55（后端项目/槽位/取消/标题）可并行；#56 承接端到端对话页重构与实机验收，须在深浅双主题下对照设计稿验收；本阶段隐藏未上线空间入口，聚焦当前对话 |
| M2 | [#6 个人知识](https://github.com/cacayue/workloom/issues/6)、[#8 代码图谱](https://github.com/cacayue/workloom/issues/8) | #6 覆盖中文检索、反链和重建；#8 仍要求明确使用场景，再验收单仓只读 CLI 与源码定位 |
| M3 | [#7 个人项目](https://github.com/cacayue/workloom/issues/7) | 已有合同覆盖 Issue/Thread 关联；插件、研发门禁和 worktree 的实施范围仍需在实施时补齐 |
| M4 | [#2 已接受设计](https://github.com/cacayue/workloom/issues/2) | 仅作设计输入，不作为产品实现证据；实现任务待安排 |

路线图未覆盖到现有合同的内容由实施 owner 接入时确认，不自动扩写 Issue 或预建子任务。

单人/小团队的本地与 Git 协作体验稳定后，再评估 **M5 · 局域网多人与实时协作**；确有需求时验证双账号并发、撤权和备份恢复。Electron 壳按安装与系统桥接需求单独评估，不是 M5 的前置条件。Hub/Runner、多 Agent 协调和多执行机扩展另以真实需求驱动，验证独立预算、目录、旧租约拒写及可追溯交接，不提前放进首版启动链路。

详细运行条件见[协作与审计](04-collaboration.md)。
PostgreSQL 只在写并发、可用性或多 Host 需求出现后评估。

## 随对应能力验证的事项

具体包组合需要锁定并联调。
编辑器关闭页面后的生命周期需要验证。
首版默认提供轻量 Markdown 台账，不要求安装 Backlog.md；只有需要其额外计划能力时才评估接入。
Markdown 源码微调、预览/Diff、中文检索、反链与并行写入需要试点；首版不做知识文档富文本往返。规则 Diff 只辅助验收，正文保存后立即可读并触发索引刷新（业务效力依决定与范围判定）。
语义检索仅在真实问题基线出现全文检索无法解决的召回缺口后再评估。
这些事项的当前进度和负责人留在 Issue，不在架构正文维护第二套状态。

文档维护遵循 [父级规则](../AGENTS.md)、[局部规则](AGENTS.md)和[生命周期](../handbook/standards/document-lifecycle.md)。
