---
type: dev-plan
issue: 265
milestone: Governance
track: foundation
status: active
code_status: in-progress
verify_status: pending
prs: []
created_at: 2026-12-09
updated_at: 2026-12-09
---

# #265 全仓治理门禁、技能发现面与文档事实收敛（WP1–WP3）

## 目标边界与授权

- **Issue**：[#265](https://github.com/cacayue/workloom/issues/265)（`Governance` / `track:foundation`）
- **范围**：基于阶段 1 全仓只读审查（分片 A/B/C），按「WP1 门禁与路由止血 → WP2 发现面收窄与去错配 → WP3 手册/技能瘦身与事实校准」顺序落地，每完成一个工作包即经独立复审合格后分组提交。
- **写入与测试边界**：仅在切片 worktree `.worktrees/governance-audit-remediation` 写入与分组提交；**未授予写测权限**，不新增、修改或删除任何测试文件；未获额外授权前不推送、不建 PR、不关闭 Issue。
- **非目标**：WP4（剩余长入口盲测消融）不在此切片直接裁撤技能，仅预注册标准。

## 设计与分析索引

- 详细修复方案、逐项反例示例与修改依据：[design.md](design.md)

## 开发前检查

- **模块归属与过载适配**：所有改动均落于既有治理脚本（`scripts/workloom-router.mts`、`scripts/sync-skills.mts`、`scripts/delivery.mts`、`scripts/flow-context.mts`、`scripts/archive-plan.mts`、`scripts/check-fast.mts`、`scripts/conventions/docs-and-plans.mts`）、`.agents/skills/`、`docs/handbook/` 与 `docs/decisions/`，不新增平行脚本框架。`workloom-router.mts`（562 行）与 `delivery.mts`（451 行）超 400 行：本次仅做窄范围缺陷修补（门禁顺序与空检查阻塞），不引入新职责。
- **实现四选一**：均采用“直接在既有门禁与文档真源收敛”，避免新增独立 lint 进程或符号链接。
- **互斥阶段与非法转换**：点名技能不得绕过 `read_only` / `test_auth` / `ui_signoff`；`reference-stub`/`locked` 映射不得被整组同步覆盖；`checksStatus` 为 `none`/`skipped-only` 不得判定 `ready: true`。
- **旧入口与重复清理**：同切片删除 `workloom/resources/upstream/` 中与活动技能逐字节重复的 antfu 与入口副本（~299 KB）并迁为直接链接；清理 Guide/适配器指向参考占位的死链。

## 实施步骤

1. **分组 0（计划落盘）**：建立 `PLAN.md`、`design.md` 并更新 `docs/plans/README.md`，跑 `pnpm run check:fast` 后提交。
2. **分组 1（WP1 门禁与路由止血）**：由 `codex/gpt-6.2-astra` 修正 `workloom-router.mts`、`sync-skills.mts`、`sources.json`、`check-fast.mts`、`delivery.mts`、`flow-context.mts`、`archive-plan.mts`；经 `antigravity/gemini-4-hydrogen` 复审合格且 `pnpm run check && pnpm test` + 离线探针通过后分组提交。
3. **分组 2（WP2 发现面收窄与去错配）**：由 `codex/gpt-6.2-astra` 收敛 Playwright 8 入口、补 TDD/重构 4B 护栏、停用 `modern-web-guidance` 默认 `npx @latest`、退回非本仓技术栈并清理 ~299 KB 逐字节重复；经 `antigravity/gemini-4-hydrogen` 复审合格且 `pnpm run skills:check && pnpm run check:fast` 通过后分组提交。
4. **分组 3（WP3 手册/技能瘦身与事实校准）**：由 `codex/gpt-6.2-astra` 瘦身两大手册 A 类复述、拆分 `github-issue-first-delivery` 外仓段、修复清理与状态速览副作用、修正 4 处已知漂移并扩扫 `DOC-LINK` 遗漏的 14 个入口；经 `antigravity/gemini-4-hydrogen` 复审合格且 `pnpm run check && pnpm test` 通过后分组提交。

## 验收与坐标

- **基线**：`milestone/m1.5 @ d9c6c3ca`
- **分支 / Worktree**：`refactor/issue-265-governance-audit-remediation` · `.worktrees/governance-audit-remediation`
- **终验命令**：`pnpm run check && pnpm test` + 路由/同步/合并就绪离线探针
- **状态**：实施中（待分组 1–3 依次完成与复审）
