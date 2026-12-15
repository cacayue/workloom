# Workloom 工作台设计

在仓库根目录构建并打开离线评审包：

```sh
pnpm storybook:build && pnpm storybook:preview
```

打开 [本机 Storybook](http://127.0.0.1:6007/)，在工具栏切换 **Loom Obsidian**（暗色默认）/ **Loom Vellum**（浅色）双主题与简体中文 / English。浏览评审包不需要 Host 或外网。

| 想审阅什么 | 在 Storybook 打开 |
| --- | --- |
| 工作台、侧栏、设置、404 和 Host 诊断 | `Workbench/Workspace`、`Workbench/Host Diagnostics`、`Workbench/Providers Surface` |
| 对话、模型与权限、审批、失败重试 | `Features/Conversation` |
| 尚未上线的项目、知识库、PR、ADR 0022 画布、扩展工具和弹窗 | `Design-Only`；页面标明使用示例数据，不代表产品入口 |
| 按钮、选择器、分段开关、徽标与对话框等公共原语 | `UI` |

以[可执行设计规范](DESIGN.md)（**Loom Atelier** 体系）维护视觉、交互与 Token 契约；已上线场景直接渲染生产 TSX。批准范围绑定 Issue、commit 和 Story ID。

## 成员协作

从 [DESIGN.md](DESIGN.md) §4.3 工作面、§5.3 对话工作台、§6.3 决策卡判断信息层次。对照[布局目标](../docs/architecture/03-workbench-and-tools.md#一个-thread两种布局)，在 Storybook 打开 [Thread/DelegationSurface](../apps/desktop/src/stories/workbench/delegation-surface.stories.tsx)。下表是场景导出名。

| 用户动作 | 场景 | 评审要点 |
|---|---|---|
| 打开工作台 | DefaultWorkbench、LoadingAndEmptyStates | 对比默认与空态；加载中见 LoadingMember |
| 选择成员、查看会话 | ComposerAgentPicker、ActiveMember、ObserveOnly | 能识别当前成员和只读边界 |
| 处理待办 | PendingDecisions | 谁在等谁？父 Agent 可答普通问题；托管审批由用户决定本次允许或拒绝 |
| 查看进度、重读结果 | ProcessingAndReread | 区分执行完成与结果消费 |
| 恢复成员详情 | LoadingMember、RetryMember | 重读信息不重派任务 |
| 排查异常、缩窄窗口 | FailureViolationAndNotDispatched、NarrowViewport | 区分失败与未派发，关键操作仍可达 |

复用 [DelegationWorkbench](../apps/desktop/src/components/workbench/delegation-workbench.tsx) 和[成员视图](../apps/desktop/src/features/thread/delegation-member.tsx)。订阅和恢复见[线程说明](../apps/desktop/src/features/thread/DOCUMENTATION.md#父子线程如何恢复)。

降低噪音时，先按[前端分流规则](../.agents/skills/workloom/workloom-frontend/SKILL.md)区分改动。只改间距或文案且布局、交互和状态矩阵不变，可直接开发。改变默认折叠或待办入口须核对批准范围，交互新稿重新评审。新面板或布局重构先走[同构 Story 人工签字](../.agents/skills/workloom/workloom-ui-design/SKILL.md)，再接真实路由和 Host。

产品负责人确认行为，UI 作者同步受影响的文案、设计条款、索引和场景。交付者在工作项分别记录[批准版本与范围示例](../docs/work/m1.7-f4a-delegation-ui-story-and-signoff.md)和[真实接线证据示例](../docs/work/m1.7-f4b-delegation-ui-wiring-and-4a-verify.md)。旧签字不覆盖新稿。

## 离屏取证与签字检查要点

为单个场景留存离线截图与可访问性树（推荐覆盖宽屏 `1440x900` 与窄屏 `400x900`）：

```sh
pnpm ui:inspect --story features-conversation--streaming-timeline --snap --tree --viewport 1440x900,400x900
```

运行 `pnpm ui:verify` 可复用同一个静态服务和浏览器，观测代表性工作台在 **Loom Obsidian / Loom Vellum** 双主题、双语及 `1440x900` / `400x900` 宽窄屏下的表现。打开终端打印的本轮取证目录中的 `summary.json` 核对每项截图、英文界面的 CJK 文本以及元素截断与折行尺寸。命中项供人工判读，不决定测试结果。

人工签字前重点核对（完整判据见 [DESIGN.md §6.4](DESIGN.md#64-7-处实拍硬伤重构契约d1d7-清零基线)）：

- **双主题光学层次**：Loom Obsidian 与 Loom Vellum 下均通过 `pnpm tokens:check` 与 C14 对比度门禁，浅色侧栏无发虚投影，L2/L3 镜面边与边框层次清晰；
- **窄屏零穿帮（`400x900`）**：侧栏抽屉全高 `inset-y-0` 配遮罩与 `inert`，首焦不误弹 Tooltip；设置页顶部 Tab 栏平滑横向滚动且末项不被硬裁切；右侧 Diff 面板窄宽不挤压截断；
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
