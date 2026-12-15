# 产品路线图

## Now

### [M1.7 · 完整子代理与多模型协同开发](docs/milestones/M1.7.md)

用户交代一个研发目标，主 Agent 可自行分工，也可按用户指定的实例、模型和档位派发托管子代理。多个成员能在独立工作树并行开发、独立复核、提问和返工；用户在原对话跟进，进入任意子会话查看或直接追问。主 Agent 取回变更与检查结果，负责集成、验证和答复。

范围边界：不把复核设为开发前置，不以角色白名单限制任务，不新建静态工作流引擎。本期聚焦单 Host 单层（`max_depth = 1`）纯异步星型托管委派：延后跨环境远端派发（C13）、多层嵌套收敛（D4/D5）、原生代理分流与工作流停止（A2–A4/B4）、专用私密输入（E4）及网状成员信箱/停滞告警/预算阈值；明确淘汰 45s 同步等待转异步（D3）、外部 CLI 代次写租约、人工手改 gate 409 重签卡与独立聚焦卡/Delivery Hold 状态机。保存预设与按 Plan 派发归 M1.8，主执行者切换与责任移交归 M1.9。审查按项目要求和 Skill 执行，不内置通用巡检流程。派发不自动授予发布、合并或扩大权限的许可。工作项计数仅覆盖当前分支已登记的切片，不能代替 35 项 M1.7 能力验收。

