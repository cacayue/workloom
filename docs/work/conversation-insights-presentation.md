---
milestone: M1.10
feature: run-details
status: verifying
---

# 修复对话洞察展示偏差 · 本地编号 2026122501

沿用 [D1](run-details-tab.md) 与 [D-history-2](conversation-insights-d.md)，仅重构展示，不扩展采集。

## 验收标准

- [x] 通知不冒充提问，重复调用可逐条追溯，本轮结束与成员仍运行同时可见。
- [x] 切换历史、重试与原成员任务后可返回原消息，审批只定位，文件差异独立。
- [ ] 安装版人工验收。

## 执行步骤（Tasks）

- [x] 以正式快照投影复现复杂输入，实操双主题宽窄屏，独立核对真实 Host。
- [ ] 获授权后交付安装版。

## 验收证据

基线 52e451ef。design-only-runreviewdegraded--complex 六次调用显示五组，两条读取各自可展开核实。首次快照含显式 undefined，改为省略可选字段。check:fast、tokens:check、Storybook 构建通过。

隔离 Host 和受控 Provider 复现 H4 通知完成、T6 仍在执行。首验发现模型名缺失、成员标题退化为序号；修复后同实例读回模型、任务名和各自状态。复查草稿、审批定位、差异标签、同名成员、历史用量与重试原失败。证据：本机 ~/.local/share/agent/artifacts/Workloom/run-details/presentation-t3/answer.html 与 host/。

pm:status 扫描另一工作树的同名草稿时拒绝 in_progress，待该树负责人处理。
