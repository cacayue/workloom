---
milestone: M1.10
feature: foundation
status: done
ref: https://github.com/cacayue/workloom/issues/708
---

# M1.10 Host 性能专项：首帧读投影与批量计数（已按独验拆分）

基线：`milestone/m1.10`（`a54a40b2`）。依据 [acceptance.md](../plans/2026-12-27-architecture/acceptance.md)、[thread-data-ownership.md](thread-data-ownership.md) 与独验报告 `~/.local/share/agent/artifacts/Workloom/708/ind-660d9518/README.md`。

**范围变更说明**：保留 `41281955`、`660d9518` 历史，通过追加提交将相对基线 `a54a40b2` 的净差量收敛至：首帧读投影（`thread-read-store.ts`，不含 `threadIndexSummary`）、按页 `activeRun`、批量委派计数（`shared/ports/delegations.ts`、`delegation-store.ts`、`runtime-host.ts` 计数与 `list` 段、`thread-read.ts` `list` 段）与 HTTP 读取/首帧（`http-server.ts` `snapshot()`）；已撤出 `thread-events.ts`、`thread-event-source.ts`、`shared/ports/thread-event-source.ts`、`thread-event-bus.ts` 与 `threadIndexSummary`（事务与总线后续另行分派）。严守 `#710` 边界：未改 `runtime-host.ts` 附件段、`thread-read.ts` `snapshot` 段、迁移、公共台账、测试与预算。

## 验收标准

