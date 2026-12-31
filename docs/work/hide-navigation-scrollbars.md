---
milestone: M1.11
feature: bugfix
status: verifying
ref: https://github.com/cacayue/workloom/issues/852
---
# 隐藏会话导航和子代理面板滚动条
## 验收标准
- [ ] 会话列表、折叠轮次目录、成员列表、子代理对话和详情隐藏滚动条，仍可滚动。
## 执行步骤（Tasks）
- 保留滚动容器与点击行为，仅隐藏滚动条。
## 验收证据
Chrome 隔离验证中 scrollbar-width 为 none，滚轮使 scrollTop 从 0 增至 90。桌面实机待验。
