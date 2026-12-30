---
milestone: M1.11
feature: bugfix
status: verifying
ref: https://github.com/cacayue/workloom/issues/828
---

# 精简输入框内粘贴的线程引用与来源提示

## 验收标准

- [ ] 行内短标题，同项目隐藏项目名，跨项目显示来源；草稿提示独立，聚焦可读来源，键盘可移除。

## 执行步骤（Tasks）

- [x] 调整 Composer 展示并检查粘贴、继续输入与移除，不改变发送授权。

## 验收证据

2026-12-30：pnpm run verify 六项检查、43 个文件 434 项测试均通过。隔离 Host 草稿粘贴长标题，续写后来源收起，聚焦 Delete 后保留“请参考这个线程”。基础编辑器 Story 仅回填纯文本，不能验证节点保留；使用工作台和真实 Host 验证。待独立复验同项目与跨项目。
