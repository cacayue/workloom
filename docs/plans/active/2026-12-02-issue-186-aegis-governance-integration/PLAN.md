---
type: dev-plan
issue: 186
milestone: M1.4
track: foundation
status: active
code_status: in-progress
verify_status: pending
prs: []
created_at: 2026-12-02
updated_at: 2026-12-02
---

# 吸收 Aegis 防腐判断形状、收口红线重复并补齐 guidance 轻提醒

## 目标边界与授权

[Issue #186](https://github.com/cacayue/workloom/issues/186) 统筹本任务，基于 `milestone/m1.4 @ c77e5711` 在隔离 worktree 实施。目标是在不新增流程阶段、不新增主 Skill、不引入第二套记忆目录的前提下，把 Aegis 中与本仓授权边界兼容的防腐判断形状（方案 A 档）内化到既有文档与 `workloom` 指引层，顺手收口 6 处重复红线，并补齐 `workloom-guidance.mts` 两处轻增强。

**硬边界**：全程严守 [ADR 0012](../../../decisions/0012-desktop-verification-without-test-suite.md) 与**零测试文件改动**（不新增、修改或删除任何测试文件，含 `scripts/__tests__/`）。不修改业务运行代码，不修改 `PROGRESS.md`、`ROADMAP.md` 或 `docs/plans/README.md`。

## 设计与分析索引

- [分析：门禁 Git 演进、现有体系与 Aegis 对账](analysis.md)
- [设计：四层分工、落地口径与两段提交规范](design.md)

## 开发前检查

按[四项检查](../../../handbook/workflows/issue-driven-development.md#开发前四项检查)确认：

1. **归属**：流程与规范归 `docs/handbook/` 与 `docs/plans/_templates/`；领域指引卡与入口归 `.agents/skills/workloom/`；路由流归 `.agents/skills/workloom-guide/`；检索扫描归 [scripts/workloom-guidance.mts](../../../../scripts/workloom-guidance.mts)。
2. **实现选择**：扩展既有文档与 `workloom-guidance.mts`，仅在 `.agents/skills/workloom/guidance/engineering/` 新增 1 张 ≤40 行工程指引卡，复用既有 `pnpm guidance` 检索与回指链路。
3. **多阶段状态**：不适用。
4. **旧入口退役**：将 `workloom-guide/SKILL.md` 及 3 条 `flows/*.md` 中重复的测试/Issue 红线长文本当次收口为指向根规则与 [工程与写作规范](../../../handbook/standards/engineering-and-writing.md) 的 1 句强提醒（责任人：本切片实施者；删旧判据：全仓仅保留两处正文维护源）。

## 实施步骤

在独立 worktree 中按序完成两段本地提交（不推送、不开 PR）：

1. **Commit 1 · 补判断形状、指引卡挂接与红线收口**
   - 修订 [issue-driven-development.md](../../../handbook/workflows/issue-driven-development.md) 与 [PLAN 模板](../../_templates/PLAN.md)：第 1 项「归属」并入过载文件/高 CC 函数修改前意图判定（保持“四项检查”锚点不破）；第 4 项「旧入口退役」扩充为留存理由 + 观察判据 + 撤旧触发条件三元组；「恢复任务」补第 6 步工作树漂移比对（同步更新 [development-handoff/SKILL.md](../../../../.agents/skills/delivery-operations/development-handoff/SKILL.md)）。
   - 修订 [engineering-and-writing.md](../../../handbook/standards/engineering-and-writing.md) 与 [review-goal-progress/SKILL.md](../../../../.agents/skills/quality-and-rigor/review-goal-progress/SKILL.md)：补证据三级标注（直接运行 / 间接静态 / 未验证）、“证据窄于声明禁宣称完成”、一句话净熵闭合与 Raw 证据隔离原则。
   - 扩展 [refactor-quality-metrics.md](../../../../.agents/skills/workloom/guidance/engineering/refactor-quality-metrics.md)（补日常修改前过载拦截与反计数作弊，修旧 `.mjs` 显示名）；新增 `.agents/skills/workloom/guidance/engineering/retirement-and-fallback-boundaries.md`（≤40 行，涵盖内部旧路默认删除、回退三元组、删除测试与语义分界、SQLite 持久化不可逆删除二次确认）。
   - 极薄挂接 [workloom-host](../../../../.agents/skills/workloom/workloom-host/SKILL.md)、[workloom-frontend](../../../../.agents/skills/workloom/workloom-frontend/SKILL.md)、[workloom-toolchain](../../../../.agents/skills/workloom/workloom-toolchain/SKILL.md)（接入 4 份 `DOCUMENTATION.md`、两张指引卡、删除测试与归属层排障约束，并同步 `workloom-toolchain/references/checks.md` 补 `C22`–`C25` 与 `DOC-LINK`）。
   - 修订 [workloom-guide/SKILL.md](../../../../.agents/skills/workloom-guide/SKILL.md) 与 [execute-and-review.md](../../../../.agents/skills/workloom-guide/flows/execute-and-review.md)、[testing-and-verify.md](../../../../.agents/skills/workloom-guide/flows/testing-and-verify.md)、[side-flows.md](../../../../.agents/skills/workloom-guide/flows/side-flows.md)：收口重复红线为 1 句强提醒 + 锚点链接；审查补退役/撤旧/过载核对；排障补根因上钻与“三次失败停手质疑架构”；旁路 B `Why` 链接到 [why/SKILL.md](../../../../.agents/skills/architecture-and-engineering/why/SKILL.md)。
   - 修订 [.agents/skills/AGENTS.md](../../../../.agents/skills/AGENTS.md) 与 [.agents/skills/workloom/README.md](../../../../.agents/skills/workloom/README.md)：补技能正文软体量预算（`workloom/*` 与指引卡建议 ≤60 行、`workloom-guide` 与单条 flow 建议 ≤100 行）及新增资产存在必要性四问。
   - 验证：`node scripts/workloom-guidance.mts validate`、`pnpm skills:check`、`pnpm run check:conventions`、`pnpm run check:fast`。若相对链接或索引失败，按报错修正后再提交。
2. **Commit 2 · `scripts/workloom-guidance.mts` 两处轻增强与 CLI 探针验真**
   - `validate` 校验相对链接前剥离 `[?#]` 后缀（与 [check-repo-conventions.mts](../../../../scripts/check-repo-conventions.mts) 一致）。
   - `scan` 末尾增加 advisory 软提醒（不置非零退出码）：只检查当前工作区改动涉及的 `apps/server` 与 `packages/` 非测试源码，文件超过 `400` 行时输出 `pnpm guidance retrieve refactor-quality-metrics`（去重）。
   - 验证：运行 `pnpm guidance search "兼容层 回退 旧路径"` 与 `pnpm guidance search "大文件 新增分支"` 核对召回；用临时 `#anchor` 链接与临时触及 `>400` 行服务端文件的 CLI 探针验真（验完清理还原）；运行 `pnpm run check:conventions` 与 `pnpm run check:fast`。若误置退出码或破坏既有 `scan` 映射，回退该改动。

## 验收与坐标

- 基线：`milestone/m1.4 @ c77e5711`；分支：`chore/issue-186-aegis-governance-integration`。
- 必跑命令：`node scripts/workloom-guidance.mts validate`、`pnpm guidance search` 两条查询、`pnpm guidance scan` 探针、`pnpm skills:check`、`pnpm run check:conventions`、`pnpm run check:fast`。
- 验收说明：全程零测试文件改动；若 `scripts/workloom-guidance.mts` 新行为缺持久单测，按授权在交付中如实标注“缺持久回归单测（按授权未写测试），已通过 CLI 探针验证”。
