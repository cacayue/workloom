---
name: vben-verification-checklist
description: '验证清单：视觉一致性 / a11y / 响应式 / AntDV 回归 / 性能 + 回滚验证'
---

# Verification Checklist（可复制给 QA）

## 视觉一致性

- 同一主题（data-theme=66cafe）下：4 个 apps 外观一致（背景/文本/边框/卡片）
- 切换 `html.dark` 后：对比度足够、边框可见、overlay 合理

## a11y

- focus-visible 可见且不被覆盖
- 键盘 Tab 顺序正确
- 触控目标 >=44px（按钮/输入/可点击卡片）

## 响应式

- 320px~1440px 布局稳定，无明显 CLS
- 小屏可用：按钮不溢出、输入不被遮挡

## AntDV 回归

- ConfigProvider tokenTheme 生效
- Modal/Dropdown/Popover zIndex 正常（不低于现有体系，且不破坏 2000 约束）
- 表单错误态样式不被破坏

## 性能

- 避免大面积强阴影/滤镜/高频动画
- respects prefers-reduced-motion

## 回滚验证

- 切回默认 data-theme：样式可恢复
- 关闭 dark：恢复到对应主题的默认状态
