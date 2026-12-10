# 产品路线图

## Now

### [M1.5 · 对话流、工作区与设置收口及技术债清理](docs/milestones/M1.5.md)

选定项目、分支和偏好后，在同一工作台流畅完成长对话导航、回合分叉与跨线程引用、文件预览下载及逐轮 Diff 审阅；收尾对话、项目、线程与设置细节，并清理本阶段遗留技术债。

范围边界：不做 Pi 多驱动接入与跨实例上下文交接（移至 M1.6）；不做图形化推送、开 PR、一键合并与冲突处理；插件装配留给后续里程碑。

| Feature | 架构 | 已完成工作项 | 状态 |
| --- | --- | ---: | --- |
| 对话流重构、目录导航与对话分支 | [5.3 统一对话工作台（Unified Thread Workbench）](ui-design/DESIGN.md#53-统一对话工作台unified-thread-workbench) | 1/2 | 部分完成 |
| 项目、分支与 Worktree 管理 | [项目选择与执行绑定](docs/architecture/02-runtime-and-providers.md#项目选择与执行绑定) | 0/1 | 待验收 |
| 设置页面重构与工作台偏好管理 | [上下文、确认与恢复](ui-design/DESIGN.md#上下文确认与恢复) | 0/1 | 待验收 |
| 终端、文件结果与差异审阅 | [工具结果契约](docs/architecture/03-workbench-and-tools.md#工具结果契约) | 0/2 | 待验收 |
| Provider 底座深模块重构、反例清零与多驱动地基 | [Agent 接入采用 T3 Code 的多驱动路线](docs/architecture/02-runtime-and-providers.md#agent-接入采用-t3-code-的多驱动路线)、[执行与恢复契约](docs/architecture/02-runtime-and-providers.md#执行与恢复契约) | 0/1 | 待验收 |

## Next

### [M1.6 · Pi 与 Antigravity（agy）多驱动接入与能力协商](docs/milestones/M1.6.md)

在工作台接入 Pi（RPC）与 Antigravity `agy`（参考 T3 Code 的通用 ACP Client 驱动栈）；各驱动可在独立线程与所选 checkout 中完成认证、能力协商（模型、推理档位与权限模式）、单层 Skill 发现对齐、对话执行、恢复与用量展示。

待当前里程碑验收后头脑风暴校准。

## Later

- [Orchestrator · 多 Agent 协作编排底座](docs/milestones/Later-Orchestrator.md)：[分阶段落地路线](docs/architecture/09-orchestrator.md#分阶段落地路线)、[核心机制设计](docs/architecture/09-orchestrator.md#核心机制设计)、[候选、检查与证据契约](docs/architecture/02-runtime-and-providers.md#候选检查与证据契约)
- [Knowledge · 领域知识库、在线记忆与代码图谱](docs/milestones/Later-Knowledge.md)：[索引、双链与按需检索](docs/architecture/07-knowledge-memory.md#索引双链与按需检索)、[可控离线整理（Controlled Dream）](docs/architecture/07-knowledge-memory.md#可控离线整理controlled-dream)、[先由 Host 筛选，再交给 Agent](docs/architecture/06-code-intelligence.md#先由-host-筛选再交给-agent)
- [Workbench · 可选研发工作台、项目管理与插件装配](docs/milestones/Later-Workbench.md)：[目标清单与待我处理](docs/architecture/05-project-management.md#目标清单与待我处理)、[核心始终可用，工作台按需装配](docs/architecture/03-workbench-and-tools.md#核心始终可用工作台按需装配)、[项目分析与一键启动（Bootstrap）](docs/architecture/03-workbench-and-tools.md#项目分析与一键启动bootstrap)
- [Canvas-Collab · UX/UI 批注画布、测试验收与团队协作审计](docs/milestones/Later-Canvas-Collab.md)：[D1：三段式 Unix 解耦](docs/decisions/0022-unix-ui-design-canvas-and-handoff-boundary.md#d1三段式-unix-解耦)、[三段式管道](docs/architecture/10-ui-design-canvas.md#三段式管道)、[设计编辑器边界](docs/architecture/03-workbench-and-tools.md#设计编辑器边界)、[测试与验收视图](docs/architecture/03-workbench-and-tools.md#测试与验收视图)、[一个 Thread，两种布局](docs/architecture/03-workbench-and-tools.md#一个-thread两种布局)、[验证期间的候选与资源归属](docs/architecture/04-collaboration.md#验证期间的候选与资源归属)

## Shipped

- [M1.1 · 用 Codex 完成可恢复对话](docs/milestones/M1.1.md)：在桌面发起一次真实的只读 Codex 对话；刷新后回到同一 Run，不重复启动。断连时按本期约定由人核对后解除。
- [M1.2 · 工作台对话体验与项目 Worktree 隔离](docs/milestones/M1.2.md)：在双主题工作台中选择项目和有效 Worktree，用同一个输入框发起、继续或取消对话。
- [M1.3 · 对话核心硬化与实时交互闭环](docs/milestones/M1.3.md)：在项目间切换时保留草稿和线程；对话中可看实时回复与工具结果、处理审批。重启清场后可继续对话，切换中英文不打断输入。
- [M1.4 · 对话底座重构与完整交互闭环](docs/milestones/M1.4.md)：在一个线程里补充、排队或继续执行，随消息发送文件与图片。回来读长回复时，能找到上次的位置，并分清助手正文、工具结果与本轮改动。

[工程治理档案](docs/milestones/Governance.md)
