---
created_at: 2026-11-26
task_type: 架构实施
status: planned
---

# Host 持久化、消息受理与原生回合回读

所属 [Issue #5](https://github.com/cacayue/workloom/issues/5)。本轮只整理文档；下列步骤尚未执行。五个步骤均由 #5 授权实施；开工时 #5 须为开放状态，否则先新建或重开覆盖实际切片的 Issue 再动手。[#9](https://github.com/cacayue/workloom/issues/9) 与 [#10](https://github.com/cacayue/workloom/issues/10) 于编制时均为 closed / not planned，不作为实施授权或验收证据。

## 起点与边界

当前源码：[SQLite 初始化](../../../../apps/server/src/persistence/sqlite.ts)含手写建表 SQL。threads / thread_provider_bindings 管身份和绑定；runs / attempts 管执行；command_receipts / outbox_dispatches 管受理与派发；thread_events 供游标回读。[Store](../../../../apps/server/src/persistence/runtime-store.ts)已有判重与原子写入，[RunExecutor](../../../../apps/server/src/runtime/run-executor.ts) 已依赖 RunExecutionStore。[Host](../../../../apps/server/src/main.ts)已装配 Provider，但没有生产发送入口、Outbox 消费者或一致快照链路。

实施依据：[仓储与迁移所有权](../../../architecture/01-technology-stack.md#host-数据库与领域仓储)、[运行与核对契约](../../../architecture/02-runtime-and-providers.md#发送原生回合与待核对)。按架构正文的目标目录采用 Drizzle，从空库建立初始结构。不重写 Codex 客户端，不实现自动续跑、Pi 或 Knowledge。旧版 Run/Attempt 和行映射仅代表当前代码，不作为新契约的默认值。

## 表与契约调整要点（相对当前 7 张表）

保持 7 张物理表不变（首跑不建独立 `1:N ProviderTurn` 表），在 Drizzle `schema.ts` 与 `packages/contracts` 中落清以下差异：

| 表 / 对象 | 相对当前代码的调整 |
| --- | --- |
| `threads` | 实体字段保持不变；补充轻列表排序索引（如 `(status, updated_at)`），支撑桌面与未来移动端列表查询。 |
| `thread_provider_bindings` | 保持 `(thread_id, instance_id) -> provider_thread_id` 不变。 |
| `command_receipts` | 载荷指纹改为 `hash(threadId, prompt)`（剔除默认模型与重算 `policy`）；补 `thread_id` 列及指向 `runs(id)` 的外键。 |
| `runs` | 保持 `queued / running / succeeded / failed / cancelled` 5 态不变；新增每 Thread 活跃 Run 部分唯一索引（`WHERE status IN ('queued', 'running')`）；主存首次执行上下文（项目、checkout/分支/HEAD、实际模型与有效权限），不再只暂存在 Outbox。 |
| `attempts` | 移除旧版 `status = 'unknown'` 兜底；分清三组持久化字段：① 派发结果（明确未送出/确定拒绝 vs 可能已送达）与通道丢失证据；② 可空原生回合引用与观察（未确认不写原生结束时间）；③ 显式人工确认解除记录（落盘保存，重开库不回弹锁死）。 |
| `outbox_dispatches` | 状态扩为 `pending / claimed / done / cancelled`（供启动对账作废遗留记录）；仅保留驱动派发所需输入，首次上下文归 `runs`。 |
| `thread_events` | 重定位为轻量状态变更游标日志（与状态表同事务写低频生命周期事件，不逐 token 落 delta）；支持按 `afterSeq` 检测超窗并返回重同步标记。 |

## 按可验收切片实施

| 顺序与对象 | 改动范围 | 验收与门禁 |
| --- | --- | --- |
| 1 · contracts / runtime | 定义发送回执、稳定冲突/忙碌结果、轻列表与 Thread 详情快照、可判别的待核对原因及显式人工确认解除动作；Run 记录编排，Attempt 承载派发与可空原生回合观察（首跑不建独立 1:N ProviderTurn 表）。纯业务测试覆盖正常运行、确定未送达/明确拒绝、确认丢失、收到可归属结果、显式人工确认解除五种输入。 | 正常运行被误判、缺少人工解锁退路或客户端需解析字符串时，不接数据库。 |
| 2 · Drizzle / 空库初始化 | 核对锁定的 Node 与 Drizzle 驱动兼容性。按目标目录编写 Runtime schema，用 Drizzle Kit 生成初始 SQL，检查唯一约束（含 `runs` 上每 Thread 活跃 Run 部分唯一索引）与索引；写事务统一使用 `BEGIN IMMEDIATE` 与 `busy_timeout`。保存首次执行上下文、派发/通道证据及可空原生回合字段；`thread_events` 记录轻量状态变更游标。 | 从打包产物启动临时空库，写入绑定与回合后重开，记录仍可读且不重复建表。不从 Run.failed 推断原生终态，不虚构原生结束时间。初始化失败关闭连接、停止启动；不覆盖或删除已有文件。 |
| 3 · Runtime 受理及读侧 | 由 Runtime 定义 `SendCommandStore.accept`、`ThreadReadStore`（分轻列表与单 Thread 快照）及独立核对/解除写接口，Drizzle 适配器实现。两段判重（鉴权后先查回执，仅新命令事务外准备上下文，短写事务内二次原子判重/判忙/写回执+Run+Outbox+状态事件）。载荷指纹取 `hash(threadId, prompt)`，不含默认模型、重算策略与 checkout。支持 `afterSeq` 超窗返回重同步标记。 | 双连接制造真实锁交错提交不同命令只受理一个、另一方得稳定忙碌结果而非 `SQLITE_BUSY`；无权访问原 Thread 时重放被拒；同 ID 换 `threadId` 或改 `prompt` 报冲突；默认模型/策略变化或 worktree 失效后重放原命令仍返回原 Run；事务中途失败三项均不留；游标交错不漏事件且超窗正确触发回退快照。 |
| 4 · Host / 派发与恢复 | 使用配置的 Host 状态目录，开库迁移后先执行启动对账（作废遗留 `pending`/`claimed` Outbox、为遗留 `dispatching`/`running` Attempt 补记通道丢失且绝不重派），再装配队列、RunExecutor、实例 adapter 和路由；受理不直接派发，读侧不持有执行器。先落意图后调 `startTurn`，区分确定拒绝与确认丢失；高频流式 delta 不逐 token 落库。停机先停止受理和认领，再释放执行资源与连接。 | 受控 Adapter 分别模拟确定拒绝、已送达但回执丢失、未写通道丢失即重开（模拟崩溃遗留）、迟到事件。重开文件库仍能区分故障且绝不二次派发；原 Thread 拒绝普通新消息但支持独立核对写回与显式人工确认解除（解除后重开库仍保持已解除），重放仅返回回执，独立 Thread 不受阻；不能关联的原生证据不自动解锁。 |
| 5 · Desktop / 独立回读 | Composer 重试沿用命令 ID；忙或待核对保留草稿，待核对视图提供显式确认解除入口。用只读 Codex 回合跑通发送、运行中刷新和游标接续。断连核对单列，不把刷新通过计作中断恢复通过。 | 保存实际 Run/Attempt/原生回合引用、启动次数与浏览器回读；无真实 Provider 或环境授权时注明未验，不用模拟结果替代。 |

## Test Selection 与证据

步骤 1–4 从仓库根运行 `pnpm exec vitest run <本切片实际测试文件>`（替换路径），使用 Vitest / @effect/vitest；状态规则用内存测试，初始化、竞争和重开用临时文件库，断连用可控协议事件，不依赖 sleep。开工先盘点共享工作区测试差量，勿擅自还原或覆盖。集成后运行 `pnpm run check` 和 `pnpm test`；步骤 5 按真实 Host、Provider、浏览器分别记录结果。

验收锚点：首次受理后客户端未收到回执，重试仍只有一个 Run 和一次 startTurn；若 Provider 启动确认也丢失或 Host 崩溃重启，独立客户端看到待核对而非普通失败，不自动重派，且可通过可归属证据核对或显式人工确认解除阻止。核对仅更新能归属的原生事实，不改写已经发生的 Host 编排故障。本计划不记录预期为通过。
