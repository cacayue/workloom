# 目录职责

一个事实只有一个现行正文。分类目录已建立维护入口；具体主题、功能和服务随首份真实内容建立，不生成空目录或虚构实现。

| 位置 | 职责 |
| --- | --- |
| README.md / AGENTS.md | 人的导航 / Agent 执行规则 |
| `docs/milestones/<code>.md` | 里程碑价值目标、状态及内嵌 Feature（架构章节锚点与能力验收口径） |
| `docs/work/<slug>.md` | Issue 的唯一合同，扁平固定路径；Task 在正文或 Thread 内，不另建文件 |
| [ROADMAP.md](../../ROADMAP.md) | 模式 B 的确定性战略快照；切片不改，合入后由里程碑与工作项生成 |
| [docs/progress.base](../progress.base) | 切换后直接筛选工作项；终端对应 `pnpm pm:status`，均不维护状态副本 |
| [TODOS.md](../../TODOS.md) | 范围外延迟项与小债清单 |
| apps/ | Workloom 应用入口及产品运行实现 |
| packages/ | 应用间复用的契约与实现；按[工程规范](standards/engineering-and-writing.md#工程变更)维护公开入口和依赖 |
| docs/product/ | 产品目标、稳定业务规则、使用说明 |
| docs/architecture/ | 当前架构、模块、接口与数据流；目标架构明确标注 |
| docs/decisions/ | 重要技术取舍、理由、后果、批准和替代关系 |
| docs/lessons/ | 产品、开发、测试和发布经验 |
| docs/handbook/ | 已采用的流程和规范 |
| [docs/plans/](../plans/README.md) | 开发与重构实施计划 |
| [docs/refs/](../refs/README.md) | 非规范性外部讨论与预研参考区（按专题 MECE 提炼，`raw/` 只读溯源，不作现行规范） |
| ui-design/ | 工作台可执行设计规范、Storybook 评审入口与独立 Logic Studio 剧本 |
| .agents/skills/ | 当前活动技能 |
| [.agents/references/](../../.agents/references/README.md) | 活动技能与文档使用的离线技术手册 |
| .agents/notes/ | Agent 工具、技能和宿主操作经验 |
| .agents/policies/ | 有明确消费者的机器策略 |
| .agents/mcp/ | 无密钥接入模板、工具清单和说明 |
| .agents/servers/ | 自维护的研发工具服务源码 |
| artifacts/issue-N/run/ | 执行日志、截图、测试结果；按敏感性和体积选择 Git 或受控外部存储 |
| Design/（可选） | 若本地存在，作只读设计研究资料；现行设计维护在 ui-design/ |
| [Reference/](../../Reference/AGENTS.md) | 按领域登记第三方项目；只维护索引、catalog 和校验工具 |
| [SourceProject/](../../SourceProject/AGENTS.md) | 工程参考库；原项目指令不自动启用 |

上述项目管理目录是 [ADR 0021](../decisions/0021-arch-driven-local-pm.md) 确定的布局：Slice 2 迁入数据，Slice 4 切换视图并退役 `PROGRESS.md` 与 `docs/roadmap.json`。迁移前的实际入口见[接入任务](workflows/issue-driven-development.md#接入任务)。

源码是当前实现的事实来源。Workloom 用户的运行数据与记忆属于产品数据存储，不进入 .agents/notes。

[根 AGENTS.md](../../AGENTS.md) 维护全仓约束和任务路由。子域已有真实资产且存在独立强约束时，才新增局部 `AGENTS.md`；子目录不得复制父级规则。共享包沿用根规则与工程规范，不因首次落地而单独建档。

讨论默认留在对话；获授权后按[任务工作包规范](../plans/README.md)选择 PLAN、options、design 或 analysis。外部源码导读归 Reference/catalog/。拍板后提炼正式正文；历史计划包保留原有引用，新工作项不因验收而移动。
