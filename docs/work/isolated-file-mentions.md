---
milestone: A2
feature: bugfix
status: verifying
ref: https://github.com/cacayue/workloom/issues/726
---

# 隔离首发保留文件引用

## 验收标准

起点分支可读的 @文件随首条消息提交。隔离目录缺少文件时指出路径并回滚，不改变已有目录的校验。

## 执行步骤（Tasks）

桌面端保留文件片段，Host 在创建隔离工作树后按实际目录检查，再接收消息。沿用原工作树创建和失败恢复流程。

## 验收证据

真实 Host HTTP、临时 Git 仓库和测试驱动：仅原目录存在的 @local.md 返回 Runtime:TargetBlocked 并指出路径，槽位为 0，Git 仅保留原目录。随后用相同线程及命令 ID 引用已提交的 @.agents/references/delivery/gh-cli.md，首发 accepted，新增一个隔离槽位。全检 6 项、436 项测试通过。待桌面实机核对首发操作。

## RC.16 复核 · 转入 A2

PR #727，4bc0b591：真实 Host 拒绝只在原目录存在的文件，回滚至零槽位；同线程及命令改用已提交文件后受理，新增一个隔离槽位。

下一步：桌面验收人从新对话选择隔离起点并首发 @文件；验证可读文件随首问提交，缺失时准确提示路径、无残留工作树，已有目录校验不变。
