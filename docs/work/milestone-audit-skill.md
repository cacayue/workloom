---
milestone: M1.5
feature: foundation
status: done
ref: https://github.com/cacayue/workloom/issues/307
---

# 新增里程碑后综合审查工具技能 milestone-audit

## 验收标准

- [x] 新增 `.agents/skills/tools/milestone-audit/SKILL.md`（≤60 行）及 `references/lenses.md`、`references/report-template.md`，明确定位为单次或多次里程碑完成后的严格只读全维度体检工具。
- [x] 同步更新 `.agents/servers/decision-router/routing-graph.json`、`bench-cases.json`、`.agents/skills/SKILLS_INDEX.md`、`.agents/skills/README.md`、`.agents/AGENTS.md`，并由 `pnpm skills:check --write-catalog` 生成最新 `.agents/skills/CATALOG.md`。
- [x] 在切片工作树跑通 `pnpm skills:check` 与 `pnpm run check && pnpm test`（L2 全绿）。
- [x] 由独立审查者（`codex/gpt-6.3-astra`）完成技能校验、命令实跑及对 `M1.5` 的只读干跑验证，并针对 5 项反馈完成修复与复验。

## 执行步骤（Tasks）

- [x] 创建本地工作项并绑定 GitHub Issue `#307`，建立独立切片工作树 `feat/issue-307-milestone-audit-skill`。
- [x] 编写 `milestone-audit` 主入口及 `lenses.md`、`report-template.md`。
- [x] 更新 `routing-graph.json`、`bench-cases.json`、`SKILLS_INDEX.md`、`README.md`、`AGENTS.md` 与 `CATALOG.md`。
- [x] 执行 `pnpm skills:check` 与 `pnpm run check && pnpm test`。
- [x] 派发 `codex/gpt-6.3-astra` 执行独立测试与只读干跑验证，修复反馈的 2 项 P1 / 2 项 P2 / 1 项 P3 问题并复跑 `pnpm skills:check && pnpm run check:fast`。

## 验收证据

- L2 基线：`pnpm run check && pnpm test` 通过（`gov.mts all`、`oxlint` 0 errors、`check:knip`、`typecheck`、`build`、`storybook:build`、Vitest 19 files / 199 tests passed）。
- 独立测试与干跑（`codex/gpt-6.3-astra`）：六组命令均退出 0，干跑 `M1.5` 产出有效静态待证反例（Diff 首次请求在途时改绑工作区竞态）；针对反馈修复 5 项（指标空表/缺 LCOV 禁作健康证据、只读与写缓存/构建命令边界、`.agents/AGENTS.md` 工具数同步为 5、报告模板补 `BLOCKED/无有效样本/未运行` 与完整 `pm` 管道、`G1-07` 增加 `skill: "milestone-audit"` 校验）。
- 修复后复验：`SKILL.md` 38 行；`pnpm skills:check` 通过（`14 SKILL.md = 14 catalog rows; 0 broken links`）；`pnpm run check:fast`（`conventions, skills:check, storyboards`）2.0s 全绿。
