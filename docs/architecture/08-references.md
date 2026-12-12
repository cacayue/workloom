# 08 参考采纳索引

本页说明现行底座及目标架构分别借鉴了什么；参考项目不整体作为产品依赖。
目标结构见[总览](README.md)。基础调查日期为 2026-11-17；后续专题按各自快照注明。
原项目身份、恢复与许可入口见 [Reference 总索引](../../Reference/README.md)。

## 运行、前端与工作台

当前交互参考 [Storybook 离线场景](../../ui-design/README.md)与[设计规范](../../ui-design/DESIGN.md)：T3 的 PRs、Usage、Settings 和 Working 抽屉用于比较导航与状态呈现，不据界面推定 Host 已具备托管权限、费用数据或后台能力。

| 参考 | 采纳范围 | 不引入的内容 |
| --- | --- | --- |
| [T3](../../Reference/catalog/agent-runtimes/t3code/README.md) | 默认对话入口、按 Thread 同步对话、独立启动回合、执行所有权、Provider 与工具呈现；目标编排层借鉴隐藏 `childThreadId`、Host MCP 委派入口、Outbox 车道 FIFO 与父取消不可逆降级护栏 | Workloom 的可选研发流程与同功能串行自动接棒是自身选择，不宣称 T3 没有权限限制 |
| [Pi](../../Reference/catalog/agent-runtimes/pi/README.md) | SDK/RPC、扩展与 Skill | 不重复建立宿主状态 |
| [ABP 插件模块](https://github.com/abpframework/abp/blob/6d427b3b60ea9bb397093b4e9ed630f9de1e6a60/docs/en/framework/architecture/modularity/plugin-modules.md) | 启动发现与统一生命周期 | 不引入 .NET、DLL 扫描或动态程序集加载 |
| [DSH](../../Reference/catalog/agent-runtimes/deepseek-harness/README.md) | 插件依赖声明、资源作用域和卸载清理 | 不引入 Cordis 容器、动态重装配或第二套完整运行循环 |
| [Codeg](../../Reference/catalog/agent-runtimes/codeg/README.md) | Web/桌面共享服务和会话呈现；编排层借鉴 `plan_create` 一次提交多步自动推进、`worktree_fingerprint` 指纹门控与 `card_acts` 一次性幂等消费 | 不因此增加 Rust 后端；不引入可能引发异步取消误复活的自动 `revive_step` |
| [Orca](../../Reference/catalog/agent-runtimes/orca/README.md) | 源码微调参考；Design Mode 的点选交互只用于设计画布自身的沙盒画板（见下文）；对外部 Provider 原生子代理采用被动 Hook/RPC 观测与用量归并到父 Run | 不引入第二套运行时或重复调度原生子代理；不对生产页面注入 Inspector |
| [claw-code](../../Reference/catalog/agent-runtimes/claw-code/README.md) | 编排子代理借鉴按角色做工具白名单硬裁剪（默认剥离递归派生工具）与心跳新鲜度分类（`Healthy`/`Stalled`/`TransportDead`） | 不采用其进程内裸线程 + JSON/MD 文件状态存储与 `DangerFullAccess` 粗放权限 |
| 豆包 | 专业能力发现与工作台入口 | 仅作产品交互参考 |
| [ACP](../../Reference/catalog/protocols-tools/agent-client-protocol/README.md) | Client 与 Agent 的能力协商 | 不替代任务协调或 MCP |

T3 关键依据：
[启动回合](https://github.com/pingdotgg/t3code/blob/90a098bb4b5f22bb9178f1e4d129a0e09bedccbb/packages/client-runtime/src/state/threadCommands.ts#L308-L313)、
[订阅 Thread](https://github.com/pingdotgg/t3code/blob/90a098bb4b5f22bb9178f1e4d129a0e09bedccbb/packages/client-runtime/src/state/threads.ts#L1003-L1028)、
[执行边界](https://github.com/pingdotgg/t3code/blob/90a098bb4b5f22bb9178f1e4d129a0e09bedccbb/docs/internals/overview.md)、
[ProviderAdapter](https://github.com/pingdotgg/t3code/blob/90a098bb4b5f22bb9178f1e4d129a0e09bedccbb/packages/provider-core/src/server/ProviderAdapter.ts)、
[Provider 接入](https://github.com/pingdotgg/t3code/blob/90a098bb4b5f22bb9178f1e4d129a0e09bedccbb/docs/internals/adding-a-provider.md)。
UI 的直接来源与接受版本见[工作台专题](03-workbench-and-tools.md)。

### 编辑器职责参考

| 参考依据 | 采纳内容 | Workloom 边界 |
| --- | --- | --- |
| T3 固定提交 `90a098bb4b` 的 [ComposerPromptEditorTiptap](https://github.com/pingdotgg/t3code/blob/90a098bb4b5f22bb9178f1e4d129a0e09bedccbb/apps/web/src/components/ComposerPromptEditorTiptap.tsx) 与 [ChatMarkdown](https://github.com/pingdotgg/t3code/blob/90a098bb4b5f22bb9178f1e4d129a0e09bedccbb/apps/web/src/components/ChatMarkdown.tsx) | Tiptap/ProseMirror 承担对话输入，react-markdown 承担展示；借鉴结构化上下文胶囊 | Workloom 的文件、双链与 Node 补全是目标契约，不把 Composer 变成项目 Markdown 富文本编辑器 |
| [Orca Monaco editor](https://orca.dev/docs/editing/monaco)（2026-11-19 查阅） | Monaco 源码微调、工作树 Diff 与保存冲突检查 | 只采纳轻量编辑/审查方式；CodeMirror 6 或 Monaco 二选一，不接 LSP、IntelliSense 或插件市场 |

Orca 文档仍描述部分语言扩展导航；“不做 LSP/IDE”是 Workloom 的范围选择，不作为上游永远没有相关能力的断言。首版知识正文始终为 Markdown 源码，预览不写回文件；不实施富文本 Markdown 往返转换链。包版本由实施 Issue 验证后锁定。

## 设计、浏览器与协作

| 参考 | 采纳范围 |
| --- | --- |
| [Stitch](https://blog.google/innovation-and-ai/models-and-research/google-labs/stitch-ai-ui-design/) | 多方案并排、框选区域对话改稿；对应设计画布审阅态的归一化框选与 `#1..#N` 批注。不假定可嵌入闭源实现 |
| [Orca Design Mode](https://orca.dev/docs/browser/design-mode) | 点选元素 → DOM / 计算样式与局部截图进入对话；只用于设计画布自身的沙盒画板，不对生产页面注入 Inspector，不依赖 source map |
| [OpenDesign](../../Reference/catalog/design-frontend/open-design/README.md) | 设计系统驱动的对话生成、预览内框选评论与锚定浮窗；不复用第二套会话系统 |
| [Onlook v2](../../Reference/catalog/design-frontend/onlook/README.md) | React Flow 画布模型（`CanvasDoc` / `CanvasNode`）、设计草稿放在 checkout 之外并独立来源隔离、拾取与选区标记的 `requestAnimationFrame` 合帧；v2 主动放弃 v1 样式面板 AST 双向写回，是 [ADR 0022](../decisions/0022-unix-ui-design-canvas-and-handoff-boundary.md) 的旁证。不引入 Electron 外壳、StyleX、Central Icons 与品牌素材 |
| [open-pencil/open-pencil](../../Reference/catalog/design-frontend/open-pencil/README.md) | 历史矢量方案对照；不集成节点树 |
| [ZSeven-W/openpencil](../../Reference/catalog/standalone/openpencil/README.md) | 未采用的完整编辑器；公开 Web SDK 只读，不混淆同名项目 |
| [Penpot](../../Reference/catalog/design-frontend/penpot/README.md) | 团队设计平台替代；保留活动目标绑定约束 |
| [Lightpanda browser](../../Reference/catalog/browser-computer/browser/README.md) | 机器读取，不承担视觉验收 |
| [CUA](../../Reference/catalog/browser-computer/cua/README.md) | 桌面与视觉操作补充 |
| [Jev Ultrafast](../../Reference/catalog/browser-computer/jev-ultrafast/README.md) | 编号动作、批量观测；后续参考 Browser Use 主项目 |
| [Yjs 参考组](../../Reference/Yjs/README.md) | CRDT、编辑器绑定、浏览器持久化与 AFFiNE 工作区参考 |

协议依据：[ACP](https://agentclientprotocol.com/protocol/overview)、[Yjs WebSocket](https://docs.yjs.dev/ecosystem/connection-provider/y-websocket)、[Awareness](https://docs.yjs.dev/api/about-awareness)。
版本约束见下表与[技术栈](01-technology-stack.md)，没有将本地 Yjs 14 RC 混作 yjs 13。

### 协作编辑本地包版本快照（2026-11-17）

| 本地包 | 版本/依赖 | 结论 |
|---|---|---|
| `@open-pencil/collab` | `0.17.0-beta.4`；`yjs ^13.6.32` | 历史参考，不作为 Design 工作台依赖 |
| `Reference/Yjs/yjs` | `@y/y 14.0.0-rc.30` | 非上述 yjs 13 包，不得混用 |
| `Reference/Yjs/y-prosemirror` | `@y/prosemirror 2.0.0-15`；依赖 Yjs 14 RC | 不能按稳定版文档混用 |
| `y-indexeddb` | `9.0.12`；`peer yjs ^13.0.0` | 只负责浏览器本地持久化 |

上述版本表为 2026-11-17 本地参考快照，不是兼容测试结果；后续选择协作编辑器时，须锁定其兼容的发布组合，再验证编辑、保存、恢复与协作。单人首版不接 Yjs；后续协作试点采用 **Yjs 13 + y-prosemirror 1.x + 对应编辑器绑定** 方向；AFFiNE 只补充文档与白板的统一工作区参考，首版不引入整套运行时。Design 工作台采用[纯设计画布 + 交接包](10-ui-design-canvas.md)，画板与交接包是文件，不依赖 Yjs。

### 浏览器与设计编辑器选型调研备注

[Orca Design Mode 官方说明](https://orca.dev/docs/browser/design-mode)（2026-11-19 查阅）支持点选页面元素，提取局部 DOM、计算样式与截图注入对话；源码位置依赖可用的开发 source map。按 [ADR 0022](../decisions/0022-unix-ui-design-canvas-and-handoff-boundary.md)，Workloom 只在设计画布自己的 HTML 沙盒画板上借鉴这一点选交互：返回 `data-slot` / `data-role` / DOM 路径与局部截图，附件放入下方输入草稿，由用户补充批注后发送。不对生产页面注入 Inspector，不解析 source map 或组件源码位置。

- **浏览器观测参考**：Jev 的编号元素与批量观测方法值得借鉴；该项目当前已进入 Browser Use ultrafast，但不把实验中的速度指标当作通用可靠性依据。

| 设计参考 | 用途 | 目标选择 |
|---|---|---|
| Stitch | 多方案并排、框选区域对话改稿 | 参考交互；对应画布审阅态框选，不假定可嵌入闭源实现 |
| OpenDesign | 设计系统、模板、对话生成、预览内框选评论浮窗 | 参考工作方式与框选浮窗；不复用第二套会话系统 |
| Onlook v2 | 本地无限画布、多视口预览、BYOA 改码 | 借鉴画布模型、草稿隔离与 `rAF` 合帧；不采用其「画布直连用户运行中应用并改码」的主线，不引入非 Apache-2.0 部分 |
| open-pencil/open-pencil | 矢量编辑器、Core、Vue SDK | 仅作对照，不集成 |
| ZSeven-W/openpencil | 完整编辑器与多 Agent 设计 | 不作为替代运行时；公开 Web SDK 是只读查看器 |
| Penpot | 自托管设计资产与团队协作 | 仅作外部参考，不拆内部画布 |

补充限制：[Penpot MCP](https://help.penpot.app/mcp/) 当前跟随焦点页面且仅支持单个活动 MCP 标签。若采用 Penpot，必须显式绑定设计资源并协调写入目标，增加 Yjs 不能替代此目标管理。

## 跨任务交付参考（2026-12-12）

下列取舍用于目标架构。链接指向本地参考说明，提交号标识本次阅读的版本。

| 参考与快照 | 采用的思路 | Workloom 的边界 |
| --- | --- | --- |
| [Symphony](../../Reference/catalog/agent-runtimes/symphony/README.md) `be10a1b7` | [续做前回读工作项](02-runtime-and-providers.md#任务恢复与上下文选择)，区分正常返回、执行失败和等待人 | 不因任务仍开放就自动启动下一轮 |
| [Paperclip](../../Reference/catalog/agent-runtimes/paperclip/README.md) `4de07b0a` | 按任务、驱动与工作区判断会话是否仍可用；[验收](05-project-management.md#feature-与里程碑验收)不能绕过必要决定 | 不另建项目台账，不将旧审批转给新会话 |
| [GSD Core](../../Reference/catalog/agent-skills/gsd-core/README.md) `7a62c4ad` | 按角色选择交接材料，核对实际产物和计划依赖 | 不强制创建阶段文档、换线程或提交代码 |
| [Beads](../../Reference/catalog/memory-knowledge/beads/README.md) `3a6b78c2` | [按依赖判断就绪](05-project-management.md#工作依赖与就绪判断)，区分归属和阻塞 | 不引入独立任务库或固定排程 |
| [Agent Orchestrator](../../Reference/catalog/agent-runtimes/agent-orchestrator/README.md) `57a9be50` | [外部反馈](05-project-management.md#外部反馈与返工)按来源去重，已解除的冲突再次出现可重新提醒 | 只读观察不是写入授权 |
| [SpineCodex](../../Reference/catalog/agent-runtimes/SpineCodex/README.md) `3a148a98`、[spine-plugin](../../Reference/catalog/agent-runtimes/spine-plugin/README.md) `514def1b` | 区分历史轨迹与当前工作需要的材料，保留用户更正和结果引用 | Host 管理任务交接，不接管驱动的推理循环，不假定可改写原生模型请求 |

## 项目、图谱与记忆

| 参考 | 采用方式 |
| --- | --- |
| [gh](https://cli.github.com/manual/gh_issue) | GitHub Issue/PR 适配与结构化读取 |
| [Backlog.md](../../Reference/catalog/protocols-tools/Backlog.md/README.md) | 可选本地迭代与实施台账候选；不作为首版前置条件 |
| [Archify](../../Reference/catalog/protocols-tools/archify/README.md) | 计划、依赖与架构的交互呈现 |
| [Plane](../../Reference/catalog/protocols-tools/plane/README.md) | 项目、Cycle、Module、View 参考，不增加另一主库 |
| [CodeGraph](../../Reference/catalog/protocols-tools/codegraph/README.md) | 本地 Rust AST + SQLite FTS5 代码关系与影响范围；保留来源和推导依据 |
| [groma.md](../../Reference/catalog/protocols-tools/groma.md/README.md) | 只读参考 C4 和 Markdown 架构表达 |
| [Magpie](../../Reference/catalog/protocols-tools/magpie/README.md) | 只参考记忆入口、作用域和生命周期，不采纳模型网关 |
| [mem0](../../Reference/catalog/memory-knowledge/mem0/README.md) | ADD-only 抽取、去重、多信号检索候选 |
| [llmwiki](../../Reference/catalog/memory-knowledge/llmwiki/README.md) | 来源引用、增量提炼、确定性 lint；更新现有正文，不另建 Wiki |
| [claude-mem](../../Reference/catalog/memory-knowledge/claude-mem/README.md) | 执行观察、摘要与分层读取 |
| [TencentDB-Agent-Memory](../../Reference/catalog/memory-knowledge/TencentDB-Agent-Memory/README.md) | Team、Owner、版本、可见性和资产配装，不采用 Proxy |

文档与记忆取舍由[知识专题](07-knowledge-memory.md)与下表共同维护。
用户提供的[记忆研究记录](../../Reference/SourceDOC/ChatGPT-Agent记忆研究项目%20恒一-20261117-1439.md)保留来源身份。
Hindsight 与 adrkit 保留补充阅读。memsearch 是全文基线后的候选，不是必装依赖。
未复核研究记录的全部论文，不据此承诺性能改善。

### 知识与记忆参考取舍详情

| 参考 | 采用内容 | 代价与不采用内容 |
| --- | --- | --- |
| Matt skills | 单一事实源、上下文指针、按需创建、及时删减 | 不把复杂规格生成作为所有任务前置 |
| Addy documentation-and-adrs | 原因、取舍、已有约定与漂移检查 | 其旧 ADR 保留策略不是普通文档副本策略；提交顺序不证明语义正确 |
| Superpowers | 设计与执行交接，明确完成条件 | 不引入知识审批与固定计划链 |
| rd-harness | 标准工作台的阶段与受控交付 | 轻量入口不继承跨仓政策锁定和全部合同 |
| Obsidian | 双链、属性、标签、就地预览与文件派生视图 | 不要求安装，不强制 Wikilink、块数据库或全局图谱 |
| llmwiki | 来源引用、增量提炼、引用查询与确定性 lint | 更新已有项目正文，不复制第二套 Wiki；独有注释单独保全 |
| memsearch | Markdown 为源、派生索引、逐层检索 | 后续候选；Milvus 和嵌入增加运行成本 |
| Magpie | 记忆入口、作用域和来源 | 不引入模型网关或 Proxy |
| mem0 | 去重与检索实现候选 | 后续与全文基线比较，不管理正式文档或批准 |
| claude-mem | 执行观察、摘要到详情的渐进读取 | 优先消费已有 Run，不重复部署采集器 |
| TencentDB-Agent-Memory | 团队可见性和资产配装经验 | 团队需求形成后再评估，不提前部署完整平台 |
| [ai-memory](https://github.com/akitaonrails/ai-memory) | 启发 CJK unigram/bigram 辅助 FTS5 中文短词检索、覆盖优先预算装配、可选源码漂移提示（`code_stale`）与跨宿主只提供摘要不伪称已读（Offer, Not Claim） | 不引入独立于业务代码仓的外置 Wiki 主库，不采用无分支/checkout 隔离的项目级混存，不按访问时间衰减自动清理强制规范 |
| [OpenViking](https://github.com/volcengine/OpenViking) | 启发跨轮次同版本召回冷却去重（`RecallLedger`，仅降自动推荐噪音、不拦显式重读且不跨 `attempt` 继承 `read`）与检索基线统计维度；L0/L1/L2 分层仅作远期演进参考 | 不引入 Python+Rust+C++ 重型常驻服务、自建 `viking://` 虚拟文件系统、外部 VLM/Embedding 异步强依赖及 AGPL-3.0 传递依赖 |
| [Claude Code Memory](https://docs.anthropic.com/en/docs/claude-code/memory) | 启发纵向四层加载金字塔、单次会话受双预算约束的启动目录导航快照、闭合四桶准入（禁写代码可推导事实）与有真实时间/记录依据时的 Dream 相对时间绝对化 | 正式项目规则落盘业务 Git 仓库而非 `~/.claude` 私有目录；动态导航数据与可信宿主指令严格隔离；离线整理受 Host 持久检查点、成本熔断与变更性质护栏约束 |
| [dsh-superagent-fleet](https://github.com/geyonder/dsh-superagent-fleet)（同系原型见 [dsh-superagent-prototype](../../Reference/catalog/agent-runtimes/dsh-superagent-prototype/README.md)） | 启发多工作区接入与记忆启用解耦（脏工作区零侵入）、工作区本地 Markdown 为唯一事实源、热入口防膨胀（不将 `AGENTS.md` 充当临时笔记）、源头密钥筛查及按需轻指针读取与写回分离；`KnowledgeFlag`、`rule_verifications`、Host 本地 MCP 与三态留痕属 Workloom 本地契约决定（[ADR 0019](../decisions/0019-knowledge-flags-hash-verifications-and-host-mcp.md)） | 不绑定单一 DeepSeek Harness 运行时，不照搬其逐次落盘确认弹窗或强制新建 `.memory/` 目录约定，不将验证哈希回写污染 Markdown frontmatter，亦不因精简控制面而放弃面向 1–3 人协作的可选编排与决定持久化 |
| [Anthropic Knowledge Wiki](https://github.com/anthropics/claude-quickstarts/tree/main/managed-agents/knowledge-wiki) | 启发超长规范顶部摘要建议与 `read_knowledge` 按行/段渐进试读、「禁止局部阅读后下全局不存在断言」纪律、0-Token Lint 显式别名冲突（`shared_aliases`）/异常拆分别名检查，以及 Dream 启动前成本预估熔断、上游失败熔断与受控合并改名/基线核验删档 | 不照搬全量语料双遍重编译管线与模型动态生成/执行 JS 编排脚本，不脱离业务仓库另建独立编译产物 Wiki；物理删除仍由 Host 核验写前基线并经人类一次明确确认（INV-04） |

本方案采用原始记录、正式知识和派生视图分离，严格区分上述外部方案的启发价值与 Workloom 本地边界决定，不沿用研究记录中的全部治理与数据库建议。

## 文档维护与可组合 Skill

| 参考 | 采用方式与边界 |
| --- | --- |
| [Matt skills](../../Reference/catalog/agent-skills/matt-skills/README.md) | 单一事实源、按需读取、职责分离；不强制复杂规格 |
| [Addy skills](../../Reference/catalog/agent-skills/addy-agent-skills/README.md) | 原因、取舍与漂移检查；不直接套用全部 ADR 生命周期 |
| [Superpowers](../../Reference/catalog/agent-skills/superpowers/README.md) | 设计到执行的交接；不引入知识审批流程 |
| [RD Harness 阅读副本](../../SourceProject/skills/rd-harness-auto.source.md) | 标准工作台的方法参考；不加载旧仓执行入口，轻量方法与其重型合同隔离 |
| [Obsidian 反向链接](https://obsidian.md/help/plugins/backlinks) | 正向引用派生反向导航；名称提及仅为建议 |
| [Obsidian 属性](https://obsidian.md/help/properties) | 按需结构化类型、别名与适用范围，不要求全库迁移 |
| [Obsidian 标签](https://obsidian.md/help/tags) | 横向主题聚合，不代替正式对象关系 |
| [Obsidian Bases](https://obsidian.md/help/bases) | 文件与属性生成主题视图，不复制正文或建设通用查询引擎 |
| [Obsidian 数据存储](https://obsidian.md/help/data-storage) | 文件正文与可重建元数据缓存分离，不要求使用 IndexedDB |
| [Obsidian 内部链接](https://obsidian.md/help/links) | Markdown 互操作与改名更新，不强制 Wikilink |
| [memsearch](../../Reference/catalog/memory-knowledge/memsearch/README.md) | Markdown 维护源、派生检索与逐层展开；后续候选 |
| [SQLite FTS5](https://www.sqlite.org/fts5.html) | 复用本地全文能力；中文短词需要验证 |

具体方法依据：[writing-for-agents](https://github.com/mattpocock/skills/blob/main/skills/productivity/writing-for-agents/SKILL.md)、[domain-modeling](https://github.com/mattpocock/skills/blob/main/skills/engineering/domain-modeling/SKILL.md)、[documentation-and-adrs](https://github.com/addyosmani/agent-skills/blob/main/skills/documentation-and-adrs/SKILL.md)、[brainstorming](https://github.com/obra/superpowers/blob/main/skills/brainstorming/SKILL.md)。
这些是本次研究来源，不是产品运行时锁定版本。

## 规则、方法与检查工具

本轮补充参考按 2026-11-19 查阅；采用范围如下，参考不自动成为依赖或全局门禁。

| 来源 | 采用方式 | 版本与边界 |
| --- | --- | --- |
| 项目已有编译器、Lint、测试与 CI | [项目绑定](03-workbench-and-tools.md#项目绑定配置)引用原入口，检查实际接线、范围和输出 | 以项目清单、锁文件及实际工具为准，不复制命令或假造已通过 |
| [Matt codebase-design](../../.agents/references/upstream/mattpocock/codebase-design/README.md)、[diagnosing-bugs](../../.agents/skills/debug/SKILL.md) 与 [retro](https://github.com/mattpocock/skills/blob/main/skills/engineering/retro/SKILL.md) | 小接口、定位原因、先核对已有检查，再将机械性问题落实到确定性检查 | 本地已安装资产记录实际修订；retro 为方法参考，不据此自动安装或要求每任务复盘 |
| [Effect 官方 Skills](https://github.com/Effect-TS/skills)与[本地版本查证指引](../../.agents/skills/workloom/resources/sources.md#effect) | 按目标包查证 API 与资源管理方法 | 用于宿主侧的资源与执行编排，含 `provider-core` 端口；Desktop 与跨进程线协议不依赖 Effect |
| [ESLint no-restricted-imports](https://eslint.org/docs/latest/rules/no-restricted-imports) | 简单 JS/TS 导入边界优先复用现有 ESLint 规则 | 复杂模块分组再评估专用插件；静态导入检查不证明运行时权限或业务正确 |
| [Playwright Tracing](https://playwright.dev/docs/api/class-tracing) | 组合实际断言报告、trace 与必要截图/录屏 | `context.tracing` 记录浏览器操作与网络，不记录 `expect`；正式测试按 Playwright Test 配置采集，保留检查范围 |

规则落实方式与证据模型由 Workloom 正文定义，不从参考项目导入第二套执行循环。选用方法时记录来源和实际修订，查阅日期不等于产品锁定版本；检查结果按[运行契约](02-runtime-and-providers.md#候选检查与证据契约)关联真实候选。

## 使用证据的边界

原文调查不是安装、兼容性或性能验收。
第三方源码保持只读，源码引入前检查目标版本与传递依赖许可。
已接受的产品设计、目标架构和实际运行结果分别记录。
