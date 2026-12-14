---
milestone: M1.7
feature: foundation
status: open
ref: https://github.com/cacayue/workloom/issues/351
---

# 同步编排导引卡的项目审查与 A2 分期边界

更新编排防踩坑导引卡「例外边界」中的分期说明。仅同步指引，不改变项目独立验证、4A、审批或人工签字规则。

## 验收标准

- [ ] 检索导引卡可读到审查按项目与 Skill 执行，M1.9 后满足编排器完成条件再进入 A2，不再要求单独的巡检里程碑。
- [ ] 检索与工程检查通过，其他防踩坑规则不变。

## 执行步骤（Tasks）

- [ ] 核对现行分期，更新导引卡的例外边界。
- [ ] 用 `pnpm guidance retrieve orchestration-delegation-pitfalls` 回读并核对差量。

## 验收证据

2026-12-14 · 对照 [ADR 0026](../decisions/0026-project-review-policy.md) 已核对目标文案。切片入口返回 `DIRTY_MAIN`，待改段落只存在于主仓未提交的导引卡草稿中。单行补丁对该草稿通过 `git apply --check`。待主仓变更归入基线后按切片流程同步并回读。
