---
id: desktop-ui-primitives-and-overrides
domain: framework
baseline: Workloom / React 19 / Tailwind CSS v4
triggers: desktop 组件 button svg size-auto 样式覆盖 卡片 侧边栏
enforced_by: check-repo-conventions/C13
---

# 桌面端原语选用与样式覆盖边界

## ❌ 禁止

- 不要把单行工具按钮 `Button` 硬套在多行卡片或双行列表项上，再写一堆覆盖类对抗默认样式。
- 禁止在父元素写 `[&_svg]:size-auto` 试图抵消默认图标尺寸：其 CSS 选择器优先级 `(0,1,1)` 高于子元素 `size-*` `(0,1,0)`，会把 Lucide SVG 打回默认 `24px × 24px`。
- 不要在同一条元数据行里并排两个同类线框图标（如 `SquarePen` + `SquareDashed`），也不要给轻量内联卡片叠加重描边和多层内阴影。

## ✅ 现代做法

- 覆盖 `Button` 需要同时改写布局、高度、字重与图标尺寸时，直接用原生 `<button type="button">` 或抽独立卡片/列表项子组件；`Button` 仅用于单行操作按钮，且默认图标规则用 `[&_svg:not([class*='size-'])]:size-4` 避免误杀子级 `size-*`。
- 同行元数据优先“线框功能图标 + 实心小徽章”或纯文字；轻量卡片（如草稿卡）默认态以低饱和底色差区分层级，仅在激活态用极淡描边或加深底色。
- `components/workbench/` 下复合组件超过约 250–300 行时，按职责拆出同目录子组件（如徽章、列表项、卡片），避免单文件巨石化。

## 例外边界

确需在局部工具按钮内微调图标尺寸时，直接在子 `<svg>` 上写 `size-3` / `size-3.5`，不要在父容器写 `[&_svg]:size-auto`。

## A→B→C 验证与字典指针

A. 运行 `pnpm run check:fast`，确认 C11/C13、Lint、类型检查与已有单测通过。

B. 在真实页面核对图标实际像素尺寸、默认/hover/active 三态、深浅双主题与多条数据堆叠态。

C. 若本轮未实际查看画面，在交付说明中显式标注「未做视觉核对」，不以编译通过替代画面验收。

涉及样式归属与视觉禁区时，查[桌面端组件开发与样式归属](../../../../../ui-design/DESIGN.md)（§6.5）。
