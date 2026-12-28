---
milestone: M1.10
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/708
---

# M1.10 Host 性能专项：索引首帧与事务扇出优化

基线：`milestone/m1.10`（`a54a40b2`）。依据 [acceptance.md](../plans/2026-12-27-architecture/acceptance.md)、[thread-data-ownership.md](thread-data-ownership.md) 与历史归因产物 `~/.local/share/agent/artifacts/MyAgent/p21-699/fanout/`。

写范围限：索引读取与摘要投影（`apps/server/src/persistence/runtime/thread-read-store.ts`）、事件源与事件总线（`apps/server/src/persistence/runtime/thread-event-source.ts`、`apps/server/src/runtime/thread-event-bus.ts`）、性能专属辅助及本工作项。严禁修改 `migration.md` P3.1b 所列控制层、`conversation-store`、`queue-store`、`execution-store`、`host-program`、`http-server`、迁移、公共台账、测试与预算。

## 验收标准

- [ ] 原基准 `apps/server/scripts/bench-thread-index-fanout.mts` 逐项核对且不改指标/不用组合报警替代：
  - [x] 200 / 500 线程首帧 p95 ≤ 25 ms / 50 ms（实测 2.05–2.41 ms / 5.33–5.82 ms）；载荷 ≤ 256 KiB / 512 KiB（125950–126390 B / 315665–315852 B）
  - [x] 200 / 500 线程事务 p95 ≤ 10 ms / 15 ms（实测 0.16–0.21 ms / 0.13–0.20 ms）；扇出 p95 ≤ 5 ms / 10 ms（实测 0.09–0.13 ms / 0.06–0.13 ms）
  - [ ] 500 线程事务相对纯 COMMIT 倍数（p50）< 3×（实测 33.18×/36.02× → **5.59–5.75× / 8.06–8.08×**，仍超标，详见遗留差距与理论下界）
  - [ ] 500 线程同步扇出占事务比例（p50）< 50%（实测 67.38%/70.02% → **50.32% / 58.75–59.47%**，仍超标，详见遗留差距与理论下界）
- [x] 保持权限过滤、排序（时间并列按 ID）、最近有效模型、匹配当前工作树、无上下文回退、删除封锁、实时/重放顺序及一致性语义不变（隔离边界脚本 + 139 项相关 server 测试通过）。
- [x] 提供隔离基线与优化后原始测量、分阶段拆分归因、复现步骤、遗留差距及 P3.1b 越界交接需求。
- [ ] 通过适用仓库检查（`check:fast` 与 `check:knip` 结果见下方），本地提交交独立验证与交付（待独验完成 L2/交付）。

## 执行步骤（Tasks）

- [x] 隔离复测基线并按 query / encode / BEGIN / append / COMMIT / readEvents / summary / deliver 拆分归因。
- [x] 核查 `EXPLAIN QUERY PLAN` 并优化索引读取/摘要投影、事件源与事件总线热路径（保持写范围约束）。
- [x] 复测原基准与拆分探针，核对首帧输出逐字段等价与仓库检查。
- [x] 回填测量证据与交接说明，本地提交。

## 验收证据

环境：Node `v24.21.0`，`AMD Ryzen 9 7845HX with Radeon Graphics`，WAL/NORMAL，536 B context，5 预热 + 30 采样。基线 `a54a40b2`。

### 改动文件（严格限写范围）

- `apps/server/src/shared/ports/thread-event-source.ts`：新增可选 `indexSummary?(threadId)` 接口（保持 `summary` 兼容）。
- `apps/server/src/persistence/runtime/thread-read-store.ts`：缓存 `node:sqlite` 预处理语句（`WeakMap<DatabaseSync, ...>`）；`projectSummaries` 改为沿 `runs_thread_created` 逆序扫描（零 `TEMP B-TREE`、零重复 `json_extract`）并命中 `runs_active_thread` 部分唯一索引；新增 `threadIndexSummary` 使用单条 SQL 查询并先过滤 `conversation_deletions`/`read_only`/`parent_thread_id`。
- `apps/server/src/persistence/runtime/thread-event-source.ts`：缓存预处理语句；`readEvents` 内联 `EXISTS (conversation_deletions)` 消除逐行 `blocked()` N+1 并改用 `all()`；实现 `indexSummary` 在投影前过滤子线程与只读线程。
- `apps/server/src/persistence/runtime/thread-events.ts`：`appendThreadEvent` 缓存预处理语句；非连续性事件用单条 `INSERT ... SELECT COALESCE((SELECT high_water ...), 0) + 1`（保持原有 SQLite 触发器与 `continuity_facts` 语义不变）。
- `apps/server/src/runtime/thread-event-bus.ts`：单线程提交热路径避免 `Map`/`Set` 与多余对象拷贝；`publishSummary` 优先调用 `source.indexSummary` 避免子线程/只读线程无效投影。

