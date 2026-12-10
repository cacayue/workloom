---
type: roadmap
milestone: M1.5
updated_at: 2026-12-10
---

# Workloom 全局路线图（领域 × 体验里程碑）

派生只读视图，由 `pnpm progress:sync` 从 [docs/roadmap.json](docs/roadmap.json)、[任务工作包](docs/plans/README.md) 与 GitHub Issues/Milestones 同源生成；不手写实时完成状态。

<!-- auto:start -->

## 1. 版本周期与成熟度总览

| 阶段 | 定位 | 能力槽完成度 | 待拆票 | 目标闭环摘要 | 本阶段不做（Non-Goals） |
| --- | --- | --- | --- | --- | --- |
| [M1.1 · 用 Codex 完成可恢复对话](docs/architecture/README.md#分阶段交付路线图m1m4) | Shipped | 3 / 3 | 0 | 桌面完成真实只读 Codex 回合；运行中刷新恢复同一 Run、启动次数 = 1；断连待核对后人工解除 | 项目绑定、取消与设计稿工作台重构留 M1.2；插件配置面板、多人实时协作与画布 |
| [M1.2 · 工作台对话体验与项目 Worktree 隔离](docs/architecture/README.md#分阶段交付路线图m1m4) | Shipped | 4 / 4 | 0 | 按设计稿重构工作台外壳、可折叠线程侧栏、多标签顶栏、统一对话流与 Unified Composer；绑定项目与隔离槽位，拒绝失效槽位，取消运行中的 Run | 工具时间线留 M1.3；Pi 与底部终端留 M1.5；知识库/待办/PR/画布入口暂隐藏 |
| [M1.3 · 对话核心硬化与实时交互闭环](docs/architecture/README.md#分阶段交付路线图m1m4) | Shipped | 8 / 10 | 0 | 在项目间切换对话，实时查看回复、审批请求和工具执行结果；支持无锁自动重启恢复与进程清场、工作台简中/英语双语切换、延迟持久化草稿与线程收尾 | 输入升级、附件与运行中补充指令单列 M1.4，不扩容拖慢 M1.3 收口；插件装配留 M3；插件配置面板、多人实时协作与画布 |
| [M1.4 · 对话底座重构与完整交互闭环](docs/decisions/0011-conversation-timeline-hot-switch-and-attachments.md) | Shipped | 8 / 8 | 0 | 清理测试 DB 重建对话底座（输入信箱与执行权解耦、统一续跑原语、完整因果时间线、单通道增量流），交付 6 态主按钮（含 ▶ 一键续跑与 500ms 防误触）、运行中 Queue/Steer、Tiptap 富输入与两阶段附件图片渲染、乐观上屏与滚动位置恢复、长回复体验（复制与折叠、正文文件芯片、本轮工具报告的逐文件增删折叠卡、轮次进度轨、离底未读与按线程恢复阅读位置；并在不改变正文安全边界下分片交付代码高亮、Mermaid 围栏图与惰性静态 HTML 围栏预览）、项目常驻与折叠持久化、侧边栏悬停卡/预取/撤回条/右键菜单及全局三层微动效（含尺寸平滑与切主题防闪烁），为后续多 Agent 打牢基础 | 不做多 Agent 编排器、Subagent 与 Workflow（本轮底座预留插槽，留 M1.6）；不做 Pi 驱动与跨实例上下文交接实装（留 M1.5，本轮仅预留时间线交接节点）；不做 Checkpoint、Turn Diff、对话/文件回滚、Fork 分支与 Merge Back（留后续独立专题）；本轮更改摘要不是 Git 净差、回滚入口或终态 EvidenceRef，不为摘要扫描工作区或持久化第二份会话正文；不执行消息正文 HTML/脚本，静态 HTML 围栏预览仅限 sandbox="" 零脚本隔离、禁网络、禁 Host 桥；不在消息流实现知识文档编辑与规则回滚（M2.x）、插件业务验收（M3.1）或可交互批注画布（M4.1）；不做 KaTeX 数学公式、音视频/PDF/Office/Notebook 富文档预览与 PlantUML/JSON 数据图表（已登记 TODOS.md / TBD 延后）；不做限流自动定时恢复、Token 压缩开关、Plan 产物卡、暂缓（Snooze）定时唤醒、多条 Stash 与语音输入；不做侧栏 @dnd-kit 拖拽排序/拖放接入、会话内 ⌘F 查找与划词引用浮条（留后续桌面体验专题） |
| [M1.5 · 对话流与工作区管理、设置重构及 Pi 多驱动内核](docs/architecture/README.md#分阶段交付路线图m1m4) | Current (Now) | 1 / 6 | 4 | 前期补齐对话流分界重构、左侧渐进目录、40 万字分页与真实对话分支，落地项目/主目录分支切换、占用感知与隔离 Worktree 全链路管理，并完成设置页面重构与工作台偏好持久化；随后在同一线程同 checkout 内往返使用 Codex 与 Pi 完成任务，两种驱动终态均产出可核验 EvidenceRef，并在工作台查看终端与文件结果 | 图形化推送、开 PR、本地一键合并与冲突解决面板留二期；插件装配留 M3 |
| [M1.6 · 多 Agent 协作：只读成员与确定性信号](docs/architecture/09-orchestrator.md#分阶段落地路线) | Forward Looking | 0 / 3 | 3 | 在 M1.4 单车道内核与 M1.5 Pi 驱动之上，落地只承载协作工具的最小 Host 本地 MCP Server：显式启用协作后以正交参数派生只读成员（agent_spawn / agent_ps / agent_kill），受活跃并发槽位与 max_depth = 1 约束；子成员确定性状态（SIGCHLD）与最终结果回传父线程，父取消经单库条件更新生效、迟到回执降级 disposed；能力不齐返回诚实前置错误码；Meter 供人与模型按需拉取，可选预算阈值越线发 budget_exceeded；首条验收先 Codex 编码 → Codex 新上下文只读 Review，再 Codex 编码 → Pi 只读 Review | 成员间互发消息、游标待办与 Live Steer 留 M1.7；写权限成员、运行隔离巡检与 gate 交接留 M1.8；不建静态 DAG/Playbook 流程引擎、不写死固定超时/轮次看门狗、不引入平行 .ndjson 文件总线；不宣称完成知识渐进披露（留 M2 接入知识索引与 Host MCP） |
| [M1.7 · 多 Agent 协作：成员信箱与人类通道](docs/architecture/09-orchestrator.md#分阶段落地路线) | Forward Looking | 0 / 2 | 2 | 在 M1.6 只读成员之上，提供 msg_send / msg_read 极简信封与 host-state.db 只追加消息表：唤醒只做三项确定性过滤并合并去重，待办以 ack_cursor 定义，回合正常结束隐式确认、异常结束不确认，idle 复查同一游标至多补发 1 次；ask 聚焦卡与仅按未决人类请求的单成员投递暂缓；停滞纯观测告警；诚实 Live Steer；抽屉消息 Feed 与动态增删成员 | 运行隔离巡检、写权限协作与 gate 交接留 M1.8；不按输入框草稿暂缓投递，不跟踪发起方是否仍在等待；M1.6 验收后若拆分收益不显著，按 ADR 0020 重议条件推迟 |
| [M1.8 · 多 Agent 协作：运行隔离与写权限协作](docs/architecture/09-orchestrator.md#分阶段落地路线) | Forward Looking | 0 / 2 | 2 | 在 M1.7 信箱之上，以临时端口、临时数据源与无痕浏览器上下文支持运行隔离只读巡检并在清理前持久化 EvidenceRef；开放写权限子成员与两步权限映射（当前仅只读 / 整个 Worktree 可写两档，目录级收窄返回 scope_not_enforceable）；同 Worktree 共用单写租约，并行写使用独立 Worktree 且合并与冲突裁决归交付责任人；人工手改经 gate 交接 | 运行隔离不是操作系统 namespace 或容器沙盒，不承诺运行不可信代码；Host 不自动合并或替模型挑选冲突版本；跨工作台插件装配、待办聚合与业务验收留 M3.1；多人协作留 M5 |
| [M2.1 · 领域知识库与在线召回底座](docs/architecture/07-knowledge-memory.md#索引双链与按需检索) | Forward Looking | 0 / 2 | 1 | 点亮领域知识库入口，在三栏面板读写文档；按 checkout 落地 knowledge-index.db（FTS5 中文全文、显式术语别名锚点、反链与文件监听刷新）与 0 Token 最小载荷召回，建立 20–30 题真实检索基线 | 人类决定持久化、在线 Lint、对账与回滚留 M2.2；画像与图谱留 M2.3；可控离线整理（Dream）留 M2.4；不做知识文档富文本往返 |
| [M2.2 · 在线记忆维护、对账与安全回滚](docs/architecture/07-knowledge-memory.md#先筛选上下文再调用-agent) | Forward Looking | 0 / 2 | 2 | 普通对话持久化人类业务决定，支持两级正文原位维护、在线 0 Token Lint、原文/Git 对账、按 Attempt 回查原生原话，并在普通 Thread 与知识库复用规则 Diff 与安全 Git 原生回滚 | 画像与图谱偏差视图留 M2.3；可控离线整理（Dream）留 M2.4；不引入文档保存审批状态机 |
| [M2.3 · 项目画像与代码图谱感知](docs/architecture/06-code-intelligence.md#接入验收) | Forward Looking | 0 / 3 | 2 | 查看带来源的项目画像与一键绑定，从 Graphify 关系定位源码并查看预期规则 vs 当前实现偏差 | 不引入向量检索；实时协作与插件装配留待 M3 |
| [M2.4 · 可控离线整理试点（Controlled Dream）](docs/architecture/07-knowledge-memory.md#可控离线整理controlled-dream) | Forward Looking | 0 / 1 | 1 | 显式开启后，由手动或 Thread 收尾（Settled）触发受限离线整理，按 checkout 幂等检查点消费终态 Run 与批注，输出晨报 Diff、回滚入口与可选 ADR 回填检查 | 独立验收，不反向阻断 M2.1 至 M2.3；夜间定时调度与研发验收卡联动留 M3.1；禁用通配删除与全库无人值守自动删改 |
| [M3.1 · 可选研发流与项目管理工作台](docs/architecture/05-project-management.md#目标清单与待我处理) | Forward Looking | 0 / 5 | 4 | 点亮项目与待办、Pull requests 与内联决策/验收卡片；启用插件后按需走研发阶段，在目标清单派发、待我处理中验收，并复用 Dream 路径接入夜间定时调度 | 画布留 M4；强制外置任务文件、插件市场、全局研发门禁 |
| [M4.1 · UX/UI 批注画布与测试验收](docs/architecture/03-workbench-and-tools.md#测试与验收视图) | Forward Looking | 0 / 2 | 2 | 点亮顶部 [对话 \| 画布] 分屏与组件抽屉，从设计批注定位修改，以快照和浏览器证据完成人工验收 | 多人协作留在 M5；多人实时同步房间、在线状态协同、多用户权限体系与分布式运行拆分 |
| [TBD · 待讨论里程碑（桌面体验延伸）](ui-design/DESIGN.md) | Forward Looking | 0 / 1 | 1 | 收录尚未锁定版本的桌面效率与工作台体验延伸项，待后续按真实使用痛点排入正式里程碑 | 不阻塞当前发布里程碑收口；未锁定具体排期前不提前建设专用后端契约 |

## 2. 按里程碑查看功能路线

### Current (Now)

#### M1.5 · 对话流与工作区管理、设置重构及 Pi 多驱动内核

- **[底座] Pi 驱动、同线程往返切换与终态证据** · Agent 运行与多驱动 · Experimental · 🟠 待拆票 — 同一 Thread 同 checkout 支持 Codex ↔ Pi 往返切换并区分各自绑定与历史 Attempt；两种驱动终态均产出带来源与覆盖范围的 CandidateRef/EvidenceRef。
- **[底座] 跨实例上下文交接** · Agent 运行与多驱动 · Experimental · 🟠 待拆票 — 跨 Provider 切换时由 Runtime 记录交接状态与回执，在对话流中准确展示待处理、进行中、已交接与失败原因（Phase 2，待后续讨论）。
- **[功能] 对话流重构、目录导航与对话分支** · 统一对话与工作台 · Beta · ✅ 已验落地 — 统一对话展示与四层轮次分界、左侧自然空位渐进目录、40 万字窗口分页、⌘F 线程检索、划词引用与真实对话分支（forkFromRun）。 [#251](https://github.com/cacayue/workloom/issues/251)
- **[功能] 项目、分支与 Worktree 管理** · 统一对话与工作台 · Beta · 🔵 待验收 — 主目录 Git 分支探测与占用感知切分支、新建对话一键隔离 Worktree 惰性创建，以及项目设置中的安全 Worktree 清理与分支回收。 [#252](https://github.com/cacayue/workloom/issues/252)
- **[功能] 设置页面重构与工作台偏好管理** · 统一对话与工作台 · Experimental · 🟠 待拆票 — 重构工作台设置页面架构与分区导航（通用、外观、提供方、项目与工作区默认策略、快捷键），支持本地偏好持久化，为多驱动配置与工作区管理提供统一承载。
- **[功能] 终端与文件结果** · 统一对话与工作台 · Experimental · 🟠 待拆票 — 在工作台内查看终端输出和文件变动。

### Forward Looking

#### M1.6 · 多 Agent 协作：只读成员与确定性信号

- **[功能] 只读成员派生、并发护栏与条件更新取消** · 研发流程与视觉验收 · Forward Looking · 🟠 待拆票 — 普通对话零挂载，显式启用协作后由最小 Host 本地 MCP Server 暴露 agent_spawn（只读）/ agent_ps / agent_kill；Role/Crew 仅作可选预设别名，不设角色白名单；活跃并发槽位原子预留与 max_depth = 1；能力不齐返回 driver_not_registered / mcp_unavailable / artifact_unreadable / slot_or_depth_limit；父取消经单库条件更新生效、锁外回收进程树并保留已完成产物，迟到回执降级 disposed 不复活。
- **[功能] 确定性 SIGCHLD 信号、按需 Meter 与可选预算阈值** · 研发流程与视觉验收 · Forward Looking · 🟠 待拆票 — 子成员 completed / failed / interrupted / cancelled / blocked 即时上报 UI 与父线程，问题答完自动撤回过时唤醒，Host 只报事实不暗改路由；Meter 由 UI 展示并供模型经 agent_ps 按需拉取，不写入稳定提示前缀、不为刷新读数唤醒模型，未回报字段标“未知”；用户可选配置耗时/token/费用阈值，越线只发 budget_exceeded 信号（不强杀、默认不设）；右侧抽屉只读呈现成员与状态。
- **[功能] 首条复核闭环：Codex 新上下文与 Pi 只读 Review** · 研发流程与视觉验收 · Forward Looking · 🟠 待拆票 — 先验收 Codex 编码 → Codex 新上下文只读 Review（只依赖已装配驱动，核对派生、只读强制、状态信号与结果回传），再验收 Codex 编码 → Pi 只读 Review 跨驱动闭环（核对驱动注册、Pi 挂载 Host 本地 MCP 与跨厂商文本/文件交接）；两者记录独有有效发现、耗时与 token，作为 ADR 0020 拆分收益评估输入。

#### M1.7 · 多 Agent 协作：成员信箱与人类通道

- **[功能] 成员信箱、游标待办与防沉睡唤醒** · 研发流程与视觉验收 · Forward Looking · 🟠 待拆票 — msg_send / msg_read 极简信封 { to, body, wake, refs?, task_id?, reply_to? } 落 host-state.db 只追加消息表并合并投递单条 subagent_wake；唤醒只过滤发给自己、wake=false 与发给已终止成员三项，reply_to 仅作关联索引；待办 = ack_cursor 之后的 wake=true 消息，回合正常结束隐式确认、异常结束不确认，idle 复查同一游标至多补发 1 次后改标“N 条待办未读”；refs 可按需引用子线程 thread_events 导出文件。
- **[功能] ask 聚焦卡、未决请求暂缓与诚实 Live Steer** · 研发流程与视觉验收 · Forward Looking · 🟠 待拆票 — ask 按所属成员与卡 version 单次消费、零扩权；仅当成员存在未决 ask / gate / 原生审批时暂缓该成员投递，答完自动解除并在抽屉标出原因与积压数，不按输入框草稿暂缓；同一对成员往返多轮且 worktree_fingerprint 不变时仅亮观测告警；Live Steer 区分可接手与可插话，准确反馈已受理或 Runtime:SteerUnavailable，不静默转投下一次 run；抽屉消息 Feed 与动态增删成员。

#### M1.8 · 多 Agent 协作：运行隔离与写权限协作

- **[功能] 运行隔离只读巡检与证据持久化** · 研发流程与视觉验收 · Forward Looking · 🟠 待拆票 — 被测服务直接绑定空闲临时端口并回传真实地址，注入独立临时数据源与无痕浏览器上下文，启动后核对服务身份，无法隔离数据源时拒绝本次巡检；结束或取消时先把截图、日志与报错摘录移出临时目录持久化为 EvidenceRef 再清理，不触碰用户主仓端口与真实 host-state.db；运行隔离不是 OS namespace 或容器沙盒。
- **[功能] 写权限成员、共享写租约与 gate 交接** · 研发流程与视觉验收 · Forward Looking · 🟠 待拆票 — 子成员有效权限不超过父权限、预设/角色权限与本次委派范围，Host 先算范围再映射 Provider 可强制执行的模式；当前仅只读与整个 Worktree 可写两档，目录/文件/外部发布级收窄返回 scope_not_enforceable，改派只读不冒充写完成；同 Worktree 内根、子与 Host 写工具共用单写租约；并行写使用独立 Worktree，合并与冲突裁决归交付责任人，Host 只提供指纹、diff 与冲突事实；人工手改经 gate 卡带指纹与目标线程 seq 交接，失配返回 409。

#### M2.1 · 领域知识库与在线召回底座

- **[底座] 双库中文检索、反链与 0 Token 最小载荷召回** · 知识记忆与代码感知 · Forward Looking · ⏸ 已挂起 — 按 checkout 维护 knowledge-index.db（FTS5 中文全文、显式术语别名锚点、反链、文件监听与损坏自愈），提供 0 Token 权限过滤与最小命中载荷召回并建立 20–30 题检索基线。 [#6](https://github.com/cacayue/workloom/issues/6)
- **[功能] 知识库三栏面板与工作区读写** · 知识记忆与代码感知 · Forward Looking · 🟠 待拆票 — 并排浏览目录、文档源码/预览与出链反链；顶部标示 checkout、dirty 状态与索引新鲜度。

#### M2.2 · 在线记忆维护、对账与安全回滚

- **[底座] 决定持久化、原位维护与原文/原话对账** · 知识记忆与代码感知 · Forward Looking · 🟠 待拆票 — 普通对话持久化人类业务决定（重建索引不损主库）；支持两级正文原位维护、原文/Git 对账与按 Attempt 回查原生原话（缺失诚实标缺口）。
- **[功能] 在线 0 Token Lint、规则 Diff 与安全 Git 回滚** · 知识记忆与代码感知 · Forward Looking · 🟠 待拆票 — 索引刷新时执行在线 0 Token Lint（断链、孤页、显式超 2 跳与带期限超期）；普通 Thread 与知识库复用规则变更 Diff 与安全 Git 原生回滚入口。

#### M2.3 · 项目画像与代码图谱感知

- **[底座] 任务采用记录** · Agent 运行与多驱动 · Forward Looking · 🟠 待拆票 — 查看本次任务采用的技能和规则。
- **[底座] 代码关系导航与规则偏差并列视图** · 知识记忆与代码感知 · Forward Looking · ⏸ 已挂起 — 沿代码关系定位相关源码，并在知识页并列展示预期规则与当前实现偏差。 [#8](https://github.com/cacayue/workloom/issues/8)
- **[功能] 识别并启动项目** · 知识记忆与代码感知 · Forward Looking · 🟠 待拆票 — 查看画像来源并一键启动项目。

#### M2.4 · 可控离线整理试点（Controlled Dream）

- **[功能] 可控离线整理试点与晨报复核** · 知识记忆与代码感知 · Forward Looking · 🟠 待拆票 — 显式开启后由手动或 Thread 收尾触发；Host 维护按 checkout 的幂等检查点消费终态 Run 与批注，禁通配删、限改页额，输出晨报 Diff、回滚入口与可选 ADR 回填检查。

#### M3.1 · 可选研发流与项目管理工作台

- **[底座] 按需启用工作台** · 统一对话与工作台 · Forward Looking · 🟠 待拆票 — 按项目需要开启额外工具。
- **[底座] 并行开发隔离** · Agent 运行与多驱动 · Forward Looking · 🟠 待拆票 — 同时推进写任务而不覆盖彼此修改。
- **[功能] 阶段决策与验收** · 研发流程与视觉验收 · Forward Looking · 🟠 待拆票 — 在对话内确认阶段决策并核对证据。
- **[功能] 按项目匹配经验** · 知识记忆与代码感知 · Forward Looking · 🟠 待拆票 — 在项目中找到相关知识与全局经验。
- **[功能] 待办聚合** · 研发流程与视觉验收 · Forward Looking · ⏸ 已挂起 — 集中处理需要自己行动的事项。 [#7](https://github.com/cacayue/workloom/issues/7)

#### M4.1 · UX/UI 批注画布与测试验收

- **[功能] 对话与画布切换** · 研发流程与视觉验收 · Forward Looking · 🟠 待拆票 — 从选中的组件直接回到对话。
- **[功能] 多来源视觉验收** · 研发流程与视觉验收 · Forward Looking · 🟠 待拆票 — 在原型、组件样例或实页留下批注并核对结果。

#### TBD · 待讨论里程碑（桌面体验延伸）

- **[功能] 全局命令面板（⌘K）** · 统一对话与工作台 · Forward Looking · 🟠 待拆票 — 聚合活跃/已收尾对话、项目、新建对话与主题/侧栏/Surface 切换，并为后续知识库与待办预留扩展数据源。

### Shipped

#### M1.1 · 用 Codex 完成可恢复对话

- **[底座] 恢复运行现场** · Agent 运行与多驱动 · Production-Ready · ✅ 已验落地 — 刷新后接续已有运行，无需重新发起。 [#5](https://github.com/cacayue/workloom/issues/5) [#22](https://github.com/cacayue/workloom/issues/22) [#36](https://github.com/cacayue/workloom/issues/36)
- **[底座] 桌面连接** · 统一对话与工作台 · Production-Ready · ✅ 已验落地 — 从桌面连接宿主并查看会话。 [#35](https://github.com/cacayue/workloom/issues/35) [#43](https://github.com/cacayue/workloom/issues/43)
- **[功能] 使用 Codex 对话** · Agent 运行与多驱动 · Production-Ready · ✅ 已验落地 — 在桌面启动或恢复 Codex 会话。 [#5](https://github.com/cacayue/workloom/issues/5) [#37](https://github.com/cacayue/workloom/issues/37) [#46](https://github.com/cacayue/workloom/issues/46) [#48](https://github.com/cacayue/workloom/issues/48)

#### M1.2 · 工作台对话体验与项目 Worktree 隔离

- **[底座] 双主题工作台** · 统一对话与工作台 · Production-Ready · ✅ 已验落地 — 切换主题、折叠侧栏并管理标签。 [#53](https://github.com/cacayue/workloom/issues/53) [#54](https://github.com/cacayue/workloom/issues/54)
- **[底座] 项目隔离** · Agent 运行与多驱动 · Production-Ready · ✅ 已验落地 — 在项目内选择有效的隔离工作区。 [#55](https://github.com/cacayue/workloom/issues/55)
- **[底座] 中止与命名** · Agent 运行与多驱动 · Production-Ready · ✅ 已验落地 — 取消进行中的回复，按名称找回线程。 [#55](https://github.com/cacayue/workloom/issues/55)
- **[功能] 统一对话输入** · 统一对话与工作台 · Production-Ready · ✅ 已验落地 — 在同一个输入区发起和继续对话。 [#56](https://github.com/cacayue/workloom/issues/56) [#61](https://github.com/cacayue/workloom/issues/61)

#### M1.3 · 对话核心硬化与实时交互闭环

- **[底座] 独立临时对话** · Agent 运行与多驱动 · Beta · ✅ 已验落地 — 临时对话不会写入项目目录。 [#63](https://github.com/cacayue/workloom/issues/63)
- **[底座] 操作审批** · Agent 运行与多驱动 · Beta · ✅ 已验落地 — 确认敏感操作后再继续运行。 [#76](https://github.com/cacayue/workloom/issues/76) [#77](https://github.com/cacayue/workloom/issues/77) [#78](https://github.com/cacayue/workloom/issues/78) [#79](https://github.com/cacayue/workloom/issues/79)
- **[底座] 实时回复** · Agent 运行与多驱动 · Beta · ✅ 已验落地 — 边生成边阅读回复、推理与通知。 [#76](https://github.com/cacayue/workloom/issues/76) [#80](https://github.com/cacayue/workloom/issues/80) [#81](https://github.com/cacayue/workloom/issues/81)
- **[底座] 对话中调整推理** · Agent 运行与多驱动 · Beta · ✅ 已验落地 — 切换思考强度，在时间线内回答结构化问题。 [#92](https://github.com/cacayue/workloom/issues/92) [#93](https://github.com/cacayue/workloom/issues/93) [#94](https://github.com/cacayue/workloom/issues/94) [#95](https://github.com/cacayue/workloom/issues/95)
- **[底座] 无锁重启恢复与进程清场** · Agent 运行与多驱动 · Beta · 🔵 待验收 — 启动屏障自动清场遗留进程，废除待核对硬锁，重启后立即可续聊。 [#151](https://github.com/cacayue/workloom/issues/151) [#152](https://github.com/cacayue/workloom/issues/152) [#153](https://github.com/cacayue/workloom/issues/153) [#154](https://github.com/cacayue/workloom/issues/154) [#181](https://github.com/cacayue/workloom/issues/181) [#182](https://github.com/cacayue/workloom/issues/182) [#183](https://github.com/cacayue/workloom/issues/183)
- **[功能] 可靠首发与收尾** · Agent 运行与多驱动 · Beta · ✅ 已验落地 — 首条消息只受理一次，结束后可继续输入。 [#62](https://github.com/cacayue/workloom/issues/62) [#63](https://github.com/cacayue/workloom/issues/63)
- **[功能] 项目内草稿** · 统一对话与工作台 · Beta · ✅ 已验落地 — 在项目下找回草稿，发送后原位进入会话。 [#63](https://github.com/cacayue/workloom/issues/63) [#73](https://github.com/cacayue/workloom/issues/73)
- **[功能] 工作台双语切换** · 统一对话与工作台 · Beta · 🔵 待验收 — 无刷新热切简体中文与英语，不丢失活跃会话、草稿与焦点。 [#149](https://github.com/cacayue/workloom/issues/149) [#156](https://github.com/cacayue/workloom/issues/156)
- **[功能] 工具时间线** · 统一对话与工作台 · Beta · ✅ 已验落地 — 展开工具记录，查看执行结果。 [#76](https://github.com/cacayue/workloom/issues/76) [#82](https://github.com/cacayue/workloom/issues/82)
- **[功能] 跨项目导航与线程布局** · 统一对话与工作台 · Beta · ✅ 已验落地 — 从顶栏确认当前位置，在侧栏切换项目并继续对话。 [#87](https://github.com/cacayue/workloom/issues/87) [#88](https://github.com/cacayue/workloom/issues/88) [#89](https://github.com/cacayue/workloom/issues/89) [#110](https://github.com/cacayue/workloom/issues/110)

#### M1.4 · 对话底座重构与完整交互闭环

- **[底座] 输入信箱、统一续跑与因果时间线** · Agent 运行与多驱动 · Beta · ✅ 已验落地 — 清理旧测试 DB，拆分待发输入信箱（thread_inputs）与单车道 Run（含 queue_state 挂起与出队二次校验），统一 continuation 续跑原语并升级因果时间线账本。 [#189](https://github.com/cacayue/workloom/issues/189) [#191](https://github.com/cacayue/workloom/issues/191) [#192](https://github.com/cacayue/workloom/issues/192) [#193](https://github.com/cacayue/workloom/issues/193) [#194](https://github.com/cacayue/workloom/issues/194)
- **[底座] 单通道增量同步与前端归约层** · Agent 运行与多驱动 · Beta · ✅ 已验落地 — 合并线程热流与低频状态变更，取消 1s/4s 多路轮询与无效全量历史重读；前端统一纯函数 Reducer、发送后乐观用户消息即时上屏与终态尾帧平滑交接消除闪屏。 [#199](https://github.com/cacayue/workloom/issues/199) [#200](https://github.com/cacayue/workloom/issues/200) [#201](https://github.com/cacayue/workloom/issues/201) [#202](https://github.com/cacayue/workloom/issues/202)
- **[底座] 图片与文本附件及消息图片渲染** · Agent 运行与多驱动 · Beta · ✅ 已验落地 — 两阶段上传图片或文本后随消息发送（支持预览条与未绑定回收），放开消息流受控白名单图片渲染。 [#221](https://github.com/cacayue/workloom/issues/221) [#222](https://github.com/cacayue/workloom/issues/222) [#223](https://github.com/cacayue/workloom/issues/223) [#224](https://github.com/cacayue/workloom/issues/224)
- **[功能] 文件与指令胶囊** · 统一对话与工作台 · Beta · ✅ 已验落地 — Tiptap 富输入支持 @文件 引用、/ 斜杠命令（明确 /clear 等本地命令分流），并将大段粘贴转为文本附件。 [#218](https://github.com/cacayue/workloom/issues/218) [#248](https://github.com/cacayue/workloom/issues/248)
- **[功能] 6 态主按钮、队列流控与一键续跑** · Agent 运行与多驱动 · Beta · ✅ 已验落地 — 单状态机主按钮（含停止落地 500ms 防误触与 ▶ 一键续跑/放行队列）；运行中支持 Steer 与待发队列（编辑、重排、取消、提升），按 Stop 挂起队列不偷跑。 [#206](https://github.com/cacayue/workloom/issues/206) [#207](https://github.com/cacayue/workloom/issues/207) [#208](https://github.com/cacayue/workloom/issues/208) [#209](https://github.com/cacayue/workloom/issues/209)
- **[功能] 长回复阅读、文件芯片、更改文件卡与进度轨** · 统一对话与工作台 · Beta · ✅ 已验落地 — 复用现有 GFM 正文与横滚表格，支持复制消息原文与代码块、折叠长输出、识别正文内联文件芯片；按 Run 折叠展示成功工具调用报告的逐文件 +N/-N 增删摘要（缺项明示）；左侧提供轮次进度刻度轨，离底后提示新内容，支持一键回底与切回线程恢复阅读锚点。同步预留 7 类对话内容扩展插槽并分票交付代码语法高亮、Mermaid 围栏图与惰性静态 HTML 围栏预览（sandbox="" 零脚本）。 [#226](https://github.com/cacayue/workloom/issues/226) [#227](https://github.com/cacayue/workloom/issues/227) [#228](https://github.com/cacayue/workloom/issues/228) [#229](https://github.com/cacayue/workloom/issues/229) [#230](https://github.com/cacayue/workloom/issues/230) [#231](https://github.com/cacayue/workloom/issues/231) [#232](https://github.com/cacayue/workloom/issues/232) [#233](https://github.com/cacayue/workloom/issues/233)
- **[功能] 项目常驻展示、侧边栏交互与 Worktree 管理** · 统一对话与工作台 · Beta · ✅ 已验落地 — 空项目常驻侧栏（彩色徽标、折叠态本地持久化、项目右键菜单与顶部接入入口）及顶栏项目面包屑；侧栏浮起选中态、单例共享悬停详情卡、悬停意图预取、收尾/归档底部可撤回提示（Undo）与线程右键菜单（同分支新建、置顶、收尾、重命名、标为未读、筛选、复制、归档/删除；收尾回收空闲会话并保留历史决定与 Attempt 轻引用），补齐 Composer 内联登记/新建 Worktree。 [#237](https://github.com/cacayue/workloom/issues/237) [#238](https://github.com/cacayue/workloom/issues/238) [#239](https://github.com/cacayue/workloom/issues/239) [#240](https://github.com/cacayue/workloom/issues/240) [#241](https://github.com/cacayue/workloom/issues/241) [#246](https://github.com/cacayue/workloom/issues/246)
- **[功能] 全局工作台三层微动效原语层** · 统一对话与工作台 · Beta · ✅ 已验落地 — 原语层（150–200ms 缓动、Base UI 浮层原点微缩放、grid-template-rows 折叠高度过渡、AnimatedHeight/AnimatedWidth 尺寸平滑原语消除队列条/附件条/主按钮形态切换硬跳与切主题防闪烁 .no-transitions 护栏）、反馈层（主按钮触感缩放、侧栏悬停交叉淡入、完成态微关键帧）与流式内容层（@starting-style 轻上浮入场、运行态柔和扫光）。 [#244](https://github.com/cacayue/workloom/issues/244)

<!-- auto:end -->

[当前进度](PROGRESS.md) · [目标架构](docs/architecture/README.md) · [计划索引](docs/plans/README.md) · [延迟事项](TODOS.md)
