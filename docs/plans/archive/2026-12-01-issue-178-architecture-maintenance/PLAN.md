---
type: dev-plan
issue: 178
milestone: Governance
track: foundation
status: archived
code_status: merged
verify_status: pending
prs: [180]
created_at: 2026-12-01
updated_at: 2026-12-02
---

# 建立长期架构维护机制：现行决策表、核心模块说明、开发前复用检查与领域扫描

## 目标边界与授权

[Issue #178](https://github.com/cacayue/workloom/issues/178) 统筹本计划，切片 1–3B 独立实施与验收由 [Issue #179](https://github.com/cacayue/workloom/issues/179) 追踪。阶段 0 仅维护工作包与计划索引，不改业务代码、脚本、技能或测试文件。全计划严守 [ADR 0012](../../../decisions/0012-desktop-verification-without-test-suite.md) 与人工拍板边界：desktop 走 4A；**核心包与治理脚本全程不新增、修改或删除任何测试文件（含 `scripts/__tests__/`）**。新增门禁统一使用临时坏例 CLI 探针验证（坏例红 → 合法近邻绿 → 修复绿，验完清除临时坏例），并在验收结论中如实标注“缺持久回归反例（按授权未写测试）”。

## 设计与分析索引

- [分析：源码耦合、门禁盲区与技能盘点](analysis.md)
- [方案：五项维护取舍与零测试验收边界](options.md)
- [设计：三道防线、规则落点与切片 3A/3B 规范](design.md)
- [体检报告：服务端跨域只读审查（切片 3B）](runtime-audit-report.md)

## 实施步骤

同一时间最多推进 1 条治理切片。每完成一片，由人工确认验收后再授权下一片。

1. **切片 0.5 · 同步 `.mts` 基线（已完成 @ `45f740e6`）。** 已同步 `origin/milestone/m1.3` 的 `#171` / `#176`（`.mts` 迁移及 `C20/C21` 门禁），并将本工作包内所有旧脚本锚点重锚为 `.mts`。
2. **切片 1 · 补齐现行入口与文档断链检查。** 在 `docs/decisions/README.md` 顶部增加 6 领域生效结论速查表。在 `packages/contracts`、`apps/server/src/runtime`、`apps/server/src/providers`、`apps/desktop/src/features/thread` 各写一份不超过 120 行的 `DOCUMENTATION.md`（带 `owner`、`last_verified_at`、`recheck_when` 元字段与权威符号锚点）。将 `docs/` 相对链接校验并入 `check:conventions`，用临时坏链探针证红后还原。运行 `pnpm run check:conventions` 与 `pnpm run check:fast`。若发现归属争议，先撤下争议条目，保留原 ADR。
3. **切片 2 · 接入只读技能、覆盖日常 Issue 与落地通用门禁。** 按 `sources.json` 当前锁定 `ref` 从本地 `Reference/` 接入 `improve-codebase-architecture` 与 `why`，补写本地适配，核对重新同步后实际入口仍指向本仓适配；将 `design-and-plan.md` 改为 `architect` 与 `codebase-design` 二选一；明确 `poteto-mode` 保持显式调用、不升级、不入默认流。将开发前 4 项检查（含外部工具三项判据与迁移撤旧责任人）同时挂进**普通 Issue 审阅入口**与计划/设计模板。在 `check:conventions` / `.oxlintrc.json` 落地 `C22`（跨包 `../../`）、`C23`（禁 `@ts-ignore`）、`C24`（`oxlint-disable` 须附理由），逐条跑临时坏例探针证红。运行 `pnpm skills:check` 与 `pnpm run check:fast`。若同步会覆盖适配，撤回该技能与索引改动。`pstack::reflect` 待人工确认后再决定是否接入。
4. **切片 3A · 服务端方向门禁与执行策略归位（不动错误码）。** 在 `check-repo-conventions.mts` 为 `apps/server` 增设独立方向规则 `C25`（禁止 `providers/` 反向导入 `runtime/`，不复用拒 `effect` 的 `guardImports`），先对当前反向导入证红且放行服务端合法 `effect` 导入。将 launch/send 执行策略裁决（`resolveExecutionPolicy`）收归 `runtime`，让 `provider-registry` 只返回模型、适配器与能力事实（须通过删除测试），并移除 `providers → runtime` 的 5 条反向引用；本切片同时列出 `resolveFirstExecutionContext` 的已迁/暂留调用方与撤旧判据。**硬约束**：`error-mapper.ts` 与前端错误码映射、取消 ACK（`acknowledged`）/ 活跃态（`requested`）/ 原生终态 / 重启清场的区分均不得改变。运行 `pnpm run check:conventions`、`pnpm run check && pnpm test`，并核对既有测试入口与未覆盖路径。若上述硬约束受损，撤回该边界调整。
5. **切片 3B · 跨域只读体检报告与防复发清单。** 将只读巡检范围扩至 `apps/server/src/{runtime,providers,main.ts,transport/http}` 与 `persistence/runtime`。先确认 `.local/ub-tools` 可读目标源码，按 [design.md](design.md) 指定命令运行 `metrics:dry`（附全量 `apps` 对照）、`metrics:crap --no-coverage`、`check:knip` 与 `guidance scan`。体检报告须如实呈现 `main.ts` 局部授权、`RunExecutorError` 与 `RuntimeError` 双错误分类、`provider-registry.ts` 硬编码 `codex` 三处现状，交人工决定是否另立独立单或 ADR。用仓内 `correct` 在 `docs/lessons/` 或 `.agents/notes/` 建立「错误类别 → 强制机制 → 历史反例 → 复跑命令」四列表。若度量工具故障，保留错误输出，暂不验收体检。

## 验收与坐标

基线：`milestone/m1.3 @ 45f740e6`（已同步 `origin/milestone/m1.3 @ 5c8951b3` 的 `.mts` 迁移）。阶段 0 与切片 0.5 运行 `pnpm run check:conventions`、`pnpm skills:check`、`pnpm run check:fast` 与相对链接校验。

既有核心验证入口与局限（切片 3A 核对，不得把邻近单测当作未覆盖生产路径的证明）：
- [policy-resolver.test.ts](../../../../apps/server/src/runtime/__tests__/policy-resolver.test.ts)：覆盖策略裁决规则本身。
- [run-executor.test.ts](../../../../apps/server/src/runtime/__tests__/run-executor.test.ts)：调用 `executor.interrupt`，未直接走生产 `host.cancelRun`。
- [runtime-store.test.ts](../../../../apps/server/src/persistence/runtime/__tests__/runtime-store.test.ts) 与 [execution-store.test.ts](../../../../apps/server/src/persistence/runtime/__tests__/execution-store.test.ts)：提供重复受理与重启读回证据入口。

待确认：`#179` PR 人工审阅与合入授权；3B 体检报告产出的 4 项后续独立决策（优先：projects 是否需主体授权）；是否一并接入 `pstack::reflect`；附加 worktree 清理责任与 `#160` 归属（清理不在本计划授权内）。