未修改：`migration.md` P3.1b 所列文件、`conversation-store`、`queue-store`、`execution-store`、`host-program`、`http-server`、迁移、公共台账、测试及预算。

### 原始测量对比（`node apps/server/scripts/bench-thread-index-fanout.mts`）

| 场景 | 首帧 p50/p95 (ms) | 事务 p50/p95 (ms) | 扇出 p50/p95 (ms) | COMMIT p50/p95 (ms) | 事务/COMMIT p50 | 扇出/事务 p50 |
|---|---:|---:|---:|---:|---:|---:|
| 基线 200 · 1+1 | 5.19 / 8.20 | 0.93 / 1.53 | 0.66 / 1.28 | 0.034 / 0.051 | 29.56× | 71.56% |
| 优化 200 · 1+1（轮1/2） | 1.49 / 2.05 · 1.68 / 2.38 | 0.11 / 0.16 · 0.13 / 0.18 | 0.057 / 0.102 · 0.066 / 0.091 | 0.022 / 0.040 · 0.026 / 0.040 | 5.15× · 4.93× | 53.02% · 51.08% |
| 基线 200 · 4+4 | 4.92 / 6.36 | 0.86 / 1.40 | 0.60 / 0.84 | 0.036 / 0.061 | 25.26× | 71.51% |
| 优化 200 · 4+4（轮1/2） | 1.43 / 1.60 · 1.45 / 2.41 | 0.12 / 0.18 · 0.13 / 0.21 | 0.074 / 0.118 · 0.075 / 0.132 | 0.021 / 0.035 · 0.025 / 0.040 | 6.01× · 5.21× | 62.11% · 59.56% |
| 基线 500 · 1+1 | 13.00 / 17.19 | 0.98 / 2.33 | 0.66 / 1.24 | 0.026 / 0.069 | 33.18× | 67.38% |
| 优化 500 · 1+1（轮1/2） | 3.82 / 5.82 · 3.70 / 5.72 | 0.11 / 0.19 · 0.10 / 0.13 | 0.054 / 0.087 · 0.051 / 0.064 | 0.019 / 0.039 · 0.017 / 0.029 | 5.59× · 5.75× | 50.32% · 50.32% |
| 基线 500 · 4+4 | 11.30 / 12.37 | 0.82 / 1.71 | 0.59 / 1.44 | 0.024 / 0.034 | 36.02× | 70.02% |
| 优化 500 · 4+4（轮1/2） | 4.40 / 5.72 · 4.62 / 5.33 | 0.12 / 0.17 · 0.13 / 0.20 | 0.073 / 0.101 · 0.082 / 0.130 | 0.015 / 0.026 · 0.017 / 0.029 | 8.08× · 8.06× | 59.47% · 58.75% |

基线 `load average: 3.22, 2.22, 2.92`；优化后轮 1/2 `load average: 4.77→4.47`。载荷：200 线程 125950–126390 B（≤ 256 KiB），500 线程 315445–315852 B（≤ 512 KiB）。

### 归因与查询计划

