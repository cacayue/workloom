---
name: modern-web-guidance
description: 遇到 Web 平台新 API 或目标浏览器兼容性不明时，按需查阅本地 HTML、CSS、JavaScript 专题。
---

# 查阅 Web 平台离线指南

先在 [guides/](../../../references/modern-web-guidance/guides/) 的 209 篇专题里按 API 名或用户动作找资料。例如，要确认原生弹窗的焦点行为，读[对话框](../../../references/modern-web-guidance/guides/ui-components/dialog.md)；要处理减少动态效果偏好，读[动效](../../../references/modern-web-guidance/guides/ui-behaviors/motion.md)。

从仓库根目录运行 `rg -il 'showModal' .agents/references/modern-web-guidance/guides` 可定位相关正文。专题中提到的其他指南按名称在同一目录查找，无需联网或运行安装器。涉及兼容性时，核对目标浏览器版本；快照不能确认的支持范围标为待验证。快照版本见 [SOURCE.json](../../../references/modern-web-guidance/SOURCE.json)，许可见[来源清单](../../sources.json)。
