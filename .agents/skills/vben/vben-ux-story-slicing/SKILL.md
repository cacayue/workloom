---
name: vben-ux-story-slicing
description: 'Story → UX 拆解模板：旅程/IA/状态/a11y/AC/组件映射（可复制产物）'
---

# Story → UX 拆解模板（MECE）

## 1) Story 正规化

- As a / I want / so that
- 约束：平台、角色权限、数据来源、成功/失败定义

## 2) 用户旅程（Journey）

- 主路径（Happy path）步骤 1..N
- 备选路径：搜索/筛选/跳转/撤销/重试
- 异常路径：无权限/服务错误/网络断开

## 3) 信息架构（IA）

- 入口：从哪里进入（菜单/按钮/路由）
- 页面边界：Page vs Modal vs Drawer
- 导航：返回/面包屑/Tab

## 4) 交互状态（States）

- loading / empty / error
- 表单：校验、禁用态、提交中、防重复提交
- 列表：分页、排序、筛选、无结果

## 5) a11y/可用性

- focus-visible、键盘可达、ARIA（必要处）
- 触控目标 >=44px
- prefers-reduced-motion

## 6) 组件映射

- MVS：Button/Card/Input/Badge/Divider/Container/Stack/Grid…
- AntDV：Form/Table/Modal/Dropdown…（是否 wrapper）
- tokens：涉及哪些语义色/圆角/层级

## 7) 验收标准（AC）

- Given/When/Then 或 checklist（可直接给 QA）
