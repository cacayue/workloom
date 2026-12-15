---
type: dev-plan
issue: 335
related_issues: [336]
milestone: M1.7
track: delegation-kernel
status: active
code_status: implemented
verify_status: passed
prs: [337]
created_at: 2026-12-13
updated_at: 2026-12-13
---

# M1.7 F1 · 协作微内核、账本与双层只读结算实施计划

## 目标边界与授权

- **对应本地工作项**：
  - 切片 1（先行）：[F1-A · 委派账本、原子准入与双层只读验真](../../work/m1.7-f1a-delegation-ledger-and-readonly.md)
  - 切片 2（依赖 F1-A）：[F1-B · 确定性结算、单库 CAS 取消、父队列通知与断线恢复](../../work/m1.7-f1b-delegation-settlement-cancel-recovery.md)
- **明确不做（Non-Goals）**：不挂载 Host 本地 MCP Server 与工具 Schema（归 F2）；不执行跨驱动真实 CLI 挂载实测（归 F2）；不新增 `packages/contracts` 跨进程 oRPC/SSE 路由（归 F3）；不修改 `apps/desktop` UI（归 F4）。
- **4B 定向写测授权**：已获用户批准，仅限在 `apps/server` 新增以下确定性测试文件：
  - `F1-A`：`apps/server/src/persistence/runtime/__tests__/delegation-store.test.ts`、`apps/server/src/runtime/__tests__/delegation-readonly.test.ts`
  - `F1-B`：`apps/server/src/runtime/__tests__/delegation-lifecycle-races.test.ts`

## 设计与分析索引

