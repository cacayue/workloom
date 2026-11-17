---
name: vben-project-context
description: '项目事实：Vben Admin monorepo 结构、全局样式入口、tokens 来源、Tailwind/AntDV 映射边界'
---

# 项目事实（System Mental Model）

## 技术栈

- Vue 3 + TypeScript
- Vite
- Tailwind CSS（共享：@vben/tailwind-config）
- Ant Design Vue
- pnpm workspace + turbo

## 仓库结构（workspace_root = src/web）

- apps/
  - apps/backoffice-admin
  - apps/hq-governance
  - apps/ops-console
  - apps/touch-console
- packages/
  - packages/styles # @vben/styles（全局样式入口）
  - packages/@core/base/design # @vben-core/design（CSS variables tokens）
- internal/
  - internal/tailwind-config # @vben/tailwind-config（共享 tailwind+postcss）

## 全局样式挂载链路

- apps/\*/src/bootstrap.ts 顶部：`import '@vben/styles'` + `import '@vben/styles/antd'`
- packages/styles/src/index.ts：`import '@vben-core/design'`

## SCSS 注入

- internal/vite-config/... 对 apps/\*_ SCSS 注入：`@use "@vben/styles/global" as _;`

## AntDV 覆盖（仅 fix 边界）

- packages/styles/src/antd/index.css：`.ant-app` + spacing fixes + form error styles

## 主题运行事实

- dark mode：通过给 html（document.documentElement）toggle `.dark`
- theme preset：通过 html 的 `data-theme="..."`（builtinType 写入）
- tokens 源：CSS Variables（不是 JS 导出）
  - @vben-core/design：src/index.ts -> import './design-tokens'
  - design-tokens/index.ts -> import './default.css' + './dark.css'
  - exports：dist/design.css（prod），src/index.ts（dev）

## AntDV token 映射边界（useAntdDesignTokens）

从 `getComputedStyle(html).getPropertyValue('--xxx')` 读取：

- colorPrimary/colorInfo <- --primary
- colorError <- --destructive
- colorWarning <- --warning
- colorSuccess <- --success
- colorTextBase <- --foreground
- colorBorder/colorBorderSecondary <- --border
- colorBgElevated <- --popover
- colorBgContainer <- --card
- colorBgBase <- --background
- colorBgLayout <- --background-deep
- colorBgMask <- --overlay
- borderRadius <- --radius（rem -> px）
- zIndexPopupBase 固定 2000
  其余走 AntDV 默认体系（非全覆盖）。

## Tailwind 复用事实

- apps/\*/tailwind.config.mjs：转发到共享配置
- ui-kit/\*/tailwind.config.mjs：已 re-export @vben/tailwind-config
- internal/tailwind-config/src/index.ts：darkMode = 'selector'（selector 为 '.dark'）
- postcss：internal/tailwind-config/src/postcss.config.ts（含 postcss-antd-fixes）
