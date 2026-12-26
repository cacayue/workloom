---
milestone: M1.10
feature: run-details
status: verifying
ref: https://github.com/cacayue/workloom/issues/581
---

# 修复对话洞察展示偏差

沿用 [D1](run-details-tab.md) 与 [D-history-2](conversation-insights-d.md)，仅重构展示，不扩展采集。

## 验收标准

- [x] 通知不冒充提问，重复调用可逐条追溯，本轮结束与成员仍运行同时可见。
- [x] 切换历史、重试与原成员任务后可返回原消息，审批只定位，文件差异独立。
- [x] 排队、运行和等待审批时隐藏本轮摘要；已结束的上一轮仍可打开。
- [ ] 安装版人工验收。

## 执行步骤（Tasks）

- [x] 以正式快照投影复现复杂输入，实操双主题宽窄屏，独立核对真实 Host。
- [ ] 获授权后交付安装版。

## 验收证据

基线 52e451ef。design-only-runreviewdegraded--complex 六次调用显示五组，两条读取各自可展开核实。首次快照含显式 undefined，改为省略可选字段。check:fast、tokens:check、Storybook 构建通过。

隔离 Host 和受控 Provider 复现 H4 通知完成、T6 仍在执行。首验发现模型名缺失、成员标题退化为序号；修复后同实例读回模型、任务名和各自状态。复查草稿、审批定位、差异标签、同名成员、历史用量与重试原失败。证据：本机 ~/.local/share/agent/artifacts/Workloom/run-details/presentation-t3/answer.html 与 host/。

6b62305 增量独立验收：隔离 Host 同线程第二轮排队、运行、等待审批期间只保留首轮卡；从顶部洞察定位审批。成功、失败、取消后均能打开并返回原消息。首次失败夹具漏传 error，修正受控 Provider 输入后同候选通过。正式截图与状态在上述目录 host/6b62305/formal/。pnpm run check 六项通过，pnpm test 436 项通过。

## 2026-12-26 独立复核（[归档与候选](m1.10-track-b-final.md)）

原独验区分通知、提问与同名调用，父轮可先于成员结束；本次原轮返回正常。冻结库不能重演在途变化，待人工在安装版确认审批、队列、成员和原消息返回。

## 2026-12-26 RC.9 独立验收（安装版 b4c3b819，Host 4a109244）

真实 Codex 运行、待批及后续输入排队时仅显示已结束的上一轮卡片。返回原审批只还焦，未提交；主动允许后该请求仅一次成功。父轮结束时两位同名成员仍运行，先完成者的通知不作提问，分别回看原任务后仍未读。冻结历史对照中同一请求两次运行，重试成功未覆盖首次断连及用量缺失。安装版待人工验收。
