# Workloom 工作台设计

在仓库根目录构建并打开离线评审包：

```sh
pnpm storybook:build && pnpm storybook:preview
```

打开 [本机 Storybook](http://127.0.0.1:6007/)，在工具栏切换 Orca Dark / T3 Light。浏览评审包不需要 Host 或外网。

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

[打开 Logic Studio](logic-studio.html) · [剧本规范](storyboards/README.md)：按步骤审阅运行状态、分支与源码依据。
