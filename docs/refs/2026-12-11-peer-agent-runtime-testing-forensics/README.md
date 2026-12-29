---
title: 同行 Agent Runtime 复杂缺陷模式与测试架构深度调研（t3code / orca / codeg）
status: partially-adopted
non_normative: true
source: Local Reference Forensics (t3code @ 66cc44d75b, orca @ e6006fc074e, codeg @ c38fc4d0e, 2026-12-11)
domains: [verification, runtime, persistence, workspace, providers, guardrails]
open_questions: []
adopted_by:
  - docs/plans/2026-12-11-issue-294-guardrails-and-test-reshape/PLAN.md
  - docs/work/m1.5-guardrails-and-test-reshape.md
---

# 同行 Agent Runtime 复杂缺陷模式与测试架构深度调研

> **非规范性声明**：本文档位于 `docs/refs/`，仅用于沉淀对本地参考项目（`t3code`、`orca`、`codeg`）Git 历史与测试架构的只读取证与背景溯源；**不构成现行规范或门禁**。现行约束一律以 [ADR 0009](../../decisions/0009-orpc-zod-protocol-contracts-and-boundaries.md)、[ADR 0012](../../decisions/0012-desktop-verification-without-test-suite.md) 与 [Issue #294 实施计划](../../plans/2026-12-11-issue-294-guardrails-and-test-reshape/PLAN.md) 为准。

---

## 一、调研基准与三仓概貌

| 维度 | `t3code` (`pingdotgg/t3code`) | `orca` (`stablyai/orca`) | `codeg` (`spacering-net/codeg`) |
| --- | --- | --- | --- |
| 本地镜像基线 | `66cc44d75b`（15,155 commits / 2,860 测试文件） | `e6006fc074e`（26,550 commits / 1,645 测试文件） | `c38fc4d0e`（4,565 commits / 949 测试文件） |
| 技术栈形态 | TypeScript + Effect + Vite+ + SQLite + Electron/Web/Mobile | TypeScript + Electron + SQLite + Node Worker + React + Mobile | Next.js/React（Vitest jsdom）+ Tauri/Rust/Axum/SeaORM SQLite |
| 测试组织基座 | `vite.config.ts` + `@effect/vitest` + 独立 `evals/` | `config/vitest.config.ts`（Node/Bun 分池）+ Playwright Electron E2E | `vitest.config.ts`（jsdom）+ `cargo test`（单测与 `tests/` 集成） |
| 静态护栏体系 | `oxlint-plugin-t3code`（36 条自研 AST 规则） | `config/ast-grep/rules/` + `config/oxlint-plugins/` + 单调棘轮（Ratchets） | `eslint.config.mjs`（`no-restricted-syntax` 定向禁令） |

---

## 二、真实生产 Issue/PR 修复的复杂缺陷取证（A–F 六大失效域）

> 注：下文源码路径均对应本地只读镜像 `Reference/agent-runtimes/<repo>/` 下的仓库内相对路径（参考仓本身被主仓 `.gitignore` 忽略，故不写成跨仓 Markdown 链接）。

### A. 多 Provider 适配、子进程协议与回合生命周期

| 项目 | Commit / 编号 | 真实故障现象 | 根因设计改动 | 随附测试做法 |
| --- | --- | --- | --- | --- |
| **t3code** | `619d18306e` (`#45599`) | Claude 流式输出 thinking 途中被 abort，收尾状态误记为 `completed`。 | `ClaudeAdapterV2.ts` 在 reasoning 上下文增 `cutOff?: boolean`，中断截断时统一产出 `status: "interrupted", streaming: false`。 | `ClaudeAdapterV2.test.ts`（+42 行）：流式注入 `content_block_start` + `thinking_delta` + abort，断言非 `completed`、非 `streaming`。 |
| **t3code** | `6525dae995` (`#45590`) | Codex Plan 模式吐出部分 `item/plan/delta` 后被中断，`proposed_plan` 与节点仍卡在 `streaming: true`。 | `CodexAdapterV2.ts` 在非正常完成终态统一收敛进行中的 partial plan。 | `CodexAdapterV2.test.ts`（+98 行）：用 `makeCodexReplayTranscript` 注入 `item/started(plan)` → `delta` → `turn/completed(interrupted)`。 |
| **t3code** | `e903958797` (`#45874`) | Linux OOM 时 Agent（原 `oom_score_adj=800`）先于其派生的重负载后台子任务被杀。 | `AgentScope.ts` 下调至 `300`，服务本体保持 `100`，形成“子任务 → Agent → 主服务”分层牺牲顺序。 | L0 系统参数与 unit 模板治理。 |
| **orca** | `babbfc5da57` (`#51690`) | 人工 Stop 中断 Claude/Codex 回合后，Journal 读回把回合误记为 `error` 而非 `stopped`。 | 统一 `claude-stop-readings.ts` / `codex-frame-row-write.ts` / `journal-stop-turn-end.ts`：“人工停止语义优先于底层非零退出”。 | 5 文件 +1,453 行测试，配合 `vi.useFakeTimers()` + `vi.setSystemTime()` 驱动停顿时间轴。 |
| **codeg** | `82ef24d62` / `a37e6f1fb` / `655d5306c` | ① 后台常驻任务每 30s 续约导致 turn-end hold 永不释放；② 父回合 detach 时未拿到 `task_id` 的 in-flight setup 变孤儿；③ 先入队 `StopWork` 后清子任务导致误杀新回合子任务。 | ① 保活增绝对上限 `CODEG_ACP_BACKGROUND_KEEPALIVE_MAX_SECS`；② `broker.rs` 同步标记 in-flight setup；③ `manager.rs` 把子任务清理提到 `StopWork` 之前。 | `a37e6f1fb` 补 detach/stop 单测；`655d5306c` 未补并发屏障测试（警示：纯重排时序不加屏障易回退）。 |

### B. 流式事件、重连 / 全量重同步（Full-Resync）与所有权防串台

| 项目 | Commit / 编号 | 真实故障现象 | 根因设计改动 | 随附测试做法 |
| --- | --- | --- | --- | --- |
| **orca** | `d0bdc25d0be` (`#52982`) | 同一终端 ID 在工作区 A、B 重复出现，Full-Resync 跳过未变 B bucket 导致 A 误夺所有权，关 A 时连带注销 B。 | 新增 `resolveRepeatedTabOwners` 在 `skippedUnchanged && diff?.kind !== 'addressed'` 时按 ID 重扫所有 bucket 定格最终持有者。 | `structured-chat-representative.test.ts` 确定性捕获重复 ID 与 rename/close 场景。 |
| **t3code** | `eeb12a1bf4` (`#45584`) | 运行中更新环境目录配置导致活跃持久环境流被误重启断流。 | `registry.ts` 将 `acquireSupervisor` 提到 `Stream.switchMap` 前并用 `Stream.changesWith` 按引用去重。 | `registry.test.ts`（+87 行）：`TestClock.adjust` + `Deferred` 精准触发更新，断言连接与流从未重建。 |
| **orca** | `97944b2b59c` (`#52734`) & `7a18a221b32` (`#51858`) | 后台作业退出误触发新交接；Chat B 接管 Chat A 的 Run 后，写给存活 Chat A 的消息仍被 SQLite trigger 串台路由给 B。 | 限定后台唤醒不可派新工；写库前剥离不再归属的 `run_id` 防止触发器误重写。 | 真实临时 SQLite + RPC 测试（`bot-chat-background-wake.test.ts`、`chat-run-takeover-mail.test.ts`）。 |
| **codeg** | `f6e2eeffc` & `9ca62c82f` | 助理交接换引擎导致 `round_failures` 丢失，多结算路径在锁外竞争清空导致空结果误判成功。 | `dispatch.rs` 以 `connection_id` 为键进程级存储失败记录，所有结算路径只读不删，仅在 `open_round` 锁内清理。 | `personal_agent/tests.rs` 补充交接与回合结算断言。 |

### C. 持久化、SQLite 迁移、崩溃重启恢复与大库性能

| 项目 | Commit / 编号 | 真实故障现象 | 根因设计改动 | 随附测试做法 |
| --- | --- | --- | --- | --- |
| **t3code** | `146a77d178` (`#44484`) & `6bc6c4b572` (`#44461`) | 存量 SQLite 含非法 JSON 脏行导致 Migration 69/100 建全文/部分索引直接崩溃。 | 迁移与查询统一补加 `json_valid(payload_json)` 守卫。 | `100_TurnStartReadIndexes.test.ts`：停在 v99 → 注入 `'{not json'` 脏行 → 跑满迁移 → `EXPLAIN QUERY PLAN` 查索引命中。 |
| **orca** | `387d2216f28` (`#52754`) | 后台 WAL worker 顺带跑 `incremental_vacuum`，改变主连接 `PRAGMA data_version` 诱发全量缓存失效与 busy 超时。 | 后台仅做不拿写锁的 `NOOP/PASSIVE` checkpoint，空闲页回收挪至干净退出且消费者全停后。 | `row-cache-wal-checkpoints.test.ts`（284 行）：真实 Node worker + 临时 WAL 文件 + fake timers 验证 `data_version` 不变。 |
| **orca** | `a7968b7d992` (`#52809`) | `orchestration.db` 变大后轮询与翻页全表扫描拖死主线程。 | 读查询下沉独立 reader 线程、删误导性覆盖索引、小结果集驱动连接。 | `federated-dispatch-store.performance.test.ts`（127 行）：截获 `db.prepare` 跑 `EXPLAIN QUERY PLAN` 零时间抖动锁死索引。 |
| **orca** | `ffd8ae132cf` (`#52781`) | 整包邮件发出后、本地 ack 落盘前崩溃重启（in-doubt），重启后二次注入重复执行指令。 | 增加 `whole_offer_operation_id` 事务原子落标，恢复阶段拒收未决操作 ID 的重注。 | `structured-mail-in-doubt-handover.test.ts`（806 行）：临时 SQLite 模拟崩溃 → 关库重开 → 断言绝不重注。 |
| **codeg** | `bde8820bf` | Fact Schema 升级全库重解析中途关机，下次重启又从零重跑。 | 同一事务内标全库 stale 并写新版本号，复用常规 stale-sync 断点续跑。 | Rust `token_usage` 套件验证。 |

### D. Workspace / Git / Worktree 生命周期与安全边界

| 项目 | Commit / 编号 | 真实故障现象 | 根因设计改动 | 随附测试做法 |
| --- | --- | --- | --- | --- |
| **t3code** | `73c1866fc8` (`#45897`) | Worktree setup 脚本中途被杀/重启打断后线程卡在残缺态且无可重试入口。 | 新增 `WorktreeSetupTracker.ts` 持久化准备阶段与可重试 run 标记。 | `ThreadLaunchService.test.ts` 等 4 份编排集成测试。 |
| **t3code** | `b0459492bd` (`#31293`) & `c6ff584e92` (`#45839`) | ① 把上级仓库中未 tracked 的普通子文件夹建 worktree 时向上穿透检出整棵父仓；② 全局 `submodule.recurse=true` 破坏 worktree checkout 缓存。 | ① 查 `git rev-parse --show-prefix` + `HEAD:./` 拒收未跟踪嵌套子目录；② 显式隔离 `submodule.recurse`。 | `GitVcsDriverCore.test.ts` 参数化矩阵（`branch`/`detached`/`nested`/`aliased`）+ 真实 submodule `git init` 夹具。 |
| **orca** | `522dc31ee08` (`#51828`) | macOS Unicode NFD 路径下 `show-toplevel` 与 `worktree add` NFC 登记拼写不一致，导致自家 worktree 被隐藏。 | 仅差 Unicode 规范化或大小写时以 Git 实际登记拼写为主键。 | `created-worktree-path-identity.test.ts`：真实构造 `'アプリ'.normalize('NFD')` + `-c core.precomposeunicode=true`。 |
| **codeg** | `95ad98ac3` & `74aa02ff1` | 并发通过 symlink/`..`/嵌套抢目录；撤回草稿误卷入助理在途修改。 | 全局锁内解析真实路径防嵌套与项目碰撞；用户操作走独立临时 Git index 双端校验回滚。 | `personal_agent/tests.rs`（+330 行）：symlink 别名、并发抢目录与双端碰撞测试。 |

### E. 跨层契约漂移、权限边界与前后端状态同步

| 项目 | Commit / 编号 | 真实故障现象 | 根因设计改动 | 随附测试做法 |
| --- | --- | --- | --- | --- |
| **t3code** | `7235d1b449` (`#44642`) | 无头模式下 Claude CLI 默信工作目录执行仓库 hooks/MCP，绕过受限模式。 | 非 `bypassPermissions` 全部向子进程显式注入 `CLAUDE_CODE_IGNORE_PERSISTED_TRUST=1`。 | `ClaudeAgentSdkQueryRunner.test.ts`：遍历全部 6 种权限模式，启真实 bash 假 CLI + `mkfifo` 回读实际环境变量。 |
| **t3code** | `ce39d46114` (`#42115`) | 相同 `clientRequestId` 重试 `thread_launch` 时新请求体模型覆盖已启动线程真实 `launchedModel`。 | 将首发落定的 `launchedModel` 置为最高优先级。 | `handlers.test.ts`：同 `clientRequestId` 传不同模型调用两次，断言均返回首发模型。 |
| **orca** | `3b1b4bb512c` (`#52641`) | 向远端已失效/不支持的终端投递先入库后永久悬空。 | 统一在**入库写入之前**按当前所有权归属拒收。 | `legacy-attachment-recipient-refusal.test.ts`（221 行）。 |
| **codeg** | `99d29fcd4` (`#1309`) | Antigravity config option 改模式未发 `current_mode_update`，重连回放旧 `modeId` 覆盖新模式。 | 双向同步 session mode 与 option，重连已恢复则跳过旧 `modeId` 重放。 | Rust 单测 + `acp-connections-context.test.tsx`。 |

### F. 静态护栏 / 自定义 AST 规则对根因的编译期拦截

1. **`t3code`（`oxlint-plugin-t3code`，36 条规则）**：
   - 安全边界：`no-rpc-permission-bypass`、`no-layout-command-approval-writes`、`no-raw-mcp-registration`；
   - 测试确定性：`no-polling-loop-in-tests`、`no-real-time-wait-in-tests`、`no-wall-clock-in-tests`、`no-manual-effect-runtime-in-tests`、`no-dom-test-environment`。
2. **`orca`（`config/ast-grep/rules/` + `config/oxlint-plugins/` + 单调棘轮）**：
   - 跨平台与资源安全：`no-bare-taskkill`、`main-worker-thread-spawn`（防 V8 600MB CodeRange 击穿 `ulimit -v`）、`bots-no-local-target`、`mobile-no-unchecked-zod-custom`、`quadratic-buffer-concat`；
   - 棘轮模式适合历史债极重的旧仓，但新仓应从第一天保持零豁免硬门禁。
3. **`codeg`（`eslint.config.mjs`）**：拦截裸 `<a target="_blank">` 与热路径订阅重上下文引发的全列表重渲染。

---

## 三、六大高价值 Test Harness 机制与反模式警示

### 值得吸收的六大 Harness 模式
1. **双层假 Provider 替身**（`t3code` `ProviderReplayHarness` 录播 NDJSON + 真实 bash/`mkfifo` 子进程环境变量探针）。
2. **分步 SQLite 迁移 + 双阶段磁盘库重启恢复**（`t3code` `toMigrationInclusive` 脏行注入 + 销毁 Scope 1 后同 `dbPath` 挂载 Scope 2；`orca` 临时 WAL 多连接）。
3. **零端口真实 HTTP/WS/SSE 进程内集成**（`t3code` `port: 0` 回环服务、`codeg` `axum-test` + `/tmp` 短路径 UDS 防 macOS `sun_path` 104 字节溢出）。
4. **全局测试环境卫生 Setup**（`t3code` 剥离 `GIT_DIR`/`GIT_WORK_TREE` 与 `ANTHROPIC_*`/`CODEX_*`/`OPENAI_*`、`orca` 禁用 GPG 签名、`longTempDir` 规范化 Windows 8.3 路径）。
5. **显式并发屏障 `ReplayGate` + `TestClock` + `EXPLAIN QUERY PLAN`**（`t3code` `beforeEmit`/`waitForReached`/`release` + `retry: 0`；`orca` 零墙钟抖动 SQL 计划断言）。
6. **声明式后端场景 DSL**（`t3code` `OrchestratorScenario` 用纯数据步骤复用跨驱动语义验收）。

### 必须避开的反模式（明确 Reject）
1. **单文件 10,981 行 `jsdom` + 满屏 `vi.hoisted` Mock 前端测试**（`codeg` `acp-connections-context.test.tsx`）→ 反向印证 Workloom [ADR 0012](../../decisions/0012-desktop-verification-without-test-suite.md) 桌面端永久 4A 禁写断言套件。
2. **先放任 `setTimeout`/墙钟后靠棘轮与 `retry` 掩盖**（`orca` 历史教训）→ Workloom 选择直接清理存量 4 处旧写法并执行零豁免硬门禁。
3. **测试穿透真实 `$HOME` 或污染宿主 Git** → 必须全局 Setup 隔离。
4. **只调换异步顺序修竞态却不补确定性屏障** → 极易二次回退。
5. **把非确定性 LLM Eval 混入 `pnpm test`** → 永久归入 L4 旁路。

---

## 四、向 Workloom 的沉淀去向与 80/20 裁剪边界

本报告覆盖了同行三仓累积数万次提交的全部复杂故障面，但 Workloom 遵循 **Unix 极简 + Agent 能力边界 + 2/8 原则**，在沉淀到 [Issue #294 实施计划](../../plans/2026-12-11-issue-294-guardrails-and-test-reshape/PLAN.md) 与 [Issue #294 工作项](../../work/m1.5-guardrails-and-test-reshape.md) 时做了明确裁剪：

- **立刻采纳（核心 80% 价值）**：全局测试环境隔离 Setup 与 `retry: 0`、AST 静态护栏（仅 C26 驱动隔离 + C28 零豁免禁 sleep/墙钟）、跨端契约归一化与所有权防串台、通用 `ProviderDriverConformance` 参数化套件、极薄 `ReplayGate` + 复用真实 `main.ts` 装配的 `port: 0` HTTP/SSE/SQLite/Git 垂直 Host-BDD（含双阶段崩溃重启）、以及 L2+L3 4A 同源整功能 BDD 账本。
- **显式延后至 `evolve`（最复杂 20% 边缘问题，不提前堆砌）**：macOS Unicode NFD/NFC 路径拼写、`submodule.recurse=true` checkout 缓存、Windows 8.3 短路径与 macOS 104 字节 UDS 路径、多连接 WAL `incremental_vacuum` + `data_version` worker 专项、`EXPLAIN QUERY PLAN` spy 拦截、N-1 分步脏 JSON 迁移专项夹具、`mkfifo` bash 假 CLI 环境矩阵及独立玩具 BFS 模型检查器——上述条目仅作未来排障参考索引，**仅在实际使用中真实踩坑触发时由 `evolve` 补 1 条最小反例回归**。
