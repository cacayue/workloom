# 产品路线图

## Now

### [M1.8 · Agent 团队编排与协作交付](docs/milestones/M1.8.md)

用户在原线程给出研发目标，指定成员或授权主 Agent 在限定范围内分工。主 Agent 组织调研、核对更正、协调依赖。确认计划不启动开发；用户授权实施后，主 Agent 按项目规则决定是否需要 Plan、工作项和独立工作树，先落实共享契约，再派发独立切片，最终负责集成、验证和答复。

**推进顺序**

1. **先能查证（F1）**：主线程和成员线程都能按轮次回查原话。断线重连后仍能分清用户发过什么、成员实际收到什么。
2. **并行推进团队编排（F2、F3、F4）**：一起设计配置、执行与成员身份。Host 保存用户配置的职责与执行预设，Crew 只组合预设引用，实际成员按子线程区分。用户可临时选人或复用组合；派发前核对实际目标，次日追问能找回原成员。
3. **分别验证协作与交付（F5、F6）**：父子 Agent 默认共用一份线程底稿（Board），按需维护决定、依据和待答问题，用户只读，验证迟到答复不会覆盖新决定。另用一个真实研发任务验证从授权到交付的全过程，不使用底稿也能完成。

**交付验收**：从原线程派发两个基于同一契约的独立切片。一个目标不可用时，只修正受影响项；重连不重复启动。返工回原成员，独立复核使用新上下文。主线程须给出集成结果和验证证据，不能只看成员任务是否结束。

**独立工程线**：F7 并行建立桌面与 Host 的同负载基线，保留 24 小时和连续 7 天验收。F8 聚焦剩余的指引可达性、实际读入量与执行正确性核验。Skill 描述可见性（#378）和自然交接（#379）按 foundation 单独跟进。

范围边界：沿用 M1.7 单层异步委派。普通任务不要求预设、Crew、底稿、Plan、知识库或 PM 插件。底稿不派工、不授权、不触发群发；预设不强制安排审查或工具。按项目规则做独立复核。不建设固定工作流或第二套任务状态。主、子线程执行者切换与正式接管归 M1.9。

| Feature | 架构 | 已完成工作项 | 状态 |
| --- | --- | ---: | --- |
| 从结论回查原话 | [线程历史索引与回查](docs/architecture/02-runtime-and-providers.md#线程历史索引与回查) | 2/2 | 工作项已完成 |
| 按职责发现和选用 Agent Preset 与 Crew | [执行预设与计划派发](docs/architecture/09-delegation.md#执行预设与计划派发) | 0/2 | 已拆解 |
| 重验执行目标与 Skill 采用情况 | [委派目标与方法重验](docs/architecture/02-runtime-and-providers.md#委派目标与方法重验) | 0/2 | 已拆解 |
| 当前父线程内查找与续问子线程 | [成员索引与复用](docs/architecture/09-delegation.md#成员索引与复用) | 0/1 | 已拆解 |
| 父子 Agent 共用线程 Board | [共享工作底稿](docs/architecture/09-collaboration.md#共享工作底稿) | 0/2 | 已拆解 |
| 自主编排与协作交付实机验收 | [从原线程派发开发](docs/architecture/03-workbench-and-tools.md#从原线程派发开发)、[从计划派发开发](docs/architecture/05-project-management.md#从计划派发开发) | 0/1 | 已拆解 |
| 桌面与 Host 长期运行内存优化 | [一个 Thread，两种布局](docs/architecture/03-workbench-and-tools.md#一个-thread两种布局)、[线程历史索引与回查](docs/architecture/02-runtime-and-providers.md#线程历史索引与回查) | 0/0 | 待拆解 |
| 统一术语、界面导航与后端状态说明 | [领域对象与身份](docs/architecture/02-runtime-and-providers.md#领域对象与身份)、[协作生命周期与消息游标流转](docs/architecture/09-orchestrator.md#协作生命周期与消息游标流转)、[一个 Thread，两种布局](docs/architecture/03-workbench-and-tools.md#一个-thread两种布局) | 3/4 | 部分完成 |

## Next

### [M1.9 · 执行者切换、上下文恢复与责任接管](docs/milestones/M1.9.md)

一次讨论可能持续一两天，主线程和调研子线程都可能多次压缩上下文。用户在任一线程换模型、实例或驱动后，说“继续”即可回到原问题：知道用户最后改了什么、哪些结论已被推翻、哪些成员仍在工作。能沿用原生会话时继续使用；不能时说明新上下文的来源和缺口。没有底稿、驱动不发压缩通知时也有恢复路径。

换执行者后，原线程仍负责原范围。只有用户明确把某项交付交给另一线程，才核对候选、写入、未决请求和验收证据并变更归属。同一范围只有一个责任线程，原执行的迟到回执仍可追溯。

待当前里程碑验收后头脑风暴校准。

## Later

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
- [M1.7 · 完整子代理与多模型协同开发](docs/milestones/M1.7.md)：用户交代一个研发目标，主 Agent 可自行分工，也可按用户指定的实例、模型和档位派发托管子代理。多个成员能在独立工作树并行开发、独立复核、提问和返工；用户在原对话跟进，进入任意子会话查看或直接追问。主 Agent 取回变更与检查结果，负责集成、验证和答复。

[工程治理档案](docs/milestones/Governance.md)
