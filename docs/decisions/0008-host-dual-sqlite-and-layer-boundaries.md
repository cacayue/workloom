# ADR 0008：Host 采用物理双 SQLite 库与 Effect Layer 组合根边界

> 2026-12-19：[ADR 0033](0033-project-memory-and-dream.md) 修订派生索引的输入与主库的协调职责。以下保留原决定。

日期：2026-11-26。所属任务：[Issue #5](https://github.com/cacayue/workloom/issues/5)。
状态：目标架构已接受。Phase 1 的 Host 主库与 Layer 装配已落地；Phase 2、Phase 3 仍按独立任务实施，不能据主库实现认定派生索引库已交付。

本决定细化（amends）[ADR 0007](0007-knowledge-and-native-session-ownership.md) 的 SQLite 持久表与派生表边界，并修订[技术栈 · Host 数据库与领域仓储](../architecture/01-technology-stack.md#host-数据库与领域仓储)中关于知识索引先同库逻辑隔离的约定。

## 决定与范围

- **按恢复语义分物理双库（不按模块数量分库）**：
  - 主状态库 **`host-state.db`**（服务键 `HostStateDb`）：存放所有不可靠扫盘恢复的持久状态（Runtime、Workspace `Project`/`WorktreeSlot`，及后续 `Decision`/`Review`/`CheckExecution`/`ThreadChecklist` 等），由唯一有序迁移链 `drizzle/` 管理；迁移失败阻断 Host 启动。首版前直接定名，不保留 `runtime.db` 兼容搬迁逻辑。 线程收尾按[ADR 0014](0014-lazy-thread-launch-draft-reuse-and-settle.md)使用可空时间戳 `settled_at`，不使用 `threads.status` 枚举；纠偏标记、高影响规则哈希验证凭据与 `attempt` 消费账本归口主库，见 [ADR 0019](0019-knowledge-flags-hash-verifications-and-host-mcp.md)；极薄多 Agent 协作微内核的协作会话、成员、追加消息表、已读游标、Outbox 与聚焦卡表归口主库（取消 `plan.md` 回写且不另建 `.ndjson` 文件总线），见 [ADR 0020](0020-workbench-step-orchestrator-and-interaction-boundaries.md)。
  - 派生索引库 **`knowledge-index.db`**：仅存放可由工作区 Markdown 确定性重建的 FTS5 全文与正反向链接索引，采用平级独立迁移目录 `drizzle-knowledge-index/`（不嵌套于 `drizzle/` 下），打包随 Host 分别复制两套迁移目录。主库持久表严禁外键依赖派生索引表。
- **Effect Layer 组合根装配与故障隔离**：
  - `HostStateDb`、各领域 `*Stores`（`RuntimeStores` / `WorkspaceStores` 等）及 `RuntimeHost` 在 Server 启动入口通过 Effect `Context.Service` + `Layer` 统一装配；同库多模块通过 `Layer.mergeAll(...).pipe(Layer.provide(hostStateDbLayer))` 共享唯一连接与单次迁移；HTTP/WS 路由经 `yield* RuntimeHost` 消费，停机按依赖逆序先停入口与执行器再关库。
  - 领域用例与 `*Ports` 保持纯 TypeScript 同步窄接口，不向业务层或前端传播 Effect 类型。
  - `KnowledgeIndexService` 作为深模块私有托管 `knowledge-index.db`：启动打开/迁移失败或检测到损坏时不阻断 Host 启动，立即降级为 `degraded` 并在后台尝试单次安全自愈重建（移走损坏文件及 `-wal/-shm` → 建新库迁移 → 重扫 Markdown），期间工作区文件直读照常可用。
- **短事务、无跨模块 UOW 与事件分界**：
  - 通用 SQLite 基础设施统一启用并校验 `WAL`、`foreign_keys = ON`、`busy_timeout = 5000`、`synchronous = NORMAL`、`temp_store = MEMORY`，提供 `withWriteTx`（`BEGIN IMMEDIATE`，拒绝异步回调）与 `withReadTx`（`BEGIN DEFERRED`）。
  - 不引入通用 `Repository<T>` 或跨模块隐式 `UnitOfWork`；文件系统、Git 与 Provider I/O 均在事务外；跨表原子写入收敛在具体持久化适配器的短写事务内；跨领域流程按步骤可续做，由主库外键及复合外键 `(worktree_id, project_id)` 守住引用一致。
  - `thread_events` 严格仅作可裁剪的跨端增量同步游标流，不充当长期决策或审计档案。

## 原因、代价与重议条件

- 参考 T3 Code、Orca 与 codeg 的单机 SQLite 实践：单主库保留外键强一致与短事务原子性，独立索引库隔离 FTS5 批量写锁与损坏自愈；客户端切换本机/远程 Host 留在客户端传输层，不伪装成同步 Store，也不允许双活 Host 共用同一份 `host-state.db`。
- **代价**：Host 构建需打包两套平级迁移目录；当前同步端口面向单机 `node:sqlite`。
- **重议条件**：仅当真实多实例或写并发需求要求接入 PostgreSQL 等异步外部数据库时，再将领域端口返回值统一升级为 `Promise<T>`、把迁移抽离为独立升级入口，并将启动对账升级为按实例租约回收。
