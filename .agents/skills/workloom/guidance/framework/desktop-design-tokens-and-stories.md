---
id: desktop-design-tokens-and-stories
domain: framework
baseline: Workloom Desktop / Tailwind CSS v4 / Storybook
triggers: desktop tokens.css design-tokens C15 C16 C17 C18 Dialog ui:inspect 色板 渐变 重阴影 Storybook MCP Story 页面场景 双主题
enforced_by: tokens:check / check-repo-conventions/C15/C16/C17/C18
---

# 修复 Token 漂移，用同一页面评审双主题

- **Token 不同步**：禁止手改 `apps/desktop/src/styles/tokens.css`。唯一修改源是 [DESIGN.md](../../../../../ui-design/DESIGN.md) 底部的 `yaml design-tokens`。确认契约内容后运行 `pnpm tokens:sync` 生成 CSS，再运行 `pnpm tokens:check`。
- **C15 默认色板或字面色值**：把 `bg-gray-100`、`text-[#123456]` 或内联颜色换成符合角色的语义类，如表面用 `bg-surface`，次要文字用 `text-secondary`。即便当前主题颜色相同，也不可硬编码。
- **C16 渐变或重阴影**：移除渐变背景和 `shadow-lg` 等重阴影。用表面色区分层次；浮层确需投影时复用语义阴影。
- **C17 Dialog 尺寸**：使用 `components/ui/dialog` 的 `size="sm|md|lg"` 预设（默认 sm；需要新语义尺寸时在原语内扩展）。不要直接导入 Base Dialog，也不在调用处传 `className` 或 `style`。
- **C18 文件长度提示**：桌面生产 TSX 超过 400 行时提示；页面变长时按职责拆分容器与展示组件。`*.stories.tsx` 不计入。
- **C9/C10 场景边界**：desktop 不设自动化断言套件。`play` 用 `within`、`userEvent` 和就绪等待推进真实页面；不要导入 `expect`、`fn`、`spyOn`、`mocked` 或启用测试 addon。响应使用实际 procedure 的 `outputSchema.parse(response)` 校验，错误用错误信封的 schema。
- **显式状态转换**：先列出事件与前后状态。例如「有列表 → 重新检测失败：保留数据并播报错误 → 重试成功：清除错误」。在查询边界安排响应，让真实组件完成转换，不为 Story 平行维护一套展示状态。
- **组件导入**：开发态用 Storybook MCP 的 `docs-list` / `docs-show` 查组件。按 `index.json` 的 `componentPath` 或 `@/components/ui/*` 导入真实源码，不照搬 `from 'desktop'`。
- **页面级 Story 最小覆盖**：Story 导入产品要用的同一页面 TSX；用契约校验的 fixture 呈现默认、加载、空、失败及重试恢复、长文本。切换窄屏、[设计契约](../../../../../ui-design/DESIGN.md)规定的双主题，检查关键操作、可见焦点和 Accessibility 面板。按[离线评审说明](../../../../../apps/desktop/.storybook/README.md)打开候选；双主题都能渲染仍需人工签字。

用 `pnpm ui:inspect --story workbench-providers-surface--refresh-error-keeps-list --viewport 1440x900,400x900 --snap --tree` 留存双主题证据；键盘步骤与输出字段见[离线评审说明](../../../../../apps/desktop/.storybook/README.md)。

Tailwind v4 通过 CSS 主题变量暴露语义工具类；新增色值先登记到设计契约，避免在组件中维护平行色板。
