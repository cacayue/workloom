---
milestone: M1.11
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/879
---

# [Docs] 父子代理运行权限与统一菜单重构规划

[统一权限方案](../plans/2027-01-01-permissions/PLAN.md) · Track B，仅规划。关联[普通评审策略](delegation-review-mode.md)、[预设授权继承](provider-full-access.md)及[成员追问](member-mode.md)，不改变原工作项验收状态。

## 验收标准

- [x] 明确先删、独立查漏、再补齐的顺序，以及旧部分审批全部转逐次审批的条件。
- [x] 定义预设跟随父级、统一菜单、任务收窄与恢复规则，区分界面显示和实际执行。
- [ ] 由项目负责人复核方案与验收边界，实施另行授权。

## 执行步骤（Tasks）

- [x] 记录设计取舍与删除清单，更新[计划索引](../plans/README.md#当前计划)及关联单。
- [x] 定义独立验收路径：升级旧 Antigravity 数据，从成员面板拒绝写入，重启追问仍为逐次审批，文件内容和修改时间不变。

## 验收证据

2027-01-01 · [独立验收要求](../plans/2027-01-01-permissions/PLAN.md#独立验收)供 Host、桌面和独立验收负责人复核。实施证据归实施单，普通评审结果归原单。[P4 观察期](m1.10-test-system-pilot.md)已停收。
