# ADR 0029：Codex 按运行模式选择审批人

日期：2026-12-15。状态：已确认。修订（amends）[ADR 0010](0010-provider-policy-live-stream-and-host-instructions.md) 中 Codex 仅声明四档的决定。委派继续遵守 [ADR 0028](0028-delegation-runtime-mode.md) 的权限上限。

## 为什么恢复自动编辑

两档的沙箱相同，但申请额外权限时的决定者不同。Codex 适配器声明五档能力，在 thread/start、thread/resume、thread/fork 和 turn/start 中显式传入审批人，避免旧会话沿用上轮策略。

| 运行模式 | 沙箱 | 审批策略 | 审批人 |
|---|---|---|---|
| read-only | read-only | never | 不申请额外权限 |
| approval-required | read-only | untrusted | user |
| auto-accept-edits | workspace-write | on-request | user |
| auto | workspace-write | on-request | auto_review |
| full-access | danger-full-access | never | 不申请额外权限 |

## Git 提交和拒绝处理

工作区可写时，Git 索引仍可能受保护。允许本地提交的任务可以请求原生单次审批，但不得据此扩大任务授权。自动审查可以拒绝请求，Workloom 不为 Git 单独开放元数据目录，也不把自动审查转换为另一套人工待办。

适配器按线程、回合和目标条目标识将拒绝原因关联到对应命令，保留原生命令输出。回合结束即清理临时关联。运行验证见[工作项](../work/m1.7-runtime-policy-recovery.md)。
