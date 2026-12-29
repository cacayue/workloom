---
type: dev-plan
issue: 62
milestone: M1.3
track: flow
code_status: merged
verify_status: verified
prs: [66]
updated_at: 2026-11-29
created_at: 2026-11-29
task_type: 跨端契约、持久化与交互重构
status: archived
---

# #62 清理 threads.status 并补齐线程收尾（Settled）全链路能力

所属 [Issue #62](https://github.com/cacayue/workloom/issues/62)（Open）。分支：`feat/issue-62-thread-settle`，工作树：`.worktrees/issue-62-thread-settle`，基线：`milestone/m1.3`（HEAD `82ae37a350774a89d101275682f802e725b049bf`，与当前 `dev` 一致）。依据：[运行架构](../../../architecture/02-runtime-and-providers.md) · [跨端 HTTP 规则](../../../handbook/workflows/cross-end-http-api.md) · [产品术语表](../../../product/glossary.md) · [UI 设计规范](../../../../ui-design/DESIGN.md)。

## 目标、边界与当前授权

**当前授权**：已获监督实施、提交推送及创建合入 `milestone/m1.3` PR 的授权，遵守 `4A` 边界（不新增、修改或删除任何测试文件，仅运行既有测试与隔离实测）；合入与关闭 Issue 保留交由人工审查确认。

**目标**：彻底删除当前未使用的 `threads.status`（`'active' | 'archived'`）枚举，改为单一正交可空时间戳 `settled_at`，打通「收尾会话（Settle） / 取消收尾（Unsettle） / 发消息自动唤醒 / 空闲 Provider 会话回收」的数据库、契约、Host 运行时与桌面工作台闭环，使侧边栏 `Settled` 分区具备真实可用的交互与语义。

**不包含项**：
- 不保留 `archived` / `archived_at` 硬归档模型；当前为测试阶段，不做旧本地测试 SQLite 库历史数据兼容。
- 不实现置顶（`pinned_at`）、延后（`snoozed_until`）或按天数自动收尾调度（未来需要时可按单列 `ADD COLUMN` 正交扩展）。
- 不修改现有测试文件，不引入新的状态同步协议（复用现有 `threadUpdated` 事件与 4s 列表轮询 + 快照回写）。

## 1. 持久化与 Drizzle 迁移（`apps/server`）

[现有 Schema](../../../../apps/server/src/persistence/runtime/schema.ts) 中 `threads` 表包含未接通写入路径的 `status` 列与 `thread_status` 检查约束。[现有历史迁移](../../../../apps/server/drizzle)已合入 `dev`，不篡改历史 SQL，新增一条 Drizzle 迁移重建 `threads` 表。

| 对象 | 变更内容 |
| --- | --- |
| `threads` 表 | 移除 `status` 列与 `check("thread_status", ...)`；新增可空列 `settled_at TEXT NULL`（`NULL` = 活跃，`NOT NULL` = 已收尾 ISO-8601 UTC 时间戳）。 |
| `threads_list` 索引 | 改为 `index("threads_list").on(t.settledAt, sql\`updated_at DESC\`, sql\`id DESC\`)`，同时保留 `threads_key_present` 与 `thread_scope` 约束。 |
| `sqliteRuntimeStoresLayer.createThread` | [sqlite-runtime-stores.ts](../../../../apps/server/src/persistence/runtime/sqlite-runtime-stores.ts) 新建线程改为写入 `settledAt: null`，不再写 `status: "active"`。 |
| `threadEvents` 兼容性防护 | [thread-read-store.ts](../../../../apps/server/src/persistence/runtime/thread-read-store.ts) `changes()` 读取旧 `threadUpdated` 事件时，除检查 `latestProvider === undefined` 外同步检查 `settledAt === undefined`，命中则返回 `{ resyncRequired: true }`，避免脏测试库事件解码失败。 |

- **迁移策略**：使用 `pnpm --filter @workloom/server exec drizzle-kit generate` 生成新迁移并核对 SQL（SQLite 重建 `threads` 表去掉 `status`、新增 `settled_at TEXT`，外键引用方 `thread_provider_bindings` / `runs` / `command_receipts` / `thread_events` 关系不变）。空库启动验证后执行 `PRAGMA foreign_key_check`；验收前如本地存在旧测试库直接清理重建。
- **注意边界**：`projects.status`（`'active' | 'archived'`）属于项目生命周期，不在本次清理范围内，保持原样。

## 2. 跨端契约与 HTTP / oRPC 签名（`packages/contracts`）

遵循仓库 C12 规范（契约源码禁用 `.optional()` / `.default()` / `.transform()` / `.readonly()`，可选键统一用 `.exactOptional()`），从 [thread.ts](../../../../packages/contracts/src/runtime/thread.ts) 与 [thread-contract.ts](../../../../packages/contracts/src/runtime/thread-contract.ts) 单源定义：

1. **线程模型变更**：删除 `threadStatusSchema` 与 `ThreadStatus`；`threadFields` 移除 `status`，新增 `settledAt: z.iso.datetime({ offset: true }).nullable()`。`ThreadSummary` 经由 `threadSchema` 自动继承 `settledAt: IsoDateTime | null`，无需重复声明。
2. **路由与签名**：

| Procedure | HTTP | 入参 | 成功响应（200） |
| --- | --- | --- | --- |
| `threads.list` | `GET /api/threads` | `query: { settled?: "true" \| "false", limit?: "1".."500" }` | `ThreadSummary[]`（省略 `settled` 返回全部线程，按 `updatedAt DESC, id DESC` 排序；默认 `limit = 100`） |
| `threads.settle` | `POST /api/threads/{threadId}/settle` | 路径 `threadId`，无 body（`z.undefined().exactOptional()`） | `ThreadSummary`（`settledAt` 为非空 ISO-8601 时间戳） |
| `threads.unsettle` | `POST /api/threads/{threadId}/unsettle` | 路径 `threadId`，无 body（`z.undefined().exactOptional()`） | `ThreadSummary`（`settledAt: null`） |

3. **错误响应映射**（[runtime-errors.ts](../../../../apps/server/src/runtime/runtime-errors.ts) · [error-mapper.ts](../../../../apps/server/src/transport/http/error-mapper.ts)）：

| HTTP | 稳定错误码 | 含义与文案 |
| --- | --- | --- |
| 404 | `Thread:NotFound` | 线程不存在（`settle` / `unsettle` 共用现有映射）。 |
| 409 | `Thread:BusyCannotSettle` | 线程存在 `queued` / `running` Run 或未释放的待核对 Attempt，拒绝收尾；文案「当前对话仍在运行或待核对，请先停止或核对后再收尾。」 |

4. **报文示例**：
   - `POST /api/threads/t1/settle`（空闲线程）→ `200`：`{ "id": "t1", "title": "梳理接口", "projectId": null, "worktreeId": null, "settledAt": "2026-11-29T05:10:00.000Z", "createdAt": "...", "updatedAt": "2026-11-29T05:10:00.000Z", "block": null, "latestProvider": "codex" }`
   - `POST /api/threads/t1/settle`（运行中线程）→ `409`：`{ "error": { "code": "Thread:BusyCannotSettle", "message": "当前对话仍在运行或待核对，请先停止或核对后再收尾。" } }`
   - `POST /api/threads/t1/unsettle` → `200`：同上 `ThreadSummary`，`settledAt: null`。
   - `GET /api/threads?limit=500` → `200`：空库返回 `[]`，非空返回含 `settledAt` 的全部线程摘要数组。

## 3. 后端状态机、事务与空闲会话回收（`apps/server`）

**核心不变量**：`settledAt` 与 `Run` / `Attempt` 执行生命周期正交，由一条状态守卫约束——**仅当 `evaluateThreadSendBlock` 返回 `null` 时才允许置为已收尾**；任何新消息受理都会在同一事务内将 `settledAt` 清零。

| 路径与文件 | 具体行为 |
| --- | --- |
| `ThreadReadStore.list`（[runtime-ports.ts](../../../../apps/server/src/runtime/runtime-ports.ts)、[thread-read-store.ts](../../../../apps/server/src/persistence/runtime/thread-read-store.ts)） | 入参由 `{ status: ThreadStatus, limit, after? }` 改为 `{ settled?: boolean, limit, after? }`；`settled === undefined` 不过滤，`true` 用 `isNotNull(threads.settledAt)`，`false` 用 `isNull(threads.settledAt)`。 |
| `settle` 写事务（新增于线程写仓储或 `workspace-store.ts` / 独立 `thread-lifecycle-store.ts`） | `BEGIN IMMEDIATE` 内：① 查线程，不存在抛 `Thread:NotFound`；② 复用 `evaluateThreadSendBlock` 检查活跃 Run 与 `lostAt IS NOT NULL` Attempt，若 `block !== null` 抛 `Thread:BusyCannotSettle`；③ 若 `row.settledAt !== null`，幂等直接返回 `threadSummary(db, row)`（不刷 `updatedAt`、不发重复事件）；④ 否则更新 `settledAt = at, updatedAt = at`，写 `threadUpdated` 事件并返回最新 `ThreadSummary`。 |
| `unsettle` 写事务 | `BEGIN IMMEDIATE` 内：① 查线程，不存在抛 `Thread:NotFound`；② 若 `row.settledAt === null`，幂等直接返回 `threadSummary(db, row)`；③ 否则更新 `settledAt = null, updatedAt = at`，写 `threadUpdated` 事件并返回最新 `ThreadSummary`。 |
| 发消息自动唤醒（[runtime-store.ts](../../../../apps/server/src/persistence/runtime/runtime-store.ts)） | `commands.accept` 在同一写事务中记录 `const woke = thread.settledAt !== null`；`db.update(threads)` 置 `settledAt: null`（连同 `title`、`updatedAt: at`）；当 `firstMessage || woke` 时追加 `threadUpdated` 事件，保证快照与增量订阅立刻感知唤醒。 |
| 空闲 Provider 会话回收（[session-manager.ts](../../../../apps/server/src/runtime/session-manager.ts)、[run-executor.ts](../../../../apps/server/src/runtime/run-executor.ts)） | 在 `ProviderSessionManagerShape` 与 `RunExecutorShape` 新增 `closeIdleSession(threadId)`：在 `Semaphore.withPermit(lockFor(state, threadId), ...)` 持锁区间内二次检查 `if (!current || current.owner) return`，仅当无活动 Attempt 租约时删除映射并关闭 `Scope`。绝不误杀并发新启动的 Run。 |
| `RuntimeHost` 与路由接入（[runtime-host.ts](../../../../apps/server/src/runtime/runtime-host.ts)、[routers.ts](../../../../apps/server/src/transport/http/routers.ts)） | 新增 `host.settle(threadId)` 与 `host.unsettle(threadId)`，均先执行 `authorizeMutation(threadId)`。`settle` 在 SQLite 提交后以尽力清理方式调用 `executor.closeIdleSession(threadId)`（回收异常只记日志，不覆盖已提交的收尾结果）。`routers.ts` 接入 `threads.list`、`threads.settle`、`threads.unsettle`。 |

## 4. 桌面端交互与分层落点（`apps/desktop`）

严守仓内 C11 单向依赖边界（`api/` → `features/thread/` → `components/workbench/`，禁止逆向导入）：

| 层级与文件 | 具体变更 |
| --- | --- |
| API 封装（[api.ts](../../../../apps/desktop/src/features/thread/api.ts)） | 移除 `ThreadStatus` 导入；`threads.list(signal)` 改为单次调用 `api.threads.list({ query: { limit: "500" } }, { signal })`；新增 `threads.settle(id)` 与 `threads.unsettle(id)`。 |
| 列表索引与变更（[thread-index.ts](../../../../apps/desktop/src/features/thread/thread-index.ts)） | 删除 `Promise.all([active, archived])` 双请求，改为单次拉取；`threadStatus` 文案由「已归档」改为「已收尾」；新增 `settle(id)` / `unsettle(id)` 异步操作（维护按线程粒度的 `settlingId` / 错误提示，成功后立即 `recordThread(updated)` 并失效 `listKey`）。 |
| 侧边栏分区与单行收尾区（[thread-sidebar.tsx](../../../../apps/desktop/src/components/workbench/thread-sidebar.tsx)） | 严格去重分组：`row.block` → `Working`，否则 `row.settledAt !== null` → `Settled`，其余 → 主列表。主列表卡片外层改为语义合规的 `<div className="group relative">`（避免 `<button>` 嵌套），hover/focus-within 右上展示 `Check` 图标按钮（「收尾会话」）；`Settled` 抽屉改单行紧凑弱化行（标题 + 弱化时间/项目提示），hover/focus-within 展示 `Undo2` 图标按钮（「取消收尾」）；点击行仍可打开标签查看历史或发消息。 |
| 工作台壳层与标签联动（[workbench-shell.tsx](../../../../apps/desktop/src/components/workbench/workbench-shell.tsx)） | 首屏自动选默认对话与 `returnToConversation` 改为按 `row.settledAt === null` 筛选活跃线程。收尾成功回调 `handleSettle(id)`：若该线程在当前打开标签中，顺手调用现有 `handleCloseTab(id)`（自动遵守“至少保留一个标签/新建空白对话”约束）。 |
| 对话页与唤醒体验（[Threads.tsx](../../../../apps/desktop/src/features/thread/Threads.tsx)） | 移除 `canSend` 中的 `thread.status === "active"` 拦截，允许已收尾线程直接输入发送并自动唤醒。当 `thread?.settledAt !== null` 时在对话流顶部渲染轻量提示条（文案「该会话已收尾，发送新消息将自动恢复活跃」+「取消收尾」按钮）；空闲且未收尾时提供便捷「收尾会话」触发入口（运行中或待核对时禁用并给出提示）。发送受理后 `refresh()` 回写快照，触发 `onSnapshot` 立刻将线程迁出 `Settled`。 |

## 5. 术语与架构文档同步

| 文档 | 修改点 |
| --- | --- |
| [glossary.md](../../../product/glossary.md) | 第 12 行 `已归档（Settled）` 改为 `已收尾（Settled）`，更新定义为「用户将空闲线程收尾以移出主列表并回收空闲运行会话，可随时取消收尾或发送新消息自动恢复」。 |
| [02-runtime-and-providers.md](../../../architecture/02-runtime-and-providers.md) | 第 178 行同步 `Settled` 规则：收尾仅允许空闲线程（运行中与待核对拒绝收尾），收尾释放空闲 Provider 会话，关闭标签不停止 Run。 |
| [DESIGN.md](../../../../ui-design/DESIGN.md) | 第 100 行补充 `Settled (N) >` 已收尾区单行紧凑样式与悬停恢复；第 235 行区分「关闭工具面或标签不停止执行」与「运行中线程须先停止再收尾」。 |

## 6. 实施顺序、验收与回退条件

| 步骤 | 改动对象 | 验证命令 | 预期结果与放行条件 | 回退条件 |
| --- | --- | --- | --- | --- |
| 1. 契约与 Schema 迁移 | `packages/contracts/src/runtime/{thread,thread-contract}.ts`、`apps/server/src/persistence/runtime/schema.ts`、新增 Drizzle 迁移 | `pnpm --filter @workloom/contracts run typecheck && pnpm --filter @workloom/server exec drizzle-kit generate` | 契约无 C12 违规；生成单一新迁移，旧迁移文件零改动；空库迁移与 `PRAGMA foreign_key_check` 通过。 | 迁移重建表破坏外键或改动历史迁移目录时立即撤销迁移文件重生成。 |
| 2. 后端仓储、会话回收与路由 | `apps/server/src/persistence/runtime/*`、`apps/server/src/runtime/{runtime-ports,runtime-errors,session-manager,run-executor,runtime-host}.ts`、`apps/server/src/transport/http/routers.ts` | `pnpm --filter @workloom/server run typecheck && pnpm --filter @workloom/server run build` | 类型检查与构建全绿；`settle`/`unsettle`/`list`/自动唤醒与 `closeIdleSession` 接通。 | 若 `closeIdleSession` 引入锁顺序反转风险，回退为仅在无 `owner` 且不回调 `onSessionBroken` 的同步检查路径。 |
| 3. 桌面端 API、状态与交互 | `apps/desktop/src/features/thread/{api,thread-index,Threads}.tsx`、`apps/desktop/src/components/workbench/{thread-sidebar,workbench-shell}.tsx` | `pnpm --filter @workloom/desktop run typecheck && pnpm --filter @workloom/desktop run build` | 类型检查与构建通过；无 C11 逆向导入；无嵌套按钮 DOM 违规。 | 若收尾关标签与空白对话兜底产生焦点跳动，先保留标签关闭委托给现有 `handleCloseTab` 不新增状态分支。 |
| 4. 术语与文档同步 | `docs/product/glossary.md`、`docs/architecture/02-runtime-and-providers.md`、`ui-design/DESIGN.md` | 人工逐条核对链接与术语一致性 | 三处文档均已统一为「已收尾（Settled）」及忙态禁收尾规则。 | 无。 |
| 5. 全仓回归与运行实测 | 全工作树 | `pnpm run check && pnpm test` + 隔离 Host HTTP 冒烟（`list` / `settle` 200 & 幂等 / 忙态 `409` / `unsettle` / 发消息自动唤醒）+ 桌面深浅主题交互验收 | `check`（conventions、lint、knip、typecheck、build、guidance）与既有 9 个测试文件全部通过；AC1–AC6 逐项有可观察证据。 | 任一检查或 AC 失败不提交、不宣称完成，定位修复后整组重验。 |

**Test Selection**：
- **默认（4A，无测试写入授权）**：原样运行既有 `pnpm test` 并做隔离 Host HTTP 冒烟与桌面端交互取证，**不新增、修改或删除任何测试文件**；未覆盖的竞态边界（如 `settle` 后并发新 Run 与 `closeIdleSession` 竞争）在验证记录中明确标明证据层级。
- **若另获测试写入授权（4B）**：按最小增量仅补充三组单测：① SQLite `settle / unsettle / 409 Thread:BusyCannotSettle / 幂等`；② `commands.accept` 受理已收尾线程自动清零 `settledAt` 并追加 `threadUpdated`；③ `ProviderSessionManager.closeIdleSession` 空闲回收与活动租约保护（有 `owner` 时不关闭）。

## 7. 坐标与当前状态

- Issue：[cacayue/workloom#62](https://github.com/cacayue/workloom/issues/62)（Milestone：`M1.3: Pi 驱动与基础工具`；Labels：`track:flow`, `type:refactor`, `state:in-progress`）
- 工作树：`/home/cacayue/Workspaces/MyAgent/.worktrees/issue-62-thread-settle`
- 分支：`feat/issue-62-thread-settle`（起点 `milestone/m1.3` @ `82ae37a3`）
- 计划状态：`archived`（已通过 [PR #66](https://github.com/cacayue/workloom/pull/66) Squash 合入 `milestone/m1.3` @ `feac0a3d`，工作树与本地/远端分支已清理，Issue #62 已关闭）
