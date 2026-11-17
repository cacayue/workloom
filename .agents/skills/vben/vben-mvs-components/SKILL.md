---
name: vben-mvs-components
description: 'MVS 基础组件集：Button/Link/Card/Input/Textarea/Badge/Divider/Container/Section/Stack/Grid 的封装与约束'
---

# MVS Components（最小可行组件集）

## 范围

- Button / Link / Card / Input / Textarea / Badge / Divider
- Container / Section / Stack / Grid（布局原语）

## 总原则

- 组件必须消费 tokens（CSS vars / Tailwind theme / AntDV token）
- 页面只组合组件与布局原语，避免一次性样式
- 优先 wrapper：不改 AntDV 内部结构

## a11y 与交互

- focus-visible：清晰 ring（语义上来自 --primary）
- 键盘可达、Tab 顺序正确
- 触控目标 >= 44px
- prefers-reduced-motion：避免强动效

## Button 规则

- Primary 使用 --primary
- hover：轻微提亮；active：轻微按压（scale 0.98）
- disabled：降低 opacity 但仍可识别（不要“消失”）

## Card 规则

- 背景 --card；边框 --border
- hover：只做轻微层级变化，避免重阴影

## Input/Textarea 规则

- 背景使用 --card/--popover 语义
- focus：ring 走 --primary（由 AntDV 或 Tailwind 实现）
