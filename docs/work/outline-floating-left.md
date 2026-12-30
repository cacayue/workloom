---
milestone: M1.11
feature: bugfix
status: done
ref: https://github.com/cacayue/workloom/issues/823
---

# 对话目录始终在会话左侧悬浮

## 验收标准

- [x] 400、1100、1440 px 下入口与多轮刻度均在会话左侧，不占正文宽度；窄屏选择或 Esc 收起。

## 执行步骤（Tasks）

- [x] 复用 #755 目录与预览，移除顶栏挂载，保留宽屏展开阅读。
- [x] 在实际工作台复核跳转和正文操作。

## 验收证据

Reading Outline Closed 离屏 Chrome：400、1100、1440 px 均有开关和十个刻度，展开后 Esc 收起；400、1100 px 选择第 3 轮后浮层关闭。首次 400 px 刻度与正文重叠，已将刻度点击区缩到左边距。[独立验收](../../artifacts/issue-823/run/published/verification.md)：真实 Host 三档宽度的跳转、收展及窄屏正文操作通过，L2 通过。
