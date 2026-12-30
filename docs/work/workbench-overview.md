---
milestone: M1.11
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/797
---

# 工作台常驻概览与独立详情

## 验收标准

对话区达到 1120px 后，任务、底稿和成员共用可折叠摘要，窄屏通过顶部入口访问。日志、停止确认和底稿独立打开。切换线程不串任务，保留原成员会话入口。

## 执行步骤（Tasks）

- [x] 常驻概览 v2 经用户签字，正式工作台复用同一组件与原线程查询、控制接口。
- [x] 用受控 Provider 与隔离 Host 验证任务重试、停止及会话切换。
- [ ] 独立验真及合并树门禁。

## 验收证据

[后台任务与历史预览](background-jobs-review.md) 保留 A2 验收归属。Story 为 design-only-backgroundjobs--floating。正式构建双主题、400px 窄屏已核查，切换到空线程日志入口从 2 变 0，返回恢复 2。
