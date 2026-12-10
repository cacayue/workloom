---
name: unslop
description: Turns vibecoded, AI-looking UI into a designed interface with its own character. Finds a direction from the product itself, then fixes spacing, color, icons, copy, type, layout, details, visuals and motion in that order, and can generate a real hero visual with an image tool when one is available. Use when the user asks to unslop, polish, clean up or redesign a screen so it stops looking AI-generated, or when a UI shows the usual tells like purple gradients, glows, gradient text, emoji labels, "New ✨" badges, glossy blobs, uppercase tracked labels, pulsing elements or uneven spacing. Works on React, Tailwind, HTML and CSS, for dashboards, apps and landing pages.
license: CC-BY-4.0
metadata:
  author: Damir Sokolovsky
  x: https://x.com/heydamir
  site: https://heydamir.design/unslop
---

# Unslop

Credit: Damir Sokolovsky ([@heydamir](https://x.com/heydamir)), licensed under CC BY 4.0.

修复 AI 味 UI 的工艺缺陷并保留产品原功能与区块顺序：**把视觉丰富度收敛到 1–2 个属于该产品的核心内容亮点，让周围 chrome 保持克制。**

## 执行流程

1. **先看画面与审计**：优先看真实渲染结果，列出全部 slop 信号（紫渐变、发光阴影、渐变字、emoji 图标、感叹号与夸大文案、杂散间距、无意义 `animate-pulse`）。重度改造时按需查阅 [references/signs.md](references/signs.md)。
2. **先判改造幅度**：
   - **重度 slop**：走完整 9 层顺序改造；
   - **轻度 slop**：仅修审计发现项，保留原有品牌色、字族与布局，大改动仅作建议；
   - **无 slop**：明说并最多提 2–3 条精确微调，绝不为改而改。
3. **定 5 行方向（未获“直接改”指令前先停下确认）**：`Product` / `Character`（禁用 clean、modern、sleek、minimal、premium）/ `World` / `Moments`（1–2 处核心亮点）/ `Signature`（唯一标志细节）。
4. **按 9 层顺序推进**（具体 token 查 [references/tokens.md](references/tokens.md)，视觉参考查 [references/visuals.md](references/visuals.md) 与 [references/refs.md](references/refs.md)）：
   1. **Spacing**：统一 4px 栅格、同类等尺寸、组内紧组间松、清除 `mt-[13px]` 类杂散值。
   2. **Color**：单一中性灰阶 + 3 级文字层级 + 1 个克制强调色（对比度 ≥ 4.5:1）；清零色相渐变、发光阴影与色块雾斑。
   3. **Icons**：emoji 换单一线性图标库（16–18px、统一线宽、随文字色、等宽对齐），删除无信息装饰图标。
   4. **Copy**：句首大写、无感叹号、无 `Welcome back!` 寒暄、无 `AI-powered`/`supercharge` 吹嘘与未核实背书（如 `10,000+`），数字变化写清对比基线，短文案不加句号。
   5. **Type**：最多 1 主字体 + 1 辅字体（mono/display），字重 400–600，禁用全大写宽字距标签与斜体强调，数字用 `tabular-nums`。
   6. **Layout**：保留原有区块顺序与真实桌面/应用比例，主操作最多 1 主 1 次，首屏无死空白带。
   7. **Details**：嵌套圆角匹配（内 = 外 - 内边距）、静默细线边框、去装饰性迷你图与彩虹柱状图。
   8. **Visuals**：清除 3D 球/光栅等装饰填充；应用页优先用真实产品内容与图表而非生图。
   9. **Motion**：移除无意义循环动画、`transition-all` 与 `hover:scale`，只过渡 `color/background/border/opacity/transform`。

## 禁令与 Workloom 覆盖红线

- 不改产品名与真实 Logo、不编造功能或数据、不把一种 AI 模板换成另一种潮流模板（玻璃拟态/霓虹/盲目 bento）。
- **Workloom 覆盖红线**：生产组件与诊断/监控视图不得硬编码虚假遥测读数或虚构对比基线；真实数据须经 props 或显式契约 fixture 注入，无数据时展示空态或占位符，不沿用上游“填充看似真实的假数字”做法。