| Feature | 架构 | 已完成工作项 | 状态 |
| --- | --- | ---: | --- |
| 单层异步调度、谱系与可靠交付 | [托管任务与原生成员](docs/architecture/09-orchestrator.md#托管任务与原生成员)、[只读委派与结果回传](docs/architecture/09-orchestrator.md#只读委派与结果回传) | 4/4 | 工作项已完成 |
| 自主派发与跨模型目标选择 | [1. 进程与资源原语：去角色白名单、可配深度与诚实错误码](docs/architecture/09-orchestrator.md#1-进程与资源原语去角色白名单可配深度与诚实错误码)、[能力协商](docs/architecture/02-runtime-and-providers.md#能力协商) | 3/3 | 工作项已完成 |
| 跨端控制面契约、追问与决策复用 | [6. 全工作台接入协议、多模型落地路径与验证对齐](docs/architecture/09-orchestrator.md#6-全工作台接入协议多模型落地路径与验证对齐)、[成员通信与人工决策](docs/architecture/09-orchestrator.md#成员通信与人工决策) | 4/4 | 工作项已完成 |
| 主对话、成员导航与完整子会话 | [Composer 只编辑对话输入](docs/architecture/03-workbench-and-tools.md#composer-只编辑对话输入)、[三区 UI 职责分工](docs/architecture/09-orchestrator.md#三区-ui-职责分工) | 2/2 | 工作项已完成 |
| 授权开发与工作树隔离 | [3. 权限两步强制边界与运行隔离](docs/architecture/09-orchestrator.md#3-权限两步强制边界与运行隔离)、[托管任务与原生成员](docs/architecture/09-orchestrator.md#托管任务与原生成员) | 3/3 | 工作项已完成 |

## Next

### [M1.8 · 执行预设与 Plan 派发](docs/milestones/M1.8.md)

用户保存常用 Agent 的实例、模型、档位和 Skill 组合。计划确定并获实施授权后，在原线程选一个或多个预设、选用 Crew 的部分成员或交给主 Agent 分工，不必重写交接提示词。某一目标不可用时，只修正受影响的任务。主线程仍负责集成、验证与答复。

本期启动时优先评审《研发 Harness Unix 化与 GPT-6.3 Astra 适配》（`2026-12-14-unix-astra`）。先对照 plan、debug 的 Skill 发现行为，再按证据逐项采用。每项采用后同步更新仓库指引和 Skill 入口，在新会话核实实际加载的版本；旧版仅用于对照或回退。

待当前里程碑验收后头脑风暴校准。

## Later

- [M1.9 · 主执行者切换、任务续接与责任接管](docs/milestones/M1.9.md)：[主执行者切换与任务续接](docs/architecture/09-orchestrator.md#主执行者切换与任务续接)、[任务恢复与上下文选择](docs/architecture/02-runtime-and-providers.md#任务恢复与上下文选择)、[交付责任接管](docs/architecture/09-orchestrator.md#交付责任接管)
- [A2 · 编排器完成后的真实研发人工终审](docs/milestones/A2.md)：[编排器完成条件](docs/architecture/09-orchestrator.md#编排器完成条件)、[实施验收场景（目标）](docs/architecture/09-orchestrator.md#实施验收场景目标)、[三区 UI 职责分工](docs/architecture/09-orchestrator.md#三区-ui-职责分工)
- [Knowledge · 领域知识库、在线记忆与代码图谱](docs/milestones/Later-Knowledge.md)：[索引、双链与按需检索](docs/architecture/07-knowledge-memory.md#索引双链与按需检索)、[可控离线整理（Controlled Dream）](docs/architecture/07-knowledge-memory.md#可控离线整理controlled-dream)、[先由 Host 筛选，再交给 Agent](docs/architecture/06-code-intelligence.md#先由-host-筛选再交给-agent)
- [Workbench · 可选研发工作台、项目管理与插件装配](docs/milestones/Later-Workbench.md)：[目标清单与待我处理](docs/architecture/05-project-management.md#目标清单与待我处理)、[核心始终可用，工作台按需装配](docs/architecture/03-workbench-and-tools.md#核心始终可用工作台按需装配)、[项目分析与一键启动（Bootstrap）](docs/architecture/03-workbench-and-tools.md#项目分析与一键启动bootstrap)、[5.1 项目与待办（Agent-First · 左右 Master-Action 分栏）](ui-design/DESIGN.md#51-项目与待办agent-first--左右-master-action-分栏)、[6.3 阻塞级审批卡、决策卡与验收证据卡（30 秒拍板协议）](ui-design/DESIGN.md#63-阻塞级审批卡决策卡与验收证据卡30-秒拍板协议)
- [Canvas-Collab · UX/UI 批注画布、测试验收与团队协作审计](docs/milestones/Later-Canvas-Collab.md)：[D1：三段式 Unix 解耦](docs/decisions/0022-unix-ui-design-canvas-and-handoff-boundary.md#d1三段式-unix-解耦)、[三段式管道](docs/architecture/10-ui-design-canvas.md#三段式管道)、[设计编辑器边界](docs/architecture/03-workbench-and-tools.md#设计编辑器边界)、[测试与验收视图](docs/architecture/03-workbench-and-tools.md#测试与验收视图)、[一个 Thread，两种布局](docs/architecture/03-workbench-and-tools.md#一个-thread两种布局)、[验证期间的候选与资源归属](docs/architecture/04-collaboration.md#验证期间的候选与资源归属)、[5.3 统一对话工作台（Unified Thread Workbench）](ui-design/DESIGN.md#53-统一对话工作台unified-thread-workbench)、[两种中立原语](docs/architecture/10-ui-design-canvas.md#两种中立原语)
- [A1 · 已跳过 · 单线程主力开发人工验收与 Dogfood 收口](docs/milestones/A1.md)：[5.3 统一对话工作台（Unified Thread Workbench）](ui-design/DESIGN.md#53-统一对话工作台unified-thread-workbench)、[Composer 只编辑对话输入](docs/architecture/03-workbench-and-tools.md#composer-只编辑对话输入)、[Agent 接入采用 T3 Code 的多驱动路线](docs/architecture/02-runtime-and-providers.md#agent-接入采用-t3-code-的多驱动路线)、[工具结果契约](docs/architecture/03-workbench-and-tools.md#工具结果契约)

## Shipped

- [M1.1 · 用 Codex 完成可恢复对话](docs/milestones/M1.1.md)：在桌面发起一次真实的只读 Codex 对话；刷新后回到同一 Run，不重复启动。断连时按本期约定由人核对后解除。
- [M1.2 · 工作台对话体验与项目 Worktree 隔离](docs/milestones/M1.2.md)：在双主题工作台中选择项目和有效 Worktree，用同一个输入框发起、继续或取消对话。
- [M1.3 · 对话核心硬化与实时交互闭环](docs/milestones/M1.3.md)：在项目间切换时保留草稿和线程；对话中可看实时回复与工具结果、处理审批。重启清场后可继续对话，切换中英文不打断输入。
- [M1.4 · 对话底座重构与完整交互闭环](docs/milestones/M1.4.md)：在一个线程里补充、排队或继续执行，随消息发送文件与图片。回来读长回复时，能找到上次的位置，并分清助手正文、工具结果与本轮改动。
- [M1.5 · 对话流、工作区与设置收口及技术债清理](docs/milestones/M1.5.md)：选定项目、分支和偏好后，在同一工作台流畅完成长对话导航、回合分叉与跨线程引用、文件预览下载及逐轮 Diff 审阅；按 Loom Atelier（`Loom Obsidian / Loom Vellum`）视觉体系收尾对话、项目、线程、设置与窄屏交互细节（清零 D1–D7 实拍硬伤基线），并清理本阶段遗留技术债。
- [M1.6 · 统一工作输入与多驱动独立执行](docs/milestones/M1.6.md)：在同一输入框用 `@文件` 和已有线程引用提供材料，按目标能力使用 `/命令` 和 `$技能`，用模型选择器指定 Codex、Pi（RPC）或 Antigravity（`agy` / 通用 ACP）。用户能在所选 checkout 的独立线程完成认证、选择模型、推理档位和权限，执行、取消、恢复对话并查看实际用量。原生 Skill 发现遵循各驱动的目录边界，模型选择器沿用 Loom Atelier 三栏浮层、动态能力选项与 `ProviderGlyph`。
- [M1.6.1 · Linux 主力桌面应用与本地安装交付](docs/milestones/M1.6.1.md)：用户从 Linux 系统菜单启动 Workloom，无需终端、源码或开发服务器，即可在原工作台使用本机 Agent。关窗后任务继续，重新打开能回到原线程；升级保留历史、附件、设置和草稿。正式交付 deb 1.6.2（315d1f06）。

[工程治理档案](docs/milestones/Governance.md)
