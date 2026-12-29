---
milestone: M1.10
feature: bugfix
status: verifying
ref: https://github.com/cacayue/workloom/issues/725
---

# 自动收起失效工作树并批量移除失效记录

## 验收标准

- [ ] 新对话仅列可用工作树，设置折叠失效项，恢复后自动显示。已绑定会话保留原绑定。
- [ ] 批量操作只移除确认缺失且 Git 未登记的空闲记录，不删目录、分支、历史会话。

## 执行步骤（Tasks）

- [ ] 核对 Host 保护条件和桌面双语交互，验证后合入 M1.10。

## 验收证据

基线 7740f1c8：失效路径仍在选择器中，设置只能逐项清理。

选择器和设置按已有 usableSlot 实时分组，不增加持久化归档位；原会话仍按完整记录校验。Host 的 forgetMissingWorktrees 与单项删除分离，重新读取 Git、磁盘与占用状态，只删除符合条件的登记。

隔离 Git + SQLite、编译后的 workspace 服务：有效路径移除 0，外部移除后 git 为空，恢复后沿用同一 ID，重新移除后清理 1 条，原分支仍在。设置 Story 展开已失效并移除一项后两条有效项仍在。安装版会话恢复及执行中保护待独立验收。
