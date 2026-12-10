# Issue #266 分片修复设计与开发前四项检查

本文档定义 [PLAN.md](PLAN.md) 中 5 个有序切片的技术落点、状态机约束、隐性约定机械固化方案与验收矩阵。

## 一、切片设计与技术落点

### Slice 1 · Shared 契约收口与隐性约定机械固化（D4 + D1）

1. **审批响应绑定会话身份（B-P1-01）**：
   - 在 `packages/contracts/src/runtime/thread-contract.ts` 的审批响应线协议与 `PendingRequest` 视图中增加 `attemptId`（或会话代次标识），Host 在 `attempt-control.ts` 严格校验 `threadId + attemptId + requestId` 三元组，不匹配返回明确过期冲突错误。
2. **归档项目草稿恢复分类（B-P1-13）**：
   - 在 `packages/contracts/src/runtime/thread-promotion.ts` 的 `launchRecovery` 显式纳入 `Project:Archived` 为“已拒绝、可改后重试”，不再落入 `retryOriginal`。
3. **设置契约分层与规范化边界（B-P1-06、B-P1-07、D4 P2）**：
   - 将磁盘设置 Schema 与 Desktop 回读/编辑视图拆分为两套显式契约：浏览器回读只暴露白名单可编辑字段，不再透传不透明 `providerInstances[*].config`；
   - 移除传输边界 Schema 上的 `.trim()` 副作用，统一 PATCH 可选键语义（避免部分键接 `undefined`、部分键拒绝）。
4. **隐性约定机械固化（D1 建议 2–5）**：
   - `packages/contracts/src/runtime/thread-read.ts` 用按 `sourceKind` 区分的 Zod 联合对齐 SQL 约束；
   - `packages/contracts/src/runtime/run.ts` 导出唯一 `ACTIVE_RUN_STATUSES` 常量，供 `thread-read`、读存储与当前 Drizzle 部分唯一索引声明共同消费；
   - 为 `ThreadId`/`RunId`/`AttemptId` 与 `providerThreadId`/`providerTurnId` 增加名义类型（Brand）收口边界；
   - 统一 SSE 两条路径常量与事件名枚举，明确回放合并序号范围或显式 `resyncRequired` 语义，避免跳号误判丢包。
5. **能力兑现与死端口清理（D4 P2）**：
   - 对齐 Codex 适配器实际支持模型选项与 `interactionMode: "plan"`（未支持则受理期明确拒绝或不在能力快照声明）；
   - 删除 `packages/provider-core` 无生产调用方方法（`snapshotForCwd`/`workspaceRescans`/`consumeResetCredit`）及无消费 `ProjectScript`。

### Slice 2 · Host 并发状态机、设置防砖与安全边界修复（D2 + D1）

1. **全局派发解阻塞与容错恢复（B-P1-02、B-P1-03）**：
   - 为 `rpc-requests.ts` 的会话建立与 `turn/start` 增加明确截止时间与按 Thread 隔离的派发并发，禁止单进程无回执阻塞全局消费循环；
   - 将 `claimNext`、`finishPreflight` 及认领后快照读取纳入受控恢复边界并捕获 defect，对瞬时 SQLite 忙错退避重试，避免 fiber 退出导致 `dispatched` 永久滞留。
2. **插话送达未知语义对齐（B-P1-04）**：
   - `attempt-control.ts` 区分“明确拒绝（未送达，可回普通队列）”与“超时/断连（送达未知）”；送达未知时对齐重启恢复口径，保留输入并暂停队列待核对，不清空 `targetRunId` 自动重发。
3. **设置防砖、局部损坏保护与禁用即时生效（B-P1-06、B-P1-07、B-P1-08）**：
   - `settings-service.ts` 写盘前调用 `driver-registry.ts` 注册驱动的完整配置解码器并校验秘密引用；
   - 读取发生字段级回退时标记 `partialCorrupt`（保留原始磁盘文本），未显式修复前禁止无关保存覆盖写回并保留损坏备份；
   - 保存 `providerInstances` 变更后重建或热更新 `provider-registry.ts` 活跃实例状态，确保 `enabled: false` 立即生效。
4. **重启清场屏障与事务句柄固化（B-P1-09、D1 建议 1）**：
   - `provider-process-registry.ts` 向 `runtime-host.ts` 返回每个旧工作区/线程的清场状态，清场未确认退出时阻断该线程自动续跑；
   - `withWriteTx` 向下传递事务限定写入句柄 `WriteTxDb`，`appendThreadEvent` 仅接受该句柄，编译期杜绝事务外写事件。
