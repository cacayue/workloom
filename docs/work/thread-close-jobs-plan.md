---
milestone: M1.11
feature: foundation
status: open
ref: https://github.com/cacayue/workloom/issues/914
---

# [Docs] 收尾与归档时确认关闭后台服务

## 验收标准

- [x] [方案](../plans/2027-01-02-thread-close-jobs/PLAN.md)明确无服务直通、有服务等待、取消无副作用、关闭才停止及失败恢复。
- [x] 写明真实反例：阅读 A 时从侧栏归档 B，同名服务取消后均存活，确认后只停 B，仍在 A；重开核对 B 已归档且可撤回。

## 执行步骤（Tasks）

- [x] 对照 #754、#842 和 M1.4，登记[计划索引](../plans/README.md)。

## 验收证据

2027-01-02 用户通过交互方案。M1.11 foundation 仅承载规划；[独立验收](../plans/2027-01-02-thread-close-jobs/PLAN.md#独立验收)由后续实施单执行。已授权[实施](thread-close-jobs.md)，先清理再开发。
