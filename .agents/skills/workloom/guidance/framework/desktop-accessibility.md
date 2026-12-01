---
id: desktop-accessibility
domain: framework
baseline: Workloom Desktop / React 19 / Tailwind CSS v4
triggers: desktop a11y accessibility contrast focus keyboard heading 无障碍 对比度 焦点 标题
enforced_by: jsx-a11y / check-repo-conventions/C14
---

# 桌面无障碍：从诊断回到控件

C14 色对错误先改共享 token，再检查同色徽章；焦点错误先恢复控件自己的环。遇到 JSX 诊断优先使用有名称的原生控件。阈值与交互约定见[设计规范 §2、§7](../../../../../ui-design/DESIGN.md)。

实机切换双主题，仅用键盘从跳转链接进入输入框，再打开、关闭详情或弹窗，确认焦点有明确落点。缩至 320×640 后检查提交入口。

离线专题（项目阈值、对比度色对与标题层级以设计规范 §2、§7 为准）：
- [无障碍总览（键盘、菜单、焦点与对比度）](../../../frontend-and-design/modern-web-guidance/guides/accessibility/accessibility.md)
- [错误播报](../../../frontend-and-design/modern-web-guidance/guides/accessibility/accessible-error-announcement.md)
- [系统文字缩放](../../../frontend-and-design/modern-web-guidance/guides/accessibility/respect-os-text-scale.md)
- [对话框焦点](../../../frontend-and-design/modern-web-guidance/guides/ui-components/dialog.md)
- [减少动态效果](../../../frontend-and-design/modern-web-guidance/guides/ui-behaviors/motion.md)
