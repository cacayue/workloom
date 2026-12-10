# 产品路线图

## Now

### [M1.5 · 对话流与工作区管理、设置重构及 Pi 多驱动内核](docs/milestones/M1.5.md)

选定项目、分支和偏好后，在同一线程、同一 checkout 往返使用 Codex 与 Pi；能找到历史上下文、从指定回合分支，在工作台核验两种驱动的终态证据与文件结果。

范围边界：不做图形化推送、开 PR、一键合并与冲突处理；插件装配留给后续里程碑。

| Feature | 架构 | 已完成工作项 | 状态 |
| --- | --- | ---: | --- |
| 对话流重构、目录导航与对话分支 | [5.3 统一对话工作台（Unified Thread Workbench）](ui-design/DESIGN.md#53-统一对话工作台unified-thread-workbench) | 1/2 | 部分完成 |
| 项目、分支与 Worktree 管理 | [项目选择与执行绑定](docs/architecture/02-runtime-and-providers.md#项目选择与执行绑定) | 0/1 | 待验收 |
| 设置页面重构与工作台偏好管理 | [上下文、确认与恢复](ui-design/DESIGN.md#上下文确认与恢复) | 0/1 | 待验收 |
| Pi 往返切换、跨实例上下文交接与终态证据 | [候选、检查与证据契约](docs/architecture/02-runtime-and-providers.md#候选检查与证据契约) | 0/0 | 待拆解 |
| 终端、文件结果与差异审阅 | [工具结果契约](docs/architecture/03-workbench-and-tools.md#工具结果契约) | 0/2 | 待验收 |

## Next

### [M1.6 · 多 Agent 协作：只读成员与确定性信号](docs/milestones/M1.6.md)

先验证一次独立复核是否值得派生成员：让新上下文的只读成员检查主线程的改动，把结论交还主线程；再比较同驱动与跨驱动复核。

待当前里程碑验收后头脑风暴校准。

## Later

- [M1.7 · 多 Agent 协作：成员信箱与人类通道](docs/milestones/M1.7.md)：[分阶段落地路线](docs/architecture/09-orchestrator.md#分阶段落地路线)、[2. 信箱、文本/文件通用介质、防跨页沉睡与条件更新取消](docs/architecture/09-orchestrator.md#2-信箱文本文件通用介质防跨页沉睡与条件更新取消)
- [M1.8 · 多 Agent 协作：运行隔离与写权限协作](docs/milestones/M1.8.md)：[分阶段落地路线](docs/architecture/09-orchestrator.md#分阶段落地路线)、[3. 权限两步强制边界与运行隔离](docs/architecture/09-orchestrator.md#3-权限两步强制边界与运行隔离)
- [M2.1 · 领域知识库与在线召回底座](docs/milestones/M2.1.md)：[索引、双链与按需检索](docs/architecture/07-knowledge-memory.md#索引双链与按需检索)、[文档编辑与索引面板](docs/architecture/03-workbench-and-tools.md#文档编辑与索引面板)
- [M2.2 · 在线记忆维护、对账与安全回滚](docs/milestones/M2.2.md)：[先筛选上下文，再调用 Agent](docs/architecture/07-knowledge-memory.md#先筛选上下文再调用-agent)、[变更观测、规则 Diff 与 Git 回滚](docs/architecture/07-knowledge-memory.md#变更观测规则-diff-与-git-回滚)
- [M2.3 · 项目画像与代码图谱感知](docs/milestones/M2.3.md)：[接入验收](docs/architecture/06-code-intelligence.md#接入验收)、[项目分析与一键启动（Bootstrap）](docs/architecture/03-workbench-and-tools.md#项目分析与一键启动bootstrap)、[本次任务采用记录](docs/architecture/02-runtime-and-providers.md#本次任务采用记录)
- [M2.4 · 可控离线整理试点（Controlled Dream）](docs/milestones/M2.4.md)：[可控离线整理（Controlled Dream）](docs/architecture/07-knowledge-memory.md#可控离线整理controlled-dream)
- [M3.1 · 可选研发流与项目管理工作台](docs/milestones/M3.1.md)：[目标清单与待我处理](docs/architecture/05-project-management.md#目标清单与待我处理)、[核心始终可用，工作台按需装配](docs/architecture/03-workbench-and-tools.md#核心始终可用工作台按需装配)、[研发工作台中的开发流程](docs/architecture/02-runtime-and-providers.md#研发工作台中的开发流程)、[项目选择与执行绑定](docs/architecture/02-runtime-and-providers.md#项目选择与执行绑定)、[两层知识与存储作用域](docs/architecture/07-knowledge-memory.md#两层知识与存储作用域)
- [M4.1 · UX/UI 批注画布与测试验收](docs/milestones/M4.1.md)：[测试与验收视图](docs/architecture/03-workbench-and-tools.md#测试与验收视图)、[一个 Thread，两种布局](docs/architecture/03-workbench-and-tools.md#一个-thread两种布局)
- [TBD · 待讨论里程碑（桌面体验延伸）](docs/milestones/TBD.md)：[7. 交互、焦点与快捷键](ui-design/DESIGN.md#7-交互焦点与快捷键)

## Shipped

- [M1.1 · 用 Codex 完成可恢复对话](docs/milestones/M1.1.md)：在桌面发起一次真实的只读 Codex 对话；刷新后回到同一 Run，不重复启动。断连时按本期约定由人核对后解除。
- [M1.2 · 工作台对话体验与项目 Worktree 隔离](docs/milestones/M1.2.md)：在双主题工作台中选择项目和有效 Worktree，用同一个输入框发起、继续或取消对话。
- [M1.3 · 对话核心硬化与实时交互闭环](docs/milestones/M1.3.md)：在项目间切换时保留草稿和线程；对话中可看实时回复与工具结果、处理审批。重启清场后可继续对话，切换中英文不打断输入。
- [M1.4 · 对话底座重构与完整交互闭环](docs/milestones/M1.4.md)：在一个线程里补充、排队或继续执行，随消息发送文件与图片。回来读长回复时，能找到上次的位置，并分清助手正文、工具结果与本轮改动。

[工程治理档案](docs/milestones/Governance.md)
