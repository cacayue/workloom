# Workloom 工作台设计

[工作台历史原型](reference/workloom.html)（4ebbfdc33，#148 迁移前）用于对照早期布局和交互。样式、图标和字体需联网加载。当前设计请看下方界面地图和 Story。

## 界面地图

**先在左侧选项目和对话，顶栏确认对象，底部写消息。** 右上角打开检查器；左下角进入设置。图中输入框上方是目标能力核对失败的提示，不表示消息已发送。

![从侧栏定位当前对话，顶栏核对项目和标题，底部继续输入](views/workspace.png)

本页图片导自 b93c94e4 的浅色中文 Story（工作台为 [Workspace / GroupedSidebar](../apps/desktop/src/components/workbench/workbench.stories.tsx)，成员图见下方，宽 1440×900、窄 400×900）。均为示例数据，实页覆盖范围见各场景记录。

- 想知道成员为何停下：从任务行打开会话，对照过程，在父栏答复。只留一处请求，避免把同一个决定当成两件事。收起详情后接着写主草稿。
- 窄窗不能并排时：主对话 → 成员会话 → 返回上一对话。进入后只看该成员，回来核对其余待办和原草稿。见[成员操作](../docs/product/README.md#成员协作)。
- 想核对改了什么：从回复中的文件链接或逐轮差异打开检查器，确认目录与轮次，返回原对话。要换实例则进设置的服务商页，回到输入区再核对所选目标。

先按[用户动作](../docs/product/README.md)确认后果，再从区域找 Story。下表链接场景源码，名称对应 Storybook 分组。用 [DESIGN.md](DESIGN.md) 查布局、交互与 Token，用[前端总览](../apps/desktop/src/DOCUMENTATION.md)查实际挂载和状态。

| 在哪里操作 | 代表场景与组件 | 评审时看什么 |
|---|---|---|
| 窗口与全局导航 | [Desktop Window](../apps/desktop/src/components/workbench/desktop-frame.stories.tsx) · [Workspace](../apps/desktop/src/components/workbench/workbench.stories.tsx) | 区分原生菜单与 Web 导航，检查首焦、关窗与完整退出。顶栏显示上下文和操作 |
| 侧栏与项目 | [ProjectLifecycle](../apps/desktop/src/components/workbench/project-lifecycle.stories.tsx) · [AddProjectPalette](../apps/desktop/src/components/workbench/add-project-palette.stories.tsx) · [分支管理](../apps/desktop/src/components/workbench/workspace-branch-management.stories.tsx) | 从添加到改绑、占用与撤回；本地项目不同于 PM 看板原型 |
| 对话与输入 | [Conversation](../apps/desktop/src/components/workbench/conversation.stories.tsx) · [编辑器](../apps/desktop/src/features/thread/tiptap-composer.stories.tsx) · [附件](../apps/desktop/src/stories/workbench/attachments.stories.tsx) · [Steer & Queue](../apps/desktop/src/stories/workbench/steer-and-queue.stories.tsx) | 上传失败、排队、插话、审批。多题卡片要对照当前题与数字键作用对象 |
| 阅读与回跳 | [Stream Ergonomics](../apps/desktop/src/stories/workbench/stream-ergonomics.stories.tsx) · [Thread reference](../apps/desktop/src/features/thread/thread-reference.stories.tsx) | 输入框增高后末行仍可见，回看归档只读，返回核对位置和焦点 |
| 成员区 | [从待办到结果](#成员协作) | 区分只读、待答、审批、异常和未派发 |
| 检查器 | [Right Inspector Panel](../apps/desktop/src/features/inspector/inspector-panel.stories.tsx) · [Thread Diff Inspector](../apps/desktop/src/stories/workbench/thread-diff-inspector.stories.tsx) · [File links](../apps/desktop/src/components/workbench/inspector-links.stories.tsx) | 文件不可读、逐轮与工作区差异、窄屏返回、改绑后的旧响应 |
| 设置与用量 | [Settings Focus v1](../apps/desktop/src/components/workbench/settings-focus.stories.tsx) · [Settings Page](../apps/desktop/src/components/workbench/settings-page.stories.tsx) · [Model Picker](../apps/desktop/src/features/thread/model-picker.stories.tsx) · [Usage](../apps/desktop/src/features/usage/usage-panel.stories.tsx) | [诊断与实例](#诊断与实例)分开。核对模型不可用、估算与费用未知 |
| 公共原语 | [UI 组件](../apps/desktop/src/components/ui/) · [设计契约](DESIGN.md#9-设计-token-契约) | 对照双主题、键盘焦点、窄屏和长文本；生成样式不代替实看 |

**判断是否上线**：`Design-Only` 中的 Desktop Window、Right Inspector Panel、Thread Diff Inspector 也复用实际组件。看[工作台调用方](../apps/desktop/src/components/workbench/workbench-shell.tsx)和[桌面入口](../apps/desktop/src/main.tsx)确定哪些操作可达。PM、知识库、画布等设计稿本身不能证明接入。找不到对应版本的签字或实页记录时，向该区域负责人核实，不能由 Story 推定批准。

### 诊断与实例

- 诊断按钮 → 设置「系统与存储」：查 `SystemAndStorage`。独立 [Host Diagnostics](../apps/desktop/src/components/workbench/host.stories.tsx) 不接实页断连。文件损坏查 `CorruptAndEnvLocked`，对照[三处“重新读取”的两种行为](../docs/product/settings-and-recovery.md)。
- 设置「服务商」→ 实例：查 `Providers`、`ProvidersPending`、`ProvidersFailed`、`ProvidersEmpty` 和 `ProvidersLong`。失败场景只演示检测反馈与重试；v1 撤下增删和常驻改名。实际接线保留分段主题、Web 导出与桌面导入、配置损坏确认；与[签字稿](../docs/work/settings-focus-story.md)的差异及实页验收见[工作项](../docs/work/settings-focus-build.md)。

## 成员协作

[预设与 Crew](../apps/desktop/src/components/workbench/execution-presets.stories.tsx)从附件旁打开，右侧名单不是第二个配置入口（[F2-B.4 签字范围](../docs/work/m1.8-f2-b-execution-presets.md)）。[工作底稿](../apps/desktop/src/components/workbench/working-board.stories.tsx)在宽屏成员列表上方、窄屏顶栏进入，关闭后还焦原入口；[接线记录](../docs/work/m1.8-f5-b-working-board.md)。下方旧图只解释对应场景，不代表当前工具清单。

[打开前：两项待办](views/requests.png) → [答完文件名问题，时区审批仍在](views/remaining.png)。这两张来自同一次 PendingDecisions 操作。右上角计数从 2 变成 1；第一位成员继续，第二位仍需用户决定。图中「计入上限」摘要由 Story 添加；实页另走[主对话渲染](../apps/desktop/src/features/thread/Threads.tsx)，不能保证出现相同摘要。请核对剩余请求和对应成员的运行结果。

![ActiveMember 宽屏，左边保留主任务和草稿，右边对照成员收到的要求、过程和独立输入](views/member.png)

上图是另一个场景 ActiveMember。左边问的是整个导出任务，右边追问只给选中的检查者。这里的「只读」限制成员写文件；能否发消息看追问权限，只有观察权时输入框会替换为提示。输入框占位文案不能证明成员支持文件引用或斜杠命令。成员分栏不同于可拖动的文件检查器，当前不能拖动调宽。右上角关闭详情回到列表。[同一成员的窄屏画面](views/member-narrow.png)只显示当前会话，点左上角箭头回去。

从[成员待办与交付规则](../docs/product/README.md#成员协作)确认谁能处理。收起正常进度时保留待办入口，核对从入口到原请求再返回父线程的焦点和剩余计数。

从 [DESIGN.md](DESIGN.md) §4.3 工作面、§5.3 对话工作台、§6.3 决策卡判断信息层次。对照[布局目标](../docs/architecture/03-workbench-and-tools.md#一个-thread两种布局)，在 Storybook 打开 [Thread/DelegationSurface](../apps/desktop/src/stories/workbench/delegation-surface.stories.tsx)。下表是场景导出名。

| 用户动作 | 场景 | 评审要点 |
|---|---|---|
| 打开工作台 | DefaultWorkbench、LoadingAndEmptyStates | 对比默认与空态；加载中见 LoadingMember |
| 选择成员、查看会话 | ComposerAgentPicker、ActiveMember、ObserveOnly | 能识别当前成员和只读边界 |
| 处理待办 | PendingDecisions | 谁在等谁？可见不等于获权；若改变审批人，先查[Host 裁决](../apps/server/src/runtime/DOCUMENTATION.md#成员提问与审批) |
| 查看进度、重读结果 | ProcessingAndReread | 区分执行完成与结果消费 |
| 恢复成员详情 | LoadingMember、RetryMember | 重读信息不重派任务 |
| 排查异常、缩窄窗口 | FailureViolationAndNotDispatched、NarrowViewport | 区分失败与未派发，关键操作仍可达 |

实页从[主输入区](../apps/desktop/src/features/thread/Threads.tsx)进入 [ConnectedComposer](../apps/desktop/src/features/thread/composer.tsx) 查询执行者，编辑消息和子线程不提供此选择。[父会话挂载点](../apps/desktop/src/components/workbench/managed-conversation.tsx)用 renderParent 替换示例输入区，不能根据外层空列表判断没有执行者。分组折叠见[任务行](../apps/desktop/src/features/thread/delegation-inline-card.tsx)。

复用 [DelegationWorkbench](../apps/desktop/src/components/workbench/delegation-workbench.tsx) 和[成员视图](../apps/desktop/src/features/thread/delegation-member.tsx)。订阅和恢复见[线程说明](../apps/desktop/src/features/thread/DOCUMENTATION.md#父子线程如何恢复)。

降低噪音时，先按[前端分流规则](../.agents/skills/workloom/workloom-frontend/SKILL.md)区分改动。只改间距或文案且布局、交互和状态矩阵不变，可直接开发。改变默认折叠或待办入口须核对批准范围，交互新稿重新评审。新面板或布局重构先走[同构 Story 人工签字](../.agents/skills/workloom/workloom-ui-design/SKILL.md)，再接真实路由和 Host。

产品负责人确认行为，UI 作者同步受影响的文案、设计条款、索引和场景。交付者在工作项分别记录[批准版本与范围示例](../docs/work/m1.7-f4a-delegation-ui-story-and-signoff.md)和[真实接线证据示例](../docs/work/m1.7-f4b-delegation-ui-wiring-and-4a-verify.md)。旧签字不覆盖新稿。

## 离屏取证与签字检查要点

在仓库根目录构建并打开离线评审包：

```sh
pnpm storybook:build && pnpm storybook:preview
```

打开 [本机 Storybook](http://127.0.0.1:6007/)，在工具栏切换 **Loom Obsidian**（暗色默认）/ **Loom Vellum**（浅色）双主题与简体中文 / English。浏览评审包不需要 Host 或外网。

为单个场景留存离线截图与可访问性树（推荐覆盖宽屏 `1440x900` 与窄屏 `400x900`）：

```sh
pnpm ui:inspect --story features-conversation--streaming-timeline --snap --tree --viewport 1440x900,400x900
```

运行 `pnpm ui:verify` 可复用同一个静态服务和浏览器，观测代表性工作台在 **Loom Obsidian / Loom Vellum** 双主题、双语及 `1440x900` / `400x900` 宽窄屏下的表现。打开终端打印的本轮取证目录中的 `summary.json` 核对每项截图、英文界面的 CJK 文本以及元素截断与折行尺寸。命中项供人工判读，不决定测试结果。

人工签字前重点核对（完整判据见 [DESIGN.md §6.4](DESIGN.md#64-7-处实拍硬伤重构契约d1d7-清零基线)）：

- **双主题光学层次**：Loom Obsidian 与 Loom Vellum 下均通过 `pnpm tokens:check` 与 C14 对比度门禁，浅色侧栏无发虚投影，L2/L3 镜面边与边框层次清晰；
- **窄屏零穿帮（`400x900`）**：侧栏抽屉全高 `inset-y-0` 配遮罩与 `inert`，首焦不误弹 Tooltip；设置页顶部导航自动换行且末项完整可见；右侧 Diff 面板窄宽不挤压截断；
- **控件与高危卡完整性**：全工作台零原生 `<select>`；阻塞级审批卡具朱砂铜/琥珀锚点与三级按钮权重；模型三栏浮层不遮挡告警条。

要观察失败后切语、刷新及重试，可用下面的轨迹。刷新会回到新输入框；从侧栏打开原草稿后再发送。逐步 JSON 中的 `requestsDelta`、`controls` 和 `localStorage` 可对照两次请求及冻结状态。

```sh
pnpm ui:inspect --story features-conversation--retry-launch --locale zh-Hans --theme dark --tree \
  --script '[{"action":"type","selector":"#message-input","text":"Receipt trace 161","clear":true},
    {"action":"click","selector":"button[type=submit]"},{"action":"setLocale","locale":"en"},{"action":"reload"},
    {"action":"click","selector":"button[title=\"Receipt trace 161\"]"},{"action":"click","selector":"button[type=submit]"}]'
```

`--stories id1,id2` 可替换单个 `--story`；`--locale both` 表示逐项采集中英文。对回环实页使用 `--url`，只用可留存的隔离数据：报告会记录同源请求载荷、非密码控件值与工作台存储键的原值。脚本中的 `select` 动作对 Base UI 列表框弹出控件使用选项的可访问名称（对原生选择框使用 `selector` 和 `value`）。

Logic Studio（按需运行 `pnpm storyboards:build` 生成离线页 `ui-design/logic-studio.html`） · [剧本规范](storyboards/README.md)：按步骤审阅运行状态、分支与源码依据。
