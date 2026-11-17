---
name: vben-migration-playbook
description: 'Phase A~E 迁移顺序：tokens -> tailwind -> antd -> 组件 -> 页面；含回滚点'
---

# Migration Playbook（Phase A~E）

## Phase A：tokens（@vben-core/design）

- 新增或对齐：default/dark + data-theme 组合选择器
- 目标：CSS vars 同源，dark 与 preset 可组合
- 回滚：移除 data-theme=66cafe 的 vars 块或切回默认 data-theme

## Phase B：Tailwind 暴露（internal/tailwind-config）

- 仅当需要在 Tailwind 层面使用更多语义色/圆角/阴影才扩展 theme.extend
- 回滚：撤销 theme.extend 的新增映射（不影响 CSS vars 本身）

## Phase C：AntDV token 对齐

- 仅补齐必要映射，保持 useAntdDesignTokens 边界
- 回滚：移除新增映射（AntDV 回到默认 token）

## Phase D：基础组件封装

- MVS 组件优先：Button/Card/Input/布局原语
- wrapper 优先，不改 AntDV 内部
- 回滚：组件切回直接使用 AntDV 原组件

## Phase E：选定页面迁移 + 回归验证

- 先选 1~2 页做示范迁移
- 回归：视觉/a11y/响应式/AntDV/性能
- 回滚：页面切回旧组件/旧布局
