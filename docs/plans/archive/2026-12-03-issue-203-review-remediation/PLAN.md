---
type: dev-plan
issue: 203
milestone: M1.4
track: foundation
status: archived
code_status: merged
verify_status: pending
prs: [215]
created_at: 2026-12-03
updated_at: 2026-12-03
---

# Issue #203 全仓只读审查问题收敛与分片修复计划

## 目标边界与授权

- **绑定 Issue**：[#203](https://github.com/cacayue/workloom/issues/203)
- **分支与工作树**：独立 worktree 分支 `chore/issue-203-review-remediation`（基线 `milestone/m1.4` @ `4231aeb8`），由 `codex/gpt-6.2-astra` 逐片实施，协调者逐片验收与提交。
- **纳入范围**：按 Slice 1 → Slice 2 → Slice 3 → Slice 4A → Slice 4B / Slice 5 收敛全仓 5 域（Scripts、Contracts/Provider-Core、Server/Runtime、Desktop）只读审查发现的问题。
- **不包含项**：不擅自修改未经确认的产品体验规则；Slice 4B 新队列 UI 须先走流 1 定状态矩阵并经 `workloom-ui-design` 人工签字后再接线；`apps/desktop` 遵守 [ADR 0012](../../../decisions/0012-desktop-verification-without-test-suite.md) 不设任何自动化测试套件。
- **测试编写边界**：核心包与脚本默认运行既有测试（`pnpm test`），未获明确授权不新增、修改或删除测试文件；合法契约或行为修复导致旧测试失效时保持测试原样并上报人工决策。

## 已确认设计决策

1. **`queueActionSchema` (`edit`)**：省略 `selection` / `policy` 时保留原值；将 `.partial()` 改为显式必填/可选 `.exactOptional()` 定义，消除 C12 逃逸并对齐后端更新语义。
2. **`paused` 下的 `promote_to_steer`**：对标 `Reference/agent-runtimes/t3code/apps/server/src/orchestration-v2/Orchestrator.ts:6689-6697`（`stopReachedRun` 拦截 `dispatchSteerIntoRun`），当 `threads.queueState === "paused"`（含 `user_stop` 与 `preflight_failed`）或 Run 已置位 `cancelRequested` 时禁止 `promote_to_steer` 并保留排队消息。
3. **Desktop 拆分节奏**：拆分为 Slice 4A（既有发送/草稿/路由/404/a11y/Story 缺陷修复，直通 Dev + 4A 验收）与 Slice 4B（`snapshot.inputs` 列表、`queueState: "paused"` 横幅、`resumeThread` 与 `queueAction` UI，须先流 1 状态矩阵 + `workloom-ui-design` 人工签字后再接线）。

## 开发前检查

按[开发前四项检查](../../../handbook/workflows/issue-driven-development.md#开发前四项检查)：

1. **归属与过载处理**：
   - 工具链脚本归属 `scripts/`（唯一入口 `package.json` scripts 与 `.githooks/*`）；共享契约与运行时基础类型归属 `packages/contracts/src/` 与 `packages/provider-core/src/`；并发状态机与持久化归属 `apps/server/src/{runtime,persistence,providers}/`；前端接线归属 `apps/desktop/src/`。
   - **>400 行文件过载约束**：
     - `scripts/sync-progress.mts`（551 行）、`scripts/workloom-router.mts`（542 行）、`scripts/check-repo-conventions.mts`（455 行）、`scripts/delivery.mts`（434 行）、`apps/desktop/src/i18n/resources.ts`（441 行）：Slice 1 / 4A 仅做不新增职责的局部修复或提炼纯函数，不将新模块塞回过载文件。
     - Host 5 个 >400 行热点文件——`codex-adapter.ts`（1377 行）、`run-executor.ts`（770 行）、`codex-driver.ts`（764 行）、`app-server-client.ts`（654 行）、`session-manager.ts`（481 行）：Slice 3 仅做并发状态机与 Scope 最小闭环修复；结构性拆分安排在 Slice 5 分步解耦。
2. **实现四选一**：全部采用**复用与扩展既有模块**（Node 24 原生 `.mts`、Zod / oRPC、Effect Scope / Drizzle SQLite、React / TanStack Router），不引入新外部依赖。
3. **多阶段状态机非法转换**：
   - `threads.queue_state`（`active` / `paused(user_stop | preflight_failed)`）：处于 `paused` 时禁止出队调度及 `promote_to_steer`；仅当 `resumeThread` 通过或队列清空时恢复 `active`。
   - `thread_inputs.status`（`queued` / `promoted` / `cancelled` / `consumed`）：仅 `queued` 允许 `edit` / `reorder` / `cancel` / `promote_to_steer`；若运行中 Run 已置位 `cancelRequested` 或 `threads.queueState === "paused"`，拒绝 `promote_to_steer` 且保持 `queued` 不销毁；`finishSteer` 必须在 `withWriteTx` 中带 `status='queued'` 守卫更新；`dispatchClaimed` 遇 `SessionBusy` 或 `recordIntent` 失败时不得将线程或输入永久留滞 `queued`。
   - `runs.status`（`queued` / `running` / `completed` / `failed` / `cancelled`）与 `cancelRequested`：取消必须原子置位 `cancelRequested`，禁止将已停止/中断的 Run 再度 `steer`。
4. **`retired` 旧入口清零**：
   - 本次按 `code-retirement` (`delete-first`) 同切片直接删除：
     - Slice 1：`scripts/sync-progress.mts:302` 死分支。
     - Slice 2：`packages/contracts` 与 `packages/provider-core` 中无消费孤立导出、`ThreadInput` / `PendingRequest` / `RespondRuntimeRequestBody` 的手写 TS 与 Zod 重复定义、重复推理选项 ID（统一 `effort` / `thought_level`）与默认权限常量。
     - Slice 4A：`apps/desktop/src/features/thread/queries.ts` 英文魔法句轮询、`workloom-theme` 重复主题键、Story 空转用例。
   - 不保留跨切片兼容壳或回退路径；唯一暂留入口为 Slice 4B 未接线前对应的后端队列操作端点的前端空白视图（在 `knip.jsonc` 如需保留则按规范注明原因与 Slice 4B 销账时机）。

## 实施步骤

1. **Slice 1 · 工具链门禁与路由器修复**（状态：`done`）
   - 修复 `delivery push` 洁净工作区下 `check:fast` 空转漏洞（`scripts/delivery.mts`、`scripts/check-fast.mts`、`scripts/flow-context.mts`）。
   - 修复 `workloom-router.mts` 干净 `milestone/*` 误走 `DIRECT_FIX` 及 `bench()` 掩盖问题。
   - 统一 `check-repo-conventions.mts` / `storyboard-governance.mts` POSIX 路径与新版 `ROADMAP.md` 解析；补齐 `catalogDeps`、`ImportTypeNode`/`require`、配置文件纳管、`sync-progress.mts` 死分支、`check-refactor-metrics` 异常清理、`workloom-router` 锁回收、`ui-inspect` `realpath` 与 Windows `pnpm` shim 兼容。
   - 验收：`pnpm run check && pnpm test`，并验证洁净工作区 `delivery push` 能真实校验 `base..HEAD` 差量。
2. **Slice 2 · Shared 共享契约收口与 SSOT 底座**（状态：`done`）
   - 重构 `packages/contracts/src/runtime/thread-contract.ts` `queueActionSchema`（`edit`）为显式 `.exactOptional()` 定义，省略 `selection` / `policy` 保留原值。
   - 补齐 `runs` / `threadInputs` / `threads` / `attempts` / `scope` / 错误码常量导出与 `DeepReadonly` 推导，并同步 `apps/desktop/src/features/thread/thread-failure.ts` 中的 `Runtime:QueueConflict`、`Runtime:SteerUnavailable`。
   - 消除 `ThreadInput`、`PendingRequest` / `RespondRuntimeRequestBody` 双份定义；统一推理选项 ID 与默认权限常量；清理 `contracts` 与 `provider-core` 孤立无消费导出。
   - 验收：`pnpm run check && pnpm test`。
3. **Slice 3 · Host 运行时并发状态机与 Scope 析构修复**（状态：`done`）
   - Scope / 进程 / Adapter：`ProviderProcessRegistry` 同 Scope 清理、`CodexAppServerClient` 中断透传、`CodexAdapter` `awaitTermination` vs `notifications` 竞态、`startRuntimeHost` 停机时序。
   - Run / Queue / Request / Provider 状态机：`finishSteer` 事务与守卫、`promote_to_steer` 校验 `queueState !== "paused"` 与 `!cancelRequested` 且失败保留队列消息、`dispatchClaimed` 失败回退、`cancelRun` 与 `interruptReady` 超时、`runtime_request` 锁与校验、`ProviderRegistry` 与 `resolveModel` 错误映射、SSE 早退清理、`LiveStreamHub` 广播隔离与 `cancellation-store` 时序。
   - 验收：`pnpm run check && pnpm test`。
4. **Slice 4A · Desktop 既有流程修复与 4A 加固**（状态：`done`）
   - 修复 `Threads.tsx` 排队受理、`commandId`、早夭 Run 与错误分类、`reconcilePromotedDrafts` 瞬态失败、`workbench-shell.tsx` URL 双向同步、`404 Thread:NotFound` 与 `projectsQuery` 显式错误、`queries.ts` 轮询/权限/limit、`composer.tsx` 键盘监听/i18n/`workloom-theme`/窄屏 `inert`/a11y 与 Story 有效断言替换空转。
   - 验收：4A 门禁（`pnpm tokens:check`、`pnpm run check:fast`、`pnpm ui:inspect` 与 Story 检查，严禁任何测试文件）。
5. **Slice 4B / Slice 5 · 队列新 UI（移交 `#208`/`#209`）与结构热点治理**（Slice 5 非 UI：`done`；Slice 4B：`handed-off`）
   - Slice 4B：经对比确认，M1.4 `m1.4-steer-and-queue` 已于 `#208`（PR `#213` `QueueTray`）完成 UI 签字并合入 `milestone/m1.4`，由 `#209` 负责桌面端接线。本分支不再另建第二套队列 UI，仅保留后端契约守卫与错误码底座供 `#209` 消费。
   - Slice 5：`tool-normalizer` / `live-stream-hub` 结构化交前端 i18n、`ledger_input_*` SQLite 触发器对齐、分步拆解 Host 5 个 >400 行热点文件（须附 `metrics:crap` / `metrics:dry` / `metrics:mutate` 前后对比）。

## 验收与坐标

- **基线坐标**：已从 `4231aeb8` rebase 至 `origin/milestone/m1.4` @ `f63ccb88`（含 `#199`、`#207`、`#208`、`#209`）；分支 `chore/issue-203-review-remediation`。
- **索引备注**：因 `scripts/flow-context.mts:48` 禁止切片分支暂存 `docs/plans/README.md`，本计划入口登记将在合入 `milestone/m1.4` 时随 `pnpm run plan:archive` 一并同步。
- **提交记录**：`d53c3045`（Plan）→ `598685f3`（Slice 1）→ `5a9ca80d`（Slice 2）→ `12534c10`（Slice 3）→ `10a6fbc4`（Slice 4A）→ `1b58e422`（Slice 5 非 UI）→ `e15d0913`（Plan 交接调整）→ 本次集成对齐提交。