5. **HTTP 与工作区安全边界（B-P1-05、D2 P2）**：
   - `http-server.ts` 增加统一回环 `Host` 头校验并覆盖 SSE、Workspace Image 与 Attachment Content；
   - 将分支列表 GET 中的隐式槽位写登记拆为显式 POST 同步或无写查询；
   - `launch-thread.ts` 隔离首发提交后若解锁失败记录告警但仍触发派发唤醒；
   - `workspace-git.ts` 定向清理缺失目录时只清理该目标登记，不降级执行整仓 `worktree prune`；
   - `codex/_internal/launch.ts` 收窄子进程继承环境为最小白名单，并对探测输出做脱敏截断。

### Slice 3 · Desktop 状态对账、草稿隔离与 4A 同构加固（D3）

1. **草稿上下文隔离与续发冻结（B-P1-10、B-P1-11）**：
   - `draft-store.ts` 复用空草稿时同时匹配 `(projectId, worktreeId)`（或显式更新目标绑定），确保「同分支新建对话」严格命中源线程工作树；
   - `use-conversation-controller.ts` 在续发结果未知时冻结完整提交载荷（正文、附件、模型、权限、`deliveryMode`、`commandId`），重放保持指纹一致，编辑时显式解除旧待确认意图。
2. **终帧与回执对账及停止入口解阻（B-P1-12、D3 P2）**：
   - `use-conversation-controller.ts` 收到发送回执时先与当前线程最新快照/终帧对账：若对应 Run 已终结则不写入 `acceptedRun`；
   - `composer-action.ts` 将活跃 Run 的 `stop` 判定置于 `sendBlocked` 之前，确保待答请求或模型不可选时仍可停止当前运行。
3. **缓存失效、渲染稳定性与 Story 同构（D3 P2）**：
   - 线程改绑成功时失效 `use-workspace-file.ts` 对应线程的预览查询缓存；
   - `transcript-reader.tsx` 用稳定回调引用传递 `onOpenDiff`，恢复 `ConversationTurn` 的 `memo` 命中率；
   - 更新 `workspace-branch-management.stories.tsx` 与 `project-lifecycle.stories.tsx` 接入生产 `ThreadSidebar` 与延迟草稿路径；
   - 调整 `story-transport.ts` 响应当前 Storybook 工具栏选中的主题与语言，防止默认设置回写污染 4A 证据。

### Slice 4 · `scripts/` 剩余门禁与取证可靠性修复（D5）

1. **计划归档与进度投影统一（S-P1-01、S-P1-02）**：
   - 抽出共享 `scripts/lib/plan-frontmatter.mts`（供 `archive-plan`、`sync-progress`、`conventions` 共用）；
   - `archive-plan.mts` 强制校验原状态为 `active`、`code_status` 为 `merged`、且在主工作树执行，保留 `pending-e2e` 与 `verified` 区分；
   - `sync-progress.mts` 支持主计划显式声明覆盖 Issue 列表，统一在线/离线完成口径，且不因远端里程碑关闭跳过 `pending-verify` 能力槽。
2. **快检选择器与隔离保护（S-P1-03、S-P1-04、S-P1-05）**：
   - `flow-context.mts` 与 `check-fast.mts`：不再把 `docs/plans/` 下可执行脚本判为 `closeoutOnly`；纯 SQL 迁移变更命中 Server SQLite 测试；`apps/server/scripts/*` 命中 `typecheck:scripts`；共享包变更命中下游包测试；纯删除变更保留父包检查目标；输出区分“实际运行”与“未选中”；
   - `check-refactor-metrics.mts` 拒绝或剥离透传 `--root` 参数，将绝对路径映射到临时副本并对零目标显式告警；
   - `delivery.mts` 的 `sync --cleanup` 改以已刷新远端基线与目标 ref 预期 SHA 为准，先成功删 ref 再删目录，并在 JSON 中准确反映部分成功状态。
3. **实页取证与次级门禁收敛（S-P1-06、D5 P2）**：
   - `ui-inspect-live.mts` 绑定实际运行的 Host 版本/构建标识、目标 `threadId`/`runId` 与动作前后消息锚点；
   - `ui-inspect.mts` 每次运行使用独立输出目录或清理旧产物，按文本范围测量折行；
   - 抽出共享 AST import 提取工具统一 `packages-and-arch`、`test-policy` 与 `storyboard-governance`；修复 `test-policy` 非空断言漏检、`knip.jsonc` 根脚本全入口掩盖、`markdown-links` 续段与 Setext 标题、`workloom-router` `bench` 红线非零退出码及 daemon 身份锁、`dev.mts` 端口就绪绑定，并扩展 `DOC-LINK` 核对 `docs/architecture/diagrams/index.md` 覆盖。

