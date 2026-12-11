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