- [x] 原基准 `apps/server/scripts/bench-thread-index-fanout.mts` 逐项核对且不改指标/不用组合报警替代：
  - [x] 200 / 500 线程首帧 p95 ≤ 25 ms / 50 ms（实测 2.05–2.41 ms / 5.33–5.82 ms）；载荷 ≤ 256 KiB / 512 KiB（125950–126390 B / 315665–315852 B）
  - [x] 200 / 500 线程事务 p95 ≤ 10 ms / 15 ms（实测 0.16–0.21 ms / 0.13–0.20 ms）；扇出 p95 ≤ 5 ms / 10 ms（实测 0.09–0.13 ms / 0.06–0.13 ms）
  - [x] 按 [C24 方案 A](../plans/2026-12-27-architecture/acceptance.md) 独立记录四组事务/COMMIT、扇出占比 p50 与 3×、50% 参考线。旧键 `aboveRelativeBudget` 表示任一诊断触线，不参与硬门槛判定。下方旧预算结论保留为历史记录，现行复测见 [#711](host-event-delivery.md)。
- [x] 保持权限过滤、排序（时间并列按 ID）、最近有效模型、匹配当前工作树、无上下文回退、删除封锁、实时/重放顺序及一致性语义不变（隔离边界脚本 + 139 项相关 server 测试通过）。
- [x] 提供隔离基线与优化后原始测量、分阶段拆分归因、复现步骤、遗留差距及 P3.1b 越界交接需求。
- [x] 通过适用仓库检查（`check:fast` 与 `check:knip` 结果见下方），本地提交交独立验证与交付。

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

### 遗留差距与隔离对照（不改预算/指标/基准同步断言）

在零总线、零事件源、零 Drizzle 预处理直写（保留真实 SQLite 触发器与 `WAL/NORMAL`）的实测对照中（见下方 10 组 × 30 原始逐样本表）：

- **500 · 1+1 `callbacksOnly` 实测**：`COMMIT` p50 `8.9 µs`，纯回调 `encode+sink.write` `9.7 µs`，`total` `35.0 µs` → `3.46×` / `27.90%`；`noBus` 实测为 `2.35×` / `0.42%`。完整 `original` 路径下为 `5.77×` / `49.68%`。
- **500 · 4+4 `callbacksOnly` 实测**：`COMMIT` p50 `10.4 µs`，纯回调 `encode+sink.write ×12` `31.0 µs`，`total` `57.2 µs` → `4.80×` / `54.13%`；`noBus` 实测为 `2.14×` / `0.43%`。完整 `original` 路径下为 `7.66×` / `60.84%`。
- **结论**：本切片在不改变任何契约/同步语义/预算的前提下已将 `noBus` 从旧基线 `8.94×/7.80×` 降至 `2.35×/2.14×`，并将生产 SSE 首帧 N+1 消除（500 线程整帧 `46.78 → 7.85 ms`）；在 `bench-thread-index-fanout.mts` 第 76 行强制要求 `withWriteTx` 返回前同步完成 `delivered === 3*n` 的前提下，是否调整相对预算口径须由负责人裁决，不得改动或放宽原基准。

### 越界交接需求（已收口）

原 P3.1b 交接的 **生产 SSE 索引首帧 N+1** 已获后续授权并于本切片第二提交解决，不再遗留为越界交接项。

### 第二阶段：生产 SSE 按页批量委派计数与活跃 Run 收敛（授权扩展）

改动文件（仅授权范围，未触碰 P3.1b 工作区准备段、迁移、主仓、共享依赖、测试或预算）：

- `apps/server/src/shared/ports/delegations.ts`：新增 `ActiveDelegationCounts` 与可选 `listActiveCountsByParents?(parentThreadIds)`。
- `apps/server/src/persistence/runtime/delegation-store.ts`：实现缓存预处理语句的 `listActiveCountsByParents`（命中 `delegations_parent_status` 与 `conversation_deletions` 覆盖主键）；过滤 `parent_thread_id`/`child_thread_id` 删除记录，按 `child_thread_id` 去重 `activeDelegationCount`，按 `(child_thread_id, bound_attempt_id)` 去重 `blockedAttempts`。
- `apps/server/src/runtime/runtime-host.ts`：仅改 `threadCounts`、`threadCountsBatch` 与 `threadRead` 接线（保留单线程回退兼容）；批量缓存 `executor.listPendingRequests(childId)`，仅统计 `attemptId === blocked.boundAttemptId`。
- `apps/server/src/runtime/thread-read.ts`：`list()` 支持可选 `threadCountsBatch`，严格只按当前返回页批量收集计数。
- `apps/server/src/transport/http/http-server.ts`：`snapshot()` 首帧改为单次 `host.threadCountsBatch(rows.map(thread => thread.id))`（保留 `readableIds` 异步撤权过滤与 `thread.upserted` 单行 `enrich`）。
- `apps/server/src/persistence/runtime/thread-read-store.ts`：`projectSummaries` 移除全表扫描 `activeRunsAll`，统一改用按当前页命中 `runs_active_thread` 部分唯一索引的 `activeRunByThread`。

#### 真实对照与 N+1 消除实测（5 预热 + 30 采样）

| 场景 | 旧 N+1 enrich p50/p95 | 新 batch enrich p50/p95 | 旧整帧 p50/p95 | 新整帧 p50/p95 |
|---|---:|---:|---:|---:|
| 200 线程（20 父 × 3 成员 = 60 委派） | 12.274 / 27.808 ms | 0.472 / 0.715 ms | 15.456 / 31.417 ms | 3.335 / 4.177 ms |
| 500 线程（50 父 × 3 成员 = 150 委派） | 23.053 / 40.919 ms | 1.022 / 1.392 ms | 28.826 / 46.780 ms | 6.880 / 7.853 ms |

#### 真实 `createHostProgram` HTTP/SSE 端到端（含归档、重复行、回环 TCP + 鉴权）

- **200 线程（20 父 × 3 成员，5 归档）**
  - SSE 首帧（129,820 B）：p50 `3.815 ms`，p95 `5.215 ms`，max `6.420 ms`（原始 30 样本：`[6.42,3.88,5.215,5.185,5.215,4.786,3.909,3.815,3.838,3.758,3.842,3.887,3.947,3.773,3.77,3.875,3.599,3.682,3.82,3.703,3.792,4.018,3.55,3.544,3.741,3.583,3.575,3.609,3.625,3.616]`）
  - `GET /api/threads?limit=20`：p50 `1.209 ms`，p95 `1.558 ms`，max `1.653 ms`
  - `GET /api/threads?limit=200`（未归档 195）：p50 `4.432 ms`，p95 `7.339 ms`，max `9.939 ms`
- **500 线程（50 父 × 3 成员，5 归档）**
  - SSE 首帧（325,846 B）：p50 `9.678 ms`，p95 `10.553 ms`，max `10.770 ms`（原始 30 样本：`[9.706,9.452,10.149,9.782,9.425,9.969,9.705,9.528,9.512,9.674,9.678,9.825,9.626,9.457,9.23,9.743,9.43,9.493,9.831,9.46,9.637,10.043,9.916,9.912,10.77,9.611,10.553,9.697,9.323,9.32]`）
  - `GET /api/threads?limit=20`：p50 `1.390 ms`，p95 `1.681 ms`，max `2.064 ms`
  - `GET /api/threads?limit=500`（未归档 495）：p50 `11.278 ms`，p95 `16.122 ms`，max `17.249 ms`

#### 三成员语义与极端扫描成本

- **三成员校验全过**：同子线程多行活跃委派去重计 1；同 `(childThreadId, boundAttemptId)` 多行 `blocked` 去重；旧 Attempt 待决请求不计入；已删子线程与已删父线程（`conversation_deletions`）不计入；非请求页/跨项目父线程不被扫描或返回；`bus.publishSummary` 跳过子线程与已删线程。
- **2,000 非当前页活跃 Run（子线程）**：`activeRunsAll` vs 按页 `activeRunByThread`（`page=20`）为 `1.013 / 1.427 ms` vs **`0.044 / 0.051 ms`**（23× 改善）；`page=500` 为 `0.988 / 1.101 ms` vs `1.078 / 1.165 ms`。
- **深度历史 + 2,000 非当前页活跃 Run（`reads.list(20)`）**：
  - `20 × 200` 正常元数据：p50 `0.161 ms`、p95 `0.208 ms`（逆序扫描首行即停）
  - `20 × 200` 空/不匹配元数据：p50 `6.887 ms`、p95 `9.543 ms`（需回溯全部 4,000 行寻找缺失字段）

#### 原基准复测（`activeRunByThread` 切换后，`load average: 5.55, 3.59, 3.21`）

- `200·1+1`：首帧 p50/p95 `1.6194 / 2.1514 ms`，扇出 `0.0561 / 0.0821 ms`，事务 `0.1068 / 0.1629 ms`，`total/COMMIT` `4.6291×`，`fanout/total` `50.956%`
- `200·4+4`：首帧 p50/p95 `1.4969 / 2.2301 ms`，扇出 `0.0751 / 0.1178 ms`，事务 `0.1324 / 0.1874 ms`，`total/COMMIT` `5.5788×`，`fanout/total` `60.9537%`
- `500·1+1`：首帧 p50/p95 `4.0956 / 6.6839 ms`，扇出 `0.0542 / 0.0803 ms`，事务 `0.1065 / 0.1595 ms`，`total/COMMIT` **`5.7669×`**，`fanout/total` **`49.68%`**（占比低于 50%，但倍数仍高于 3×，不以组合布尔 `aboveRelativeBudget: false` 宣称通过）
- `500·4+4`：首帧 p50/p95 `4.3168 / 5.0796 ms`，扇出 `0.0684 / 0.0791 ms`，事务 `0.1088 / 0.1277 ms`，`total/COMMIT` **`7.664×`**，`fanout/total` **`60.8439%`**

#### 500 线程隔离对照探针（10 组 × 30 原始逐样本，实测对照，不称理论下界）

原始逐样本 JSONL 留存于会话 scratch：`probe-708-raw.jsonl`（5 预热 + 30 采样，单位 ms，列为 `[commit, fanout, total, total/commit, fanout/total %]`）。

| mode | 订阅 | COMMIT p50/p95 | fanout p50/p95 | total p50/p95 | total/COMMIT p50/p95 | fanout/total p50/p95 |
|---|---|---:|---:|---:|---:|---:|
| original | 1+1 | 0.0152 / 0.0314 | 0.0425 / 0.0784 | 0.0786 / 0.1326 | 5.1802 / 7.7699× | 56.7811 / 63.9067% |
| enqueue | 1+1 | 0.0127 / 0.0187 | 0.0262 / 0.0359 | 0.0527 / 0.0843 | 4.7522 / 5.7899× | 50.9393 / 57.6223% |
| noIndex | 1+1 | 0.0094 / 0.0163 | 0.0140 / 0.0160 | 0.0382 / 0.0441 | 3.1812 / 4.3277× | 36.2762 / 42.7559% |
| callbacksOnly | 1+1 | 0.0089 / 0.0182 | 0.0097 / 0.0160 | 0.0350 / 0.0448 | 3.4551 / 3.8027× | 27.8968 / 40.8248% |
| noBus | 1+1 | 0.0088 / 0.0207 | 0.0001 / 0.0002 | 0.0222 / 0.0450 | 2.3510 / 3.3605× | 0.4165 / 0.5400% |
| original | 4+4 | 0.0139 / 0.0233 | 0.0688 / 0.1567 | 0.1005 / 0.1929 | 8.5936 / 13.3794× | 70.8378 / 82.5505% |
| enqueue | 4+4 | 0.0142 / 0.0226 | 0.0297 / 0.0527 | 0.0605 / 0.1124 | 4.8987 / 6.7537× | 51.6909 / 62.1505% |
| noIndex | 4+4 | 0.0131 / 0.0194 | 0.0150 / 0.0295 | 0.0408 / 0.0788 | 3.7724 / 5.2047× | 36.6461 / 42.6647% |
| callbacksOnly | 4+4 | 0.0104 / 0.0199 | 0.0310 / 0.0371 | 0.0572 / 0.0684 | 4.7989 / 6.3831× | 54.1270 / 60.4875% |
| noBus | 4+4 | 0.0128 / 0.0200 | 0.0001 / 0.0017 | 0.0261 / 0.0364 | 2.1422 / 2.6036× | 0.4300 / 5.8579% |

注：相较旧基线 `p21-699/fanout/probe.log` 中 `noBus` 仍达 `8.94× / 7.80×`，本次 `noBus` 已降至 **`2.35× / 2.14×`**；`callbacksOnly`（不含总线与事件源，仅执行基准同步 `encode+Writable.write`）在 `1+1 / 4+4` 下实测为 `3.46× / 27.90%` 与 `4.80× / 54.13%`。

### 复现步骤

```bash
node apps/server/scripts/bench-thread-index-fanout.mts
pnpm run check:fast
```

### 第三阶段：按独验 `ind-660d9518` 拆分撤出与缺陷修复

保留 `660d9518` 历史，追加提交后相对基线 `a54a40b2` 的净差量仅限首帧读投影、按页 `activeRun`、批量计数、`readableIds` 同步复核与 HTTP 首帧读取：

- **已撤回至 `a54a40b2`**：`thread-events.ts`、`thread-event-source.ts`、`shared/ports/thread-event-source.ts`、`thread-event-bus.ts` 及 `thread-read-store.ts` 内 `threadIndexSummary` / `threadIndexSingle`。
- **原反例 1（重复 `blocked` 计数不一致，`count2.log`）**：候选 `660d9518` 索引返回 `3/3` 而基线与详情为 `4/3`。已移除 `delegation-store.ts` 与 `runtime-host.ts` 回退分支对 `blockedAttempts` 的 `(childThreadId, boundAttemptId)` 去重；保留 `activeChildIds` 按 `childThreadId` 去重、旧 Attempt 排除及 `conversation_deletions` 过滤。
  - 复跑 `count.sh`：`index { pendingRequestCount: 4, activeDelegationCount: 3 }`，`deleted child { pendingRequestCount: 2, activeDelegationCount: 2 }`，`detail 4 [ 1, 1, 1, 1 ]`。
- **原反例 2（遍历中途撤权泄露，`rev.log`）**：两版在检查第二行时撤销第一行均返回已撤销行。已在 `runtime-host.ts` `readableIds` 返回前同步 fail-closed 复核 `authorizeThreadAccess.isCurrent(LOCAL_COMMAND_SCOPE, id) === true`（异常即剔除），零 `await` 间隔进入 `threadRead.list` 与 SSE `write`。
  - 复跑 `rev.sh`：`mid-read /stream revoked true included false`、`after revoke concurrent /stream [ false, false, false ]`、`mid-read ?limit=20 revoked true included false`、`after revoke concurrent ?limit=20 [ false, false, false ]`。
- **复跑 `host.sh`（500 线程、50 父 × 3 成员、5 归档）**：`/stream` p95 `16.64 ms`（基线 `40.36 ms`）、`?limit=20` p95 `1.94 ms`（基线 `3.78 ms`）、`?limit=500` p95 `12.64 ms`（基线 `35.66 ms`）；长度 `500 / 20 / 495`、首行计数 `3`、全页顺序 `true`。
- **真实三成员执行中撤权 + HTTP 增量/快照对照**：`p-main` 与 3 个活跃子成员（含 1 条重复活跃委派行）及 `p-peer` 并发运行期间，`pThroughSeq: 7`、`changesCount: 7`（`nextAfterSeq: 7`）、`detailDelegationRows: 4`、`indexActiveDelegationCount: 3`；中途撤销 `p-peer` 后 `/stream` 与 `?limit=20` 均不再返回。
- **撤出后原基准复测（`bench-thread-index-fanout.mts`）**：
  - `200·1+1`：首帧 p50/p95 `1.9649 / 3.1929 ms`，扇出 `0.2428 / 0.3991 ms`，事务 `0.4568 / 0.7243 ms`，`16.6987×` / `48.4248%`
  - `200·4+4`：首帧 p50/p95 `1.7609 / 2.1126 ms`，扇出 `0.2112 / 0.2841 ms`，事务 `0.4071 / 0.5284 ms`，`15.2612×` / `52.1265%`
  - `500·1+1`：首帧 p50/p95 `4.7876 / 6.6724 ms`，扇出 `0.1812 / 0.2329 ms`，事务 `0.4034 / 0.5632 ms`，`16.7013×` / `45.5042%`
  - `500·4+4`：首帧 p50/p95 `5.5739 / 6.7351 ms`，扇出 `0.2100 / 0.3429 ms`，事务 `0.4266 / 0.5667 ms`，`22.1432×` / `49.5089%`
- **开放项**：相对预算（尤其 `total/COMMIT < 3×`）仍开放，事务与总线优化另行分派；本工作项保持 `verifying`，不关闭 `#708`。

### 检查结果

- 隔离语义等价校验（并列排序、归档、结清、游标、删除封锁、父子/只读过滤、多代运行元数据拆分回退、通用线程 NULL 位置匹配、绑定回退、旧运行活跃状态、`continuity_facts` 与触发器、总线仅向主线程推送索引）：通过。
- `pnpm run check && pnpm test`：**全部通过**（`gov:all`、`lint` 0 errors、`check:knip`、`typecheck` 全包及 scripts、Vitest **43 文件 / 436 用例全过**，10.44s）。
- 4A 实机界面体验待独立 Verifier / 人工验收。

### 首帧读取独立验收 · 3ecd528d

采用读取净差量：分页、遍历期间撤权、重复 blocked 计数、真实 Host 三成员并发与 HTTP 增量复验通过。事件源、写入及总线不在本次交付内。与 #711 实验性优化组合的相对预算仍失败，保留 #708 跟踪，不以首帧达标替代。证据：Workloom/708/combined-independent/。

## RC.16 复核 · 已关闭

PR #712 的 3ecd528d 独验分页、遍历撤权、重复待批计数与三成员 HTTP 增量；PR #719 的 3fe3acb7 按 C24 方案 A 复核四组，首帧、事务、扇出 p95 分别最高 5.8375、4.5547、0.3787 ms，载荷最大 315775 B。保留旧组合首败，3×、50% 两项逐组记录为诊断；桌面 W5a 另见 #711。
