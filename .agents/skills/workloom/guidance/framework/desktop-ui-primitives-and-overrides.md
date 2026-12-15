---
id: desktop-ui-primitives-and-overrides
domain: framework
baseline: Workloom / React 19 / Tailwind CSS v4
triggers: desktop 组件 button svg size-auto 样式覆盖 卡片 侧边栏
enforced_by: check-repo-conventions/C13
---

# 桌面端原语选用与样式覆盖边界

Button 仅单行，多行用原生 button 或独立卡。父级 [&_svg]:size-auto 会压过子尺寸，直接给 SVG size-*，默认只选无尺寸者。同类线框图标不并排，卡片靠底色，激活轻描边。复合组件约 250–300 行按责拆。实看双主题尺寸、默认/悬停/激活与堆叠，否则标未做视觉核对。
