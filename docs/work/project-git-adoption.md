---
milestone: M1.11
feature: bugfix
status: open
ref: https://github.com/cacayue/workloom/issues/867
---

# 原目录启用 Git 后继续原对话与项目设置恢复

## 验收标准

- [ ] 普通目录启用 Git，确认目录连续才自动识别；历史项目证据不足时同一目标确认一次，无提交可续聊。重开原对话核对历史、草稿、发送次数与实际执行目录。
- [ ] 运行中不改绑，等待空闲可撤销，目标变化作废；队列不误发，不迁移其他工作树。刷新失败只重读。
- [ ] 项目设置、对话恢复和分支入口共用状态，路径不重复；明暗、窄屏同构 Story 人工签字后接线。

## 执行步骤（Tasks）

- [ ] Host 识别与恢复、同构 Story、接线、真实隔离验收。保留原目录迁移保护，不创建 Git 仓库。

## 验收证据

待同构 Story 审查与隔离 Host 实测。

首版 Features/Project Git Adoption：Settings 深色 400、Conversation 浅色 1440、Saved 浅色 400。模拟确认、撤销、等待中换目录、任务结束、刷新重试；读回输入框保留草稿。首次 lint 与类型检查失败，修正实时提示语义、可选属性和翻译命名空间后 check:fast、tokens:check、Storybook 构建通过。待人工签字；未接正式入口，未验 Host。
