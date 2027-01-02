---
owner: apps/server/src/runtime
last_verified_at: 2026-12-22
recheck_when: context-continuity.ts、board-source.ts、mcp-session-registry.ts、orchestration-tools.ts、board-access.ts、board-cursor.ts、board-store.ts、thread-events.ts、runtime-store.ts、queue-store.ts、execution-store.ts、runtime-host.ts、run-executor.ts、session-manager.ts、session-entry.ts、../process/provider-process-registry.ts、policy-resolver.ts、target-resolution.ts、provider-availability.ts、permission-policy.ts、workspace-skills-refs.ts、../shared/host-context-blocks.ts、../persistence/sqlite.ts、../persistence/runtime/schema.ts、../persistence/runtime/workspace-store.ts、orchestration-handlers.ts、orchestration-mcp-server.ts、orchestration-facade.ts、attempt-control.ts、attempt-events.ts、child-decisions.ts、delegation-kernel.ts、delegation-store.ts 或 ADR 0013 变更
---

## 职责与非职责

[startRuntimeHost](runtime-host.ts) 装配 launch、send、读取和取消用例。[makeRunExecutor](run-executor.ts) 把已受理的执行派发给适配器。这里不实现 Provider 原生协议。

## 拥有的状态与唯一写入入口

Run/Attempt 的状态变更通过 [RuntimeStores](../shared/ports/runtime-stores.ts) 写入。命令受理由 [createSendCommandStore](../persistence/runtime/runtime-store.ts) 入库，执行事实由 [createRuntimeExecutionStore](../persistence/runtime/execution-store.ts) 入库。实时快照由内存中的 [LiveStreamHub](live-stream-hub.ts) 发布。

### 任务计划

[会话事件泵](session-entry.ts) 按接收顺序消费事件，[执行器](attempt-events.ts) 核对线程、Run、Attempt、Provider 会话及原生回合，在该 Attempt 的锁内处理更新和终态。Codex 与 ACP 的计划通知均无源序号；Host 的 revision 只表示成功记录的版本。终态之后的计划不写入。拒绝、回滚或失败的写入不会发布新计划，也不会清掉上一版。

- **当前计划**：`GET /api/threads/:threadId/stream?afterSeq=<throughSeq>` 的 `live.snapshot.snapshot` 带 Host 指定的当前 `threadId/runId/attemptId`，计划写入成功后同时带 `plan` 与 `planRevision`。当前身份不依赖已加载的历史页；`live.terminal` 关闭对应 Attempt 的实时状态，重订阅无活动派发时收到 `snapshot: null`。
- **历史计划**：`GET /api/threads/:threadId` 的 `plansByAttempt[attemptId]` 为 `{runId, attemptId, revision, plan, updatedAt}`，按返回的 Run 窗口读取；历史分页用同一快照接口的 `includeHistory=true&runsLimit=…&runsOffset=…`。从快照的 `throughSeq` 接续 `sync.event` 的 `entry.change.kind === "planUpdated"`，`entry.at` 即该版的 `updatedAt`；收到 `sync.resync_required` 后重新读快照并订阅。不要把 revision 当作会话游标。
- **合并规则**：同一 Attempt 只接受更高 revision；同内容不产生新 revision 或计划更新帧。`plan: []` 是有版本的清空，缺字段才是无计划记录。原轮续跑以实际 Attempt 身份区分，新 Attempt 不继承上一轮计数；历史始终读取指定 Attempt 的最后版本，不能回退到最近的非空计划。计划列表项仍是 `{step, status}`，三态为 `pending | inProgress | completed`，不改变运行终态。

## 依赖方向与外部契约

### 分支历史与原生接续

分支快照只提供直接来源的定位标记。Host 校验来源可读、目标轮次仍属于该线程且未撤回，不为分支读取来源正文，也不沿祖先链拼接消息。来源权限撤销时通知直接分支刷新；快照、增量及实时流都过滤未授权的来源标记。旧 Host 的 branchHistory 仅作兼容解码。

来源标记不可见时，子会话仍有自己的模型和运行模式默认值。历史读取与原生分叉回执分别核对；重新读取不调用分叉。创建结果未知时只核对原目标，明确另建才产生新目标。

### 发送与执行

普通发送先固定模型、权限请求与绑定，继续检查引用与附件归属。首发、空闲续发和真实队首共用 [运行准备](runtime-host.ts)：解析模型与有效权限，核验检出目录、Skill 和主预设适用的引用。真实排队不提前探测目录或登录；普通发送不强刷模型。没有指定模型且未配置默认时，[resolveModel](../providers/provider-registry.ts) 仍负责选出实际默认，冷态可能等待首次快照。插话仍核对原 Run、目录和权限；成员续问保留专属授权检查。

## 原对话按需隔离

已在项目主目录的空闲对话，从原工作目录菜单进入「隔离工作树」并选择起点分支，或直接选该项目已登记的工作树。打开起点列表或取消不会建树。只有显式选择才调用 `PATCH /api/threads/{threadId}/binding`，正文、普通续发和恢复读回都不创建工作树。Host 先核线程权限、待处理输入、活动运行、委派和后台任务；核验目标后才提交绑定。同一对话已有有效绑定时复用，显式指定其他槽位时拒绝。失败不提交输入；客户端保留草稿，若结果未读到，重读线程和槽位，不以读失败触发创建。

HTTP 请求例：`{"projectId":"P","worktreeId":null,"isolateWorktree":{}}`。新建复用 #775 项目基线与 origin 偏好；提供 `isolateWorktree.baseBranch` 可明确指定起点分支。指定非空 `worktreeId` 则只绑定已登记的目标，不接受同时指定起点。此请求不改变执行权限，也不改变委派从父检出 HEAD 起树的语义。旧 Run 仍记录旧目录；后续 Run 按新绑定执行。旧原生会话与新目录不符时，Host 从已持久化历史恢复上下文，不把旧目录的连接用作新目录执行器。

## 命令受理与恢复

从[首发](launch-thread.ts)或[续发](send-message.ts)追到[受理事务](../persistence/runtime/runtime-store.ts)。先以 scope 和 commandId 找回执，原载荷一致才算重放；同键异载荷冲突。同线程从准备到受理串行，不同线程可并行；插话回执在释放受理锁后等待。

