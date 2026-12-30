---
milestone: M1.11
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/805
---

# 对话正文阅读版 v1

## 验收标准

- [x] Design-Only/Reply Typography → 对话正文阅读版 v1：同文比较 15px 与 16/28，保留 46ic，检查短答、长文、表格、纯文本和文件引用。
- [ ] 同构 Story 人工签字后接正式入口，复核生成、完成和重开历史的选区、末行位置及复制。

## 执行步骤（Tasks）

- [x] 复用 MessageMarkdown 比较两版；初版在 Story 评审。
- [x] 2026-12-30 用户确认 v1，接入实时与历史助手正文，保留原用户消息样式。

## 验收证据

Chrome Storybook：390px 与 1440px 页面宽度均与视口一致；切换生成态再返回可见表格，复制纯文本得到完整基线顺序。真实历史重开与输入框滚动需正式接入后验证。

正式 renderMessage 在 Storybook 中使用同一份样例，390px 下首次显示、生成态、完成态和重载高度均为 1393px，标题选区在完成时保留，纯文本复制一致。真实 Host 历史重开及输入框遮挡待指定测试会话或授权真实模型调用。
