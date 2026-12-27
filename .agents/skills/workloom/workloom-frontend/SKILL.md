---
name: workloom-frontend
description: 桌面接线、微调、审查与排障。新布局先走设计。
---

# Workloom 前端开发

按[设计分流](../workloom-ui-design/SKILL.md)。需签字时缺版本、TSX 或页面 Story 先退回；直接复用获签 TSX，容器接 Query/Store 与 Host。工作台组合独立 features，原语不读业务。过载容器不加新状态，不用 UI 兜底掩盖后端缺陷。查[组件归属](references/frontend-ui.md)、术语和双语资源；状态疑点取 react-19-state-ownership，HTTP 查[接口](../../../../docs/handbook/workflows/cross-end-http-api.md)。

新增或重构通用交互先查[组件复用与技术选型](references/frontend-ui.md#组件复用与技术选型)。新增依赖或自研复杂交互时，在原 Issue 说明取舍和关键反例。

[线程](../../../../apps/desktop/src/features/thread/DOCUMENTATION.md)草稿本地，回执及终态查 Host。刷新重复先查客户端实发，再查受理与派发次数。

异步操作按对象和本次请求归属回执，分开处理写入结果与后续读取。对照[状态诚实](../../../../ui-design/DESIGN.md#1-设计原则)，检查迟到响应不覆盖新选择、刷新失败不触发重写。仍有权限时，局部重试保留草稿与焦点；撤权后不再展示受限内容。

## 接线后的三段验证

tokens:check 与根门禁 → Story 双主题、a11y、ui:inspect 截图与键盘 → 真实路由连 Host 双主题核对窄屏、键盘往返、操作与恢复。写[UI 偏离声明](references/frontend-ui.md#接线后的验证与偏离声明)，无则写无。