### Slice 5 · 文档对齐与已授权测试加固（D1 + D6）

1. **文档校准（无需写测授权）**：
   - 更新 `docs/architecture/README.md`、`01`、`02`、`04`、`09`、`diagrams/stack.html`、`diagrams/stack-draft.html`、`diagrams/index.md` 与 `docs/product/glossary.md`，逐条销账 [analysis.md](analysis.md#三架构与产品文档漂移及术语漂移d1) 的全部漂移点。
2. **测试加固（严格锁定，仅在获得显式 4B 写测授权后实施）**：
   - 修复 `host-state-db.test.ts` WAL 归档假绿（归档前保持连接或确保未 checkpoint 的 WAL 帧真实存在）；
   - 补强 `execution-store.test.ts` 与 `runtime-store.test.ts` 的并发锁冲突与事务中途失败回滚断言；
   - 按优先级补齐 4 大高风险盲区：生产迁移原地升级、真实 `guardWrite → oRPC → SQLite → SSE` 端到端接线、进程清场+重启联合恢复、附件认领与设置损坏写盘保全；
   - 收紧 `runtime-host.test.ts` 恢复输入身份/终态断言，去除 `app-server-client.stdio.test.ts` 对精确墙钟区间的脆弱依赖。

## 开发前检查

按 [开发前四项检查](../../../handbook/workflows/issue-driven-development.md#开发前四项检查)：

1. **归属与过载适配**：
   - 线协议与跨端不变量归 `packages/contracts/src/`；Provider 抽象端口归 `packages/provider-core/src/`；运行状态机/事务/安全/设置归 `apps/server/src/`；草稿/对账/Story 归 `apps/desktop/src/`；治理门禁归 `scripts/`。
   - **>400 行文件保护**：触及 `scripts/sync-progress.mts`、`scripts/delivery.mts`、`scripts/workloom-router.mts`、`apps/server/src/providers/codex/codex-adapter.ts` 等过载文件时，新增解析/判定逻辑必须抽为独立纯函数模块（如 `scripts/lib/plan-frontmatter.mts`、AST import 工具），禁止继续往过载文件塞入新职责。
2. **实现四选一**：
   - 全部采用**复用与扩展既有仓内模块**（Zod、oRPC、Effect、Node SQLite/Drizzle、React Query/Zustand、Node 24 `.mts`），不引入新第三方依赖或外部测试框架。
3. **多阶段互斥状态与非法转换**：
   - **审批请求**：`pending` → `resolved` 必须同时校验 `threadId + attemptId + requestId`，跨 Attempt 响应一律拒绝；
   - **插话输入（`thread_inputs`）**：`queued → steering` 超时/断连归为“结果未知”并暂停队列待核对，禁止退回 `queued` 自动重发；
   - **活跃 Run 子集**：`queued` / `running` 由单一常量驱动 SQL 部分唯一索引与读模型，避免多处硬编码漂移；
   - **计划归档（`PLAN.md`）**：仅允许 `status: active && code_status: merged` 跃迁到 `status: archived`，拒绝 `draft` / `in-progress` 直接归档。
4. **旧入口退役**：
   - Slice 1 同切片删除 `packages/provider-core` 无消费方法与 `packages/contracts` 孤立 `ProjectScript`；
   - Slice 4 同切片移除 `archive-plan`/`sync-progress`/`conventions` 各自重复的 PLAN 解析分支与 3 套重复 import 提取，不保留兼容壳；
   - Slice 2 设置字段级损坏仅保留只读兼容与原始备份，不保留“静默覆盖原配置”的旧写回路径。

## 二、分片验收矩阵

| 切片 | 必跑验收命令 / 证据 | 特殊门禁 |
| --- | --- | --- |
| **Slice 1** | `pnpm run check && pnpm test` | 跨包契约变更必跑 L2 |
| **Slice 2** | `pnpm run check && pnpm test`、`pnpm run db:verify-migration` | 核验设置防砖、禁用即停、清场阻断续跑 |
| **Slice 3** | `pnpm tokens:check`、`pnpm run check:fast`、`pnpm storybook:build`、`pnpm ui:inspect` + 实页读回 | 严守 ADR 0012，0 桌面断言测试，双主题双语核对 |
| **Slice 4** | `pnpm run check && pnpm test` | 用无副作用反例核验 `plan:archive`、`check:fast`、`metrics:mutate`、`delivery` |
| **Slice 5** | `pnpm run check:conventions`（含 `DOC-LINK`）；获 4B 授权后跑 `pnpm run check && pnpm test` | 测试文件改动必须先获显式 4B 授权 |
