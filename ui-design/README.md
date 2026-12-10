# Workloom 工作台设计

在仓库根目录构建并打开离线评审包：

```sh
pnpm storybook:build && pnpm storybook:preview
```

打开 [本机 Storybook](http://127.0.0.1:6007/)，在工具栏切换 Orca Dark / T3 Light 和简体中文 / English。浏览评审包不需要 Host 或外网。

| 想审阅什么 | 在 Storybook 打开 |
| --- | --- |
| 工作台、侧栏、设置、404 和 Host 诊断 | `Workbench/Workspace`、`Workbench/Host Diagnostics`、`Workbench/Providers Surface` |
| 对话、模型与权限、审批、失败重试 | `Features/Conversation` |
| 尚未上线的项目、知识库、PR、画布、扩展工具和弹窗 | `Design-Only`；页面标明使用示例数据，不代表产品入口 |
| 按钮、徽章、对话框等公共控件 | `UI` |

以[可执行设计规范](DESIGN.md)维护 Token 和约束；已上线场景直接渲染生产 TSX。批准范围绑定 Issue、commit 和 Story ID。为单个场景留存离线截图与可访问性树：

```sh
pnpm ui:inspect --story features-conversation--streaming-timeline --snap --tree --viewport 1440x900,390x844
```

运行 `pnpm ui:verify` 可复用同一个静态服务和浏览器，观测代表性工作台在双主题、双语及宽窄屏下的表现。打开终端打印的本轮取证目录中的 `summary.json` 找到每项截图、英文界面的 CJK 文本和元素截断、折行尺寸。命中项供人工判读，不决定测试结果。

要观察失败后切语、刷新及重试，可用下面的轨迹。刷新会回到新输入框；从侧栏打开原草稿后再发送。逐步 JSON 中的 `requestsDelta`、`controls` 和 `localStorage` 可对照两次请求及冻结状态。

```sh
pnpm ui:inspect --story features-conversation--retry-launch --locale zh-Hans --theme dark --tree \
  --script '[{"action":"type","selector":"#message-input","text":"Receipt trace 161","clear":true},
    {"action":"click","selector":"button[type=submit]"},{"action":"setLocale","locale":"en"},{"action":"reload"},
    {"action":"click","selector":"button[title=\"Receipt trace 161\"]"},{"action":"click","selector":"button[type=submit]"}]'
```

`--stories id1,id2` 可替换单个 `--story`；`--locale both` 表示逐项采集中英文。对回环实页使用 `--url`，只用可留存的隔离数据：报告会记录同源请求载荷、非密码控件值与工作台存储键的原值。`select` 动作对原生选择框使用 `selector` 和选项的 `value`，对列表框弹出控件使用选项的可访问名称。

Logic Studio（按需运行 `pnpm storyboards:build` 生成离线页 `ui-design/logic-studio.html`） · [剧本规范](storyboards/README.md)：按步骤审阅运行状态、分支与源码依据。
