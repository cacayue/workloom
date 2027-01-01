---
milestone: M1.11
feature: bugfix
status: verifying
ref: https://github.com/cacayue/workloom/issues/890
---

# 移除对话空历史误报

## 验收标准

- [ ] 普通和分支对话在首发前后均不显示 Local history unavailable；其他读取失败和消息冲突仍提示。

## 执行步骤（Tasks）

- [x] 在桌面对话流过滤空历史提示并删除中英文文案，不改存储或分支行为。

## 验收证据
对话流只过滤本地空记录标记，保留其他错误和冲突分支。待真实桌面复验。