- **首发与空闲续发**：同一事务写入输入、`queued` Run 和带 `runId` 的回执。Run 已拥有这条输入，不能通过待发队列编辑；由原调度器领取后启动。只有原生回合确认后才显示运行并尝试生成首发标题。若普通续发事务发现当前空闲，且尚未完成运行准备，则该次判定不写任何记录。准备完成后再次进入事务，按当时的审批、绑定、队列和回执作决定。
- **空闲复用**：普通对话成功结束后，仅对提供复用校验且非单次执行的会话保留 45 秒。同线程下一次派发撤销回收计时，并复核目录、权限、适配器及工具挂载。到期仍有执行持有者或活跃委派时不关闭。失败、取消或退出未知不延迟原有清理。
- **真实排队与插话**：有活跃 Run、积压、暂停或显式按来源重试时，可写入待发并返回 `runId: null`，后续用 `inputId` 对账。未决审批或提问阻止新发送，不删除原队列。可用的插话仍指向原 Run。队首准备完成后，[出队事务](../persistence/runtime/queue-store.ts)重新核对队首、暂停、绑定及成员资格，原子领取；已取消、重排或改写的输入不会用旧准备结果派发。
- **启动失败与重启**：直发的 Run 与原输入、回执一起保留。启动失败或送达未知时保留后来输入并暂停，不能以原键再次派发。无 Attempt 的已领取输入可以证明未派发，重启保留原 Run，默认等待显式恢复；可能已送达的输入按原 Attempt 收口，不作为队首自动重发。

