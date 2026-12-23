---
code: Workbench
title: 可选研发工作台、项目管理与插件装配
status: draft
order: 30
---

## 价值闭环

保持普通对话核心始终可用，按需装配项目管理、研发流程与项目 Bootstrap 工作台，在工作台内衔接目标清单、阶段动作与项目配置；项目管理与待我处理界面遵循 Loom Atelier 左右 Master-Action 分栏及阻塞级审批卡、双列决策卡与验收证据卡的 30 秒拍板 UI 验收口径。

[工作树初始化（方案 A）](../plans/2026-12-23-worktree-setup/PLAN.md)纳入项目 Bootstrap 方向。用户首发和成员委派新建隔离工作树时，配置的初始化命令成功后才启动 Agent；失败保留现场，可原地重试。首期不扩展为通用脚本管理。

[Agent 凭据请求与安全交付](../plans/2026-12-23-secret-request/PLAN.md)（设计待评审，未排期）。用户在对话卡片提交凭据，Host 仅向申请方返回私密临时文件路径，供原有 Shell 读取。撤销或执行结束时清理文件。普通对话无需启用项目管理流程。

## 本阶段不做（Non-Goals）

不强迫普通对话进入研发流程；具体插件形态与拆期待后续校准。

## 架构方向

- [目标清单与待我处理](../architecture/05-project-management.md#目标清单与待我处理)
- [核心始终可用，工作台按需装配](../architecture/03-workbench-and-tools.md#核心始终可用工作台按需装配)
- [项目分析与一键启动（Bootstrap）](../architecture/03-workbench-and-tools.md#项目分析与一键启动bootstrap)
- [项目与待办：左右 Master-Action 分栏](../../ui-design/DESIGN.md#51-项目与待办agent-first--左右-master-action-分栏)
- [阻塞级审批卡、决策卡与验收证据卡（30 秒拍板协议）](../../ui-design/DESIGN.md#63-阻塞级审批卡决策卡与验收证据卡30-秒拍板协议)
