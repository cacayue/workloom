---
id: desktop-design-tokens-and-stories
domain: framework
baseline: Workloom Desktop / Tailwind CSS v4 / Storybook
triggers: desktop tokens.css design-tokens C15 C16 C17 C18 Dialog ui:inspect 色板 渐变 重阴影 Storybook MCP Story 页面场景 双主题
enforced_by: tokens:check / check-repo-conventions/C15/C16/C17/C18
---

# 修复 Token 漂移，用同一页面评审双主题

只改 [DESIGN](../../../../../ui-design/DESIGN.md) 的 yaml design-tokens，pnpm tokens:sync 后 tokens:check。C15–18 用语义类代字面色、渐变和重阴影，浮层用语义阴影；Dialog 走原语 size，禁调用处覆盖；长页面拆容器。
在查询边界用 procedure.outputSchema.parse 和错误信封校验，实际组件走有数据→检测失败保留旧值并播报→重试清错。按[签字流程](../../workloom-ui-design/SKILL.md)取证，例如 pnpm ui:inspect --story workbench-settings-page--providers-failed --viewport 1440x900,400x900 --snap --tree。
