# 知识归属与产品动作

[返回 F8 扩展计划](PLAN.md) · 第一批拟议范围。以下为审计线索与拟验证的问题，已确认的规则仍以所属正文和批准记录为准。

## F8-A 知识架构与统一术语

从[根指令](../../../AGENTS.md)判断任务与授权，再由[文档首页](../../README.md#按任务查找)按用户说法选动作。首页只放常用任务和分类入口，十组动作放[产品目录](../../product/README.md)。读者不必先知道组件名、驱动名或工作项编号。

| 问题 | 维护源 | 使用边界 |
|---|---|---|
| 这个词和界面里的叫法是同一个意思吗？ | [术语表](../../product/glossary.md)与[双语资源](../../../apps/desktop/src/i18n/resources.ts) | 标准名、别名、关键区别、规则链接。字段全集留在[契约](../../../packages/contracts/DOCUMENTATION.md) |
| 用户能做什么、失败后有什么选择？ | [产品规则](../../product/README.md) | 已确认的前置条件、结果和例外。例外仍待决定时，指向工作项，不从当前实现反推产品承诺 |
| 操作在哪里、界面为什么这样设计？ | [界面索引](../../../ui-design/README.md)、[设计契约](../../../ui-design/DESIGN.md)与同构 Story | 场景演示与产品入口分开；交互批准必须能追到准确版本和范围 |
| 现在如何执行、以后要怎样？ | [现行领域地图](../../architecture/codebase-domain-map.md)、模块源码和相邻说明；[目标架构](../../architecture/README.md)、[决策](../../decisions/README.md) | 目标与现行不一致时写明各自依据、影响和决定人，不能把旧决策改写为新事实 |
| 哪个版本验证过、谁批准？ | [工作项](../../work/)及其证据 | 计划解释取舍，历史记录解释当时的读回。[参考资料](../../refs/README.md)不直接成为项目规则 |

### 先处理容易导致错误操作的词

- [线程输入契约](../../../packages/contracts/src/runtime/thread-read.ts)还包含 `delegation_result`。对照[本地编辑态](../../../apps/desktop/src/features/thread/draft-store.ts)，区分用户输入、续跑输入和成员通知。查“排队消息”时应能判断来源以及允许的动作。
- 从[重试、重放与重连](../../product/glossary.md#重试重放与重连)继续区分“续跑”和“恢复暂停队列”。同样是再点一次，先看原命令是否已受理，不能单凭按钮名判断是否新建输入。
- 区分 Thread、Provider 原生会话、Run、Attempt；区分成员完成、父级读取、消费与采纳。用量的“当前会话”要能回到线程筛选条件；尝试次数、费用已知与实际计费不能互换。
- 从[画布专题](../../architecture/10-ui-design-canvas.md)反查“工作面、画布、设计交接包”的实现阶段。对照[默认装配](../../../apps/server/src/host-program.ts)复核[根 README](../../../README.md)仍称候选的驱动。实例登录、目标可用与可委派分别查证。

**验收**：用界面旧称和标准名各查一次，均能定位同一规则或读到明确的差别。改名时由产品负责人定语义，任务作者核对文案、直接引用和契约；不以统一叫法为由更改对外字段。

## F8-B 十组用户动作

基线从 M1.1 至 M1.7（含 M1.6.1）八个已交付里程碑的 43 个历史 Feature 归并出十组动作。一项历史功能可能涉及多个动作。下面列出每组至少要查清的结果，右栏是核对起点，不是已通过的验收。

| 用户动作 | 必须能回答的常态与反例 | 规则、实现或历史依据 |
|---|---|---|
| 安装、迁入、重开与退出 | 关窗与退出各如何影响任务？迁入冲突怎样保留两份且不自动发送？区分 deb 与受限环境 AppImage 验证状态 | [桌面说明](../../../apps/desktop/README.md)、[迁入](../../work/m1.6.1-desktop-runtime-continuity.md)、[AppImage 待验项](../../work/m1.6.1-appimage-sandbox.md) |
| 添加项目、切分支、隔离与清理 | 草稿何时真正建树？分支被占用或仍有活跃运行时如何处理？清理后如何续聊？ | [工作区交付记录](../../work/m1.5-workspace-branch-management.md)、[BD-WW-01](../../../.agents/skills/verify/features/workspace-worktree.md) |
| 新建对话、收尾与归档 | 发消息能否直接唤醒？撤回消失后从哪里恢复？项目、线程与委派的恢复后果有何区别？ | [线程与项目术语](../../product/glossary.md)、[线程列表](../../../apps/desktop/src/features/thread/thread-index.ts) |
| 准备消息、附件、命令与 Skill | 本地命令是否启动执行？切换模型或目录后旧附件、引用和 Skill 如何重验？ | [统一输入](../../work/m1.6-unified-composer-inputs.md)、[采用记录](../../architecture/02-runtime-and-providers.md#本次任务采用记录) |
| 发送、排队、插话、审批、停止与续跑 | 回执未知怎么办？有待办时新输入和已排队项各如何处理？停止后由谁恢复？ | [执行契约](../../architecture/02-runtime-and-providers.md#执行与恢复契约)、[BD-TW-01 至 03](../../../.agents/skills/verify/features/thread-workbench.md) |
| 阅读、查找、分叉与跨线程引用 | 分叉会改父历史吗？改绑后旧引用还能展开或发送吗？ | [线程导航](../../work/m1.5-thread-stream-nav-branch.md)、[引用边界](../../work/m1.5-thread-reference-chips.md) |
| 检查工具输出、文件与 Diff | 命令输出与交互终端有什么区别？越界文件如何拒绝？旧补丁能否覆盖新检出？ | [工具输出](../../work/m1.5-workbench-terminal-output-verify.md)、[文件](../../work/m1.5-file-links-preview-download.md)、[改绑反例](../../work/m1.5-diff-inflight-rebind-race.md) |
| 设置偏好、项目默认与损坏恢复 | 重新读取、重置偏好和覆盖损坏文件分别写什么？取消或重启后保留什么？ | [设置验收](../../work/m1.5-settings-page-refactor.md)、[BD-ST-01](../../../.agents/skills/verify/features/settings.md) |
| 认证、选择驱动与模型、查看用量 | 单实例刷新失败是否保留旧列表？缺失、估算和上报费用如何显示？ | [实例与用量](../../work/m1.6-provider-capability-and-model-picker.md)、[统计契约](../../../packages/contracts/src/runtime/usage.ts) |
| 委派、追问、审批、取消与交付 | 两个成员的请求同号时如何防止答错？父级停止、取消成员和验收成果有何区别？ | [同号待办](../../work/m1.7-f3d-child-decisions.md)、[真实接线](../../work/m1.7-f4b-delegation-ui-wiring-and-4a-verify.md)、[隔离执行](../../work/m1.7-f5b-isolated-worktree.md) |

### 第一批交付判断

每组先复用已有规则。只有稳定约束散落在历史计划、工作项或代码里，且会影响用户决定时，才提炼进产品正文。每个入口至少能追到正常结果、一个失败或恢复分支、相关界面和历史依据；缺实测时保留原问题和复验条件。

例如[即时撤回](../../../apps/desktop/src/components/workbench/sidebar-undo-notice.tsx)通常在 6 秒后消失，[常规列表](../../../apps/desktop/src/features/thread/thread-index.ts)过滤已归档线程，[从引用回看](../../../apps/desktop/src/features/thread/Threads.tsx)时只读。仅凭 Host 的恢复接口不能证明有长期自助入口。由产品负责人确认承诺，桌面负责人在隔离数据中复核“归档 → 等撤回消失 → 重开 → 找回 → 继续发送”；未核实前只描述可观察到的路径。
