---
milestone: M1.10
feature: foundation
status: done
ref: https://github.com/cacayue/workloom/issues/766
---

# 冻结 M1.10 并切换 Workloom 1.10.0 正式版本

## 验收标准

- [x] 对照 RC.16 与审计提交，确认产品代码一致，保留 A2 未验边界并登记正式版本。

## 执行步骤（Tasks）

核对 [57 项原单](rc16-audit.md)、产品差异和里程碑状态，刷新路线图。正式包以发布标签对应提交构建，安装结果另行读回。

## 验收证据

70daeaba 到 27fd676a 仅变更 docs 与 ROADMAP.md。逐项核对 GitHub：10 项完成，A2 保留 46 项待验与 #743 开放。RC.16 安装版读回 Node 24.21.0 的依据是复用 Host 的 PATH，真实会话派生验证仍见 [#762](desktop-shell-path.md)。本次版本配置仅将 rc 改为 stable，保留版本号与候选序号。
