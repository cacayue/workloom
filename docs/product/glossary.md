# Workloom 产品术语表

这里统一产品文档、界面和代码中的共享术语。功能实现进度见对应 Issue；Run 与 Attempt 的正式契约与执行语义分别由共享契约与运行架构正文维护。

| 标准术语 | 定义 | 详细规则 |
| --- | --- | --- |
| 项目经验 / 主题（规划） | 经验保存可复用结论；主题按问题组织引用，二者均为本机项目原件。 | [知识与记忆](knowledge-workbench.md) |
| Dream（规划） | 按授权批次补漏和整理的临时 Agent 任务，手动与空闲入口共用。 | [整理计划](../plans/2026-12-19-project-memory/03-dream.md) |
| 项目（Project） | 用户在 Workloom 登记的工作范围，可以关联多个工作树槽位。 | [项目选择与执行绑定](../architecture/02-runtime-and-providers.md#项目选择与执行绑定) |
| 工作树槽位（WorktreeSlot） | 项目下登记的一个可供线程绑定的检出目录。 | [项目选择与执行绑定](../architecture/02-runtime-and-providers.md#项目选择与执行绑定) |
| 线程（Thread） | 可持续进行的一段对话，可以包含多次执行，同一时间最多绑定一个工作树槽位。 | [领域对象与身份](../architecture/02-runtime-and-providers.md#领域对象与身份) |
| 线程输入（ThreadInput） | 持久化的用户输入、续跑指令或成员结果通知（`delegation_result`，见[读取契约](../../packages/contracts/src/runtime/thread-read.ts)）。普通排队可先有 `inputId` 而无 Run；插话可投给已有 Run。 | [输入契约](../../packages/contracts/src/runtime/thread-input.ts) · [发送与恢复](../architecture/02-runtime-and-providers.md#发送原生回合与中断恢复) |
| 执行（Run） | Host 为线程输入创建的一次执行记录；同一线程至多有一个活跃 Run。 | [Run 契约](../../packages/contracts/src/runtime/run.ts) · [发送、原生回合与中断恢复](../architecture/02-runtime-and-providers.md#发送原生回合与中断恢复) |
| 派发尝试（Attempt） | Host 对一个 Run 的一次具体派发，记录可观察到的原生回合事实。界面显式重试以新命令提交新输入，不向旧 Run 追加 Attempt。 | [Attempt 契约](../../packages/contracts/src/runtime/attempt.ts) · [发送、原生回合与中断恢复](../architecture/02-runtime-and-providers.md#发送原生回合与中断恢复) |
| 已收尾（Settled） | 没有活跃 Run 时可标记 `settledAt`，线程进入侧栏的已收尾分组，Host 尝试释放空闲会话。取消收尾或受理新消息即可恢复活跃，历史保留。 | [能力协商](../architecture/02-runtime-and-providers.md#能力协商) |
| 归档（Archived） | 项目或线程的停用状态。[撤回提示消失后仍可从侧栏找回](README.md#对话与归档)。项目以 `status: "archived"` 标记，线程以 `archivedAt` 标记；归档线程从常规列表隐藏，须显式恢复才能发送，历史与项目目录不删除。 | [项目选择与执行绑定](../architecture/02-runtime-and-providers.md#项目选择与执行绑定) |
| 宿主（Host） | 协调线程执行、持久化运行状态并管理执行器生命周期的服务。 | [执行与恢复契约](../architecture/02-runtime-and-providers.md#执行与恢复契约) |
| Provider 驱动（ProviderDriver） | 对接一种 Agent 执行器原生协议的适配器；选择驱动不等于切换模型服务商。 | [Agent 接入采用 T3 Code 的多驱动路线](../architecture/02-runtime-and-providers.md#agent-接入采用-t3-code-的多驱动路线) |
| Provider 实例（ProviderInstance） | 同一驱动下可独立配置和选择的执行器实例。 | [Agent 接入采用 T3 Code 的多驱动路线](../architecture/02-runtime-and-providers.md#agent-接入采用-t3-code-的多驱动路线) |
| 原生会话（Native Session） | 执行器维护的对话历史与恢复上下文，与 Host 的线程分别标识。 | [领域对象与身份](../architecture/02-runtime-and-providers.md#领域对象与身份) |
| 原生回合（Native Turn） | 执行器在原生会话中处理的一轮交互，回合结束不等于 Host 的 Run 结束，也不标识一次 Attempt。 | [发送、原生回合与中断恢复](../architecture/02-runtime-and-providers.md#发送原生回合与中断恢复) |
| 委派（Delegation） | 父线程交给成员的任务关系。子线程承载成员对话，具体执行要看委派绑定的 Run。执行结束不等于父级已消费结果，也不等于线程已收尾。 | [协作生命周期](../architecture/09-orchestrator.md#协作生命周期与消息游标流转) · [结果读取](../../apps/server/src/runtime/DOCUMENTATION.md#mcp-目标发现与结果读取) |
| 共享工作底稿（WorkingBoard） | 每个主线程默认可用的分块结构化共同依据，由父子 Agent 按权限和修订号增量维护，用户在右侧悬浮窗只读查看并通过对话纠偏；写入不触发唤醒，也不替代原话或计划。 | [共享工作底稿](../architecture/09-collaboration.md#共享工作底稿) · [ADR 0032](../decisions/0032-agent-led-orchestration.md) |
| 执行预设（AgentPreset） | 由用户在 Host 保存的稳定 ID 可复用执行配置，包含名称、职责描述、目标实例/模型/档位选项以及可选 Skill、补充提示词与资料引用；不持有会话、授权、租约或凭据，修改/删除不影响在途与历史任务。 | [执行预设与计划派发](../architecture/09-delegation.md#执行预设与计划派发) · [ADR 0025](../decisions/0025-agent-presets-and-plan-dispatch.md) |
| 常用组合（Crew） | 由用户维护的稳定 ID 预设分组（名称、用途描述与至少一个预设 ID 列表），用于快速选用整组或按本次消息临时混搭；不复制职责、不绑定子线程或调度顺序，失效成员须显式替换或移除，不按同名补绑。 | [执行预设与计划派发](../architecture/09-delegation.md#执行预设与计划派发) · [从原线程派发开发](../architecture/03-workbench-and-tools.md#从原线程派发开发) |
| 待处理请求（PendingRequest） | 界面也称“待确认请求”。执行器等待用户审批（`approval`）或补充输入（`user_input`）的请求。 | [能力协商](../architecture/02-runtime-and-providers.md#能力协商) |
| 草稿（Draft） | 首发前留在客户端的对话状态，首发成功受理后才原位晋升为原子创建的线程。 | [线程生命周期](../decisions/0014-lazy-thread-launch-draft-reuse-and-settle.md) |
| 通用对话（General） | 界面称“无项目”或“无项目自由对话”。未绑定项目，在独立的非 Git 目录 `<stateDir>/scratch` 中执行。 | [线程生命周期](../decisions/0014-lazy-thread-launch-draft-reuse-and-settle.md) |
| 工作台（Workbench） | 按任务需要启用的一组工具与流程，不是运行线程的前提。 | [默认直接执行，工作台按需启用](../architecture/02-runtime-and-providers.md#默认直接执行工作台按需启用) |
| 工作面（Surface） | 辅助工具面板。当前右侧[检查器](README.md#检查工作)用于文件与 Diff；诊断从设置的系统分区进入。设计里的其他工作面不代表已经上线。 | [右侧统一工具面](../../ui-design/DESIGN.md#43-右侧统一工具面surface默认宽-400px支持-320px680px-拖拽及收起border-l) · [一个 Thread，两种布局](../architecture/03-workbench-and-tools.md#一个-thread两种布局) |
| Loom Atelier 双主题（Loom Obsidian / Loom Vellum） | Workloom 专属美学体系 **Loom Atelier** 下的原生深浅双主题：**Loom Obsidian**（织机曜石 · 暗色默认）与 **Loom Vellum**（织机棉纸 · 浅色），配品牌信号色 **Loom Vermilion**（织机朱砂铜 `--accent-signal`），兼容保留 `localStorage['workloom-theme']` 键值 `'dark' \| 'light'`。 | [双主题材质主权](../../ui-design/DESIGN.md#21-双主题材质主权loom-obsidian--loom-vellum与五级光学深度栈) · [设计 Token 契约](../../ui-design/DESIGN.md#9-设计-token-契约) |
| UI 设计画布（design-studio） | 目标设计：按 ADR 0022 解耦的独立纯设计画布，仅识别 HTML/CSS 沙盒与 PNG 对比两种中立原语，支持 `画布态 / 审阅态 / 交互态` 三态交互并经 `WorkloomThreadStudioAdapter` 单缝回嵌至 `[ 对话 \| 画布 ]` 布局，不读写生产源码。 | [三段式管道](../architecture/10-ui-design-canvas.md#三段式管道) · [设计编辑器边界](../architecture/03-workbench-and-tools.md#设计编辑器边界) |
| 设计交接包（design-handoff） | 目标设计：画布签字导出的单次冻结设计输入目录 `design-handoff/<feature>/`，包含 `spec.md`、`tokens.json`、`screens/*.html`、由独立无 AI 过滤器 `html-to-layers` 生成的 `screens/*.layers.json` 与 `previews/*.png`，不与生产代码双向同步。 | [交接包契约](../architecture/10-ui-design-canvas.md#管道design-handoff-交接包契约) · [ADR 0022](../decisions/0022-unix-ui-design-canvas-and-handoff-boundary.md) |

## 界面叫法与实际对象

- **当前会话**：用量筛选指 Thread，不是 Provider 原生会话。“执行”和“已计费次数”请对照[尝试与费用口径](README.md#登录与用量)。
- **排队消息**：先看来源。成员通知与用户输入共用队列，但[允许的操作和消费条件](README.md#成员协作)不同。
- **重新读取**：在加载失败页取快照，在损坏提示或「系统与存储」中读文件。见[按提示恢复](settings-and-recovery.md)。
- **预设与 Crew**：预设保存职责及执行配置，Crew 引用预设，不是常驻团队。点名表达本条消息的要求，实际采用要看[执行记录](../architecture/02-runtime-and-providers.md#本次任务采用记录)。

## 重试、重放与重连

| 用户遇到的情况 | 要恢复什么 | 不能做什么 |
|---|---|---|
| 已知执行失败，明确要求再执行 | 显式重试是新意图，提交新命令与新输入。排队时可以还没有 Run | 不能给旧 Run 追加 Attempt |
| 发送后没收到受理回执 | 重放原 commandId 与冻结的原载荷，确认原命令是否受理 | 不能换新 ID 重发，也不能按当前设置重组载荷 |
| 委派派发回执丢失 | 在原父线程用原 requestKey [查账](../../apps/server/src/runtime/DOCUMENTATION.md#mcp-目标发现与结果读取) | 不用同名成员、空列表或 commandId 推断派发结果 |
| 断线或成员详情读取失败 | 重连订阅或重读视图，恢复已发生的事实 | 不重新派发任务 |
| 已中断，选择续跑 | 在满足条件时以新输入继续原任务 | 不把旧 Run 改回运行中 |
| 插话送达未知，队列已暂停 | 核实原执行后取消暂存；仅普通线程可主动恢复队列 | 取消不证明未送达，重连不恢复队列 |

按[运行与恢复](../architecture/codebase-domain-map.md#运行与恢复)定位具体写入方和恢复依据。

## 如何收录

1. 先查现有条目。在对应 Issue 中用具体场景确认新术语的含义和适用范围。例如，先分清用户是要重新执行，还是确认原命令。
2. 语义确认后，在本表新增或更新一行，写明标准名称、一句话定义和详细规则链接。业务规则、运行协议和状态迁移由各自正文维护。
3. 同步本次变更涉及的界面、契约和文档用词。尚未确认的术语留在 Issue 或讨论稿中。
