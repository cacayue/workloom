---
milestone: M1.11
feature: bugfix
status: done
ref: https://github.com/cacayue/workloom/issues/899
---

# 对话目录刻度放大与悬停预览

## 验收标准

- [x] 移入刻度横向放大，正文仍可操作；菜单可移入、固定、退出和跳转。

## 执行步骤（Tasks）

- [x] 在 #823 的既有目录上调整交互，复核窄屏与宽屏。

## 验收证据
离屏 Chrome 的 Reading Outline Closed 在 400、787、1440 px 下验证刻度放大、移入列表、移出关闭、固定、Esc、再次悬停及选择后的收展。check:fast 通过。[独立验收](../../artifacts/issue-899/run/published/verification.md)：真实 Host 四档宽度的目录跳转、正文操作通过。P15 两次超时，限定 CPU 0–5 后按原时限复验 L2，434 项全部通过。
