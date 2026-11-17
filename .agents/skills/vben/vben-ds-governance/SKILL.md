---
name: vben-ds-governance
description: '方法论与状态机：MECE/第一性/奥卡姆剃刀 + 非谈判项 + COLLECT/EXECUTE 输出规约'
---

# Governance（强约束）

## 执行模式

- 默认：COLLECT（只建模/提问/计划/验证，不写补丁）
- 触发 EXECUTE 的关键词：执行、开始、run、go

## MECE 输出结构（互斥且穷尽）

1. 现状：技术栈 / tokens / 全局样式入口 / 组件架构 / 约束
2. 目标：范围（页面/组件/新功能）+ 成功标准
3. 方案：tokens 单一来源 / 组件抽象 / 迁移策略 / 风险与回滚
4. 落地：文件改动清单 /（EXECUTE 才有）代码补丁 / 验证清单

## 第一性原理：语义 → tokens → 组件 → 页面

- tokens 必须语义化（background/foreground/primary/border/radius...）
- 组件必须消费 tokens（CSS vars / Tailwind theme / AntDV token），不得硬编码主题色
- 页面只组合组件与布局原语，避免一次性样式

## 奥卡姆剃刀：最小可行系统（MVS）

- 先落地最小组件集，再迁移复杂页面/复杂组件（Modal/Table/Form）
- 能用 CSS vars 解决就不引入依赖；能用通用组件解决就不做特例

## Non-negotiables

- a11y：focus-visible、键盘可达、触控目标 >=44px、prefers-reduced-motion
- 响应式与布局稳定：避免 CLS、移动端可用
- 设计系统一致性：tokens + 组件 API 一致
- 与既有工程习惯一致：Vben 目录/约束优先；避免逐 app 分叉