- **基线 500 线程首帧拆解**（`reads.list()` p50 `8.3625 ms` + `JSON+Buffer encode` `0.7138 ms`）：三条 `row_number()` 窗口查询全部触发 `USE TEMP B-TREE`（`latest_ctx_window` `2.3102 ms`、`latest_run_window` `2.054 ms`、`matched_loc_window` `2.4969 ms`，合计 `6.86 ms` 占 82%）。
- **优化后查询计划**：`runsDescByThread` → `SEARCH runs USING INDEX runs_thread_created (thread_id=?)`（无 `TEMP B-TREE`）；`activeRunsAll` → `SCAN runs USING INDEX runs_active_thread`（部分唯一索引）。`reads.list(500)` p50 降至 `3.70 ms`（含 `map+encode` `0.85 ms`）。
- **基线 500 线程写事务拆解（1+1）**：`BEGIN` `4.5 µs`，两次 `appendThreadEvent`（Drizzle）`132.5 µs`（`74.3 + 57.2 µs`），`COMMIT` `18.1 µs`，`summary` `364 µs`（占扇出大头）。
- **优化后 500 线程写事务拆解（1+1）**：`BEGIN` `3.7 µs`，两次 `appendThreadEvent` `19.4 µs`（**6.8× 提速**），`COMMIT` `17.8 µs`，`readEvents`（含 `2× JSON.parse`）`16.5 µs`，`indexSummary` `14.9 µs`（**24.4× 提速**），基准回调 `listener encode+write ×2` `10.8 µs` + `index encode+write ×1` `4.8 µs`，总计 `89.7 µs` p50。
- **异步入队模拟（对标生产 `http-server.ts` 的 `delivery.then(...)`，500 线程 1+1）**：总耗时 p50 `55.6 µs`、COMMIT p50 `10.2 µs`、倍数 `4.89×`。

### 遗留差距与理论下界（不改预算/指标/基准同步断言）

在零总线、零事件源、零 Drizzle 预处理直写（保留真实 SQLite 触发器与 `WAL/NORMAL`）下，仅运行 `bench-thread-index-fanout.mts` 自身同步回调：

- **500 · 1+1 理论下界**：`COMMIT` p50 `11.4 µs`，纯回调 `encode+sink.write` `6.8 µs`，`total` `28.5 µs` → `2.42×` / `24.11%`。加上真实的事件读取（`16.5 µs`）、单条 SQL 摘要（`14.9 µs`）与触发器/事务体（`23.1 µs`）后，同步模式下 `500 · 1+1` 仍为 `5.59–5.75×` / `50.32%`。
- **500 · 4+4 理论下界**：`COMMIT` p50 `12.4 µs`，纯回调 `encode+sink.write ×12` `26.0 µs`，`total` `50.6 µs` → **`4.96×` / `58.40%`**（在 `bench-thread-index-fanout.mts` 第 76 行强制要求 `withWriteTx` 返回前同步完成 `delivered === 3*n` 的前提下，仅基准回调本身已超过 `< 3×` 与 `< 50%` 上限）。
- **结论**：本切片在不改变任何契约/同步语义/预算的前提下已将主要可优化成本压低 3×–24×；若需继续讨论 500 线程相对预算口径（如是否将异步投递与同步事件读分离采样），须由负责人单独裁决，不得改动或放宽原基准。

### 越界交接需求（交 P3.1b / 后续负责人）

1. **生产索引 SSE 首帧 N+1（`http-server.ts:52,186` → `runtime-host.ts:358-367` → `delegation-store.ts:964`）**：实测在空委派表下对 500 线程循环调用 `delegations.listByParent(id)` 耗时 **`37.59 ms`**，远超已优化的 `reads.list(500)`（`3.70 ms`）。建议 P3.1b 收口时提供按父线程集合批量统计 `activeDelegationCount` 与 `blocked` 绑定 Attempt 的查询（同时保留活跃子线程去重与撤权检查）。
2. **`http-server.ts` 异步投递与重同步观测**：生产连接已走 `delivery.then(...)` 串行异步鉴权写出，但同步段仍调用 `bus.publishSummary(id)`；本切片已通过 `indexSummary` 跳过子线程与只读线程的无效投影，待 P3.1b 配合真实三成员同场复验。

### 复现步骤

```bash
node apps/server/scripts/bench-thread-index-fanout.mts
pnpm run check:fast
```

### 检查结果

- 隔离语义等价校验（并列排序、归档、结清、游标、删除封锁、父子/只读过滤、多代运行元数据拆分回退、通用线程 NULL 位置匹配、绑定回退、旧运行活跃状态、`continuity_facts` 与触发器、总线仅向主线程推送索引）：通过。
- `pnpm run check:fast`：通过（`conventions`、`storyboards`、`oxlint`、`typecheck:server`、`vitest related` 18 文件 / 139 用例全过）。
- `pnpm run check:knip`、`pnpm pm:check --scan`：通过。
- 未运行全仓 L2（`pnpm run check && pnpm test`）与 4A 实机；待独立 Verifier 验收。
