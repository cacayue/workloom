# 04 协作、写入并发与审计边界

本专题维护工作区并发写入隔离、受控写入通道、资源归属、评论锚点与多人/多执行机演进边界。核心原则是**把现行已实现的单机写 Run 互斥，与未来 Host 受控写入通道及多人在线机制严格分开，不对直接写磁盘的外部 CLI 子进程承诺物理代次拒写**。
[返回总览](README.md) · [现行运行与委派代码入口](codebase-domain-map.md#运行与恢复)。

## 现行并发隔离 vs 未来受控通道

![工作区并发与写入隔离：现行单活跃写 Run 互斥与独立 Worktree 并行写，对比未来 Host 受控写入通道边界](diagrams/workspace-concurrency.png)

[放大 SVG](diagrams/workspace-concurrency.svg) · [Mermaid 源](diagrams/workspace-concurrency.mmd) · [核心图示总览](diagrams/index.html)

| 维度 | 现行实现（As-Is · M1.7 已交付） | 未来受控通道（Target / Later） | 诚实边界（严禁承诺） |
| --- | --- | --- | --- |
| **本地网络与身份** | Host 仅监听 `127.0.0.1`；所有 HTTP/SSE/文件/附件入口经 [write-guard.ts](../../apps/server/src/transport/http/write-guard.ts) 校验回环 Host 与来源；首发/续发使用固定 `local` 作用域 + `commandId` 去重 | 局域网多人阶段引入认证成员 `actorId`、项目角色与 HTTPS；多执行机引入 `Environment` 身份 | `local` 作用域不能证明具体操作者；回环/来源校验不等于成员认证 |
| **共享目录写并发** | **单活跃写 Run 互斥**（[execution-store.ts](../../apps/server/src/persistence/runtime/execution-store.ts) / [queue-store.ts](../../apps/server/src/persistence/runtime/queue-store.ts)）：同一规范化工作目录内至多 1 个已认领未终结写 Run；其余写任务可入队但竞争失败保持 `queued`（不报权限错、不暂停队列），只读任务与其他目录照常并行 | Host 自身受控写入接口（受控文档保存、受控画板 `baseRevision` 校验、受控数据库事务）按文件基线或事务条件更新拒写冲突 | **明确淘汰并严禁承诺对外部 CLI（Codex / Pi / Antigravity 等直接写磁盘进程）的「代次写租约（fencing token）物理拒写」**；旧进程若未退出，Host 仅能登记 PID 并在重启续跑时阻断对应目录自动续跑 |
| **并行代码修改** | 通过 `agent_spawn` 的 `isolation: "worktree"` 从父目录当前 `HEAD` 创建独立 Git Worktree（不夹带父未提交修改）；交付责任人（默认主线程）核对差异与提交，Host 不自动合并 | 延续独立 Worktree 隔离，配合候选与检查证据汇总 | 独立 Worktree 仅隔离代码副本，不隔离端口、数据库、浏览器或系统进程 |
| **只读复核与归因** | 只读委派由驱动强制禁写（不支持时返回 `scope_not_enforceable` 拒派）；结算仅读绑定 Run/Attempt，不采集目录指纹 | 配合受控变更视图区分 Host 受控写入与外部工作区变化 | 文件监听发现工作区改动时，不能可靠证明是哪个外部进程或未托管 CLI 写入 |

独立检出不会改变执行权限或隔离凭据。未确认旧写者退出前不得启动重叠写者。成员派发与取消见 [09](09-delegation.md)。

## 三类数据使用三种机制

| 数据 | 机制 | 阶段与边界（Non-Goals） |
| --- | --- | --- |
| **项目源码与 Markdown 正文** | 文件保存、基线冲突检测与 Git 分支/Worktree | **现行 + 长期真源（INV-03）**；不另建文档 Revision 主库；设计画板与冻结的 `design-handoff` 交接包同样是文件并归 Git，不由 Yjs 维护（[ADR 0022](../decisions/0022-unix-ui-design-canvas-and-handoff-boundary.md)） |
| **运行态、委派、决定、评论与审计** | Host SQLite 事务（`BEGIN IMMEDIATE`）+ 追加审计事件 | **现行核心已落 `host-state.db`**（输入、回执、Run/Attempt、委派与审计）；不做逐字协作合并，不为全量对象强建完整事件溯源 |
| **多人实时文档编辑与在线态** | Yjs 13 CRDT + Awareness 临时态 | **Later 多人协作目标，当前未接入**；Yjs 只做并发文本合并，不承载字段级授权；Awareness 不作身份认证或长期审计 |

## 个人 → 局域网

- **当前个人/1–3 人本机版（已实现）**：单 Host + 本地 `host-state.db` + 本机文件与 Git。小团队通过各自 Git 分支/Worktree、提交与 PR 交接成果，不共享可写 checkout、SQLite 文件或个人 Provider 凭据。
- **未来局域网多人版（Later Canvas-Collab）**：多浏览器连接同一 Host，引入成员认证 `actorId`、项目角色、HTTPS、受控房间权限（Yjs WebSocket 按文档鉴权，撤权即断连并拒收离线旧副本）与服务备份；SQLite 仍留 Host 本地磁盘，由单 Host 串行/并发调度读写。
- **未来多执行机（按需评估）**：Hub 持任务与审计，Runner 持各自凭据与工作目录并主动建立认证连接，所有路径携带 `Environment` 身份。

**边界（Non-Goals）**：
- 客户端严禁直接共享访问 SQLite 数据库文件；少量用户不自动迁移 PostgreSQL。
- 不可信成员须使用独立操作系统账户或容器隔离执行；界面权限不等于 Shell 与文件系统沙箱。
- 仅在真实写并发、可用性或多 Host 需求出现时才评估迁移 PostgreSQL，迁移须核对 ID、引用、附件与审计并保留回退旧库。

## Agent 多人协作规则

下表区分**现行本机多成员协作规则（M1.7 已实现）**与**未来受控通道/多人协作扩展（Later）**：

| 场景 | 现行实现（M1.7） | 未来受控通道与多人扩展（Later） |
| --- | --- | --- |
| **并行只读调查** | 免写互斥并发执行；要求禁写时由驱动强制执行，不支持即返回 `scope_not_enforceable` | 按成员/角色权限前置过滤知识与图谱来源 |
| **并行代码修改** | 每个写成员使用独立 Git Worktree（从父当前 HEAD 切出），主线程核对差异并集成；同目录写任务经单活跃写 Run 互斥排队 | 延续独立 Worktree + 指定集成人审查合并；不自动合并主分支 |
| **同一设计画板修改** | 尚未实现（Later） | 同一画板同一时刻仅 1 个批注回合，写盘前由画布受控服务核对 `baseRevision`（见 [10 单回合批注合并护栏](10-ui-design-canvas.md#单回合批注合并护栏)），不参与业务源码写互斥 |
| **共享终端与外部发布** | 暂无交互终端；命令卡仅只读查看输出 | 受控 PTY 终端多人可读、单人输入租约；发布须明确授权，结果未知先对账 |
| **并发写冲突与过时写入** | 外部 CLI 进程不承诺代次拒写；Host 负责单活跃写 Run 互斥与进程 PID 追踪 | 仅在 Host 自身受控写入通道（受控文件保存、受控画板、数据库事务、远端托管接口）校验基线/版本并拒写过期提交 |
| **共享运行时资源（端口/库/浏览器）** | 由项目工具/脚本各自管理 | Host 按运行记录受托资源的分配、归属与释放；Worktree 不代管端口与数据库 |
| **父子通知与唤醒** | 成员完成与阻塞按可恢复队列通知父线程，状态事件与父唤醒分离，不靠消息隐式扩权 | 仅在实证需要时评估网状信箱或多人频道（见 [09 后续能力](09-orchestrator.md#后续能力按收益选择)） |

## 验证期间的候选与资源归属

- **项目工具准备与受托资源归属（[ADR 0026](../decisions/0026-project-review-policy.md)）**：检查所需的专业环境由项目工具按检查方式准备，不在编排器内预设独立巡检阶段。Host 关联实际候选，按需记录受托管理的服务实例、端口、浏览器会话或数据源的归属、使用范围、释放责任和恢复条件。Worktree 只隔离源码；复用既有服务须核对候选与环境，绝不因任务或检查结束停止用户自有服务、清理他人数据或回收无归属资源。
- **独立临时数据源、浏览器上下文与隔离不足停检**：实页巡检属于项目工具的一种用法——被测服务直接绑定空闲临时端口，回传实际地址并核对实例身份，使用**独立临时数据源与独立浏览器上下文**，不触碰真实业务库；**隔离条件不足时必须停止/拒绝对应巡检**（不得降级复用真实环境冒充隔离检查）；清理临时环境前须先留存待交付材料与证据；运行资源隔离不等于操作系统沙盒。
- **验证期间防混写与输入变化校验**：同一受控 checkout 的验证与 Agent 写入串行协调，并检测外部文件变化。检查开始与结束时核对相关输入；期间发生变化且无法证明实际使用哪份输入时，保留原输出、将适用性标为“无法确认”，重新确定候选后再补跑受影响检查，不得将进程退出 0 归给验证后才出现的代码；完成提交前仍须执行[适用性校验](02-runtime-and-providers.md#证据适用性与完成时校验)。
- **远端副作用边界**：`command_receipts` 与 `thread_inputs` 只保证本机命令受理去重与投递，不保证远端副作用恰好一次；外部回执丢失必须保留未知并按原请求标识对账，支持幂等键的来源沿其协议处理，不生成新请求掩盖旧动作。

## 保存实际决定与执行记录

*（现行 `host-state.db` 已记录命令回执、Run/Attempt 与 `delegation_audit_events`；完整多人审计事件模型归 Later）*

未来多人审计事件按主体（`actorId`/`actorKind`/`onBehalfOf`/`grantId`，取自服务端认证连接而非客户端自报作者名）、范围（`workspaceId`/`projectId`/`workItemId`）、执行（`threadId`/`runId`/`providerInstanceId`）与成果（`resourceRef`/`baseRef`/`resultRef`）记录。保留策略分三档：
- **长期**：实际决定、审查、独有评论、必要设计快照与验收证据（敏感信息凭独立引用脱敏或删除，不以“不可覆盖”禁止删秘）；
- **按项目策略**：对话、工具输出、浏览器与终端日志；
- **短期**：Token 热流、在线态与重连缓冲。

## 评论如何锚定

*（Later Workbench / Canvas-Collab 目标契约，尚未实现）*

| 对象 | 锚点组成 | 失效处理 |
| --- | --- | --- |
| **UI 设计画板 / 开发预览** | 画板：`boardId` + 画板/交接包版本 + `data-slot`/DOM 路径或归一化区域 + `#n` + 截图；开发预览：`previewUrl` + `CandidateRef` + selector + 截图（均附视口、主题与状态） | 无匹配、多匹配或结构变化标“锚点失效”，保留原截图由人重定位，不自动吸附；画板锚点不记源码路径 |
| **项目文档** | `repo` + `checkout/path` + 标题或范围 + 引用文本（历史附 `commit`） | 不向正文注入 `blockId`；改名或结构变化标待重定位，不悄悄漂移 |
| **代码与执行证据** | 代码：`repoId` + `commit` + `path` + 行/diff 范围；证据：`evidenceId` + `executionId` + `CandidateRef` + 验收条件 | 候选变化后保留原范围，不冒充新候选结论 |

> 历史泳道图 `diagrams/collaboration-swimlane.*` 描述早期普通文档维护交接，已退出默认入口并留存于 [图示目录](diagrams/README.md#历史图存档保留证据退出默认入口)。