- **明确再执行一次**：用户提交的是新意图，需要独立输入与回执。Attempt 记录某次 Run 的派发事实，不能给旧 Run 追加尝试来冒充新请求。[桌面重试](../../../desktop/src/features/thread/DOCUMENTATION.md#刷新前后还能重放同一命令吗)带回原引用；新命令按当前绑定检查线程引用、预设可见性、成员续问资格和 Crew 有效性。桌面通过 `send?intent=retry` 标明回合重试，冻结命令中的 `retryOfInputId` 参与判重并在受理时核对同线程来源。旧命令缺来源时保持未知。整组重试还核对原成员 ID 列表和顺序，缺失或变动则拒绝；普通新消息仍可只指定 Crew ID。已经受理的同命令重放先匹配回执，不重新选人。
- **受理已知，插话送达未知**：[队列仓储](../persistence/runtime/queue-store.ts)保留目标、标记 Runtime:OutcomeUnknown 并暂停。原运行结束不会重送。取消暂存后原目标和未知错误仍可从快照、SSE 和历史读回，不能断言已撤回。普通线程还可在核对后[显式恢复](../persistence/runtime/execution-store.ts)解除不确定输入的目标绑定。没有待排输入时，手动续跑另建延续输入。
- **继续时核对目标**：桌面从当前快照发送 [expectedTarget](../../../../packages/contracts/src/runtime/thread-contract.ts)。鉴权后，[受理事务](../persistence/runtime/execution-store.ts)优先按恢复命令 ID 读原回执，首次受理才核对工作位置、中断运行或暂停队列。队列核对暂停原因、保留运行、待排输入顺序和各输入变更序列；同一输入在点击后被改写也会返回 `blocked / target_changed`。不带目标或使用 `manual_resume` 的旧调用仍按原规则受理。
- **只继续原轮**：主会话和成员的取消轮确认使用 `original_run`。事务复核最新取消轮、取消确认、工作位置、暂停原因和待发快照，只新建一条通过原模型和工作区预检的续跑输入与 Run。成员用同一子线程的新任务记录绑定该 Run。领取器只对这条 Run 越过队列暂停，仍核对权限、待办和写者；续跑结束不解除暂停、不清除未知插话绑定。重启前未派发的原轮续跑不作为可放行的保留队首；队列暂停时也不会自动续跑。
- **只重试队首**：对普通线程提交 `queueAction({kind: "retry"})`，只核验暂停队列中那一条输入。修正失败队首用带 `retryOfInputId` 的新命令替换；原输入保留为已取消。两条路径都不解除队列暂停。重新打开后按输入读回实际结果。
- **恢复整条队列**：`resumed_queue.inputId` 指保留运行的输入或队首。在解除未知插话绑定的同一事务里，Host 按本线程实际解除的输入 ID 查原本地发送回执，逐条写入 `steer_released`（原 commandId、inputId）。[线程快照与 SSE](../../../../packages/contracts/src/runtime/thread-read.ts)都带这份记录，[桌面](../../../desktop/src/features/thread/DOCUMENTATION.md#刷新前后还能重放同一命令吗)据此核对草稿。它只证明交回队列，不证明驱动已开始或早先插话送达。已取消项、被拒绝的继续和原回执重放不新增记录。
- **结构化片段单真值与 v15 结构化存储**：`send` / `launch` / `queueAction(edit)` 传入 `promptFragments` 时须经 [validatePromptFragmentsConsistency](../../../../packages/contracts/src/runtime/prompt-fragments.ts) 与正文、`references`、`executionMentions` 严格一致，并直接持久化于自 v15 引入的 `thread_inputs` 结构化列（`prompt_fragments_json`、`execution_mentions_json`、`main_preset_json`，不再借用 `systemMarkerRecorded` 系统事件标记）。`queueAction(edit)` 省略 `promptFragments` 时仅允许在正文、`references` 与 `executionMentions` 均未改变（例如仅改附件/模型/策略）时沿用原结构化片段；若修改了正文或引用/点名却未提供同步后的 `promptFragments`，直接拒绝 409 `Runtime:QueueConflict`（已移除猜测式片段调和）。无结构化片段的历史旧记录保持无片段降级读回。[快照读库](../persistence/runtime/thread-read-store.ts)、[增量水合](../persistence/runtime/thread-event-source.ts)与[历史展开](../persistence/runtime/thread-history.ts)直接从 `thread_inputs` 结构化列投影 `promptFragments`、`executionMentions` 与 `mainPreset`。
- **恢复显示**：索引流提示列表变化，单线程流按自己的游标补读。序号缺口、重同步要求或载荷无法还原时，[桌面分别重取父子快照](../../../desktop/src/features/thread/DOCUMENTATION.md#父子线程如何恢复)。正常退出以最后生效的「重启后自动续跑」为准。关闭时立即收尾并暂停未派发的保留项；开启时将判定留给下次启动。Host 重启另按[续跑条件](../../../../docs/decisions/0017-optional-restart-continuation.md)判断，不从断线事件发命令。

### 结构化选文引用

`citation` 只引用本线程已发送的用户提问或已结束、已持久化的回答，存入原 `prompt_fragments_json`。提问使用实际输入 ID；回答同时使用根输入 ID、Host 消息 ID 与 revision。弱身份可带快照和意见发送，不提供精确定位。新锚点与输入在同一事务核验，重放优先返回原受理回执，已接受的队列项不因后来无法回源而改写或重发。

- **读取**：快照和线程 SSE 加 `?citationVersion=1`；历史展开用 `POST /api/threads/{threadId}/segment`，请求体 `{threadId, view: "input", inputId, citationVersion: 1}`。相同版本的快照回显 `citationVersion: 1`。`citationSource` 存在表示已具备来源身份；归档、只读仍不允许创建。V1 正文为用户的 `prompt` 或回答的 `text`，保留原始 Markdown 和换行；锚点使用 UTF-16 左闭右开。回源按原线程权限读取，同版本先核摘录和偏移，版本改变只允许同一消息内按上下文唯一匹配。
- **写入**：新命令用 `serializePromptFragments` 生成 `prompt`。Provider 只收到序列化正文，不收到锚点、上下文或来源标识；摘录里的名字不参与 Host 的技能、文件或执行目标提取。队列内容编辑传 `citationVersion: 1` 和完整 `promptFragments`，清除全部片段显式传空数组。旧端保留读取能力，但省略片段、空数组或只提交旧类型都不能覆盖原批注。冻结重试原样保留引用 ID、锚点和意见。
- **隔离**：旧端读取及跨线程历史展开只投影摘录和意见文本。旧 Host 降级和桌面本地草稿不是上述协议保护的范围；回退之前须保留原记录并停用新建，直到旧端安全读写得到确认。

[附件](attachment-store.ts)上传临时文件完成后进入 pending，claim 时校验归属并生成线程副本。首发、续发和队列编辑分别持有在途附件，释放时按已提交输入核对副本；启动及周期清扫也核对存活线程，无引用且无持有者才回收。无法核对时保留。残片和待绑定文件的期限分别为一小时和一天。上传成功不是输入已受理。

**删除与恢复**：归档和收尾不清正文。删除命令先在[受理事务](../persistence/runtime/workspace-store.ts)封锁本线程和所属子线程、使相关引用失效，再回收执行、移除附件和可识别记录。清理中断仍拒读；重启时先重试清理，无法完成时保持隔离。既有排队引用保留来源不可用的缺口，不能据此重读原文。

恢复旧库时，必须另行保留当前 `WORKLOOM_HOME/conversation-deletions.json`，不能拿备份当时的文件替代。该文件仅含本机库标识、删除时间和拒绝重新导入所需的标识。恢复前[核对独立依据](../persistence/runtime/deletion-evidence.ts)，先补回缺失的删除标记，再开放请求；已登记的库缺依据或归属不符时拒绝启动。

## 协作接口破坏性变更（#480 R2）

旧客户端须升级。已撤下 MCP `handoff_read`、`handoff_transfer` 和 POST `/api/threads/{threadId}/handoff/{read,transfer}`。启动、发送、派发和追问不再接受 `deliverableRef`。历史引文不授予写权限。v17 启动调度前撤出旧失效任务，移除三张责任表。未确认写者或映射失败会阻断切换；不要绕过检查强行启动。

## 后台任务与历史预览

[进程管理器](../process/background-jobs.ts)归 Host，不归单轮 Provider。Linux 需要用户级 systemd 和 ss。完整访问、默认交互模式下，MCP 以仍在运行的 Attempt 解析线程和 cwd。job_start 用线程内 requestKey 去重，command 和 args 分传，不经过 shell；勿传凭据，命令参数和最近 16 Ki 字符日志保存在状态目录 background-jobs 中。job_list、job_logs、job_stop 和 job_restart 都只查当前线程。HTTP 端在 /api/threads/{threadId}/jobs 经授权读取或控制。服务仅在本实例监听回环端口、目标请求及指定 Story 检查通过后显示打开入口。

正常退出停所属单元，重启后保留记录，显式重启生成新实例。异常退出后只核对原单元是否已失活，未确认则显示未知，不自动启动或按 PID 终止。活动任务阻止收尾、归档和工作树移除。删除线程沿原删除流程回收所属任务和快照。

[静态快照](job-previews.ts)由 preview_publish 发布工作目录下含 index.html 的构建目录，preview_list 查当前线程的版本。指定 ?path=/story/... 时核对 index.json 并打开对应 iframe.html。消息按线程和 Run 关联版本；访问时重新鉴权并复用沙盒预览令牌，版本不依赖工作区文件或原端口。

## Working Board 读写与恢复

[Host 组合根](../host-program.ts)为每次启动创建一份 MCP 会话表，供 MCP 服务认证。Runtime 通过可中断的 Effect 获取按角色选择[挂载资源](../shared/ports/session-mount.ts)的函数。地址发布前，已有 Run 在领取前检查驱动能力，队首输入在预检建 Run 前做同一检查。无 MCP 的驱动可继续；需要挂载时，本轮扫描跳过整条线程，不抢占检出，也不让后续输入越过队首。发布后唤醒消费，重新预检并按当前权限选择挂载。组合根用编排门面、预设、Board、委派查询和受限的运行详情函数构造 Handler。HTTP 只分派请求；监听成功后组合根才向会话表发布实际地址。恢复调度可能先于地址发布，测量就绪不阻塞领取。

[工具发现](../mcp/orchestration-mcp-server.ts)按[角色定义](../mcp/orchestration-tools.ts)选择，权限与拒绝示例见 [09](../../../../docs/architecture/09-delegation.md#会话角色与对象范围)。[Pi](../providers/pi/orchestration-extension.ts)以 parent 定义过滤挂载名，不保证发现顺序相同。范围变化重开 Provider 会话并轮换凭据。无 MCP 的普通对话仍可运行。

- **何时维护**：[会话指引](../mcp/mcp-session-registry.ts)提示在长期目标变化、否决、关键发现和交接时按需整理，非逐轮必写。无压缩前钩子依赖，不注入正文。协作主线程按授权线程分别倒查 F1 的 `rounds`（含补充），再以 `input` 核对关键原话。普通及子线程只用已有上下文与可见定位，缺原话时求证，不借底稿扩大历史权限。需立即处理的发现走定向追问或任务结果。
- **读取**：`board_read({})` 取授权目录、当前运行输入定位 `currentInput` 。主线程另见最近已派发的用户输入定位 `latestUserInput`，插话后它可能不同于本轮首条输入。`{blockId}` 取正文，`{after: cursor}` 取增量与 `removedBlockIds`。初次全文用 `{after: 0}`。
- **合并增量**：先删除 `removedBlockIds` 指定的块，再按 ID **整块替换**返回的块（包括同修订块），最后保存本次读取游标。写回执只确认该次提交，不能代替已合并的读取游标。Board 的 `cursor` 与线程事件的 `throughSeq` 不通用。
- **写入**：`board_write({requestKey, title, markdown, kind})` 新建；更新还须带 `blockId` 与 `baseRevision`。父级默认仅主线程可见；`visibility: "members"` 搭配 `memberThreadIds` 指定直属成员，`"shared"` 给本次协作共用。子级默认只分享给父级和自己，可新建共用贡献，不能更改父级记录或他人贡献。
- **来源与历史**：可选 `sources` 为 `{threadId,inputId}` 数组。[来源核验](../persistence/runtime/board-access.ts)仅接受获授权线程已派发的输入。新块限 proposal、note、question、counterexample。看板不授予权限、不派发、不裁决。旧决定及替代链只读，按可见范围过滤来源和链接。
- **R4 映射**：按原 rootId、blockId、revision、cursor 和作者保留历史，先按完整替代链标记被替代块，再按读者权限投影，不能把隐藏的替代者解释为恢复旧决定。旧处置的三个引用只随原委派审计记录保留，不生成新绑定。v17 将非空核对记录按原作者、根线程、块和修订保存到只读历史 retired_receipts，删除 checked_through 列。新写入不再填占位值，原请求仍用于幂等比较。
- **事务**：[SQLite 仓储](../persistence/runtime/board-store.ts)在同一写事务内核验活跃 Run、Attempt 和直接绑定，按主线程、作者线程、请求键去重。同键同参返回原回执，异参拒绝。版本冲突返回 `{status:"conflict",current}`，重读合并后换键提交。迁移 v13 新增 `board_revisions`。v14 用 `board_access_cursors` 每板只记最近一次权限变化的游标，升级时对非空旧板从末次写入再推进一步。空板不写行，删除主线程时两表随其清除。
- **协作切换**：已有成员和底稿时，关闭、恢复协作（含编辑排队输入添加成员）与失效通知在同一事务推进 [Board 游标](../persistence/runtime/board-cursor.ts)，不改块修订。父级跨过权限变化时，所有含成员署名、指定成员或成员来源的块按当前权限重发，即使离线期间还写过其他块。撤权时清除受限来源和成员，隐藏署名；恢复后仍按当前关系授权。
- **用户只读**：`GET /api/threads/:threadId/board` 仅取当前授权投影（含面向用户的可选 `proposalHistory` 升序修订链与根用户专属 `proposalResponses` 响应记录；MCP `board_read` 不返回这两个字段）。展开时 `POST /api/threads/:threadId/board/source` 以当前读者投影复核 `blockId`、`threadId`、`inputId`、`acceptedSeq`，从 [F1 本地输入](board-source.ts) 只返回匹配的一条原文、类型、是否补充及创建时间。定位不符或撤权返回 404；两条路由均不缓存。根用户对当前非替代 `proposal` 块可调用 `POST /api/threads/:threadId/board/proposals/:blockId/respond`：
  - `confirmed`：仅在 `thread_events` 记录确认回执（零 DDL 迁移，随 `deleteThread` 清理），**不写入输入队列、不创建 Run、不唤醒模型**；一经确认，同版拒绝一切新的 `confirmed` 或 `revision_requested`（返回 `409 Board:already_confirmed`）。
  - `execution_requested`：仅主线程在用户明确要求后续选项时，写入 nextAction（label、scope），sources 关联最近已派发的用户输入。确认不投递；点击具体动作才提交当前版本和相同的 nextAction。修订等待期、动作缺失或不匹配均拒绝新投递。按线程、块、版本去重，沿用最近运行权限（缺省只读），原队列受理后记录投递；不代答驱动审批。
  - `revision_requested`：经根线程既有 `createSendMessageUseCase` / `commands.accept` 队列机制（`deliveryMode: "queue"`、`policy: { runtimeMode: "read-only", interactionMode: "default" }`、确定性 `commandId` 哈希）向主 Agent 发送限定为"仅调用 `board_read`/`board_write` 修订该块与版本、不得执行方案或改动文件、不得派发或转交子线程、不得代为确认"的显式请求；失败（如待审批阻塞、模型不支持只读）不写入虚假记录，受理后才将含 `delivery`（`status: "queued"`、`commandId`、`inputId`、`runId`、`queuedAt`）的 `proposalResponded` 写入 `thread_events` 并唤醒调度。按 `(blockId, requestKey)` 幂等重放、异参拒绝 `request_key_conflict`、旧版拒绝 `revision_conflict`、子线程拒绝 `caller_not_authorized`。
  提交后线程 SSE 只发送无正文的 `boardChanged`；撤权时旧读者收到失效通知，后续私有更新不向其分发。重连重新取授权视图，不写输入队列或唤醒模型。

## 从一次发送查运行详情

用 `agent_query_run_details({"by":"input","id":"I","limit":1})` 查询一次发送；也可以按 `command`、`thread` 或 `run` 指定唯一定位。默认 100 条，上限 500。与本地 `POST /api/run-details/query` 共用 [Host 投影](../persistence/runtime/run-query.ts)。`structuredContent` 与文本 JSON 同义；`replace` 清空旧视图，`upsert` 以条目 key 覆盖。保持定位不变，带上返回的 cursor 读下一页；hasMore 为 false 后可续查增量。游标失效返回 `cursor_reset` 和新快照。摘要每页替换，不跨页累加。

每次 MCP 调用重验挂载会话、活动 Run、Attempt 和当前成员权限。仅 `parent` 可额外查当前直属成员；限时引用不授予整线程详情。未建线程的首发拒绝只允许原 local 按命令回查。无权与不存在统一返回 `not_found`；会话失效或访问被拒时清除旧页。查询不领取、不读取成员正文、不消费成果。待决请求只按匹配 Attempt 显示 `wait_kind`；仅剩等待标记时为 `unknown`。

向 [Host](../host-program.ts) 注入可在查询期间变化的对象权限时，须给授权函数提供同步的 `isCurrent(scope, threadId)`。最后一次异步检查完成后，查询在同一轮同步代码中复核权限并构建快照。目标或调用者失权时拒绝查询；只有关联成员失权时，去掉该成员并重置旧游标。仅有异步回调的旧入口会再核权一次，但不能保证多个独立变化的权限在同一时刻都有效。

## 在三处界面读取执行结果

- 回复过程按 `executionOutcomes.runs` 显示当前 `blocked`、`unverified`，并独立保留运行错误。历史 `failedCalls` 中性展示，不参与阻塞判定。
- 运行详情用 `location` 找决定性证据，用 `evidence[].calls` 与 `recoveredCalls` 连回原调用。用 `runId` 查快照 `outline` 确定页，再按 Attempt、原生 Turn、导入批次和调用 ID 精确定位。明细移除时显示不可用。
- 对话洞察用同一份 `counts`，不从已加载的工具页累计。`legacyCalls` 是兼容归档事实；`legacyRecoveredCalls` 只读已有布尔标记，不伪造证据。未建模的普通调用不生成目标。

SSE 与 `/changes` 的 `historyChanged.executionRunId` 指定要重读的运行。调用 `GET /api/threads/{threadId}/runs/{runId}/execution-outcomes`，用整轮响应替换旧值。若返回水位小于已观察的失效通知，丢弃旧响应。单轮响应的 `totals` 只计该轮，不能直接替换线程总数。批次变更、断线或序列缺口重取线程快照。`runUpdated`、`attemptUpdated` 仍各自权威；终态后重读对应运行，以便未核验目标离开 pending。

[调用归档](../persistence/runtime/conversation-store.ts)与[证据仓储](../persistence/runtime/execution-outcome-store.ts)用同一事务水位。Pi 使用结构化读取的路径与参数匹配，分支或顺序不明的导入只保留调用事实。目标和核验只持久化安全标签、原因码和范围内引用。新增存储是 v17 的加法迁移；停用新客户端后可用旧 Host 打开同一库，重启新 Host 时保留证据。旧 Host 写入由兼容日志保留调用事实，不补签核验。

### 核验已推送的 Git 分支

1. 对所选 Run、Attempt 请求 `GET /api/threads/{threadId}/runs/{runId}/attempts/{attemptId}/git-ref-verification`。预览只读本地配置和检出状态，不读目标 ref。
2. 在确认界面显示 `remote`（`origin`）、完整 `ref` 和 `expectedCommit`。明确动作是核验已完成的推送。用户确认后，向同一路径 POST 原预览四个字段与 `confirm: true`；不接受远端地址、自定义 ref 或 verdict。
3. POST 返回 `goalId`、`evidenceId`、`throughSeq`。用单轮结果读取找到确认项，按 `evidenceId` 展开核验记录。发生 409 时，重新预览并再次确认；不自动重发。权限拒绝后清除旧预览。

Host 以原 Run 的已授权项目、worktree 和分支为边界。预期提交是预览时的当前检出 HEAD，非 Run 开始时的 HEAD。确认时重验绑定、HEAD、分支和目标身份。仅查询位于授权检出目录内、Git 配置唯一指向的本地 bare `origin` 推送目的地；新建或替换仓库、切换 ref、变更预期提交不覆盖旧目标。网络远端和目录外远端不可用。查询不改 Git 状态，不推送，也不从 Shell 日志推断推送已执行。

确切 ref 匹配为 `satisfied`；不存在或提交不同为 `blocked`；读取失败或读期间目标漂移为 `unverified`。匹配和不匹配记录短提交 ID，目标缺失时 `gitComparison.actual` 为 null。每次都是时间点证明；之后需要由用户再次触发核验，不自动轮询。

## 读取线程的上下文窗口与用量

本地客户端通过 [POST /api/run-details/insights](../../../../packages/contracts/src/runtime/conversation-insights.ts) 传入 `threadId` 和当前 `projectId`（通用线程为 `null`）。先取最新页，翻页时把 `nextBefore` 传为 `before`；最新窗口独立于历史页。线程、项目或读取权限变化时清空上一视图；重连重新读取，不能用旧分页值跳过核权。该入口不在 MCP 工具中，原运行详情与 Attempt 用量契约保持原口径。

[采集仓储](../persistence/runtime/conversation-insights.ts)按已验证的 Provider/版本收数值和来源标记。用量以 Attempt 为单位，窗口和压缩以原生会话为单位；父线程不合并子线程样本。缺基线、中断、淘汰和写入丢样都有标记，未知不算零。当前不能读取分类请求快照或压缩节省量。字段口径见 [C 工作项](../../../../docs/work/conversation-insights-c.md#d-如何取数)。

## MCP 目标发现与结果读取

`agent_targets({})` 先看实例摘要，按 `instanceId` 分页查模型，再用 `{instanceId, model}` 查看具体选项。模型清单的分页只适用于 MCP，桌面仍使用完整目标列表。派发时把实例、模型和选项放进 `target`，不要把它们平铺到顶层。

未点名的协作根线程按自主派工设置附带有限的 `crew_candidates` 目录摘要（最多 12 人，不含角色提示词）。MCP 目录的 `routing` 给出当前模式与去重的可见团队成员 ID，按预设摘要检查可用性。团队优先由模型判断职责匹配；仅限团队由 Host 在自主派发时重新校验成员身份且不接受目标覆盖。已有请求键回放先返回原回执。

`agent_presets` 提供只读配置目录发现：空参或 `{"view":"catalog"}` 按当前线程 `projectId` 可见范围列出预设与 Crew 摘要；`{"view":"crew","crewId":"..."}` 展开成员状态；`{"view":"preset","presetId":"..."}` 读取预设详情。不可用、缺失或越界项目引用返回对应状态与 `open_settings_presets` 修复路径，不提供 Agent 写入口。用户管理与发现通过 [执行预设服务](execution-presets.ts) 与 [SQLite 仓储](../persistence/runtime/execution-presets-store.ts) 持久化（HTTP 提供单一 `GET /api/presets/catalog` 快照、按需 `getCrew` 与 `deleteCrew`）；`savePreset` / `saveCrew`（`presetIds` 至少 1 项）缺省 `id` 创建新实体，传入 `id` 仅在写事务内更新现存实体并保留原 `createdAt`，已删或缺失实体明确返回 `404`（不 upsert 复活）。

用 `agent_read_thread({"threadId":"T","view":"rounds","limit":10})` 查受理记录，将返回的 `nextBeforeInputId` 作为下一页的 `beforeInputId`。用 `{"threadId":"T","view":"input","inputId":"I"}` 展开首条或补充所在的整轮。`inputs` 是本地指令，`turns` 按 Attempt 返回本地消息、版本和完整性，只有同一线程内的 `deliverySeq` 可比较送达顺序。未识别回合、本地缺档、找不到回合或消息不全时看 `gap`。无 Attempt 时 `turns` 为空，先看输入状态。直属子线程不传 `view` 时额外附带权威 `member`（标识、续问资格与授权更正）和 `memberRuns`，并在返回前复核授权。

轮次中的 `first` 和 `supplements` 用 `sourceKind` 区分用户、委派首发（delegation）、委派追问（delegation_follow_up）、系统续跑（continuation）和委派通知（delegation_result）。追问不推断操作者。用 `delegationId` 查 `tasks` 的当前绑定；通知的 `delegationResults` 保留整批原始绑定，续跑用 `continuation.sourceRunId` 回溯。任务摘要不作为关联键。

`resultAccess` 根据本地确认答案、部分记录和缺档分别返回 available、partial_history 或 unavailable。任务项只有尚未结算才是 pending；本地已有结果为 available，取消且没有 Run 则是 unavailable、无消费状态。展开后，若同一 Run 的助手消息锚点缺失、回答为空或消息不全，返回 partial_history；有可读回答且未发现缺口才标 available。缺少完整回合时查看各 Attempt 的 gap。

不传 `view` 仍按 `offset`、`limit` 读取 Run 页。两种入口都只允许当前线程和获授权的直属子线程。读取前和异步返回前复核权限，重连后使用当前会话凭据。

[派发与续问](spawn-selection.ts)和发给父 Agent 的指令块共用当前 Run 的选择。按输入 ID 读取最后一组点名；队列编辑整组替换，空列表清除。手动或重启续跑沿 `continuation_notice.sourceRunId` 回溯原请求，普通新消息不继承上轮点名。

- `agent_spawn`：整组 Crew 使用受理时冻结的预设 ID，子集不回查整组。若同时点名预设 A 和独立目标 B，分别传 `{presetId: A}` 或 `{target: B}`，不能借 B 改写 A 的模型或档位。只点名原成员不能新建替代线程。
- `agent_follow_up`：点名已有成员或混合点名时，新追问可发给列出的 `childThreadId` 以及本次请求实际派出的成员，不能借用其他无关历史线程。无点名时可自主续问。原命令先按原载荷重放；[新命令受理前](orchestration-facade.ts)重验父 Run 与点名，越界返回 `scope_not_enforceable`，不写入子输入或任务。用户直接追问仍按线程权限与可续问状态判断。

目标不可用或越界时，点名派发返回 `canAgentReselect: false`。无点名时可在权限上限内重选未受理项；同一父 Run 重用同一 `requestKey` 时，拒绝标记记录原目标和预设，变更后的采用记录用 `reselectionReason` 关联原选择及拒绝码。无请求键时独立记录各次请求，不按相似文字推断关联。

每个派发意图在 `agent_spawn` 明确给一个稳定的 `requestKey`。丢回执时，父线程重连后只传原键，例如 `agent_ps({"requestKey":"part-A"})`。按[受理时的唯一键](../persistence/runtime/schema.ts)（当前父线程、原键）精确查账，不按标题、预设、父 Run 或历史分页定位。命中一项即已受理，核对返回的键、`delegationId`、`handle`、`childThreadId` 和 `boundRunId`，不要再派发。查询不读结果正文、不记消费。无键调用保留原列表，不列出内部键。

按键查询不构建父子线程完整快照。未命中或组合条件落空时，复核父线程访问权、会话和当前 Run 后返回空数组，不检查成员。命中时只对目标成员检查归属、访问权和续问资格；异步检查后再次复核，其他成员的 Provider 响应不会阻塞查账。消费状态按父线程当前活跃 Run 判断，检出信息取自目标子线程的绑定 Run。

默认包含终态。其他过滤条件取交集；`includeTerminal: false` 会隐藏已结算项。只传键返回 `[]` 表示此刻本父线程没有匹配的受理记录，不排除请求在途。投递未明时只用原键和原载荷重试；已受理后换载荷会得到 `request_key_conflict`。只有明确拒绝的请求才按上面的授权范围修正。

`agent_spawn` 的回执提供 `readResult.name` 与 `readResult.arguments`。例如 `agent_read_result({"handle":"d1"})`。尚未就绪时用 `agent_ps` 查进度（同时附带权威成员标识、单委派 `taskSummary`、目录级写者阻塞标记 `checkoutWriterBlocked: true`（单 Run 退出确认以 `agent_interrupt` 精确回执的 `writerExitConfirmed` 为准）、`reuse` 续问资格、授权 `corrections` 与 `presetSource`/`adoption` 采用对照；`recordFollowUp` 继承成员 `role`/`title`，`agent_interrupt` 回执与连续性摘要同步回显目标身份），不重复创建任务。`agent_spawn` 支持可选 `presetId`：先按原请求参数（`presetId`/`target`/`prompt`/`refs`/`role`/`title`/权限/隔离）计算载荷指纹并对同 `requestKey` 幂等重放或冲突拒绝，已受理重放不重新读取可变预设或目录；新请求按当前线程 `projectId` 可见范围读取预设并按 `explicit > preset > inherited` 合并选型，在隔离工作树前先经 [目标解析](target-resolution.ts) Stage 1 `resolveExecutionSpec`（拆层调用 [provider-availability.ts](provider-availability.ts) 与 [permission-policy.ts](permission-policy.ts)）核对实例、模型、选项、MCP 与权限上限；工作树就绪后、入库 `admit` 前在真实目录运行 Stage 2 `verifyWorkspaceContext`（调用 [workspace-skills-refs.ts](workspace-skills-refs.ts) 的 `verifyDriverSkills` 与 `verifyWorkspaceRefs`）重验 Skill 与参考文件，阻断时记录拒绝原因并在事务外尝试[回滚临时工作树](workspace-git.ts)（检出已改动则只解锁、保留现场），同时保留兼容错误码与有效选择并把安全诊断（具体缺项、实际目录、修复动作与 `repairPath`）透传至最终 MCP，不静默降级或破坏同 `requestKey` 重放。受理后在 `delegations` 结构化列（`preset_source_json`、`adoption_snapshot_json`、`adoption_settled_json`）与 `delegation_audit_events` 内固化请求目标、解析策略、预设版本快照（`presetSource`）、补充提示词及已选 Skill/资料，派发时经 [host-context-blocks.ts](../shared/host-context-blocks.ts) 统一格式化 `<delegation_preset>` 等只读指令块送达子运行（不把 Skill 名称拼入提示词冒充调用），并在 [执行仓储](../persistence/runtime/execution-store.ts) 结算时复用 [skill-receipt.ts](../persistence/runtime/skill-receipt.ts) 只承认匹配的原生 `adoptedSkills` 回执、缺回执标 `"unknown"`，随 `Run.result`、`agent_ps`、`agent_read_result` 与成员目录读回真实对照记录。[MCP 服务](../mcp/orchestration-mcp-server.ts) 保持 `isError: true`，各工具（按 `board`/`root`/`parent` 三层 Scope 枚举与鉴权）在 [orchestration-handlers.ts](../mcp/orchestration-handlers.ts) 与共享契约中统一经纯 Zod 校验（其中 `agent_targets`/`agent_spawn`/`agent_ps`/`agent_read_result`/`agent_interrupt`/`agent_presets`/`board_read`/`board_write` 及 `agent_read_thread` 的 `rounds`/`input` 分支用 `z.strictObject` 拒绝多余字段，其余按共享契约校验），在 `content[0].text` 保留严格兼容对象（旧派发错误为 `{ code }`，`invalid_arguments` 保留 `field` 与 `hint`），并将目标复核新增的 `hint` 与完整 `diagnostics`（含 `sourceCode` 原码与脱敏字段）写入第二段可读 JSON `content[1].text`。`agent_follow_up` 与成员读写在异步目录/驱动/正文检查后复核父级与目标子线程授权；由父 Agent 经 MCP 发起续问时在 [委派仓储](../persistence/runtime/delegation-store.ts) `recordFollowUp` 同一写事务内原子写入 `agent_follow_up` 审计事件，与用户直发更正严格区分。

多个成员结果可能共用一个父输入。[委派仓储](../persistence/runtime/delegation-store.ts)先记录读取者；只有对应父 Run 成功且读取归属匹配才记消费。读后失败仍未消费，已消费也不等于采纳或业务验收。[普通队列编辑与插话](../persistence/runtime/queue-store.ts)不能用于成员通知。见[父级读后中断记录](../../../../docs/work/m1.7-runtime-policy-recovery.md)。

[父队列](../../../desktop/src/features/thread/queue-tray.tsx)按 `sourceKind` 标记只读结果通知，保留排序和取消排队。直接对 `delegation_result` 提交编辑或提为插话，Host 仍拒绝并返回 409 `Runtime:QueueConflict`。该错误也可能来自普通消息的片段冲突，不能据此推断执行或消费。见[复验入口](../../../../docs/work/m1.8-result-notification.md)。

## 共享工作区委派

从 [MCP 调用](../mcp/orchestration-handlers.ts)进入[编排接口](orchestration-facade.ts)。[委派内核](delegation-kernel.ts)协调子级运行，[委派仓储](../persistence/runtime/delegation-store.ts)记录任务关系、结果消费与审计。子级阻塞只代表等待决策。答复后由原运行继续，不能据此判定任务结束；父级读取结果时另查消费记录。

[待办投影](child-decisions.ts)筛选绑定尝试、隐藏敏感问题并标记 requiresUser，不负责裁决。父 Agent 答题时，[MCP 入口](../mcp/orchestration-handlers.ts)核验当前调用者，[编排接口](orchestration-facade.ts)核对所属任务、运行绑定与答题权限，[执行控制](attempt-control.ts)在锁内复核请求和会话，确保只裁决一次。[托管审批](attempt-events.ts)移除整会话及永久授权选项。

两个成员可以同时持有原生请求 0；单凭请求号不能路由。错配 Attempt、重复裁决或已取消的旧请求不能产生新动作。拒绝审批只拒绝该动作，运行结果以驱动回报为准。见[同号竞答与重连记录](../../../../docs/work/m1.7-f3d-child-decisions.md)。

[resolveDelegationPolicy](policy-resolver.ts) 在受理和派发时核对父 Run 权限、适配器能力与交互模式。先应用父轮和槽位的强制上限。显式请求须在上限内按原档执行；未指定时，完全访问不降档，其余模式沿用 ADR 0028 的最高可执行档。预检返回 `resolvedPolicy.runtimeMode`；派工返回已固定的 `runtimeMode` 和 `adoption.requestedRuntimeMode`，原生已确认后才记录 `adoption.actualRuntimeMode`。交互模式采用显式选择，省略时继承父轮；目标驱动不支持所选模式或权限档，或请求越权时，返回 `scope_not_enforceable`。实际计划轮仍按该轮生效的交互模式执行。只读审查明确传 `read-only`，要求驱动能禁写。恢复和追问默认沿用已固定的模式。用户可在成员面板为下一轮指定权限，变更只排队，不插话。代理追问不能指定权限。受理和派发均复核父轮边界。线程的 `readOnly` 单独限制直接发送。

同一对话保留顺序，不同对话可在同一目录同时写入。[认领](../persistence/runtime/execution-store.ts)和[队列预检](../persistence/runtime/queue-store.ts)在写事务内查找同目录已派发的写入者，给重叠双方持久记录 `shared_checkout`。待清理或异常进程退出未确认时仍阻止写入。重叠期间不发布归属于单轮的完成快照；文件撤销还要检查整个待撤范围及目录当前写入者。撤销对话不回滚文件。

委派默认共享检出，可写成员不必等待父回合或同目录其他正常写入者结束。queued 只表示已排队，不代表已启动。需要隔离时指定 `isolation: "worktree"`。运行权限由父级上限与适配器能力确定。Host 固定父检出当前 HEAD，忽略普通新工作树的远端起点偏好；子线程、槽位与首次执行上下文同事务登记。通过 `agent_ps` 的 checkout.root、branch、head 定位检出、分支与起始提交；工作区差异和提交均在该检出核对，不自动合并。

[委派工作树回收](delegation-retention.ts)只登记本版新建并完成准入的隔离成员目录。Host 启动和每 15 分钟复查一次。只有原父分支包含成员新增的提交才开始计时；从首次确认起至少等 24 小时，不按提交时间倒推。压缩合并、仅共享起始提交或分支身份不明时，不推断已合入。

父线程既未收尾也未归档时，保留成员目录。验收或回滚仍需目录时，先用 Git 的 worktree lock 锁定，结束后再解锁。执行前核对项目、槽位、成员完成状态、运行与排队、后台任务、会话、进程占用及检出身份。任何新写入、未跟踪或忽略内容、HEAD 变化和证据不全都会阻止回收。只使用普通 Git 工作树移除并注销槽位；分支、提交、线程和交付记录保留，不将续发自动切到主目录。检出操作繁忙时跳过本轮，不排队复用过期的占用检查。可在 Host 状态目录的 `delegation-retention/<槽位 ID>.json` 查看首次确认时间和最近一次复查保留原因。显式移除仍走原有入口。

### 成员提问与审批

父线程快照在 `delegations.items[].pendingRequests` 返回仍匹配绑定 Attempt 的子待办，父行计数包含自己的待办。父级与成员各自按 throughSeq 追平；收到成员阻塞或待办计数变化后重读快照，不能把旧事件当成仍可执行的请求。

普通提问会排队唤醒父线程；答复或撤回会撤销尚未发出的通知。父 Agent 从 `agent_ps` 读取 handle、boundRunId、attemptId、requestId，用 `agent_answer` 提交 answers（每项为问题 id 与 values 数组）。审批和敏感输入交给用户，从所属子线程走原答复接口。托管子级不接受整会话或永久授权。派发时为只读的成员即使收到驱动审批请求，也只能从驱动提供的拒绝、取消中选择。待办展示和锁内答复校验使用同一份决定列表。通知不代表任务结算，查看待办不会核销结果。

### 成员阅读与续发资格

`readMemberAccess` 在父子授权后读取当前绑定；指定委派不存在或绑定到其他成员时返回 `Thread:NotFound`。只读目录 `listMembers?accessOnly=true` 与它共用[任务摘要投影](../persistence/runtime/member-projection.ts)，不组装运行、尝试或更正，不探测工作目录或 Provider。目录保留原有的不可读成员标记，调用方须据此过滤。已授权摘要的 `reuse.canFollowUp: false` 表示尚未检查；所选成员的续发资格单独调用 `checkMemberReuse`，发送时仍由 Host 重新核验。

## 不能破坏的约束

取消投递 ACK 不是原生终态。ACK 后活跃 Run 仍显示 requested；重启清场另记 hostRestart。已确认正文和部分检查点由 Host 独立持久化，重连用本地快照和同一业务游标。只有执行恢复、授权迁移或显式补缺可以查询原生记录，见 [ADR 0036](../../../../docs/decisions/0036-conversation-records.md)。重启处置见 [ADR 0013](../../../../docs/decisions/0013-t3-restart-recovery-and-process-cleanup.md)。

[历史查询](../persistence/runtime/thread-history.ts)通过 ThreadReadStore.history.page 从最新受理的轮次向前翻页，使用同线程的 nextBeforeInputId。未建 Run 的输入也独立占一轮。用 expand(threadId, inputId) 从首条或插话读回整轮输入的当前持久化正文，不还原队列编辑前的版本。跨线程或找不到定位项时返回 null。

[成员追问](orchestration-facade.ts)的显式插话可传 expectedRunId。目标参与命令判重，不能用旧命令改发新 Run。首发身份按子线程 Run 写入顺序确定，自动续跑的当前绑定不改写原始指令。

acceptedSeq 是输入事件序号。deliverySeq 只给确认送达的输入：首条指令以原生回合确认为依据，位置取该 Attempt 的派发事件；插话取送达回执事件。缺少序号时保留 null，不用时间戳补排，不跨线程比较。

每个 Thread 以 thread_events.seq 为唯一增量游标，thread_clocks 保留裁剪前的高水位。continuity_anchors 保存受理、插话确认和尝试顺序；continuity_facts 按版本记录所选材料的输入引用、覆盖位置和压缩断点，不保存材料正文。只有执行器确认的尝试才能用于恢复已补充的输入；旧版缺失的选择依据不从相邻运行推断。输入行变更由同事务 SQLite 触发器记录状态；其余因果事实经 appendThreadEvent 写入。Run 内节点仅记录首现和终结的引用及时间，正文从原生会话读取。快照在同一读事务内投影节点、系统标记及 throughSeq；下一页使用 afterSeq = throughSeq。

从 Host 库 v3 起，[SQLite 连接](../persistence/sqlite.ts)为 `thread_inputs` 输入触发器注册 `input_updated_payload`：触发器用共享 `threadChangeSchema` 校验后才写入账本，校验失败会回滚该语句；写入 `thread_inputs` 须使用已注册该函数的连接，普通 SQLite 客户端仍可只读检查。v15 迁移（见 [schema.ts](../persistence/runtime/schema.ts)）在 `thread_inputs` / `delegations` 落地 6 个结构化列，并由 `sqlite.ts` 注册 `validate_prompt_fragments_json` 供 v14→v15 Drizzle 迁移回填旧片段（不合法旧片段安全回落 `NULL`；运行期写路径一致性由应用与契约层 `validatePromptFragmentsConsistency` 强制校验）。v16 正式迁移（`20261217225848_deliverable_responsibilities`）将 `deliverable_responsibilities`、`responsibility_handoffs`（含 `authorization_input_id`）与 `deliverable_associations` 纳入正式 Drizzle 迁移链，兼容空库、正式 v15 及历史旁路 v15 含数据三表升级并完整保留数据、索引与约束（旧库原地升级，保留数据和事件序号，重开幂等）。后续退役迁移与只读证据见[事实目录](../../../../docs/architecture/11-facts.md)。

## M1.9 连续性、精确中断

- **连续性边界与增量恢复**：[context-continuity.ts](context-continuity.ts) 复用 [thread-history.ts](../persistence/runtime/thread-history.ts) `continuityLedger` 按 SQLite 账本顺序（非时间戳/UUID）与还原后的 `sourceKind`（区分用户原话与 `delegation`/`delegation_follow_up`）及 `targetRunId` 插话送达归属计算 `continue` / `delta` / `rebuild` 计划：同一原生会话中确认未送达并撤回/拒绝的输入不破坏连续覆盖，真实未知送达（`OutcomeUnknown` / `ackLost`）绝不跳过；A→B→A 首次切回注入一次 `delta` 并确认送达后，后续同会话回合回归惰性 `continue`（不重复 `delta`，且 `continue` 路径不读取 Board/委派摘要）；目标会话发生 `context_compaction(completed)` 后建立持久断点（压缩前输入永久不计入原生窗口覆盖，完成一次压缩后 `rebuild` 后后续回合不再无效重复重建）；恢复块统一受 12,000 字符硬预算约束并显式标明截断与补读指针（`nextBeforeInputId`、`omittedDelegations`、`paginationHint`）。压缩事件在 [session-entry.ts](session-entry.ts)、[attempt-events.ts](attempt-events.ts) 与 [execution-store.ts](../persistence/runtime/execution-store.ts) 按 `(instanceId, providerThreadId, providerTurnId)` 归属并去重，无活跃 Attempt 的迟到事件仍落盘，无法定位时保留未知归属且写入异常记告警不静默吞掉。[thread-read.ts](thread-read.ts) 合并 `attempts` 与 `bindings` 的历史会话谱系，按实际 Attempt 组装本地消息，不为阅读启动驱动。`delegation_result` 唤醒取线程当前有效执行者选型，同时保留原 `parentRunId` 归属。未确认退出的写者按目录登记，队列预检与认领将同目录后续写任务保持在 `queued`（不永久暂停队列，不阻断无关目录与只读任务），绝不超时自动放锁；仅在原生终态、会话回收且[进程监测](../process/provider-process-registry.ts)确认无存活子进程后自动解锁并唤醒排队与手动恢复。
- **成员原位切换、精确中断与成果处置**：托管子成员追问与排队编辑允许在 `validateManagedSelection` 校验既有权限上限后原位更换模型/驱动（不放宽 `runtimeMode` / `interactionMode`），同实例不同模型或选项绝不插话给旧 Run；因原模型/实例下线进入 `target_unavailable` 的成员仍可通过主线程 `@child_thread` 点名与成员工作台原位换模型续接（已取消/归档/检出不可用/无权仍拦截）。[编排接口](orchestration-facade.ts) 与 [member-reuse.ts](member-reuse.ts) 在单次 `listMembers` 内共享 `listSnapshots` 与适配器能力查询，在带替代 `selection` 的 `sendFollowUp` 中跳过已无意义的旧目标可用性探测与重复子线程鉴权，同时完整保留异步目录检查后的父/子授权复核；另提供按 `(handle/delegationId, expectedRunId, requestKey)` 幂等精确中断（不把委派打成终态取消，保留 `canFollowUp` 并诚实回报 `writerExitConfirmed`）与追加式 `resultDisposition`（`pending_review`/`adopted`/`rejected` 及可选备注）。恢复摘要独立投影读取（`completed_unread`/`completed_rereadable`）、技术消费（`consumed`）、业务处置；[delegation-store.ts](../persistence/runtime/delegation-store.ts) 禁止对未完成委派标记 `adopted`、禁止对未结算委派标记 `rejected`。
- **自然交接补读、上下文剥离**：[host-context-blocks.ts](../shared/host-context-blocks.ts) 统一 `<thread_references>`、`<context_continuity>`、预设与点名标签并按不动点循环顺序无关剥离（兼容旧版纯文本引用前缀与历史 `<responsibility_authorization>`），[Pi](../providers/pi/session.ts) 与 [Antigravity](../providers/antigravity/runtime.ts)（含 `STATIC_ORCHESTRATION_PREFIXES`）读史时完整剥离内部块防止误认用户原话。[thread-reference.ts](thread-reference.ts) 派发时仅注入有权来源的轻量索引与按需 `agent_read_thread` 指针（禁止整段历史复制），来源不可用或已删时明示 `source_unavailable` 缺口而不拖垮无关工作；跨线程 `agent_read_thread` 在 `rounds`、`input` 与默认 Run 页三视图统一按 [persistence/runtime/thread-reference.ts](../persistence/runtime/thread-reference.ts) `authorizedReferenceCutoff`（事件 `rowid` 截止点）隔离引用之后新增的未来消息，并剥离源线程私有 `tasks`、`delegation_result` 与 `child_thread` 点名，异步读史前后复核权限（托管子成员 `board` 仅可补读自身或用户显式发送给它的引用，Agent 追问不能传递引用授权）。

## 消息撤销

[撤销](rewind.ts) 在工作区写入互斥范围内重新核对线程版本与派发记录。未派发末轮直接撤回，Codex 通过已确认的原生边界切换绑定。原运行事实与回执保留，撤销轮从时间线及连续性输入排除。可选的[文件恢复](rewind-files.ts) 比对连续快照和当前文件，只写工作区；文件失败时单独报告对话已撤销。
