---
milestone: M1.10
feature: bugfix
status: verifying
ref: https://github.com/cacayue/workloom/issues/603
---

# 统一正文快捷触发与文首命令边界

## 验收标准

- [ ] 正文空白、中文及换行后可用 `/`、`$` 选技能和 `@` 引用；仅文首显示命令，路径和金额不误触。

## 执行步骤（Tasks）

- [x] 统一触发识别，核对替换范围和菜单分流。

## 验收证据

- pnpm run check:fast 通过。直接调用 detectComposerTrigger 核对正文、第二段、路径、金额和替换起点；待真实 Host 验证选中技能后保留前文与软换行触发。
- 首次实机验真 0ce16af：空白首行 Shift+Enter 后仍能触发 /model。修正为只允许文首空格或制表符，待原场景复验。
