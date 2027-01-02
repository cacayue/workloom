---
milestone: M1.11
feature: bugfix
status: verifying
ref: https://github.com/cacayue/workloom/issues/915
---

# 工作区恢复：固定确认栏、搜索与路径辨识

## 验收标准

- [ ] 长列表首尾均能直接确认；搜索项目、分支或路径时不能误提交隐藏项。完整路径可核对，失败后保留草稿与选择。

## 执行步骤（Tasks）

- [ ] 在 Story 中核对双主题、窄屏和键盘操作，人工签字后接入原恢复入口并验证。保留原换绑与发送语义。

## 验收证据

设计候选 v2：`apps/desktop/src/features/thread/workspace-picker.tsx`，Story `design-only-workspace-recovery--long-list`。400×640 中文浅色、320×640 英文深色下用键盘选择首项、滚至末项，确认按钮保持可见。搜索排除已选项后清空选择，避免确认隐藏目标；同名分支用目录区分。确认左侧增加取消，沿用返回草稿的关闭行为，提交中禁用。用户已签字通过 v2（01eefba8d）。正式入口 InlineRecoveryComposer 复用同一组件，UI 偏离：无。真实换绑待独立验收。
