# ADR 0027：只读委派由驱动禁写，结算不判定工作树变化

日期：2026-12-15。状态：已确认。依据：用户明确要求删除额外核验；实现及验收见[工作项](../work/m1.7-remove-review-fingerprint.md)。

运行模式的继承与收窄见 [ADR 0028](0028-delegation-runtime-mode.md)。

本决定修订（amends）[ADR 0020](0020-workbench-step-orchestrator-and-interaction-boundaries.md) 和 [ADR 0023](0023-minimal-readonly-delegation.md) 中以工作树前后指纹核验只读成员的条款。保留 [ADR 0024](0024-general-subagent-delegation.md) 的权限上限、单写互斥与成员追问。

共享工作树允许一个写任务与多个只读成员并行。前后差异不能归因到成员，端点一致也不能证明中间没有写入。把差异改成较弱的告警仍会在正常并行开发时干扰审查，因此取消采集、结果字段和告警。

Host 按父权限和本次任务收窄授权，适配器映射到能执行的沙箱或工具限制。无法落实时拒派。结算保留绑定运行、报告和错误，交付人按需要查看实际差异。失去全目录变化提示是可接受的；若以后要审计特定成员的写入，须先有能归因到该成员的操作证据。
