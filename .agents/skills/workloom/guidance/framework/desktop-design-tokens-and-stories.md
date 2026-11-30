---
id: desktop-design-tokens-and-stories
domain: framework
baseline: Workloom Desktop / Tailwind CSS v4 / Storybook
triggers: desktop tokens.css design-tokens C15 C16 色板 渐变 重阴影 Storybook MCP Story 页面场景 双主题
enforced_by: tokens:check / check-repo-conventions/C15/C16
---

# 修复 Token 漂移，用同一页面评审双主题

- **Token 不同步**：禁止手改 `apps/desktop/src/styles/tokens.css`。唯一修改源是 [DESIGN.md](../../../../../ui-design/DESIGN.md) 底部的 `yaml design-tokens`。确认契约内容后运行 `pnpm tokens:sync` 生成 CSS，再运行 `pnpm tokens:check`。
- **C15 默认色板或字面色值**：把 `bg-gray-100`、`text-[#123456]` 或内联颜色换成符合角色的语义类，如表面用 `bg-surface`，次要文字用 `text-secondary`。即便当前主题颜色相同，也不可硬编码。
- **C16 渐变或重阴影**：移除渐变背景和 `shadow-lg` 等重阴影。用表面色区分层次；浮层确需投影时复用语义阴影。
- **组件导入**：开发态用 Storybook MCP 的 `docs-list` / `docs-show` 查组件。按 `index.json` 的 `componentPath` 或 `@/components/ui/*` 导入真实源码，不照搬 `from 'desktop'`。
- **页面级 Story 最小覆盖**：Story 导入产品要用的同一页面 TSX；用契约校验的 fixture 呈现默认、加载、空、失败及重试恢复、长文本。切换窄屏、Orca Dark 与 T3 Light，检查关键操作、可见焦点和 Accessibility 面板。按[离线评审说明](../../../../../apps/desktop/.storybook/README.md)打开候选；双主题都能渲染仍需人工签字。
