# 产品路线图

## Now

### [M1.7 · 最小协作微内核与只读委派](docs/milestones/M1.7.md)

在原对话用 `@Agent` 指定一位只读复核者。主 Agent 交代任务和必要材料，Host 在独立上下文中按指定目标派发，用户能在原线程查看实际执行者、进度、结果或失败原因并取消。主 Agent 取回报告、核对候选并答复，无需用户复制结果。

范围边界：不开放递归派生、成员自由通信或子成员写入。结果回传不依赖通用信箱、跨实例接管或完整证据体系。不建设通用工具搜索代理或第二套调度器。按[收益复盘](../decisions/0023-minimal-readonly-delegation.md#重议条件)决定是否推进[后续能力](Later-Orchestrator.md)。

| Feature | 架构 | 已完成工作项 | 状态 |
| --- | --- | ---: | --- |
| 协作微内核、账本与双层只读结算 | [只读委派与结果回传](docs/architecture/09-orchestrator.md#只读委派与结果回传)、[2. 信箱、文本/文件通用介质、防跨页沉睡与条件更新取消](docs/architecture/09-orchestrator.md#2-信箱文本文件通用介质防跨页沉睡与条件更新取消)、[3. 权限两步强制边界与运行隔离](docs/architecture/09-orchestrator.md#3-权限两步强制边界与运行隔离) | 2/2 | 工作项已完成 |
| Host 本地 MCP 骨架与跨驱动只读挂载 | [1. 进程与资源原语：去角色白名单、可配深度与诚实错误码](docs/architecture/09-orchestrator.md#1-进程与资源原语去角色白名单可配深度与诚实错误码)、[能力协商](docs/architecture/02-runtime-and-providers.md#能力协商)、[3. 权限两步强制边界与运行隔离](docs/architecture/09-orchestrator.md#3-权限两步强制边界与运行隔离) | 2/2 | 工作项已完成 |
| 跨端控制面契约与统一门面 | [6. 全工作台接入协议、多模型落地路径与验证对齐](docs/architecture/09-orchestrator.md#6-全工作台接入协议多模型落地路径与验证对齐)、[只读委派与结果回传](docs/architecture/09-orchestrator.md#只读委派与结果回传) | 2/2 | 工作项已完成 |
| `@Agent` 交互入口、内联委派卡与最小协作抽屉 | [Composer 只编辑对话输入](docs/architecture/03-workbench-and-tools.md#composer-只编辑对话输入)、[三区 UI 职责分工](docs/architecture/09-orchestrator.md#三区-ui-职责分工)、[实施验收场景（目标）](docs/architecture/09-orchestrator.md#实施验收场景目标) | 0/0 | 待拆解 |

## Next

### [A2 · 只读委派实机复核验收与 M1.8 决策闸门](docs/milestones/A2.md)

在 [M1.7](M1.7.md) 完成最小协作微内核与 `@Agent` 只读委派后，由人在真实研发任务中集中实机验收跨模型只读复核的收益、延迟、失败可观测性与取消可控性；按 [ADR 0023 重议条件](../decisions/0023-minimal-readonly-delegation.md#重议条件) 完成收益复盘与方向拍板，决定是否以及按何顺序推进 [Later-Orchestrator](Later-Orchestrator.md) 中的写协作、交接与持续通信能力。

待当前里程碑验收后头脑风暴校准。

## Later

- [Orchestrator · M1.8 及以后 · 持续通信、交接、写协作、运行隔离与交付证据](docs/milestones/Later-Orchestrator.md)：[后续能力按收益选择](docs/architecture/09-orchestrator.md#后续能力按收益选择)、[任务恢复与上下文选择](docs/architecture/02-runtime-and-providers.md#任务恢复与上下文选择)、[交付责任接管](docs/architecture/09-orchestrator.md#交付责任接管)、[3. 权限两步强制边界与运行隔离](docs/architecture/09-orchestrator.md#3-权限两步强制边界与运行隔离)、[候选、检查与证据契约](docs/architecture/02-runtime-and-providers.md#候选检查与证据契约)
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
