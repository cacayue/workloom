---
milestone: M1.10
feature: bugfix
status: done
ref: https://github.com/cacayue/workloom/issues/603
---

# 统一正文快捷触发与文首命令边界

## 验收标准

- [x] 正文空白、中文及换行后可用 `/`、`$` 选技能和 `@` 引用；仅文首显示命令，路径和金额不误触。

## 执行步骤（Tasks）

- [x] 统一触发识别，核对替换范围和菜单分流。

## 验收证据

- pnpm run check:fast 通过。直接调用 detectComposerTrigger 核对正文、第二段、路径、金额和替换起点；待真实 Host 验证选中技能后保留前文与软换行触发。
- 首次实机验真 0ce16af：空白首行 Shift+Enter 后仍能触发 /model。修正为只允许文首空格或制表符，待原场景复验。

## 2026-12-26 独立复核（[归档与候选](m1.10-track-b-final.md)）

空白、中文紧邻、软换行后分别以 /、$、@ 插入，九组均保留正文。文首 /model 显示命令；原两空格换行及前文紧邻反例只匹配技能，路径和金额不误弹。
