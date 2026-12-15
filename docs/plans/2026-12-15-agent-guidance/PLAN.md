# Workloom 文档治理调整方案｜从用户动作找到规则、实现和证据

2026-12-15 · [M1.8 F8](../../milestones/M1.8.md#f8-agent-guidance--统一术语界面导航与后端状态说明) 评审稿 · 基线 8de5e001。F8 已列入里程碑，以下落点、分工与顺序待评审。本文供讨论，不是现行规范或开工授权。实施前按[交付流程](../../handbook/workflows/issue-driven-development.md)查重、绑定工作项并核对治理变更授权。

## 评审结论建议

保留现有目录。在现有入口增加两条按任务查找的路径，让没有参与前期讨论的人或 Agent 也能回答：用户要改变什么、哪些行为不能变、当前由谁实现、修改后谁维护哪份资料、什么证据才算完成。

建议以一个 F8 工作项完成三步修订和一次非作者走查。先核对现状，再补导航。用“修改成员协作界面”和“排查重试、断线恢复”同时验证查找能力与维护判断，不增加填报、审批或长期观察任务。

| 观察到的问题 | 本方案建议 | 避免的代价 |
|---|---|---|
| [文档首页](../../README.md)仍指向 GitHub；[ADR 0021](../../decisions/0021-arch-driven-local-pm.md)已规定本地优先 | 首页指向里程碑、工作项和授权规则，GitHub 标为镜像 | 不再维护两份进度 |
| [术语表](../../product/glossary.md)已有重试语义，但委派关系尚无独立条目 | 从易混场景查缺，补经确认的共享词和反例 | 不另建后端术语库 |
| [设计入口](../../../ui-design/README.md)按 Story 分组，未直接指向成员协作 | 将用户操作映射到现有 Story、组件和证据 | 不手抄组件树 |
| [代码领域地图](../../architecture/codebase-domain-map.md)仍称 Codex 是唯一已装配的原生驱动，缺少委派关键入口 | 先校正两题涉及的现行说明，再链接目标、实现和证据 | 避免把读者更快地引向旧结论 |

借鉴 OrisonSpace 的[页面变更清单](https://github.com/LumenStorm/OrisonSpace/blob/f1ce8a51bc258f95f5fac60a6fbf6fa34b84f983/docs/ui-design.md)、[界面层级](https://github.com/LumenStorm/OrisonSpace/blob/f1ce8a51bc258f95f5fac60a6fbf6fa34b84f983/docs/ui-hierarchy.md)和[数据一致性方案](https://github.com/LumenStorm/OrisonSpace/blob/f1ce8a51bc258f95f5fac60a6fbf6fa34b84f983/docs/superpowers/plans/2026-07-10-data-flow-stabilization.md)：写清变更触发条件、用户区域与实现的关系、异步结果属于哪次操作。外部方案不作为本仓规范。

## 一、资料分工：每个问题只有一个负责解释的地方

| 读者的问题 | 维护位置与责任 | 其他位置怎么用 |
|---|---|---|
| 这个词是什么意思，界面还有什么叫法？ | 产品负责人确认语义，任务作者更新[术语表](../../product/glossary.md#如何收录) | 标准名、别名、一句话区别、规则链接 |
| 用户能做什么，失败后怎么办？ | 产品负责人确认，按[产品专题](../../product/README.md)维护 | Story 演示，工作项引用验收条件 |
| 为什么这样选，目标边界是什么？ | 领域负责人维护[架构专题](../../architecture/README.md)；重要取舍进 [ADR](../../decisions/README.md) | 目标不是已上线证明；旧决策按修订关系追溯 |
| 字段和协议长什么样，当前如何运行？ | 契约作者维护 [Schema](../../../packages/contracts/DOCUMENTATION.md)，模块作者维护相邻 DOCUMENTATION.md 及源码 | 文档解释身份、写入权、约束，不抄字段全集 |
| 用户在哪里操作，实际画面是什么？ | UI 作者维护[设计契约](../../../ui-design/DESIGN.md)、场景索引与同构 Story | [逻辑剧本](../../../ui-design/storyboards/README.md)只演示跨层变化，不证明运行成功 |
| 本次能做什么、做到哪、谁批准？ | [里程碑](../../milestones/M1.8.md)定义目标；[工作项](../../work/)记录范围、版本、证据和人工决定 | 计划写路径与取舍；不自行扩大授权 |
| 哪些经验可复用？ | [经验](../../lessons/README.md)保留成因与反例；[参考](../../refs/README.md)保留外部研究 | 采纳后提炼到对应正文，历史不改写成现行要求 |

**先核对，再引用**：以候选版本逐项核对两题涉及的地图条目、模块说明、源码与已有验收记录。原文若已由其他任务修正，复用新依据。版本日期只提示检查，不能证明内容正确或过时。以实际实现为依据修订现状，保留未验证边界，不改历史记录。

**冲突处理**：先区分问题。判断当前行为查对应版本的代码和运行证据；判断应该怎样查已批准规则与决策；判断能否动手查用户授权和工作项。三者不一致时并列记录预期、实际、影响与裁决人。影响用户权限、持久化、签字范围或验收的分歧先停在该项，不能靠改文档把偏差写成通过。

## 二、统一术语和 Agent 阅读路径

1. 从两个任务提取界面文案、产品用语、契约符号和实际行为。对照[术语表](../../product/glossary.md)、[界面资源](../../../apps/desktop/src/i18n/resources.ts)和共享契约。先查同义词和同名异义，不把每个内部字段升为产品词。
2. 先区分 ThreadInput、Run 与 Attempt，Thread 与 Native Session，原生回合与 Host 执行。把“显式重试、回执未知时重放、断线重连”的区别从收录示例引到读者可直接找到的条目或规则，详见第四节。再核对委派与子线程、待处理请求与审批、执行完成与线程收尾及结果消费。快照、事件、游标和投影等工程语义留在领域正文，不把每个英文词都升为产品术语。
3. 从[根指令](../../../AGENTS.md)按任务进入现有技能：设计走 [UI 设计](../../../.agents/skills/workloom/workloom-ui-design/SKILL.md)，接线走[前端](../../../.agents/skills/workloom/workloom-frontend/SKILL.md)，运行排障走[排障](../../../.agents/skills/debug/SKILL.md)与 [Host](../../../.agents/skills/workloom/workloom-host/SKILL.md)。只读适用规则、相关章节和直接消费者，不要求通读全仓。
4. 容易误用的长文首段写用途、适用范围、前置决定和停止条件。研究只能支持讨论，方案待确认，批准的设计仍需开发授权，历史记录只证明当时版本。已有清晰说明的短文不加模板。

遇到跨层概念、模块边界或决策变化，沿用[术语与架构同步导引卡](../../../.agents/skills/workloom/guidance/engineering/truth-sync-and-adr-hygiene.md)，按第五节判断哪些资料受影响。交接只指出关键差异、依据和仍需裁决的问题。

## 三、场景 A：修改成员协作界面

**评审问题**：父窗口有两个待办，如何降低正常进度噪音，同时让人看清哪个成员在等谁、能做什么、如何进入原会话？这是查找任务，不预设改版结论。

从 [DESIGN.md](../../../ui-design/DESIGN.md) §4.3 工作面、§5.3 对话工作台、§6.3 决策卡链接到[设计 README](../../../ui-design/README.md) 的成员协作索引；索引回链适用条款，关联[布局目标](../../architecture/03-workbench-and-tools.md#一个-thread两种布局)、Thread/DelegationSurface 的[场景源文件](../../../apps/desktop/src/stories/workbench/delegation-surface.stories.tsx)与 [DelegationWorkbench](../../../apps/desktop/src/components/workbench/delegation-workbench.tsx)。从组件导入查可复用原语，不复制组件树。

| 操作 | Story 导出名 | 必须能判断 |
|---|---|---|
| 打开工作台、等待数据 | DefaultWorkbench、LoadingAndEmptyStates | 空态与仍在加载能否区分 |
| 选择成员、进入会话 | ComposerAgentPicker、ActiveMember、ObserveOnly | 当前是谁的上下文，能观察还是能操作 |
| 查看待办 | PendingDecisions | 提问和审批是否区分；父 Agent 能否回答 |
| 查看处理进度、重读结果 | ProcessingAndReread | 查看已消费的结果是否被误解为再次执行 |
| 加载失败后重读 | LoadingMember、RetryMember | 重读成员信息是否被误当成重新执行任务 |
| 处理异常、缩窄窗口 | FailureViolationAndNotDispatched、NarrowViewport | 未派发和执行失败是否可辨，关键入口是否仍可达 |

**先判断是否需要设计签字**：按[前端技能](../../../.agents/skills/workloom/workloom-frontend/SKILL.md)，只改既有文案、间距且不变更布局结构、交互或状态矩阵，可直通开发。若“降噪”改变默认折叠、审批入口或可见状态，不能按间距微调处理；先确认交互与批准范围。新页面、新面板、复杂弹窗或布局重构须先完成同构 Story 人工签字。

**设计责任**：产品负责人确认行为与恢复规则；UI 作者维护入口、文案、键盘焦点、状态和 Story，复用既有原语与语义 Token。正常过程可折叠，待决事项要能定位原请求。若只是局部密度调整，不修改全局 Token；共享视觉语义变化才回到设计契约核对双主题及受影响调用方。

**证据边界**：历史[设计签字](../../work/m1.7-f4a-delegation-ui-story-and-signoff.md)与[真实接线及 4A](../../work/m1.7-f4b-delegation-ui-wiring-and-4a-verify.md)分别查阅。新设计按[现有交接流程](../../../.agents/skills/workloom/workloom-ui-design/references/page-story.md)核对默认、空、加载、长文本、失败恢复、双语、双主题、宽窄屏和可访问性。人工批准绑定工作项、commit、路径和 Story ID；未批准的候选不能接真实路由与 Host。F8 只要求能找到这些依据。

## 四、场景 B：排查重试、断线恢复

从[代码领域地图](../../architecture/codebase-domain-map.md)按症状定位模块。以下是本次需要校正的入口，不要求重编全仓目录：

- **驱动与存储**：对照[架构总览](../../architecture/README.md)、[驱动说明](../../../apps/server/src/providers/DOCUMENTATION.md)和实际装配，校正 Codex、Pi RPC、Antigravity ACP 的接入范围；区分驱动已装配、实例可用和支持委派。按 [Schema](../../../apps/server/src/persistence/runtime/schema.ts) 与[委派存储](../../../apps/server/src/persistence/runtime/delegation-store.ts)复核“9 张核心表”的覆盖范围，改按数据归属导航，不维护易失效的固定数量。
- **成员协作**：补齐 [MCP 入口](../../../apps/server/src/mcp/orchestration-handlers.ts)、[编排接口](../../../apps/server/src/runtime/orchestration-facade.ts)、[委派内核](../../../apps/server/src/runtime/delegation-kernel.ts)、[子级决策](../../../apps/server/src/runtime/child-decisions.ts)与持久化的职责。桌面端从第三节工作台追到[线程模块](../../../apps/desktop/src/features/thread/)，补明父子双流各自的订阅、重读和失效边界。

目标关系写在已有架构专题，现行机制写在相邻模块说明。复杂转换按“对象和身份 → 前态与触发者 → 条件 → 写入与提交点 → 可观察结果 → 失败与恢复”说明。

### 先分辨用户点的是什么

| 症状 | 正确语义 | 排查依据 |
|---|---|---|
| 已知执行失败，用户明确要求再执行 | 新意图、新输入；允许先排队，不向旧 Run 追加 Attempt | [术语收录示例](../../product/glossary.md#如何收录)、[运行架构](../../architecture/02-runtime-and-providers.md#领域对象与身份) |
| 发出后没有收到受理回执 | 保留原 commandId 和冻结载荷确认原命令；同键不同载荷是冲突，不能按新模型配置重组 | [Desktop 发送说明](../../../apps/desktop/src/features/thread/DOCUMENTATION.md)、[Host 受理规则](../../architecture/02-runtime-and-providers.md) |
| 读成员详情失败或 SSE 断开 | 恢复读取和订阅，不产生新的执行意图 | [Runtime 现行说明](../../../apps/server/src/runtime/DOCUMENTATION.md)、[双流实页记录](../../work/m1.7-f4b-delegation-ui-wiring-and-4a-verify.md) |

### 三条链路各自要说明的边界

| 链路 | 状态、归属与写入责任 | 并发或失败时重点核对 |
|---|---|---|
| ThreadInput → Run → Attempt → Provider | Host 受理输入、调度 Run 并记录具体派发；普通排队可先无 Run，插话可进入已有 Run。同一线程至多一个活跃 Run。驱动掌握原生会话与回合事实 | 受理不等于开始；取消投递 ACK 不等于停止；原生回合结束不单独判定 Run 结束。重启按[恢复决策](../../decisions/0013-t3-restart-recovery-and-process-cleanup.md)核对原生历史 |
| Delegation → PendingRequest → 结果 | 父级展示原请求投影，不创建第二份可写待办。Host 核对调用关系、handle、boundRunId、attemptId、requestId 及未决状态。父 Agent 可答普通问题，审批和敏感输入交给用户 | 两端竞答只裁决一次；取消、结算后旧请求失效。看到待办、原请求得到答复、成员完成、父级消费结果是四件事。参见[协作目标](../../architecture/09-orchestrator.md#协作生命周期与消息游标流转)与[取消恢复记录](../../work/m1.7-f1b-delegation-settlement-cancel-recovery.md) |
| SQLite → 快照 → SSE → Desktop | Host 在同一事务记录输入变化与对应事件；读取快照时在同一读事务取得投影与 throughSeq。正文从原生会话读取，不把 SSE 正文当作数据库真源 | 每个 Thread 分别以 afterSeq = throughSeq 续读。无法增量恢复则重读对应快照；旧通知只提示刷新，不能授权操作。区分桌面重连和 Host 重启 |

**保留反例，而非复制日志**：[F3-D 实机记录](../../work/m1.7-f3d-child-decisions.md)中两个成员的原生请求 ID 均为 0。互换 Attempt 返回 409，正确回答 Grid 后原成员继续，重放被拒，另一审批仍保留。父级收到 input_hydration_unavailable 后重读快照恢复。应把“请求 ID 不能单独判断归属”和“断线后按线程恢复”提炼到对应正文，历史数字、版本与原始读回留在工作项。若没有对应版本的实测，只能标为规则或源码依据。

## 五、变更时由谁维护

沿用[文档生命周期](../../handbook/standards/document-lifecycle.md)对维护源的分工和第二节的导引卡。下表是两题的影响判断示例，不另立规则表。对照[线程](../../../apps/desktop/src/features/thread/DOCUMENTATION.md)和[运行时](../../../apps/server/src/runtime/DOCUMENTATION.md)已有的 `owner`、`recheck_when`、`last_verified_at`，检查触发条件是否遗漏委派与双流入口。核实对应内容后才更新核验日期，不按编辑日期刷新。

| 变更触发点 | 主责与最小维护动作 | 如何发现遗漏 |
|---|---|---|
| 改名、同词异义、权限变化 | 产品负责人确认，作者同步术语、受影响文案和规则，核对契约兼容 | 用旧叫法反查；确认用户与 Agent 权限没有混写 |
| 页面入口、菜单、快捷键或恢复路径变化 | UI 作者更新操作索引、产品说明和受影响 Story | 从用户描述找到真实场景；组件迁移只修失效引用 |
| 状态、事件、存储、幂等或重试变化 | Host 与契约作者更新相应转换、写入方、消费者和恢复说明 | 追一条成功路径和最可能造成重复副作用的反例 |
| 跨层流程或架构选择变化 | 领域负责人修订目标说明；取舍变化按 ADR 规则处理；已有剧本受影响才同步 | 对比目标、当前实现、剧本标注，不能用演示替代验收 |
| 缺陷或验收发现反例 | 交付者把版本、操作与读回留在工作项；可复用原因进经验，稳定约束回到所属正文 | 从约束能回到原证据；未证实的原因标明推断 |

维护旧资料时先找直接引用方。重复正文确认归属后改为链接；只有在入口可达、差异已解释、历史证据仍可定位时才退役旧导航。归档计划保持原貌。若出现无法确认的实现差异，记录到所属工作项，不在文档调整中顺带改产品。

## 六、持续维护：按行为变化触发

1. **开发前定位**：从任务找到适用的规则和模块说明，明确这次要改变的行为与必须保留的约束。
2. **开发时同步**：作者根据最终差异修订受影响的唯一维护源和直接引用方。纯内部重构或局部样式修正未改变语义和引用时，不强制改文档或填写“无需更新”。
3. **验收时反查**：独立 Verifier 从候选差异和实际读回判断哪些旧说明可能误导读者，再核对作者交付。实现违反批准规则就修实现；行为已获批准且说明落后就修正文。例如仍要求原命令重放时，不能靠修改说明为更换 commandId 辩护。

维护责任随行为变化而定。[DIRECT_FIX](../../handbook/workflows/issue-driven-development.md) 可无工作项，沿用已有交付记录说明实际影响，不为填报建单。若需修改超出直修范围的治理文件，按原流程核对授权再转轨。沿用现行验收与退回机制，不另加关单条件。

F8 不依赖 [#377](../../work/m1.8-harness-cleanup.md) 承接新增职责。后续实际任务若反复漏掉同类变化，再凭反例按 [evolve](../../../.agents/skills/evolve/SKILL.md) 单独评估是否需要调整技能、提示或检查。真实采用以相应任务证据为准，不从走查结果推断。

## 七、一个工作项，四组任务

获授权后在一个 F8 工作项内依次完成，前三步修订资料，第四步独立走查。

| 顺序 | 任务 | 完成依据 |
|---|---|---|
| 1 | 核对现状，统一入口和术语 | 首页与本地工作项一致；两题涉及的旧说法已定位，易混概念有明确出处 |
| 2 | 补成员协作导航 | 可从设计条款往返动作索引、Story 和复用组件，定位批准与真实接线记录 |
| 3 | 校正运行、协作与恢复说明 | 地图和模块说明与候选实现对齐；能定位写入责任、状态转换、异常恢复及历史反例 |
| 4 | 非作者独立走查 | 只给下面两道原始问题，不提示文件名。每题能指出适用规则、目标设计、当前实现、维护责任和验收证据 |

### 两道综合验收题

**A．修改成员协作界面，怎样降低正常进度噪音，又不漏掉待办？** 走查者能区分纯间距调整与改变交互，分别指出何时无需改正文、何时应同步规则与场景并核对签字。能找到处理中、重读、空态与异常场景。把旧签字当新授权或把父级可见当作有权审批，退回对应说明。

**B．用户点了重试，随后断线重连，怎样判断是否重复执行？** 走查者能解释显式重试为何提交新输入而不向旧 Run 追加 Attempt，回执未知为何重放原命令，父子线程如何按各自快照和游标恢复。沿 Provider 入口对照修订前后的地图和装配依据，说明旧版“唯一驱动”结论为何会误导排障。把重连当重新执行或只凭链接可达认定说明正确，退回对应说明。

**停止条件**：两题均能凭候选资料回答，发现的误读已回到原入口修正并复核，即完成本轮。正向同步、识别漏更和无需改动的判断并入两题，不另建样本库或跨任务跟踪。范围仅限两题、三条链路和直接引用方。

**本次需评审**：是否认可上述知识分工、按影响维护的原则，以及一个工作项内两题走查的验收范围。方案批准与实施授权分开记录。
