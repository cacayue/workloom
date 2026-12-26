---
milestone: M1.10
feature: run-details
status: verifying
ref: https://github.com/cacayue/workloom/issues/594
---

# 对话洞察：优先展示进展 · 本地编号 2026122503

基于 [双视图](conversation-insights-redesign.md) 和单行回复尾部，补齐通知轮与并行成员的联合场景。

## 验收标准

- [x] 整段先看主题、回复和待处理活动；本轮可追溯六次调用，成员状态独立。
- [x] 同构 Story 人工签字后接入工作台，独立验真。

## 执行步骤（Tasks）

- [x] 复用正式投影和面板，在 Story 注入授权快照。
- [x] 双主题和宽窄屏实操后送审。

## 验收证据

基线 3432939d。首次 check:fast 发现工作项缺少执行步骤和验收证据，已补齐。

用户批准 2026122503 进展优先候选，授权正式接线和独立验收。正式入口与 Story 共用同一面板，不再分支展示。UI 偏离：无。

正式接线将当前进展与历史页分开，避免旧页末轮冒充当前进展。check:fast、tokens:check 和 Storybook 构建通过。独立 4A 使用隔离真实 Host 和受控 Provider：明暗主题 1440×900 与 400×900，通知完成与成员在执行同时显示，六次调用聚为五行，两条读取分别可查。27 轮翻至首轮后进展仍为第 27 轮；成员、草稿、审批定位、失败重试、上下文趋势、独立差异和返回焦点已核对。首个分页样本排队，另建隔离实例完成翻页验证。证据：本机 ~/.local/share/agent/artifacts/Workloom/run-details/progress-2026122503/formal.html。

- [ ] 安装版人工验收。

## 2026-12-26 独立复核（[归档与候选](m1.10-track-b-final.md)）

原四组尺寸主题及 27 轮分页未覆盖当前轮，本次工具回看与原消息返回有效。Story 已签，待人工在安装版核对六调用归组、待办与成员状态。