- 里程碑验收口径：[docs/milestones/M1.7.md](../../milestones/M1.7.md#f1-delegation-kernel--协作微内核账本与双层只读结算)
- 架构规范：[docs/architecture/09-orchestrator.md](../../architecture/09-orchestrator.md#只读委派与结果回传)
- 分期决策：[docs/decisions/0023-minimal-readonly-delegation.md](../../decisions/0023-minimal-readonly-delegation.md)
- 参考项目源码借鉴（非规范性）：
  - T3 Code：`delegatedTaskModes.ts`（偏序禁提权 + `refuseAgentModePick` 防私有 mode 选项绕过）、`Orchestrator.receipt-race.test.ts`（Effect `Deferred` 并发屏障）
  - Orca：`db-task-dispatch-races.test.ts`（双 SQLite 连接 `BEGIN IMMEDIATE` 竞态 + `BEFORE UPDATE` 触发器验证事务回滚）

## 开发前检查

1. **归属与过载适配**：
   - 委派持久化与原子事务归属新增模块 `apps/server/src/persistence/runtime/delegation-store.ts`，不塞入现有 `execution-store.ts`（仅在 `execution-store.ts` 保留极薄生命周期回调接线）。
   - 三段式工作区指纹归属新增纯模块 `apps/server/src/runtime/worktree-fingerprint.ts`，复用 `git-env.ts` 环境变量基线，不混入 `turn-checkpoint.ts`。
   - 委派生命周期编排与锁外回收归属新增模块 `apps/server/src/runtime/delegation-kernel.ts`，供后续 F2 MCP handler 与 F3 `OrchestrationFacade` 复用。
   - `packages/contracts` 仅做最小契约扩展（`ProviderCapabilities.canEnforceReadOnly` 与 `INPUT_SOURCE_KINDS` 增补 `delegation_result`），不提前引入跨端 RPC 路由。
2. **实现选择**：
   - **扩展现有 L0 单车道底座**（复用 `threads`、`thread_inputs`、`runs`、`attempts`、`thread_events` 与 `host-state.db`），不自建第二套调度器或平行文件总线（符合 INV-01 / INV-03）。
3. **多阶段状态与非法转换**：
   - 判别字段：`delegations.status`：
     - 非终态：`queued` → `starting` → `running` ⇄ `blocked`；重启期间允许 `running` → `awaiting_restart_continuation` / `recovering` → `running`。
     - 终态（不可逆）：`completed`、`failed`、`child_exited`、`interrupted`、`cancelled`。
   - 拒绝的非法转换：任何终态不允许转回非终态或覆盖为另一终态；显式取消后迟到成功必须 CAS 失败并仅写 `delegation_audit_events`；`blocked` 不可直接释放并发槽位；`child_exited` 不可伪装为 `cancelled`。
4. **旧入口退役**：
   - 无旧委派入口需退役；普通单人对话仍 100% 沿用 L0 原路径（`read_only = 0`，`parent_thread_id = NULL`），零行为回归。

## 实施步骤

### 切片 1：F1-A（账本、原子准入与双层只读验真）

1. **最小契约扩展（`packages/contracts`）**
   - `packages/contracts/src/provider/`：在 `ProviderCapabilities` 增补 `canEnforceReadOnly?: boolean`（缺省按 `false` 处理，保证保守拒绝）。
   - `packages/contracts/src/runtime/thread-input.ts`：`INPUT_SOURCE_KINDS` 增补 `"delegation_result"`，补充 `delegationResultMetaSchema`（`delegationId`、`boundRunId`、`boundAttemptId`）。
2. **单库 Schema 与 v7 迁移（`apps/server`）**
   - 更新 `apps/server/src/persistence/runtime/schema.ts`：
     - `threads` 增补 `parentThreadId`、`readOnly`（默认 `false`）。
     - `threadInputs` 增补 `delegationId`、`delegationMetaJson`，放宽 `input_source` CHECK 以支持 `delegation_result`（强制 `delivery_mode = 'queue'`），并加局部唯一索引 `uniqueIndex("thread_inputs_delegation_once").on(t.delegationId).where(sql\`delegation_id IS NOT NULL\`)`。
     - 新增 `delegations` 表（含 `(parent_thread_id, short_handle)` 唯一索引、`(parent_thread_id, request_key)` 唯一索引、`child_thread_id` 唯一索引、活跃槽位查询索引）。
     - 新增 `delegation_audit_events` 表（记录迟到成功/迟到取消等不可覆盖终态的审计事实）。
   - 生成 Drizzle v7 SQL 迁移，更新 `HOST_STATE_BASELINE_USER_VERSION = 7` 及 `archiveLegacyDatabase` 支持版本列表（保持 v2~v6 平滑迁移不归档删除）。
3. **原子准入账本（`apps/server/src/persistence/runtime/delegation-store.ts`）**
   - 单 `withWriteTx` 事务完成：调用者 `(parentThreadId, parentRunId)` 核验 → `max_depth = 1` 校验 → `(parentThreadId, requestKey)` 幂等查找（同键同参返原句柄、同键异参报错）→ 根线程非终态活跃槽位计数校验 → 创建隐藏只读子 `thread` + 写 `delegations` + 写子线程首条 `thread_inputs`。
4. **只读保护、两步权限与三段式指纹**
   - `apps/server/src/runtime/send-message.ts`：拦截对 `read_only = 1` 线程的直接用户发送/续写请求。
   - `apps/server/src/runtime/policy-resolver.ts`：新增 `resolveDelegationReadOnlyPolicy`，校验父权限 ∩ `read-only`、禁止透传可覆盖只读模式的 Provider 私有 mode 选项、校验 `canEnforceReadOnly === true`（否则抛 `scope_not_enforceable`）。
   - `apps/server/src/runtime/worktree-fingerprint.ts`：计算 `HEAD + diff + untracked` 三段式 SHA-256，支持 `captureWorktreeFingerprint(root)` 与 `verifyReadonlyFingerprint(before, after)`，非 Git 或异常返回 `unverifiable`。
5. **F1-A 验证与测试**
   - 编写 `delegation-store.test.ts` 与 `delegation-readonly.test.ts`，运行 `pnpm run check && pnpm test`。

### 切片 2：F1-B（确定性结算、单库 CAS 取消、父队列通知与断线恢复）

1. **CAS 结算、取消与审计事务（`delegation-store.ts` 扩展）**
   - `markBlocked` / `clearBlocked`（不释放槽位，清除时撤回未派发过时阻塞通知）。
   - `settleDelegationCas`：按 `(delegationId, boundRunId, boundAttemptId)` + 非终态条件更新，同事务落账终态、验真标记、结果引用、释放槽位并向父线程插入唯一 `delegation_result` 输入（`delivery_mode = 'queue'`）；若已终态则仅写 `delegation_audit_events`。
   - `cancelDelegationCas`：覆盖全部非终态（含 `awaiting_restart_continuation`），单事务写 `cancelled` + `cleanup_state = 'pending'` + 作废子线程未派发输入与续跑记录；若已终态返回当前已结算状态，不抹去原报告。
   - `readDelegationResult` / `markDelegationConsumed`：严格按绑定 `(boundRunId, boundAttemptId)` 读取，分开记录已读与父消费 Run 正常结束。
2. **L0 生命周期接入与锁外回收（`delegation-kernel.ts` + 最小接线）**
   - 在 `attempt-state.ts` / `execution-store.ts` / `runtime-host.ts` 接入子委派状态同步与终态回调；严格区分 `child_exited` 与 `cancelled`；父线程 Stop 不触碰子委派。
   - 锁外执行子 Run 中断与进程树回收，成功后写 `cleanup_state = 'done'`；Host 启动时扫描 `cleanup_state = 'pending'` 补回收，对重启中断的活跃子委派区分 `awaiting_restart_continuation` 与 `interrupted`，并补投未落队的父通知指针。
   - `session-manager.ts` 增加 `hasActiveDelegations` 检查保护父空闲回收。
3. **F1-B 验证与测试**
   - 编写 `delegation-lifecycle-races.test.ts`（结合 Effect `Deferred` 屏障与双 SQLite 连接/触发器验证竞态与原子回滚），运行 `pnpm run check && pnpm test`。

## 验收与坐标

- **基线分支**：`milestone/m1.7`
- **必检门禁**：内环 `pnpm run check:fast`；切片交付 L2 `pnpm run check && pnpm test`
- **进度记录**：F1-A 已由 [PR #337](https://github.com/cacayue/workloom/pull/337) 合入。F1-B 已完成事务、Host 生命周期和定向测试，L2、迁移与独立验真通过，证据见 [#336 工作项](../../work/m1.7-f1b-delegation-settlement-cancel-recovery.md#验收证据)。
