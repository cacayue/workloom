# 产品规则与使用说明

从你要做的事开始。下文说明当前工作台的操作与限制；每节末尾可查界面、实现和相应版本的验收记录。[工作台全景](../../ui-design/README.md#界面地图) · [界面用词与术语](glossary.md)，或返回[文档首页](../README.md)。

## 安装与迁入

Linux x64 优先用 deb。首次从 Web 迁入，先导出草稿和侧栏偏好，停止旧 Host、备份数据，再在桌面确认导入。冲突内容另存，不自动发送，也不带入未确认命令、审批或原生会话。关窗只隐藏或最小化；选择「退出 Workloom」才停止 Host，取消退出会继续运行。

[安装与退出步骤](../../apps/desktop/README.md) · [导入处理](../../apps/desktop/src/features/thread/draft-transfer.ts) · [连续性验收](../work/m1.6.1-desktop-runtime-continuity.md)。受限系统若无法启动 AppImage，改用 deb；[沙箱限制](../work/m1.6.1-appimage-sandbox.md)不能用 deb 的结果代验。

## 项目与工作树

从侧栏添加项目，在输入区确认执行目录。选择隔离工作树后，草稿阶段不会建目录，首次发送时才创建。分支被另一检出占用时换分支或返回已占用的目录。同步分支只更新本地登记，**不会从远端获取提交**。

从设置清理前先保留未提交成果；运行中禁止清理。清理后对话仍可读，重新绑定有效目录再续聊。换目录后请重新检查[文件与 Diff](#检查工作)。

[项目与分支界面](../../ui-design/README.md#界面地图) · [Git 操作](../../apps/server/src/runtime/workspace-git.ts) · [分支占用与清理验收](../work/m1.5-workspace-branch-management.md)

## 对话与归档

新对话首条消息被受理后才成为线程。想暂时收起对话，等执行结束再选收尾；发新消息即可重新激活。**归档后不能靠发消息唤醒。** 侧栏的撤回提示通常只保留 6 秒，想找回就立即撤回。通过旧引用打开已归档线程只能阅读。

提示消失后，尚未确认桌面上可长期自助恢复的入口。恢复项目不等于恢复线程；即使线程恢复，也不会重新启动已取消的委派。不要把归档当成删除文件或可随时恢复的备份。

[侧栏入口](../../apps/desktop/src/components/workbench/sidebar-undo-notice.tsx) · [线程筛选](../../apps/desktop/src/features/thread/thread-index.ts) · [历史引用验收](../work/m1.5-thread-reference-chips.md) · [恢复与删除的差异](../architecture/codebase-domain-map.md#归档与删除)

## 准备消息

在输入区添加附件，等上传完成后再发送。切换实例、模型或目录后重新检查附件能否读取、引用是否有权访问、目标能否使用选中的 Skill；失效时移除或重新选择。输入 `/clear`、`/model` 只改变本地界面，不启动执行。驱动命令以实际回执为准；选中 `$技能` 不代表模型已经采用。

[输入与附件](../../ui-design/README.md#界面地图) · [附件生命周期](../../apps/server/src/runtime/attachment-store.ts) · [采用记录](../architecture/02-runtime-and-providers.md#本次任务采用记录) · [输入验收](../work/m1.6-unified-composer-inputs.md)

## 发送与恢复

忙时可排队，支持插话时也能把新内容送到当前执行。排队成功不代表已经开始。有待确认请求时先处理原问题或审批；新发送会被阻止，已排队的内容保留，不会替你作答。停止当前执行后先确认终态；若还有排队项并显示暂停，由用户核对后恢复队列。重启自动续跑默认关闭。

- **断线但没有重新提交**：先让对话重连。父线程和成员各自恢复，重读画面不会再执行一次。
- **发送结果不明**：先核对线程中是否已有这条输入和对应执行。编辑器续发会随草稿保存原请求，编辑后会解除；回合重试的原请求却可能在刷新后丢失。找不到它时别凭相同文字或新模型设置再发。见[客户端保存位置](../../apps/desktop/src/features/thread/DOCUMENTATION.md#刷新前后还能重放同一命令吗)与[受理事务](../../apps/server/src/runtime/DOCUMENTATION.md#命令受理与恢复)。已确认失败且确实想重新执行时才点回合重试。
- **插话送达未知**：队列会暂停。检查原执行是否已收到内容，再决定取消该项或恢复队列。原执行结束不会自动重发。

[重试、重放与重连](glossary.md#重试重放与重连) · [运行与恢复](../architecture/codebase-domain-map.md#运行与恢复) · [重启条件](../decisions/0017-optional-restart-continuation.md) · [双流验收](../work/m1.7-f4b-delegation-ui-wiring-and-4a-verify.md)

## 阅读与引用

用目录和查找定位原回合。对支持分叉的 Codex 已结束回合，分叉会建立另一条对话，保留原历史和回跳位置。只想借用上下文时，从侧栏复制线程引用，粘贴后检查是否出现引用块。手输地址只显示链接。能点开历史不代表能发送其正文。改绑后要核对来源和目标是否仍在同一项目、同一工作树。来源有其他检出的运行历史时也不能借改绑带入。见[来源与绑定校验](../../apps/server/src/persistence/runtime/thread-reference.ts)。

[引用控件](../../apps/desktop/src/features/thread/thread-reference.tsx) · [查找与分叉验收](../work/m1.5-thread-stream-nav-branch.md) · [引用回源验收](../work/m1.5-thread-reference-chips.md)

## 检查工作

命令卡片用来读输出和退出状态，不能像交互终端那样输入命令。从文件链接进入检查器，越界或符号链接逃出目录会被拒绝。逐轮 Diff 与当前工作区的变更范围不同。改绑后若仍看到旧补丁，先核对当前目录与所选轮次，等新结果返回再判断，不能据旧响应操作新目录。

[检查器数据来源](../../apps/desktop/src/DOCUMENTATION.md#目录与检查器) · [命令输出](../work/m1.5-workbench-terminal-output-verify.md) · [文件访问](../work/m1.5-file-links-preview-download.md) · [改绑验收](../work/m1.5-diff-inflight-rebind-race.md)

## 设置与偏好

在设置的工作区中选中项目，可为该项目单独指定模型、执行目录类型和运行模式，也可以继承全局默认值。[项目专属设置](../../apps/desktop/src/components/workbench/settings-project-panel.tsx)在项目归档后不可编辑。修好文件后在**损坏提示**里选“重新读取”；若未显示损坏提示，可从「系统与存储」重读磁盘。不要点“覆盖重置”。

[按提示选择恢复方式、确认哪些值已保存](settings-and-recovery.md) · [设置页验收](../work/m1.5-settings-page-refactor.md)

## 登录与用量

从「设置 → 提供方」选择实例，按该驱动的命令行指引或登录按钮认证。换实例后核对当前实例的检测结果，不沿用上一个登录窗口的反馈。登录成功还得等实例就绪、模型可选、运行模式受支持。刷新失败时，即使列表仍有旧值也不能证明目标可用。

用量里的“当前会话”按工作台线程筛选。区分上报费用、API 估算和缺失值；缺失不是免费。界面中的“已计费次数”统计费用已知的尝试，不能作为扣款凭据。

[登录与实例](../../apps/server/src/providers/DOCUMENTATION.md) · [用量计算](../../apps/desktop/src/features/usage/usage-metrics.tsx) · [探测验收](../work/m1.6.1-agy-probe.md) · [模型与用量验收](../work/m1.6-provider-capability-and-model-picker.md)

## 成员协作

### 派给谁，怎样追问

在主对话输入 `@`，从执行者分组选可用目标。手输名字不会派发，选中也不保证实际派出。发送后先看原消息是否提示未派发，再从任务行核对成员、目录和原指令。同一模型可以接多项任务，别只凭模型名认人。从[成员卡打开会话](../../ui-design/README.md#成员协作)，对照工具记录和回复。只可观察时不能追问。

例如导出时发现时区不对：这次就要改，向原成员插话；下次再改才选排队。先处理待办。显式插话不可用时由你决定是否延后，不能自动改成排队。送达不明按[发送与恢复](#发送与恢复)处理。核对这次导出的日期，下一轮正确不能证明本轮改过。[实页记录](../work/m1.7-f4b-delegation-ui-wiring-and-4a-verify.md)中的同成员追问不证明所有驱动均可插话。

### 答完一项，回来接着写

主对话中成组的任务行和已结束的历史可以折叠；单条任务行不能折叠。宽屏关闭成员详情会回到成员浮卡，目前不能把整张浮卡收起。待办要留在眼前，漏掉决定会让成员一直等。**宽屏**点父对话的「X 项待办」，焦点移到输入框上方；打开成员后仍在父栏处理。**窄屏**进入成员对话只列该成员的请求，点「返回上一对话」查看全部。返回后主草稿应还在，成员输入不能覆盖它。[父子各自恢复](../../apps/desktop/src/features/thread/DOCUMENTATION.md#父子线程如何恢复)。

**先看成员和任务，再看请求**：不同成员可能有相同的请求号。普通提问可由获授权的父 Agent 回答；敏感输入和审批交给用户。托管审批按原请求提供的选项处理（允许本次、拒绝或取消），不能授权整次会话或永久允许。处理后回到父线程，核对剩余待办和继续运行的成员。请求已处理或失效时重读，不再提交旧答案。

### 核对成果与去向

- **并行修改**：同一检出只允许一个写入者。独立检出从派发时父目录已提交版本开始，不带暂存、未暂存或未跟踪文件。验收时核对成员的目录、差异与提交，成果不会自动合并。
- **停止和取消**：停止父级当前执行不等于取消所有成员。需要停止成员时对准该任务取消，再核对其终态。
- **收到结果**：成员通知不是可改写、插话的普通排队消息。即使界面显示了相关操作，Host 也会拒绝。此时“该消息已开始处理”可能只是操作冲突，请重读成员任务与父线程的实际状态。浏览结果不会核销通知；父级读完后运行失败，结果仍未消费。即便已消费，也不等于决定采用或通过验收。

[通知冲突与结果消费](../../apps/server/src/runtime/DOCUMENTATION.md#mcp-目标发现与结果读取) · [写入竞争](../../apps/server/src/runtime/DOCUMENTATION.md#共享工作区委派) · [成员界面与签字](../../ui-design/README.md#成员协作) · [请求裁决](../../apps/server/src/runtime/DOCUMENTATION.md#成员提问与审批) · [同号待办验收](../work/m1.7-f3d-child-decisions.md) · [隔离执行验收](../work/m1.7-f5b-isolated-worktree.md)

## 维护边界

新增或修改业务规则须关联 Issue 的确认范围。明确区分已批准目标、当前实现和待验证行为；同步受影响设计、计划和测试。

遵循 [父级 AGENTS](../AGENTS.md) 和 [文档生命周期](../handbook/standards/document-lifecycle.md)。具体主题、功能或服务随真实内容建立。
