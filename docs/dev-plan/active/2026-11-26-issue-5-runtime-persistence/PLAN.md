---
type: dev-plan
issue: 5
milestone: M1.1
track: flow
code_status: merged
verify_status: pending-e2e
prs: [44]
updated_at: 2026-11-27
created_at: 2026-11-26
task_type: 架构实施
status: in-progress
---

# Host 持久化、消息受理与原生回合回读

所属 [Issue #5](https://github.com/cacayue/workloom/issues/5)。本计划切片均由 #5 授权实施（不另建子 Issue）；#5 当前 open。截至 2026-11-26 的实际进度：`01`–`07`、`09`（`attempt.ts` 单一契约）及旧 `run-executor.test.ts` 契约迁移均已落地，切片 `10` 也已按 [ADR 0008](../../../decisions/0008-host-dual-sqlite-and-layer-boundaries.md) 落地：主库定名为 `host-state.db`，SQLite、Runtime Store 与 Host 通过 Layer 装配。仅剩 `08`（桌面真实回读及对应 HTTP 路由接入）。[#9](https://github.com/cacayue/workloom/issues/9) 与 [#10](https://github.com/cacayue/workloom/issues/10) 于编制时均为 closed / not planned，不作为实施授权或验收证据。

## 起点与边界

当前源码：[SQLite 初始化](../../../../apps/server/src/persistence/sqlite.ts)采用 `node:sqlite` + Drizzle 迁移管理 7 张表（threads / thread_provider_bindings 管身份和绑定；runs / attempts 管执行；command_receipts / outbox_dispatches 管受理与派发；thread_events 供游标回读）。[Store](../../../../apps/server/src/persistence/runtime/runtime-store.ts) 与同目录仓储已实现 4 组[窄接口](../../../../apps/server/src/runtime/runtime-ports.ts)，[RunExecutor](../../../../apps/server/src/runtime/run-executor.ts) 已迁移至 `RuntimeExecutionStore`，[Host](../../../../apps/server/src/main.ts) 与 [RuntimeHost](../../../../apps/server/src/runtime/runtime-host.ts) 已装配启动对账、Outbox 消费者、快照/核对用例与 Provider，仅 HTTP 发送/回读/解除路由留待切片 `08` 开放。

实施依据：[仓储与迁移所有权](../../../architecture/01-technology-stack.md#host-数据库与领域仓储)、[运行与核对契约](../../../architecture/02-runtime-and-providers.md#发送原生回合与待核对)。按架构正文的目标目录采用 Drizzle，从空库建立初始结构。不重写 Codex 客户端，不实现自动续跑、Pi 或 Knowledge。旧版 Run/Attempt 和行映射仅代表当前代码，不作为新契约的默认值。

## 表与契约调整要点（相对当前 7 张表）

保持 7 张物理表不变（首跑不建独立 `1:N ProviderTurn` 表）。Runtime 定义 4 组同步普通 TS 窄接口（`SendCommandStore`、`ThreadReadStore`、`RuntimeExecutionStore`、`ReconciliationStore`），由同一 Drizzle SQLite 适配器实现；Effect 留在 `RunExecutor` 边界与 `main.ts` 的 Scope 连接生命周期。Node 24 首选验证 `node:sqlite`（`DatabaseSync`）+ `drizzle-orm/node-sqlite` 精确锁版，不先引入 `better-sqlite3`。

| 表 / 对象 | 相对当前代码的调整 |
| --- | --- |
| `threads` | 实体字段保持不变；补充轻列表排序索引 `(status, updated_at DESC, id DESC)`，支撑桌面与未来移动端列表查询。 |
| `thread_provider_bindings` | 保持 `(thread_id, instance_id) -> provider_thread_id` 不变。 |
| `command_receipts` | 载荷指纹改为 `SHA-256(JSON.stringify([threadId, prompt]))`（剔除默认模型与重算 `policy`）；补 `thread_id` 列及指向 `runs(id)` 的外键。 |
| `runs` | 保持 `queued / running / succeeded / failed / cancelled` 5 态不变；新增每 Thread 活跃 Run 部分唯一索引（`WHERE status IN ('queued', 'running')`）；主存首次执行上下文 `first_context_json`（项目、checkout/分支/HEAD、实际模型与有效权限），不再只暂存在 Outbox。 |
| `attempts` | 旧 `status` 列整体由 `dispatch_kind` / `native_outcome` / `release_*` 三组列取代（01 先扩新证据形态，02/05 迁完调用方）；TS 侧旧 `Attempt` 五态联合与 `attempt-evidence.ts` 的重复定义同批退休，见切片 `09`。分清三组持久化字段：① 派发结果（`notSent`/`rejected` vs `possiblyDelivered`）与通道丢失证据；② 可空原生回合引用与观察（失败终态可带 `ErrorInfo`，区分 Host 观察时间与可空原生结束时间）；③ 显式人工确认解除记录（`at, actorId` 落盘，重开库不回弹锁死）。 |
| `outbox_dispatches` | 状态扩为 `pending / claimed / done / cancelled`（`recordIntent` 同事务置 `done` 表示派发已交接给 Attempt，启动对账作废遗留 `pending`/`claimed`）；仅保留驱动派发所需输入，首次上下文归 `runs`。 |
| `thread_events` | 改为每 Thread 连续序号 `PK(thread_id, seq)`（非全库 `AUTOINCREMENT`），与状态表同事务写低频生命周期事件，不逐 token 落 delta；裁剪只删连续前缀且至少保留最新一条，合法游标 `[lo - 1, hi]`，越界返回 `resyncRequired: true`。 |

## 按可验收垂直切片实施（10 切片 · 7 波次）

关键路径为 `01 → 02 → 03 → 05 → 06 → 10 → 08`；可并行窗口为 `03 ∥ 04`、`05 ∥ 07` 与 `06 ∥ 09`。“受理一次（03）”“启动一次（05）”“重启后不再启动（06）”分别独立取证。

```mermaid
flowchart LR
  S01["01 判定发送资格"] --> S02["02 打包空库重开"]
  S02 --> S03["03 幂等受理"]
  S02 --> S04["04 快照接续"]
  S03 --> S05["05 单次派发"]
  S05 --> S06["06 重启不重派"]
  S05 --> S09["09 契约收尾"]
  S03 --> S07["07 核对与解除"]
  S04 --> S07
  S06 --> S10["10 持久化与 Layer 解耦"]
  S07 --> S10
  S10 --> S08["08 桌面真实回读"]
```

| 切片与波次 | 阻塞依赖 | 交付范围 | 验收与门禁 |
| --- | --- | --- | --- |
| `01` · 发送资格判定（Wave 1） | None（可立即开工） | 扩展跨端契约与纯函数 `assess()`：定义 `Attempt` 证据模型（失败终态带可选 `ErrorInfo`）、回执、冲突/忙碌结果、轻列表/详情快照、游标事件与显式人工确认解除动作；Run 维持五态。 | 〔纯业务〕覆盖正常运行、`notSent`/`rejected`、确认丢失待核对、可归属终态、显式人工确认解除五类输入；观察时间不代填原生结束时间。五类分不清或客户端需解析文案时，不进数据库切片。 |
| `02` · 打包空库重开（Wave 2） | `01` | 核对 Node 24 与 `drizzle-orm/node-sqlite` 精确锁版兼容性；按目标目录编写 7 表 `schema.ts` 与 `CHECK`/索引（含 `runs` 活跃部分唯一索引、`thread_events` 复合主键），Drizzle Kit 生成初始 SQL；写事务统一 `BEGIN IMMEDIATE` 与 `busy_timeout`。 | 〔临时文件库＋打包产物〕从不同工作目录运行打包产物初始化临时空库，写入绑定、首次上下文与带原生引用的 Attempt，重开仍可读且不重复建表；迁移失败关闭已打开句柄、服务不监听、不覆盖或删除原文件。驱动或打包失败报告具体项，不悄悄换原生依赖。 |
| `03` · 幂等受理一次（Wave 3） | `02` | 实现 `SendCommandStore`（`lookup` + `accept`）：鉴权后先只读查回执，仅新命令事务外准备上下文；`BEGIN IMMEDIATE` 写事务内再次判重、调用 `01` 规则判待核对与判忙，原子写回执、Run、Outbox、状态事件与 `updated_at`。 | 〔临时文件库＋双连接〕指纹取 `SHA-256(JSON.stringify([threadId, prompt]))`；无权访问原 Thread 拒重放；同 ID 换线程或改正文报冲突；默认模型/策略变更或 checkout 失效不影响合法重放；双连接真实锁交错提交不同命令仅一受理、另一得稳定忙碌而非 `SQLITE_BUSY`；中途失败四类写入均不留；文件/Git/Provider I/O 不入写事务。 |
| `04` · 快照与游标接续（Wave 3） | `02` | 实现只读 `ThreadReadStore`（`list` / `snapshot` / `changes`）：轻列表按 `(status, updated_at DESC, id DESC)` 分页；单 Thread 状态与 `throughSeq` 同读视图；按 `(thread_id, seq)` 增量分页并支持超窗 `resyncRequired: true`；原生历史事务外按绑定按需直读。 | 〔临时文件库〕不持有执行器、不依赖 `03`；两线程交错写入各自序号连续不漏；裁剪连续前缀且保留最新一条后，合法区间 `[lo - 1, hi]` 准确放行，两端越界必返 `resyncRequired: true`；原生历史不可用如实显缺口。 |
| `05` · 单次原生派发（Wave 4） | `03` | 实现 `RuntimeExecutionStore` 正常派发与结算路径并迁移 `RunExecutor`：认领 Outbox、取租约、在 `recordIntent` 同事务写绑定/Attempt/事件并将 Outbox 置 `done`，提交后调 `startTurn`；区分明确拒绝与确认丢失；高频流式 delta 不逐 token 落库；旧 `Attempt.status` 联合的退休统一由切片 `09` 收口，本切片不改契约文件。 | 〔受控 Adapter＋临时文件库〕丢客户端回执重放仍仅一个 Run、一次 `startTurn`；意图事务失败启动次数为零；注入明确拒绝、启动确认丢失、正常终态、迟到事件均能准确区分且旧 Attempt 事件不结算新 Run。本切片不提前开放缺少启动对账的生产发送入口。 |
| `06` · 重启后不重派（Wave 5） | `05` | 接入配置的 Host 状态目录与 `main.ts` 装配：开库迁移后先执行 `recoverPreviousProcess` 启动对账（作废遗留 `pending`/`claimed` Outbox、结束无意图孤立 queued Run、独立扫描未终结 Attempt 补记 `hostRestart` 通道丢失），对账成功才开放受理与认领；停机逆序先停入口/认领再关执行资源与连接。 | 〔受控 Adapter＋文件库重开〕分别从遗留 `pending`、`claimed`、已记意图未写通道丢失（模拟崩溃）三个断点重开：新增启动次数均为零，不伪造原生结束时间，无意图不误锁待核对，原命令重放仅返原回执；对账失败不得开放服务。 |
| `07` · 核对与人工解除（Wave 4） | `03`、`04` | 实现独立写接口 `ReconciliationStore`（`recordObservation` / `confirmRelease`）：仅接受匹配原实例、原生 Thread 与已存 turn ID 或可验证关联键的终态；无可归属证据时支持经鉴权的显式人工确认解除并持久化 `at, actorId`。 | 〔临时文件库〕从已落库待核对事实起跑，不依赖 `05`/`06`；“同一原生 Thread 最新回合”不得自动解锁；人工解除后重开库仍保持已解除，原线程恢复受理、其他线程始终不受阻；后续迟到可归属终态仅补原生事实，不抹除解除记录与既有 `Run.failed`，不触发 Provider。 |
| `10` · 持久化与 Layer 解耦（Wave 5.5） | `06`、`07` | 按 [ADR 0008](../../../decisions/0008-host-dual-sqlite-and-layer-boundaries.md) 在 `08` 前完成基础设施解耦（零表变更）：泛化 `sqlite.ts`（`openSqliteDatabaseScoped`、`withWriteTx`/`withReadTx`、补齐 `synchronous = NORMAL` 与 `temp_store = MEMORY`）；定名主库 `host-state.db`；抽离 `HostStateDb`、`RuntimeStores` 与 `RuntimeHost` Effect `Context.Service`/Layer 及 `appendThreadEvent` 内部助手；清零 `runtime-host.ts` 对 `persistence/*` 的导入并收敛装配至 `main.ts`。 | 〔静态依赖＋构建＋已有验证〕`apps/server/src/runtime/` 下零 `persistence/*` 导入；`server` `typecheck`/`build` 与既有 `pnpm test` 通过；组合根停机逆序关库且主库迁移失败阻断启动。 |
| `08` · 桌面真实回读（Wave 6） | `10` | 桌面 Composer 重试沿用命令 ID；忙碌或待核对保留草稿并提供显式确认解除入口；刷新走快照与游标恢复，不重发命令；HTTP 路由经 `yield* RuntimeHost` 接入。 | 〔真实桌面＋真实只读 Codex〕跑通发送、运行中刷新与独立回读，保存实际 Run/Attempt/原生回合引用、启动次数与浏览器证据；断连待核对与人工解除单列验证，不以刷新通过或受控 Adapter 替代真实 Codex；缺环境授权时诚实记“未验”。 |
| `09` · 契约收尾（Wave 5） | `05` | 合并 `packages/contracts/src/runtime/attempt.ts` 与 `attempt-evidence.ts` 为单一 `attempt.ts`：一个领域只留一份 `AttemptId` + `Attempt` 定义；`RuntimeAttempt` 更名为 `Attempt`，与 `Run`/`Thread` 口径一致；`AttemptAssessment` 从跨端契约移入 `apps/server/src/runtime/send-eligibility.ts`（唯一消费者），跨端仅保留快照与事件。 | 〔纯类型〕`grep -rn "\bRuntimeAttempt\b" --include=*.ts packages/*/src apps/*/src` 无输出；`attempt-evidence.ts` 不存在；`@workloom/contracts` 不再导出 `AttemptAssessment`；`pnpm --filter @workloom/contracts typecheck`、`check:conventions`、`lint` 通过。旧执行器测试因新契约失败按测试边界原样保留并报告，不在本切片修复。 |

## Test Selection 与证据

已决项：`apps/server/src/runtime/__tests__/run-executor.test.ts` 已获授权迁移至 `RuntimeExecutionStore` 与单一 `Attempt` 证据模型。

切片 `01`–`07` 与 `09` 从仓库根运行 `pnpm exec vitest run <本切片实际测试文件>`（替换路径），使用 Vitest / `@effect/vitest`；状态规则用内存测试，初始化、双连接竞争（独立 worker/进程持锁）与重开用临时文件库，断连用可控协议事件，不依赖 `sleep`。开工先盘点共享工作区测试差量，勿擅自还原或覆盖。每切片落地前跑定向验证与 `pnpm run check`；集成汇合前跑 `pnpm test` 并组合验证“丢回执 → 丢启动确认或 Host 崩溃 → 独立客户端见待核对 → 重启零重派 → 可核对或人工解除”。切片 `08` 按真实 Host、Provider、浏览器分别记录结果。

验收锚点：首次受理后客户端未收到回执，重试仍只有一个 Run 和一次 `startTurn`；若 Provider 启动确认也丢失或 Host 崩溃重启，独立客户端看到待核对而非普通失败，重启后新增派发为零，且可通过可归属证据核对或显式人工确认解除阻止。核对与解除均不改写已经发生的 Host 编排故障。本计划不记录预期为通过。
