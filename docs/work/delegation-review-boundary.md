---
milestone: M1.7
feature: foundation
status: done
ref: https://github.com/cacayue/workloom/issues/351
---

# 同步编排导引卡的项目审查与 A2 分期边界

更新编排防踩坑导引卡「例外边界」中的分期说明。仅同步指引，不改变项目独立验证、4A、审批或人工签字规则。

## 验收标准

- [x] 检索导引卡可读到审查按项目与 Skill 执行，M1.9 后满足编排器完成条件再进入 A2，不再要求单独的巡检里程碑。
- [x] 检索与工程检查通过，其他防踩坑规则不变。

## 执行步骤（Tasks）

- [x] 核对现行分期，更新导引卡的例外边界。
- [x] 用 `pnpm guidance retrieve orchestration-delegation-pitfalls` 回读并核对差量。

## 验收证据

2026-12-14 · 在 `1173168a` 基线上接续主仓已有的[导引卡草稿](../../.agents/skills/workloom/guidance/engineering/orchestration-delegation-pitfalls.md)。对照转存草稿，仅「例外边界」的分期说明变化一行。

- `pnpm guidance retrieve orchestration-delegation-pitfalls` 实际返回：审查按项目规则和 Skill 执行，复用普通委派；本仓仍要求独立验证。M1.9 后满足编排器完成条件再进入 A2，与 [ADR 0026](../decisions/0026-project-review-policy.md) 一致。
- 切片自检：`pnpm run check:fast`、`git diff --cached --check` 均通过。
- 2026-12-14 · 独立 Verifier 在 `c6fad43b` 执行 `pnpm run check && pnpm test`，6 项工程检查、36 个文件中的 270 项测试全部通过。实际检索导引卡并对照 ADR 0024、0026、路线图及里程碑，确认项目审查与 A2 分期一致。验收范围为文档和导引卡。
