---
milestone: M1.11
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/789
---
# 成员追问选择权限

用户在原成员菜单明确改权限，下一次运行按选择执行。沿用父级上限和驱动校验，不改变运行中的任务或代理自主追问授权。

## 验收标准
- [ ] 询问可切完全访问，越权拒绝，未选保持原策略。

## 执行步骤（Tasks）
- [x] 接通桌面、共享协议与 Host 并核对派发。

## 验收证据

候选基线 bb2fa811。首次治理检查缺本节，补齐后执行 verify。

verify 六项检查、43 文件 436 测试通过。ActiveMember Story 从只读切自动审查并排队成功，模拟驱动无完全访问。协议及策略直接调用确认完全访问父级允许、询问父级拒绝。待真实 Host 和支持完全访问的驱动复验。
