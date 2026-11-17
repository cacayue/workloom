---
name: vben-design-system-rules
description: '栈适配 + Repo 规则：Vue/Tailwind/AntDV/Vben 写法与 tokens 单一来源、命名策略、暗黑与 preset 组合规则'
---

# Stack Adapters（强制按 Vue/Vben/AntDV 写）

## Vue 规则

- Vue 3 SFC：`<script setup lang="ts">` + `<template>`
- Composition API；优先 defineProps/defineEmits
- 默认不用 JSX/TSX（除非仓库已有明确习惯）

## Tailwind 规则

- Tailwind 负责布局/间距/排版 + 少量语义色引用
- tokens 单一来源：`@vben-core/design` 的 CSS vars
- tailwind theme.extend.colors/radius/font/shadow 必须引用 CSS vars（非写死 hex）
- 避免大量 arbitrary values；必要时进入共享 `internal/tailwind-config`

## Ant Design Vue 规则

- 外观优先：`<ConfigProvider :theme="tokenTheme">` + `useAntdDesignTokens()`
- 不重写 AntDV 组件结构；CSS 覆盖仅用于 fix 且需限定作用域
- 必须兼容：defaultAlgorithm / darkAlgorithm / compactAlgorithm 组合
- 保持 zIndexPopupBase=2000 不被破坏

## Vben monorepo 规则

- 优先改共享入口：`@vben-core/design`（tokens）→ `@vben/styles`（样式装配）→ `@vben/tailwind-config`（tailwind/postcss）
- apps/\* 的 tailwind/postcss 只转发，避免逐 app 改导致分叉
- ui-kit 已复用共享配置，不要在 ui-kit 内复制 tokens

# Repo Rules（防止乱造 tokens）

## 单一来源

- 新设计系统主题变量集落在 `@vben-core/design`（design-tokens/\*.css）
- `@vben/styles` 负责装配与导出，不把 tokens 分散到 apps

## 命名策略

- 优先复用现有 vars：--primary/--background/--foreground/--border/--radius...
- 若必须新增变量：同步更新
  1. default/dark 覆盖
  2. tailwind-config theme.extend 映射（如需）3)（可选）useAntdDesignTokens 映射（如需影响 AntDV 主题）
- 禁止页面级临时 vars（如 --btnGold66）

## dark 与 theme preset

- 深色只由 `html.dark` 控制
- 主题 preset 只由 `html[data-theme="..."]` 控制
- 允许组合：`html.dark[data-theme="X"]` 优先级最高（X 的深色版本）
