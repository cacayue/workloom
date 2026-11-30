# 把页面状态交给评审人

例如，Plan 约定「刷新失败保留旧列表，重试成功后清除错误」。把这条约定做成可以点的页面级 Story：

- 让 Story 导入候选页面 TSX，不在 Story 的 `render` 中另画列表、错误提示或重试按钮。原语写法可参照 [Button Story](../../../../../apps/desktop/src/components/ui/button.stories.tsx)。
- 在传输边界安排依次成功、失败、重试成功的响应。用 [共享契约](../../../../../packages/contracts/src/index.ts) 中该操作的响应 schema 校验 fixture，再交给页面使用；类型断言不算校验。加载由待完成的请求呈现，空态来自合法的空响应，不用错误响应冒充空态。
- 让评审人看到旧列表仍在，并用键盘触发同一个重试按钮，读回恢复状态。再用长名称和窄视口检查操作是否被挤出屏幕。主题和视口使用 Storybook 工具栏，不复制页面。

按[离线评审说明](../../../../../apps/desktop/.storybook/README.md)交付候选版本、离线包位置与 Story ID。说明要点哪一个操作、预期看到哪个变化，以及 addon-a11y 的未解决项。请评审人在任务记录中针对该版本和 Story 明确批准或退回。退回则修订候选并重新送审；获批则将同一 TSX 路径、Story ID 和签字记录交给 Dev。
