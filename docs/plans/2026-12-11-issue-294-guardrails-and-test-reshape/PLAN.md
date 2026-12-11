---
type: dev-plan
issue: 294
related_issues: [288, 289, 295, 161]
milestone: M1.5
track: foundation
status: active
code_status: in-progress
verify_status: not-started
prs: []
created_at: 2026-12-11
updated_at: 2026-12-11
---

# #294 Workloom 测试体系全量重塑计划（切片清退 · 双接缝 · 单源行为账本）

## 1. 原则、方向与边界

- **合同入口**：[Issue #294](https://github.com/cacayue/workloom/issues/294) · 本地工作项 [m1.5-guardrails-and-test-reshape.md](../../work/m1.5-guardrails-and-test-reshape.md)（Milestone: `M1.5` / Track: `foundation` / `type:refactor`）。
- **代码基线**：分支 `refactor/issue-294-guardrails-and-test-reshape`（已对齐 `origin/milestone/m1.5` @ `88d1c0f3`，含 `#295` 五动词与 `verify/features/`）。
- **外部取证溯源**：[同行 Agent Runtime 复杂缺陷模式与测试架构深度调研](../../refs/2026-12-11-peer-agent-runtime-testing-forensics/README.md)（非规范性参考，本计划正文完全自洽）。
- **独立定位**：不阻断 M1.5 产品验收与人工签字（沿用 [M1.5.md](../../milestones/M1.5.md) 既有 `accept`）；ADR 0021 状态修正与 `glossary.md` 整形属于独立轻量文档维护，**不捆绑进本次删测验收门禁**。

### 五条核心工程原则（融合打扫屋子 · Unix · Matt Pocock · poteto · 2/8 演进）

1. **按行为切片“打扫屋子再请客”（poteto *pin before move*，不留双轨、不玩大爆炸）**
   - 当前全仓 40 个测试/夹具文件共 **10,702 行**（产品侧 33 文件 9,742 行，仅 `providers/codex/__tests__/` 就占 11 文件 / 4,697 行 / 43.9%；`transport/http` 仅 36 行、`workspace/git` 仅 90 行、`contracts` 仅 143 行）。
   - **“不留双轨”是每个已合入切片的终态，不是所有切片开工前一把删 33 文件的动作**。PR-A 先夯实 L0 隔离装配、干净构建与静态护栏；取得 4B 删测+写测授权后，按 **3 个独立可回退行为切片（B1 Codex 审批/会话 → B2 SQLite 领取/恢复 → B3 流分发/工作台/文档收口）** 逐片交接反例并同次清退对应旧测试及孤儿夹具。
   - **删测硬门槛（反例交接）**：任何旧测试清退前必须登记 **`旧测试保护的行为 → 权威替代入口 → 哪种错误实现必须被打红`**；若新切片抓不住旧反例，则保留或迁入该反例，绝不为了文件数好看而制造“新套全绿却漏真故障”的假象。
2. **两处真实接缝、零平行 Host（Matt `mocking.md` / `DEEPENING.md`）**
   - **接缝 A（Host 调度切片）**：复用 [main.ts](../../../apps/server/src/main.ts) 真实装配、真实 Drizzle SQLite、真实 `port: 0` HTTP/SSE 与真实临时 `git init`，只替身最外沿的 `ProviderAdapter`（配 `Effect.Deferred` 具名并发 `gate`）；
   - **接缝 B（Codex 适配与线协议切片）**：运行**真实 `CodexAdapter` + `CodexAppServerClient`**，只替身最外沿的 stdio 对端（复用或缩小既有线协议夹具，不按“内部 testkit”一刀切误删）；
   - 两者证明责任严格分开：**绝不用假 `ProviderAdapter` 替真实 Codex 协议实现签字**。
3. **Unix 极简与 Agent 能力边界（指引而非机械配额）**
   - 一文件聚焦一条行为或契约面，**`≤ 300 行` 作为拆分提示**、文件数与净删行数作为**结果观测指标**，不为了凑行数把一条完整垂直行为硬切碎；
   - 不引 Gherkin/Cucumber 或自定义步骤解释器，直接用原生 TypeScript `Given / When / Then` 表达行为；测试只断言外部可观测结果，重塑内部实现不报假红。
4. **类型与 CI 优先于测试，每条行为只设一个主断言层（poteto 架构 > CI > 测试 > 文档）**
   - 能靠类型、SQLite 部分唯一索引（如 [migration.sql](../../../apps/server/drizzle/20261202210237_inbox_baseline/migration.sql#L158) 每线程至多一个活跃 run）、[C12](../../../scripts/conventions/packages-and-arch.mts#L61) 或 **C26** 消灭的错误，不再重复写排列组合测试；
   - 每条 `BD-*` 指定**唯一主断言层**；历史真实缺陷诚实归属原修改层（`#286` `f9fae784` 的浏览器 `EventSource` 实例所有权归 **Desktop 4A**，不冒称 L1 纯函数覆盖；`#288` `0d26424b` 的 `deliveryMode` 归一化仅在 [draft-store.ts](../../../apps/desktop/src/features/thread/draft-store.ts) 与服务端共同调用同一纯函数时成立，且不改线上可省略线协议）。
5. **2/8 演进边界（只做高频高危主干，20% 边缘问题交 `evolve`）**
   - 优先级判据：**首发、取消、重连、重启、排队、审批与越界是否反复经过，失效是否造成重发、丢消息、越权或无法继续**；
   - **明确不做（留待实际踩坑由 `evolve` 补最小反例）**：macOS Unicode NFD/NFC 路径、`submodule.recurse=true` 缓存、Windows 8.3/104B UDS 专项、WAL 多连接 `incremental_vacuum`/`data_version` worker、`EXPLAIN QUERY PLAN` spy、N-1 分步脏 JSON 迁移夹具、`mkfifo` bash 假 CLI 环境矩阵、438 行玩具 BFS 模型器，以及 C27/C29 细碎门禁；
   - **死守 [ADR 0012](../../decisions/0012-desktop-verification-without-test-suite.md)**（`apps/desktop` 永久 0 断言套件，固定 4A）与 **[ADR 0009](../../decisions/0009-orpc-zod-protocol-contracts-and-boundaries.md) / C12**（`packages/contracts` 浏览器纯净）。

---

## 2. 必须交接的旧测试反例台账（Pin Before Move）

下表列出全仓既有 40 个测试/夹具文件中**绝不能在清退时静默丢失的高危行为反例**，作为切片 B1–B3 删除旧文件前的前置验收门槛：

| 切片 | 旧测试锚点与保护行为 | 权威替代入口 | 哪种错误实现必须被打红 |
| --- | --- | --- | --- |
| **B1 · Codex 审批 / 会话 / 策略** | `codex-adapter.requests.test.ts:300`（[B1 回归](../../../apps/server/src/providers/codex/__tests__/codex-adapter-contract.test.ts)）（`L300, L406, L548`）：无效答复不清 pending；本地答复与服务端 `resolved` 竞态仅发一次；**线协议回写失败必须保持 pending** | 真实 `CodexAdapter` + 外部 stdio 替身（`codex-adapter-contract.test.ts`） | 删掉失败回滚或答复前先清 pending → 必红 |
| **B1 · Codex 审批 / 会话 / 策略** | `codex-adapter.lifecycle.test.ts:21`（[B1 回归](../../../apps/server/src/providers/codex/__tests__/codex-adapter-contract.test.ts)）：同实例改模型/reasoning 原地生效，换实例才重开 | `codex-adapter-contract.test.ts` | 改模型即销毁重开 session → 必红 |
| **B1 · Codex 审批 / 会话 / 策略** | [policy-resolver.test.ts](../../../apps/server/src/runtime/__tests__/policy-resolver.test.ts#L31)：只读槽位拒绝提升、Host ceiling 拒绝越级，且 Codex 实际发出对应受限参数 | Host 侧 `policy` 判定 + Codex 侧核对实际出站参数 | 策略放行越级或 Codex 未下发受限参数 → 必红 |
| **B1 · Codex 审批 / 会话 / 策略** | `app-server-client.stdio.test.ts:241`（[B1 回归](../../../apps/server/src/providers/codex/__tests__/codex-stdio-wire.test.ts)）：真子进程 EOF / EPIPE / `SIGTERM→SIGKILL` 退出与进程消失、未决 RPC 收敛 | `codex-stdio-wire.test.ts` | 孤儿进程存活或未决 RPC 挂死 → 必红 |
| **B1 · Provider-Core** | `packages/provider-core/src/__tests__/`：JSONL 拆包/溢出、`TurnRegistry` 取消后迟到终态不改为 `completed`、`RpcRequestTable` 清理、`ManagedSnapshot` 合并 | `packages/provider-core/src/__tests__/` 重组为 `stdio-and-env.test.ts` + `session-invariants.test.ts`（显式放弃 `state-machines.model.test.ts` 438 行玩具 BFS，原因：未驱动真实生产类） | 取消后迟到帧覆盖终态或拆包丢帧 → 必红 |
| **B2 · SQLite 领取 / 恢复** | [execution-store.test.ts](../../../apps/server/src/persistence/runtime/__tests__/execution-store.test.ts#L54)（`L54, L387`）：**两个独立 SQLite 连接争同一队头仅一胜者**；暂停队列不被领取 | `sqlite-persistence.test.ts` | 去掉 `BEGIN IMMEDIATE` 或放过暂停队列 → 必红 |
| **B2 · SQLite 领取 / 恢复** | [runtime-store.test.ts](../../../apps/server/src/persistence/runtime/__tests__/runtime-store.test.ts#L56)（`L56, L242, L358`）：同 `commandId` 重放成功，**冲突载荷必须拒收（不可冒领原回执）**；Stop 与队头晋升原子提交 | `sqlite-persistence.test.ts` | 冲突载荷返回首发回执或半提交 → 必红 |
| **B2 · SQLite 领取 / 恢复** | [execution-store.test.ts](../../../apps/server/src/persistence/runtime/__tests__/execution-store.test.ts#L403) + [runtime-host.ts](../../../apps/server/src/runtime/runtime-host.ts#L55)：**未正常退出恢复**与**正常重启**分验；**崩溃前等待审批不能自动续跑，但允许人工恢复** | `bdd-recovery.test.ts`（分开双 Scope 正常重启 vs 未收尾真实 DB 态启动新 Host） | 误把等待审批自动续跑或禁止人工恢复 → 必红 |
| **B3 · 流与工作台** | [session-manager.test.ts](../../../apps/server/src/runtime/__tests__/session-manager.test.ts#L189)（`L189, L264, L349`）：3 请求锁交接绝不出现双所有者；**等待锁的调用被中断后后续调用仍可前进** | `bdd-thread-workbench.test.ts`（用 `gate` 制造第三调用在锁交接到达） | 锁泄漏阻塞后续调用或出现双所有者 → 必红 |
| **B3 · 流与工作台** | [live-stream-hub.test.ts](../../../apps/server/src/runtime/__tests__/live-stream-hub.test.ts#L52) + [live-stream-hub.ts](../../../apps/server/src/runtime/live-stream-hub.ts#L33)：终态前送完待发 delta；**订阅者 A 断开不能让订阅者 B 漏终态** | `http-sse-contract.test.ts` | 断连清掉整组监听者或终态抢跑 delta → 必红 |
| **保留（治理自检）** | `scripts/__tests__/`（7 文件 · 960 行） | 原位保留；仅按需替换 [cache-properties.test.mts](../../../scripts/__tests__/cache-properties.test.mts) 墙钟并在 [test-policy.test.mts](../../../scripts/__tests__/test-policy.test.mts) 补 C26/C28 正反例 | 违例规则逃逸或误杀合法实现 → 必红 |

> **跨包接口约束（C22）**：[packages/provider-core/package.json](../../../packages/provider-core/package.json#L5) 仅导出 `"."`，[C22](../../../scripts/conventions/packages-and-arch.mts#L254) 禁跨包相对导入，且生产入口绝不导出 Vitest 夹具。当前仅有 Codex 一个驱动，**Codex 契约套件暂置于 `apps/server/src/providers/codex/__tests__/`**；待 M1.6 接入第二个真实驱动时再开设受控 test-only 子路径。
> **能力声明防退化**：Codex 契约套件对 Codex 承诺的核心能力使用**显式预期能力断言**，而非完全由驱动当前返回的能力表动态生成（防止把某能力从 `true` 错改成 `false` 后自动变成“拒绝即通过”）。

---

## 3. 五层体系逐层落地与双阶段交付（PR-A + 切片 B1–B3）

### PR-A · L0 底座：统一临时根隔离、干净构建与精准护栏（零写测授权）

1. **统一临时根路径装配（先证明隔离，再清环境）**
   - **锚点**：[provider-host.ts](../../../apps/server/src/providers/provider-host.ts#L7)（无 env 时回退 `~/.workloom`）、[server-settings.ts](../../../apps/server/src/settings/server-settings.ts#L7)（`WORKLOOM_SETTINGS_PATH ?? join(providerPaths().baseDir, "settings.json")`）、[runtime-host.ts](../../../apps/server/src/runtime/runtime-host.ts#L43)（直调 `providerPaths().attachmentsDir`）、[http-server.ts](../../../apps/server/src/transport/http/http-server.ts#L121) 与 [main.ts](../../../apps/server/src/main.ts)。
   - **方案**：
     - 提炼统一的运行时路径结构（`baseDir` / `stateDir` / `settingsPath` / `attachmentsDir` / `dbPath` / `cwd`），让 `SettingsService`、`ProviderHost`、`RuntimeHost`、`HostStateDb` 与 [main.ts](../../../apps/server/src/main.ts) 从同一处装配取得路径，杜绝“清空 `WORKLOOM_*` 后 `server-settings.ts:8` 反向写回真实 `~/.workloom`”；
     - 在 [http-server.ts](../../../apps/server/src/transport/http/http-server.ts#L29) 抽离 `createHttpTransportServer({ port, host, ... })` 返回 `{ server, port, url, close }`（支持 `port: 0` 随机端口，生产默认不变）；
     - 新增 `scripts/testing/vitest-env-setup.mts` 接入 [vitest.config.mts](../../../vitest.config.mts)：剥离外部 Provider 凭据（`ANTHROPIC_*`/`CLAUDE_*`/`CODEX_*`/`OPENAI_*`）与宿主 Git 污染（`GIT_DIR`/`GIT_WORK_TREE`/`GIT_INDEX_FILE`/`GIT_COMMON_DIR`，禁 GPG 签名弹窗），锁定 `retry: 0`；**仅在验证设置/附件/数据库均真实读写于临时根之后**，才撤掉各旧测试里的手工 env 补丁。
2. **干净构建产物边界（先证生产入口存在，再查测试产物为空）**
   - 保留 [apps/server/tsconfig.json](../../../apps/server/tsconfig.json) 供 `pnpm run typecheck` 全量校验测试源码；新增 `apps/server/tsconfig.build.json` 排除 `__tests__/` 与 `*.test.ts`，[apps/server/package.json](../../../apps/server/package.json#L12) `build` 改为 `tsc -p tsconfig.build.json`。
   - 验收必须先清空 `dist/` → 实跑 `pnpm --filter server run build` → 确认生产入口 `apps/server/dist/main.js` 存在且可解析 → 再核验 `find apps/server/dist -name '*.test.js'` 为空。
3. **两条高 ROI AST 护栏（经三段反例试金石）**
   - **C26（`error` · 驱动结构隔离）**：通用层（`apps/desktop/src/**`、`apps/server/src/runtime/**`）AST 禁止直接依赖 `apps/server/src/providers/<driver>/**`。
   - **C28（`error` · 禁“拿时间猜状态”，非禁时间 API 拼写）**：精准禁止测试中用 `setTimeout` / `setInterval` / `setImmediate` / `timers/promises` / 无 `TestClock` 的 `Effect.sleep` / 轮询循环来推断异步成功；**明确允许**受控时钟（`TestClock` / `vi.useFakeTimers`）、外部 I/O 失败截止时间（timeout guard），以及宽限期本身作为契约的真 OS 进程计时观测（如 `app-server-client.stdio.test.ts:241`（[B1 回归](../../../apps/server/src/providers/codex/__tests__/codex-stdio-wire.test.ts)））；不以“连续 3 次 `< 10s`”冒充确定性证明，仅作注明机器与并发条件的预算观测。
4. **独立性能观测脚本**
   - 新增 `scripts/bench-thread-index-fanout.mts` 固化 `#288` W4.2（[m1.5-unix-arch-remediation.md](../../work/m1.5-unix-arch-remediation.md) `L33-L53`）200/500 线程首帧与同步扇出观测，明确保留实验条件（不含网络时延）与负面结论，不入 `pnpm test`。

---

### PR-B · 按 3 个行为切片逐片清退与重建（需明确 4B 删测 + 写测授权）

每片完成**“反例接管验证 → 同次删除对应旧测及孤儿夹具 → 全量 `pnpm run check && pnpm test` 通过”**，可分片提交与独立回退：

- **Slice B1 · Codex 审批 / 会话 / 策略 & Provider-Core 不变量**：
  - 落地 `apps/server/src/providers/codex/__tests__/codex-adapter-contract.test.ts`（真实 `CodexAdapter` + `CodexAppServerClient` 对外部 stdio 替身，接管 §2 全部审批失败保持 pending、竞态一次、选项原地生效、跨实例重开、能力声明显式预期与策略出站参数）与 `codex-stdio-wire.test.ts`（真子进程 EOF/EPIPE/SIGKILL 与未决 RPC 收敛）；
  - 重组 `packages/provider-core/src/__tests__/` 为 `stdio-and-env.test.ts` + `session-invariants.test.ts`（驱动真实 `TurnRegistry`/`RpcRequestTable`/`ManagedSnapshot`）；
  - 同次删除被替代的旧 `codex/__tests__/` 文件、孤儿夹具、`driver-registry.test.ts`、`policy-resolver.test.ts` 与旧 `provider-core` 5 文件；同步修复 [2026-11-24-effect-v4-stdio-client-refactor-and-testing.md](../../lessons/engineering/2026-11-24-effect-v4-stdio-client-refactor-and-testing.md) 失效链接；在 [test-policy.test.mts](../../../scripts/__tests__/test-policy.test.mts) 补齐 C26/C28 正反回归。
- **Slice B2 · SQLite 领取 / 事务幂等 / 正常重启 vs 未正常退出恢复**：
  - 落地 `apps/server/src/persistence/__tests__/sqlite-persistence.test.ts`（真实 Drizzle 全量迁移、`CHECK`/`UNIQUE`/外键拒写、旧库归档保护、**双独立 SQLite 连接争队头仅一胜者**、暂停队列不领取、同 `commandId` 冲突载荷必拒收、Stop 与队头晋升原子性）；
  - 落地 `apps/server/src/runtime/__tests__/bdd-recovery.test.ts`（严格区分 **双 Scope 正常重启** vs **未收尾真实已提交 DB 态启动新 Host 恢复**，含等待审批不自动续跑但允许人工恢复、续跑链上限）；
  - 同次删除旧 `persistence/` 3 个测试文件。
- **Slice B3 · 流分发 / 工作台 / 工作区 / 设置与 HTTP 安全 + 文档单一真源收口**：
  - 落地 2 个极薄组合夹具：`fake-provider.testkit.ts`（最外沿 `ProviderAdapter` + 并发 `gate`）与 `host-harness.testkit.ts`（复用统一临时根装配 + `port: 0` 回环服务 + 真临时 `git init`）；
  - 落地行为测试文件：`packages/contracts` 重组（含 `draft-store.ts` 与服务端共同调用的共享归一化纯函数测试）、`bdd-thread-workbench.test.ts`、`bdd-workspace-worktree.test.ts`、`bdd-settings.test.ts`（隔离文件保存与损坏恢复，不强绑 SSE）、`http-sse-contract.test.ts`（多订阅者隔离、终态前送完 delta、`afterSeq` 续传/超窗、`AbortSignal` 清理、跨站与文件越界拒收、统一错误信封）；
  - 同次删除旧 `runtime/__tests__/` 7 文件、`settings-service.properties.test.ts`、`workspace-files.test.ts` 及旧 `contracts` 4 文件；同步完成 §4 文档收口。

---

## 4. 文档规划（单一规则源 + 单一行为索引）

遵循 poteto 单一所有者原则，**绝不让 8 组文档复制维护同一组数字**：

1. **唯一规则源**：[engineering-and-writing.md](../../handbook/standards/engineering-and-writing.md)（Slice B3 收口）——写清双接缝边界、反例交接删测门槛、拆分提示、C28 确定性原则、20% 边缘问题交 `evolve`、以及 Review 区分已实证/待证纪律。
2. **唯一行为索引**：`.agents/skills/verify/features/` 5 篇（[thread-workbench](../../../.agents/skills/verify/features/thread-workbench.md)、[provider-runtime](../../../.agents/skills/verify/features/provider-runtime.md)、[workspace-worktree](../../../.agents/skills/verify/features/workspace-worktree.md)、[settings](../../../.agents/skills/verify/features/settings.md)、[workbench-tools](../../../.agents/skills/verify/features/workbench-tools.md)，Slice B3 收口）——登记下节 13 条 `BD-*` 及其唯一主断言层与证据入口，不复制 `RUNBOOK.md` 命令。
3. **只链接、不重复正文**：[01-technology-stack.md](../../architecture/01-technology-stack.md)、`workloom-test/SKILL.md` 与 [deterministic-tests.md](../../../.agents/skills/workloom/guidance/engineering/deterministic-tests.md) / [test-organization-and-testkits.md](../../../.agents/skills/workloom/guidance/engineering/test-organization-and-testkits.md) / [refactor-quality-metrics.md](../../../.agents/skills/workloom/guidance/engineering/refactor-quality-metrics.md) 仅替换旧测试活链/范例并指向唯一规则源；历史 lesson [2026-11-24-effect-v4-stdio-client-refactor-and-testing.md](../../lessons/engineering/2026-11-24-effect-v4-stdio-client-refactor-and-testing.md) 仅修失效链接。
4. **显式解耦**：[ADR 0012](../../decisions/0012-desktop-verification-without-test-suite.md) 保持原正文有效；[docs/decisions/README.md](../../decisions/README.md)（ADR 0021 状态）与 [docs/product/glossary.md](../../product/glossary.md) 整形移出本次删测验收门禁，另作轻量文档清理，不增大本单爆炸半径。

---

## 5. 整功能行为清单（5 大域 · 13 条职责唯一的 `BD-*`，每条绑定唯一主断言层）

| BD-ID | 功能域 | 核心行为契约 | 唯一主断言层 | 协同观测 / 备注 |
| --- | --- | --- | --- | --- |
| `BD-TW-01` | 对话 & 工作区首发 | 注册 Git 项目后草稿不建目录；首发才建隔离 Worktree，流式落库终态，重载快照不重发不断序且工作目录绑定准确 | **L2** `bdd-thread-workbench.test.ts` | L3 `streaming-timeline` / `grouped-sidebar` 4A 视觉读回 |
| `BD-TW-02` | 对话工作台 | 运行中发消息：`deliveryMode` 缺省与 `"auto"` 走同一共享归一化触发 Steer（支持时）或 Queue 排队（不支持/有挂起审批时不抢跑） | **L1** `packages/contracts`（须双端共用纯函数）+ **L2** `bdd-thread-workbench.test.ts` | L3 实页验证 [draft-store.ts](../../../apps/desktop/src/features/thread/draft-store.ts) 实际调用 |
| `BD-TW-03` | 对话工作台 | `gate` 并发交错：流式中途取消收敛至终态且后续可继续发送；3 请求锁交接无双所有者，**取消等待锁的调用后后续仍可前进** | **L2** `bdd-thread-workbench.test.ts` | L4 真 CLI 取消冒烟 |
| `BD-TW-04` | 对话工作台 | 终态回合 `forkFromRun` 生成独立子线程，子线程继续发送不污染父线程账本 | **L2** `bdd-thread-workbench.test.ts` | L3 实页分叉跳转 |
| `BD-PR-01` | Provider 恢复 | 严格分验：① **正常重启（双 Scope）** 善后行为；② **未正常退出恢复（未收尾真实 DB 态启新 Host）** 中 `continue=false/true`、续跑上限，以及**等待审批不自动续跑但允许人工恢复** | **L2** `bdd-recovery.test.ts` | L4 重启 Host 实测 |
| `BD-PR-02` | Provider 并发与幂等 | 同 `commandId` 重放返回首发回执，**冲突载荷必须拒收**；**双独立 SQLite 连接争队头仅一胜者**；暂停队列不被领取；Stop 与队头晋升原子提交 | **L2** `sqlite-persistence.test.ts` | SQLite 部分唯一索引作 L0 兜底 |
| `BD-PR-03` | Provider 审批与选项 | Host 只读槽位与 ceiling 拦截越级且阻塞队列；真实 Codex Adapter 侧审批失败保持 pending、本地与服务端 `resolved` 竞态仅发一次、同实例改模型原地生效、换实例重开 | **L1/B1** `codex-adapter-contract.test.ts` + **L2** Host 审批停队 | 两处接缝分别签字，不混证 |
| `BD-PR-04` | Provider 进程边界 | 真实子进程 EOF / EPIPE / `SIGTERM→SIGKILL` 退出：未决 RPC 全收敛、无孤儿进程；Host 侧失败后下一轮可恢复运行 | **L1/B1** `codex-stdio-wire.test.ts` + **L2** 下一轮可用读回 | 不在 Host 层重复伪造 EPIPE |
| `BD-WW-01` | 工作区与 Git | ① 排队线程目录失效暂停 `preflight_failed` 并在恢复后 `resumeThread` 执行；② 真实 `git init` 下 `gitDiffSummary`/`gitDiffPatch` 准确；③ 安全移除 Worktree 后原线程仍可读 | **L2** `bdd-workspace-worktree.test.ts`（三项独立小用例，不捆成一条巨测） | L3 Diff Surface 窄屏 4A 读回 |
| `BD-ST-01` | 设置管理 | 隔离临时根下修改偏好/项目默认值重启生效；配置 JSON 损坏给出诊断、不静默覆写原件且可恢复默认 | **L2** `bdd-settings.test.ts`（隔离文件，不硬绑 SSE） | L3 `settings-open` 双主题双语 4A |
| `BD-WT-01` | HTTP 流与多订阅隔离 | SSE 终态前必送完待发 delta；`afterSeq` 补帧与超窗 `sync.resync_required`；**订阅者 A 断开不伤订阅者 B 接收终态**；`AbortSignal` 回收监听与 heartbeat | **L2** `http-sse-contract.test.ts` | `#286` `f9fae784` 旧 `EventSource` 实例拦截归 **L3 Desktop 4A** |
| `BD-WT-02` | HTTP 安全与文件边界 | 跨站写/读拦截（非 loopback Host、`Sec-Fetch-Site: cross-site`、非法 Origin）；工作区/附件越界路径（`..`）拒收；附件白名单 MIME 与线程隔离；统一 `{ error }` 错误信封 | **L2** `http-sse-contract.test.ts` | 单一 MIME 常量派生 schema（不测双表相等） |
| `BD-UI-01` | 桌面端 4A 专属行为 | 主题/双语切换、窄屏布局、旧 `EventSource` 实例所有权拦截（`f9fae784`）与真实草稿收件回执（`0d26424b`）实页闭环 | **L3 Desktop 4A**（同构 Story + `pnpm ui:verify` + 实页读回） | 死守 ADR 0012，0 自动化 UI 断言 |

---

## 6. 验收门禁与恢复条件

- **计划定稿校验（本轮）**：全量变动文档 `linkProblems` 为 `0`、`pnpm run check:conventions` 退出 `0`、`node scripts/pm/check.mts --scan` 0 新增告警、`pnpm flow` 合法。
- **PR-A 门禁（零写测授权）**：
  1. 清空 `apps/server/dist/` → 实跑 `pnpm --filter server run build` → 确认生产入口 `apps/server/dist/main.js` 存在且 `find apps/server/dist -name '*.test.js'` 为空；
  2. 实证设置、附件、数据库均落在统一临时根且不触碰 `~/.workloom`；
  3. C26 / C28 通过三段反例试金石；`pnpm run check && pnpm test` 全绿；实跑 `node scripts/bench-thread-index-fanout.mts` 确认保留实验条件与负面结论。
- **PR-B 门禁（按切片 B1 → B2 → B3 推进，获 4B 删测 + 写测授权后）**：
  1. 每片逐项核对 §2 反例交接表（给出旧保护行为 → 新入口 → 故障反例证据），同次清退对应旧测试与孤儿夹具，确保合入后 0 历史双轨；
  2. 全仓 `pnpm skills:check && pnpm run check && pnpm test && pnpm run db:verify-migration && node scripts/pm/check.mts --scan` 全部退出 `0`；
  3. 记录当前机器/并发条件下的全仓 `pnpm test` 耗时预算观测与净文件/行数变化；核验 `apps/desktop` 测试文件数为 `0`（C9/C10 全绿）、全仓 Markdown `linkProblems` 为 `0`。
