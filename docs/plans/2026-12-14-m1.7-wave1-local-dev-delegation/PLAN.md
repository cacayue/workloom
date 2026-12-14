---
type: dev-plan
issue: 357
related_issues: [358, 356, 355]
milestone: M1.7
track: wave1-local-dev-delegation
status: active
code_status: implemented
verify_status: passed
prs: [359, 360, 361]
created_at: 2026-12-14
updated_at: 2026-12-14
---

# M1.7 Wave 1 · 本地开发委派最小闭环实施计划

## 目标边界与授权

- **目标**：在 `milestone/m1.7` 现有只读复核骨架（`#335`、`#336`、`#339`、`#340`、`#343`、`#344`）之上，按 [M1.7.md](../../milestones/M1.7.md#features) 锁定顺序，打通首次本地开发委派闭环（主线程无 `@Agent` 自主发现目标 → 派发共享工作区可写开发任务 → 追问返工 → 派发只读复核任务 → 合并唤醒读回结果 → 取消 / 独占会话释放 / 线程删除清理）。
- **对应本地工作项（已获用户确认与实施/写测授权）**：
  1. 切片 1（先行）：[F3-C · 契约解耦、托管追问与受权分段读上下文](../../work/m1.7-f3c-delegation-decouple-followup-and-context.md)
  2. 切片 2（依赖 F3-C）：[F5-A · 两档权限边界与共享工作区开发执行](../../work/m1.7-f5a-delegation-policy-and-shared-write.md)
  3. 切片 3（依赖 F3-C、F5-A）：[F2-C · 目标发现、自主派发与跨驱动实调对齐](../../work/m1.7-f2c-target-discovery-and-autonomous-dispatch.md)
  4. 切片 4（依赖前 3 切片）：[F1-C · 单层异步交付、合并唤醒、会话释放与线程删除](../../work/m1.7-f1c-async-delivery-coalescing-and-cleanup.md)
- **明确不做（Non-Goals）**：
  - 不做独立 Git Worktree 并行开发（`C11`，归 Wave 2 `F5-B`）；
  - 不做子级提问与审批复用 L0 `PendingRequest`（`E2`/`E3`，归 Wave 2 `F3-D`）；
  - 不修改 `apps/desktop` UI 与 Storybook（归 Wave 3 `#347`/`#348`）；
  - 不实现 8 项延后能力（`A2–A4`、`B4`、`C13`、`D4`、`D5`、`E4`）与已淘汰的 `D3`（45s 阻塞等待）、代次写租约、`gate` 409 重签卡、独立聚焦卡/Delivery Hold。
- **4B 定向写测授权（已获用户批准，交由 `codex/gpt-6.3-astra` 执行）**：
  - 仅限核心包 `packages/contracts` 与 `apps/server` 的确定性单测与集成回放，覆盖：
    - `F3-C`：契约解耦（`writeScope` vs 托管可续写）、旧只读记录防自动提权、同一托管子线程多轮追问返工（新任务/运行关联不覆盖旧成果、复用 L0 `steer`/排队）、受权按需分段读上下文（`C7`）、父归属按线程+消费 Run 校验；
    - `F5-A`：两档权限边界（`read-only` / `workspace-write`，目录窄写与越权返 `scope_not_enforceable`）、`interactionMode` 指定/继承、同 checkout 单活跃写 Run 互斥、可写开发任务免只读违规与只读任务继续双层指纹验真；
    - `F2-C`：`agent_targets` 目标发现、`agent_spawn` 默认继承调用方 + `role`/`title`/`writeScope`、协作开关持久化与普通单人对话零挂载、三驱动静态指引与 MCP 实调可达校验；
    - `F1-C`：`agent_ps` 精确非阻塞查询、结算终答与产物引用留存、N:1 多任务合并唤醒与增量撤回、`readAt` 严格确认与 `interrupted_rereadable` 重读转 `consumed`、无挂起工作独占会话主动释放、`deleteThread` 级联清理无孤儿。

## 设计与分析索引

- 里程碑验收口径：[docs/milestones/M1.7.md](../../milestones/M1.7.md)
- 能力验收矩阵：[docs/architecture/09-subagent-matrix.md](../../architecture/09-subagent-matrix.md)
- 编排底座规范：[docs/architecture/09-orchestrator.md](../../architecture/09-orchestrator.md)
- 架构决策记录：[docs/decisions/0024-general-subagent-delegation.md](../../decisions/0024-general-subagent-delegation.md)

## 开发前四项检查

1. **归属与模块化边界**：
   - **契约层（`packages/contracts/src/runtime/`）**：在 `delegation.ts` 与 `thread.ts` 中解耦文件可写范围（`writeScope: "read-only" | "workspace-write"`）与托管子线程可续写能力；在 `thread-input.ts` 扩展 N:1 委派批次通知元信息；在 `thread-contract.ts` 增补受权分段读、追问与 `deleteThread` 契约。
   - **策略与执行层（`apps/server/src/runtime/policy-resolver.ts`、`run-dispatch.ts`、`attempt-state.ts`）**：泛化 `resolveDelegationPolicy` 落地两档权限与 `interactionMode`；在派发/认领入口实施同 checkout 单活跃写 Run 互斥；按 `writeScope` 分流双层只读指纹验真；结算释放 lease 后对无挂起工作的线程主动 `closeIdleSession`。
   - **统一门面与 MCP 层（`apps/server/src/runtime/orchestration-facade.ts`、`apps/server/src/mcp/`、`apps/server/src/providers/`）**：新增 `listTargets()` / `sendFollowUp()` / `readThreadSegment()`；保持 6–7 个精简合规直挂小工具（`agent_targets`、`agent_spawn`、`agent_ps`、`agent_read_result`、`agent_send`、`agent_read_thread`、`agent_kill`）；同步补齐 Pi 与 Antigravity 的 `staticInstructions` 注入。
   - **持久化与账本层（`apps/server/src/persistence/runtime/`）**：通过 Drizzle SQLite migration 扩展委派字段（`writeScope`、`role`、`title`、结算结果摘要/引用）、移除 `thread_inputs` 1:1 `delegation_id` 唯一限制以支持 N:1 合并唤醒、持久化线程协作开关、实现 `deleteThread` 外键顺序级联清理。
2. **关键接缝与状态变化**：
   - **旧只读记录不自动提权**：历史 `readOnly = true` 且无新托管写范围标记的记录继续按 `writeScope = "read-only"` 与原只读语义处理；原生只读观察线程在网关继续拒绝续写。
   - **同一子线程多轮追问**：对托管子线程追加指令时，创建新的 `delegations` 行绑定新 `boundRunId` 与同一 `childThreadId`，保留旧委派记录与旧成果不可变；忙时按 L0 契约走 `steer`（支持且允许时）或 `queue`（不可插话返 `Runtime:SteerUnavailable` 不静默转投）。
   - **合并唤醒与交付确认**：父队列存在未派发（`queued`）的 `delegation_result` 输入时合并追加新结算委派，保留各委派独立身份；单个取消仅从批次移除，批次空才撤回输入。`markDelegationConsumed` 必须要求 `readAt IS NOT NULL`，且 `interrupted_rereadable` 在后续父 Run 重读并成功结束后可正常推进至 `consumed`。
   - **独占会话释放前置条件**：必须在结算期稳定留存终答/产物引用，再于无挂起工作时调用 `closeIdleSession`，避免释放会话后读取退化为 `artifact_unreadable`。
3. **旧路径同波次退役**：
   - `F3-C`：移除 `delegation.ts` 的 `readOnly: z.literal(true)` 硬编码与 `queue-store.ts:100` 对托管子线程一刀切抛 `Runtime:QueueConflict` 的旧拦截；
   - `F5-A`：同波次移除 `orchestration-facade.ts:135`、`delegation-store.ts:276,329`、`run-dispatch.ts:62` 三处强锁 `read-only` 的旧路径；
   - `F2-C`：替换 `mcp-session-registry.ts:6-10` 只读复核专用静态指引与内存孤立开关；校准 `orchestration-tools.ts:35` 的纸面 500B 限制，改为精简合规 Schema + 驱动实调验证；
   - `F1-C`：移除 `thread_inputs` 1:1 唯一通知假设与未校验 `readAt` 的消费核销旧逻辑。

---

## 实施步骤

### 切片 1：F3-C（契约解耦、托管追问与受权分段读上下文）
1. 在 `packages/contracts/src/runtime/delegation.ts` 与 `thread.ts` 引入 `writeScope`（`"read-only" | "workspace-write"`）与托管可续写字段，保留旧只读字段向后兼容且不自动提权。
2. 调整 `workspace-store.ts`、`queue-store.ts`、`runtime-host.ts` 网关拦截逻辑：原生只读线程继续拒写，托管子线程允许父级与用户追问（复用 L0 `steer` / `queue` / `Runtime:SteerUnavailable`）。
3. 解除 `delegation-store.ts` 与 `queue-store.ts` 的单子线程单委派限制：在 `OrchestrationFacade` 新增 `sendFollowUp`（父级/用户向既有托管子线程追加指令，创建新 `delegation` + 新 `boundRunId` 关联，不覆盖旧记录）与 `readThreadSegment`（受权按需分段读线程消息/活动，`C7`）。
4. 核对父归属校验按 `(parentThreadId, currentRunId)` 验权，不将历史委派归属绑死到单驱动实例。
5. 编写确定性测试并通过 `pnpm run check && pnpm test`。

### 切片 2：F5-A（两档权限边界与共享工作区开发执行）
1. 在 `apps/server/src/runtime/policy-resolver.ts` 实现 `resolveDelegationPolicy`：仅开放 `read-only` 与 `workspace-write` 两档，目录窄写或高于父会话权限返 `scope_not_enforceable`；支持指定或继承 `interactionMode`。
2. 在 `orchestration-facade.ts`、`delegation-store.ts`、`run-dispatch.ts` 移除硬锁 `read-only`，接入两档策略解析并透传真实 `parentRuntimeMode` 与 `interactionMode`。
3. 实现同 checkout 单活跃写 Run 互斥：同一 checkout 存在活跃可写 Run（父或子）时拒绝启动第二个写 Run；只读 Run 免写互斥可并发。
4. 在 `attempt-state.ts` 与 `orchestration-facade.ts` 按 `writeScope` 分流结算验真：只读任务继续双层指纹验真；可写开发任务允许合法改码/跑检查/提交，不标只读违规。
5. 编写确定性测试并通过 `pnpm run check && pnpm test`。

### 切片 3：F2-C（目标发现、自主派发与跨驱动实调对齐）
1. 在 `runtime-host.ts` 注入 `ProviderRegistry.listSnapshots`，于 `OrchestrationFacade` 新增 `listTargets()`，并在 MCP 注册 `agent_targets`（`C1`）。
2. 扩展 `agent_spawn` 支持可选 `target`（省略继承调用方，`C3`）、`role`、`title`（`C4`）、`writeScope`、`interactionMode`；同时注册 `agent_send` 与 `agent_read_thread`，锁定 6–7 个固定顺序小工具与精简合规 Schema。
3. 持久化线程级协作开关，解耦“必须带 `delegationTarget` 才挂载 MCP”限制（`B1`），更新通用静态指引，严格保持普通单人对话零挂载。
4. 补齐 Pi（`orchestration-extension.ts` / `session.ts`）与 Antigravity（`runtime.ts`）的 `staticInstructions` 注入与工具描述，完成 Codex / Pi / Antigravity 实调验证（`B3`/`C2`）。
5. 编写确定性测试并通过 `pnpm run check && pnpm test`。

### 切片 4：F1-C（单层异步交付、合并唤醒、会话释放与线程删除）
1. 扩展 `agent_ps`（`D6`）支持按 `handle` / `delegationId` / `boundRunId` 精确非阻塞查询，补齐返回字段。
2. 结算期留存终答正文与真实产物引用（`F1`），防止子会话关闭后读回退化为 `artifact_unreadable`。
3. 通过新 Drizzle migration 改造 `thread_inputs` 支持 N:1 合并唤醒（`F2`），实现 `notify()` 合并追加与 `withdraw()` 按单委派增量剔除。
4. 补严 `markDelegationConsumed`（`F3`）：要求 `readAt IS NOT NULL`，支持合并批次确认及 `interrupted_rereadable` 重读后推进到 `consumed`。
5. 在 `attempt-state.ts` / `runtime-host.ts` 结算后检查无挂起工作并主动调用 `closeIdleSession`（`F6`）。
6. 在 `threadsContract` / `routers.ts` / `runtime-host.ts` / `workspace-store.ts` / `delegation-store.ts` 新增 `deleteThread`（并补齐 `archive` 对活跃委派的处置），事务外取消回收活跃子委派与独占会话，撤回未交付通知并按外键顺序清理关联表（`F7`）。
7. 编写确定性并发/恢复/清理测试并通过 `pnpm run check && pnpm test`。

---

## 验收与旅程映射

- **变更与验收条款**：[M1.7.md F1/F2/F3/F5](../../milestones/M1.7.md) & [09-subagent-matrix.md](../../architecture/09-subagent-matrix.md) 中的 `A1`、`B1`、`B3`、`C1`–`C10`、`C12`、`D1`–`D2`、`D6`、`E1`、`F1`–`F7` → **旅程缺口**：4A 实页旅程待 Wave 3 F4-B（`#348`）接线时补齐 → **主验证位置**：各切片核心包确定性单测 + Codex/Pi/Antigravity 实调取证 + 独立只读 Verifier 审查 + `pnpm run check && pnpm test`。
