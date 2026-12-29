---
milestone: M1.10
feature: foundation
status: done
ref: https://github.com/cacayue/workloom/issues/474
---

# 设置页五区简化 Story 评审

## 验收标准

- [x] 五区可切换，默认只开 Codex，异常可恢复，双主题窄屏人工验收。

## 执行步骤（Tasks）

- [x] 仅制作独立 Story 和候选组件，不接路由、Host 或真实写入。

## 验收证据

候选 v1 · 基于 4dfeb874。组件与 Story 位于 apps/desktop/src/components/workbench/settings-focus{,.stories}.tsx。离线包 apps/desktop/storybook-static/，入口 design-only-settings-focus--providers，同组 general、workspace、shortcuts、system、recovery、empty、long-name。

双主题 1440×900 和 400×900 见 .local/ui-inspect/run-kG1qr7/，快捷键以修订后 run-seS5y7/ 为准。快检与构建通过。Pi 启用后切页返回仍选中；重新读取经加载后清除错误。快捷键滚动区修复后 axe 复查无违规。

2026-12-22 用户明确签字：“批准 v1，按该版接线”。见[实施工作项](settings-focus-build.md)。仅验收布局与交互，发现、导入、清理、偏好保存及实际系统行为不作为本次证据。
