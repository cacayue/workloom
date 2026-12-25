---
milestone: M1.10
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/569
---

# [Docs] 精简开发交接复述与里程碑设计漂移检查

仅调整 development-handoff 和 milestone-audit 的按需指引，不增加常驻提示词或新门禁。

## 验收标准

- 高风险交接要求接收者依据交接材料独立复述现状、预期和未知前提。
- 审计双向比对现行设计与实现，差异附双方依据、归因与处置建议，排除未生效和已撤项的约定。

## 执行步骤（Tasks）

- [x] 改写现有规则，核对技能目录与链接。
- [x] 在独立分支核对变更并运行全量检查和测试。

## 验收证据

基于 d439cbbd 的独立分支：pnpm skills:check 核对 14 个技能，无断链；pnpm run check:fast 和 pnpm run check（6 项）通过，pnpm test 通过 43 个文件、436 项测试。
