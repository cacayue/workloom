---
owner: apps/server/src/runtime
last_verified_at: 2026-12-22
recheck_when: context-continuity.ts、responsibility-store.ts、handoff-candidate.ts、board-source.ts、mcp-session-registry.ts、orchestration-tools.ts、board-access.ts、board-cursor.ts、board-store.ts、thread-events.ts、runtime-store.ts、queue-store.ts、execution-store.ts、runtime-host.ts、run-executor.ts、session-manager.ts、session-entry.ts、../process/provider-process-registry.ts、policy-resolver.ts、target-resolution.ts、provider-availability.ts、permission-policy.ts、workspace-skills-refs.ts、../shared/host-context-blocks.ts、../persistence/sqlite.ts、../persistence/runtime/schema.ts、../persistence/runtime/workspace-store.ts、orchestration-handlers.ts、orchestration-mcp-server.ts、orchestration-facade.ts、attempt-control.ts、attempt-events.ts、child-decisions.ts、delegation-kernel.ts、delegation-store.ts 或 ADR 0013 变更
---

## 职责与非职责

[startRuntimeHost](runtime-host.ts) 装配 launch、send、读取和取消用例。[makeRunExecutor](run-executor.ts) 把已受理的执行派发给适配器。这里不实现 Provider 原生协议。

## 拥有的状态与唯一写入入口

Run/Attempt 的状态变更通过 [RuntimeStores](../shared/ports/runtime-stores.ts) 写入。命令受理由 [createSendCommandStore](../persistence/runtime/runtime-store.ts) 入库，执行事实由 [createRuntimeExecutionStore](../persistence/runtime/execution-store.ts) 入库。实时快照由内存中的 [LiveStreamHub](live-stream-hub.ts) 发布。

## 依赖方向与外部契约

launch 和 send 共用 [prepare](runtime-host.ts)。它从 [resolveModel](../providers/provider-registry.ts) 取得模型与支持的模式，再调用 [resolveExecutionPolicy](policy-resolver.ts) 把请求与槽位上限、适配器能力对照。不支持的模式在准备工作目录与受理命令前拒绝。项目路径由 createWorkspace 检查，通用对话用 [resolveScratchDirectory](scratch-directory.ts) 检查独立非 Git 目录。

## 命令受理与恢复

从[首发](launch-thread.ts)或[续发](send-message.ts)追到[受理事务](../persistence/runtime/runtime-store.ts)。先以 scope 和 commandId 找回执，原载荷一致才算重放；同键异载荷冲突。新请求校验模型、权限、绑定与待办，通过后写输入和回执。空闲可同时建 Run；积压时先入队，插话可指向现有 Run。提交后才派发。

- **明确再执行一次**：用户提交的是新意图，需要独立输入与回执。Attempt 记录某次 Run 的派发事实，不能给旧 Run 追加尝试来冒充新请求。[桌面重试](../../../desktop/src/features/thread/DOCUMENTATION.md#刷新前后还能重放同一命令吗)带回原引用；新命令按当前绑定检查线程引用、预设可见性、成员续问资格和 Crew 有效性。桌面通过 `send?intent=retry` 标明回合重试，冻结命令中的 `retryOfInputId` 参与判重并在受理时核对同线程来源。旧命令缺来源时保持未知。整组重试还核对原成员 ID 列表和顺序，缺失或变动则拒绝；普通新消息仍可只指定 Crew ID。已经受理的同命令重放先匹配回执，不重新选人。
- **受理已知，插话送达未知**：[队列仓储](../persistence/runtime/queue-store.ts)保留目标、标记 Runtime:OutcomeUnknown 并暂停。原运行结束不会重送。取消暂存后原目标和未知错误仍可从快照、SSE 和历史读回，不能断言已撤回。普通线程还可在核对后[显式恢复](../persistence/runtime/execution-store.ts)解除不确定输入的目标绑定。没有待排输入时，手动续跑另建延续输入。
- **恢复整条队列**：`resumed_queue.inputId` 只指队首。在解除未知插话绑定的同一事务里，Host 按本线程实际解除的输入 ID 查原本地发送回执，逐条写入 `steer_released`（原 commandId、inputId）。[线程快照与 SSE](../../../../packages/contracts/src/runtime/thread-read.ts)都带这份记录，[桌面](../../../desktop/src/features/thread/DOCUMENTATION.md#刷新前后还能重放同一命令吗)据此核对草稿。它只证明交回队列，不证明驱动已开始或早先插话送达。已取消项、被拒绝的继续和原回执重放不新增记录。
- **结构化片段单真值与 v15 结构化存储**：`send` / `launch` / `queueAction(edit)` 传入 `promptFragments` 时须经 [validatePromptFragmentsConsistency](../../../../packages/contracts/src/runtime/prompt-fragments.ts) 与正文、`references`、`executionMentions` 严格一致，并直接持久化于 SQLite v15 `thread_inputs` 结构化列（`prompt_fragments_json`、`execution_mentions_json`、`main_preset_json`，不再借用 `systemMarkerRecorded` 系统事件标记）。`queueAction(edit)` 省略 `promptFragments` 时仅允许在正文、`references` 与 `executionMentions` 均未改变（例如仅改附件/模型/策略）时沿用原结构化片段；若修改了正文或引用/点名却未提供同步后的 `promptFragments`，直接拒绝 409 `Runtime:QueueConflict`（已移除猜测式片段调和）。无结构化片段的历史旧记录保持无片段降级读回。[快照读库](../persistence/runtime/thread-read-store.ts)、[增量水合](../persistence/runtime/thread-event-source.ts)与[历史展开](../persistence/runtime/thread-history.ts)直接从 `thread_inputs` 结构化列投影 `promptFragments`、`executionMentions` 与 `mainPreset`。
- **恢复显示**：索引流提示列表变化，单线程流按自己的游标补读。序号缺口、重同步要求或载荷无法还原时，[桌面分别重取父子快照](../../../desktop/src/features/thread/DOCUMENTATION.md#父子线程如何恢复)。Host 重启另按[续跑条件](../../../../docs/decisions/0017-optional-restart-continuation.md)判断，不从断线事件发命令。

[附件](attachment-store.ts)上传临时文件完成后进入 pending，claim 时校验归属并生成线程副本。清扫按修改时间处理超过一小时的残片或孤儿副本、超过一天的待绑定文件；存活线程的副本不按此期限删除。上传成功不是输入已受理。

## Working Board 读写与恢复

有可达 MCP 的会话按三层 Scope 挂载与发现工具（[工具发现](../mcp/orchestration-mcp-server.ts) 与 Pi 扩展均按 `mount.tools` 枚举）：普通根线程默认开启协作（`collaborationEnabled: true`，无需额外开关或关键词强制派发，单人简单问题直接答复而不派发），在 MCP 可达时挂载 `parent` 全部 16 项工具（含 `agent_spawn.deliverableRef`、`agent_follow_up.selection`、`agent_follow_up.deliverableRef`、`agent_interrupt`、`agent_record_disposition`、`handoff_read`、`handoff_transfer`）；显式传入 `collaborationEnabled: false` 的根线程保持/撤销为 `root`（仅挂载 `board_read`、`board_write`、`agent_read_thread`、`handoff_read`、`handoff_transfer`、`agent_query_run_details`）；托管子成员（`board`）仅挂载 `board_read`、`board_write` 与严格限自身线程的 `agent_read_thread`、`agent_query_run_details`（禁止跨线程补读、`handoff_*` 与嵌套委派）。Codex 驱动启动参数显式关闭 `features.multi_agent` 与 `features.multi_agent_v2`，防止原生子代理绕过 Workloom 可追溯委派与只读/禁用边界。挂载范围改变时重开 Provider 会话并轮换凭据。无 MCP 的普通线程仍可运行。

- **何时维护**：[会话指引](../mcp/mcp-session-registry.ts)提示在长期目标变化、否决、关键发现和交接时按需整理，非逐轮必写。无压缩前钩子依赖，不注入正文。协作主线程按每个已授权来源各自的 `checkedThrough` 倒查 F1 的 `rounds`（含补充），再以 `input` 核对关键原话。普通及子线程只用已有上下文与可见定位，缺原话时求证，不借底稿扩大历史权限。需立即处理的发现走定向追问或任务结果。
- **读取**：`board_read({})` 取授权目录、当前运行输入定位 `currentInput` 和逐来源核对位置。主线程另见最近已派发的用户输入定位 `latestUserInput`，插话后它可能不同于本轮首条输入。`{blockId}` 取正文，`{after: cursor}` 取增量与 `removedBlockIds`。初次全文用 `{after: 0}`。
- **合并增量**：先删除 `removedBlockIds` 指定的块，再按 ID **整块替换**返回的块（包括同修订块），用本次 `checkedThrough` 完整替换旧核对位置，最后保存本次读取游标。写回执只确认该次提交，不能代替已合并的读取游标。比如 B 替代 A，A 转私有时子级同时移除 A、收到不带 `supersedes` 的 B；恢复共享后同时补回 A 和 B 的链接。Board 的 `cursor` 与线程事件的 `throughSeq` 不通用。
- **写入**：`board_write({requestKey, title, markdown, kind})` 新建；更新还须带 `blockId` 与 `baseRevision`。父级默认仅主线程可见；`visibility: "members"` 搭配 `memberThreadIds` 指定直属成员，`"shared"` 给本次协作共用。子级默认只分享给父级和自己，可新建共用贡献，不能更改父级记录、决定或他人贡献。
- **决定依据**：`sources` 与 `checkedThrough` 是 `{threadId,inputId}` 数组。[来源核验](../persistence/runtime/board-access.ts)限定在授权线程已派发的输入，按 F1 首次受理事件定位，不复制原话。`decision` 的 `sources` 只放一条作出决定的主线程用户输入。多条混引无法判定依据，返回 `stale_decision`。排队、撤回、自动续接或委派结果不推进用户位置。派发不等于已送达或采纳。
- **补记和更正**：引用最新用户输入即可；若声明主线程核对位置，须唯一且与最新一致。引用更早依据须在**本次** `checkedThrough` 中明确核对至最新用户输入，允许补记未入板的独立决定，或按原块修订仍有效的决定。已经用过的旧依据不能换块复活，原块不能倒退。用 `supersedes: {blockId,revision}` 替代决定时，依据须严格更新，被替代块标记 `superseded`。仅变更可见范围不会恢复旧决定。
- **判断边界**：Host 校验定位、核对声明和替代关系，不从 Markdown 或原话猜测赞成、否决或主题。用户新发一条消息不会自动废除已有决定。父 Agent 须回查更正、明确替代对象；不确定时用 `question`，迟到反例用 `counterexample` 并列。把否决原话谎报为赞成，单靠输入 ID 无法识别。
- **事务**：[SQLite 仓储](../persistence/runtime/board-store.ts)在同一写事务内核验活跃 Run、Attempt 和直接绑定，按主线程、作者线程、请求键去重。同键同参返回原回执，异参拒绝。版本冲突返回 `{status:"conflict",current}`，重读合并后换键提交。迁移 v13 新增 `board_revisions`。v14 用 `board_access_cursors` 每板只记最近一次权限变化的游标，升级时对非空旧板从末次写入再推进一步。空板不写行，删除主线程时两表随其清除。
- **协作切换**：已有成员和底稿时，关闭、恢复协作（含编辑排队输入添加成员）与失效通知在同一事务推进 [Board 游标](../persistence/runtime/board-cursor.ts)，不改块修订。父级跨过权限变化时，所有含成员署名、指定成员或成员来源的块按当前权限重发，即使离线期间还写过其他块。撤权时清除受限来源和成员，隐藏署名；恢复后仍按当前关系授权。
- **用户只读**：`GET /api/threads/:threadId/board` 仅取当前授权投影。成员不再可读时移除其来源并用 `authorHidden` 阻止旧目录还原署名。展开时 `POST /api/threads/:threadId/board/source` 以当前读者投影复核 `blockId`、`threadId`、`inputId`、`acceptedSeq`，从 [F1 本地输入](board-source.ts) 只返回匹配的一条原文、类型、是否补充及创建时间。定位不符或撤权返回 404；两条路由均不缓存。提交后线程 SSE 只发送无正文的 `boardChanged`；撤权时旧读者收到失效通知，后续私有更新不向其分发。重连重新取授权视图，不写输入队列或唤醒模型。

## 从一次发送查运行详情

用 `agent_query_run_details({"by":"input","id":"I","limit":1})` 查询一次发送；也可以按 `command`、`thread` 或 `run` 指定唯一定位。默认 100 条，上限 500。与本地 `POST /api/run-details/query` 共用 [Host 投影](../persistence/runtime/run-query.ts)。`structuredContent` 与文本 JSON 同义；`replace` 清空旧视图，`upsert` 以条目 key 覆盖。保持定位不变，带上返回的 cursor 读下一页；hasMore 为 false 后可续查增量。游标失效返回 `cursor_reset` 和新快照。摘要每页替换，不跨页累加。

每次 MCP 调用重验挂载会话、活动 Run、Attempt 和当前成员权限。仅 `parent` 可额外查当前直属成员；限时引用不授予整线程详情。未建线程的首发拒绝只允许原 local 按命令回查。无权与不存在统一返回 `not_found`；会话失效或访问被拒时清除旧页。查询不领取、不读取成员正文、不消费成果。待决请求只按匹配 Attempt 显示 `wait_kind`；仅剩等待标记时为 `unknown`。

## MCP 目标发现与结果读取

`agent_targets({})` 先看实例摘要，按 `instanceId` 分页查模型，再用 `{instanceId, model}` 查看具体选项。模型清单的分页只适用于 MCP，桌面仍使用完整目标列表。派发时把实例、模型和选项放进 `target`，不要把它们平铺到顶层。

`agent_presets` 提供只读配置目录发现：空参或 `{"view":"catalog"}` 按当前线程 `projectId` 可见范围列出预设与 Crew 摘要；`{"view":"crew","crewId":"..."}` 展开成员状态；`{"view":"preset","presetId":"..."}` 读取预设详情。不可用、缺失或越界项目引用返回对应状态与 `open_settings_presets` 修复路径，不提供 Agent 写入口。用户管理与发现通过 [执行预设服务](execution-presets.ts) 与 [SQLite 仓储](../persistence/runtime/execution-presets-store.ts) 持久化（HTTP 提供单一 `GET /api/presets/catalog` 快照、按需 `getCrew` 与 `deleteCrew`）；`savePreset` / `saveCrew`（`presetIds` 至少 1 项）缺省 `id` 创建新实体，传入 `id` 仅在写事务内更新现存实体并保留原 `createdAt`，已删或缺失实体明确返回 `404`（不 upsert 复活）。

用 `agent_read_thread({"threadId":"T","view":"rounds","limit":10})` 查受理记录，将返回的 `nextBeforeInputId` 作为下一页的 `beforeInputId`。用 `{"threadId":"T","view":"input","inputId":"I"}` 展开首条或补充所在的整轮。`inputs` 是本地指令，`turns` 按 Attempt 返回原生消息，只有同一线程内的 `deliverySeq` 可比较送达顺序。未识别回合、原生历史不可用、找不到回合或消息不全时看 `gap`。无 Attempt 时 `turns` 为空，先看输入状态。直属子线程不传 `view` 时额外附带权威 `member`（标识、续问资格与授权更正）和 `memberRuns`，并在返回前复核授权。

轮次中的 `first` 和 `supplements` 用 `sourceKind` 区分用户、委派首发（delegation）、委派追问（delegation_follow_up）、系统续跑（continuation）和委派通知（delegation_result）。追问不推断操作者。用 `delegationId` 查 `tasks` 的当前绑定；通知的 `delegationResults` 保留整批原始绑定，续跑用 `continuation.sourceRunId` 回溯。任务摘要不作为关联键。

`resultAccess` 在轮次页为 native_lookup（可定位，未核实正文）或 unavailable。任务项只有尚未结算才是 pending；本地已有结果为 available，取消且没有 Run 则是 unavailable、无消费状态。展开后，若同一 Run 的助手消息锚点缺失、回答为空或消息不全，返回 partial_history；有可读回答且未发现缺口才标 available。缺少完整回合时查看各 Attempt 的 gap。

不传 `view` 仍按 `offset`、`limit` 读取 Run 页。两种入口都只允许当前线程和获授权的直属子线程。读取前和异步返回前复核权限，重连后使用当前会话凭据。

[派发与续问](spawn-selection.ts)和发给父 Agent 的指令块共用当前 Run 的选择。按输入 ID 读取最后一组点名；队列编辑整组替换，空列表清除。手动或重启续跑沿 `continuation_notice.sourceRunId` 回溯原请求，普通新消息不继承上轮点名。

- `agent_spawn`：整组 Crew 使用受理时冻结的预设 ID，子集不回查整组。若同时点名预设 A 和独立目标 B，分别传 `{presetId: A}` 或 `{target: B}`，不能借 B 改写 A 的模型或档位。只点名原成员不能新建替代线程。
- `agent_follow_up`：支持可选 `deliverableRef`（与 `agent_spawn` 对齐，纳入 `commandId` 载荷指纹并落库关联）。点名已有成员或混合点名时，新追问可发给列出的 `childThreadId` 以及本次请求实际派出的成员，不能借用其他无关历史线程。无点名时可自主续问。若目标为可写成员且其历史委派/输入曾关联已移交或已结案交付，新续问缺少当前父线程持有的有效 `deliverableRef`（或当前父 Run 继承的有效归属）时受理前即拒绝并返回 `Runtime:PolicyNotAllowed` 与只读核对指引（保留只读核对、同目录未移交兄弟、父线程有权的其他有效交付显式复用与原命令重放；无预登记的无关新任务须另派新成员，且禁止用其他 `deliverableRef` 对旧 Run 插话洗权）。原命令先按原载荷重放；[新命令受理前](orchestration-facade.ts)重验父 Run 与点名，越界返回 `scope_not_enforceable`，不写入子输入或任务。用户直接追问仍按线程权限与可续问状态判断。

目标不可用或越界时，点名派发返回 `canAgentReselect: false`。无点名时可在权限上限内重选未受理项；同一父 Run 重用同一 `requestKey` 时，拒绝标记记录原目标和预设，变更后的采用记录用 `reselectionReason` 关联原选择及拒绝码。无请求键时独立记录各次请求，不按相似文字推断关联。

每个派发意图在 `agent_spawn` 明确给一个稳定的 `requestKey`。丢回执时，父线程重连后只传原键，例如 `agent_ps({"requestKey":"part-A"})`。按[受理时的唯一键](../persistence/runtime/schema.ts)（当前父线程、原键）精确查账，不按标题、预设、父 Run 或历史分页定位。命中一项即已受理，核对返回的键、`delegationId`、`handle`、`childThreadId` 和 `boundRunId`，不要再派发。查询不读结果正文、不记消费。无键调用保留原列表，不列出内部键。

按键查询不构建父子线程完整快照。未命中或组合条件落空时，复核父线程访问权、会话和当前 Run 后返回空数组，不检查成员。命中时只对目标成员检查归属、访问权和续问资格；异步检查后再次复核，其他成员的 Provider 响应不会阻塞查账。消费状态按父线程当前活跃 Run 判断，检出信息取自目标子线程的绑定 Run。

默认包含终态。其他过滤条件取交集；`includeTerminal: false` 会隐藏已结算项。只传键返回 `[]` 表示此刻本父线程没有匹配的受理记录，不排除请求在途。投递未明时只用原键和原载荷重试；已受理后换载荷会得到 `request_key_conflict`。只有明确拒绝的请求才按上面的授权范围修正。

`agent_spawn` 的回执提供 `readResult.name` 与 `readResult.arguments`。例如 `agent_read_result({"handle":"d1"})`。尚未就绪时用 `agent_ps` 查进度（同时附带权威成员标识、单委派 `deliverableRef`/`taskSummary`、目录级写者阻塞标记 `checkoutWriterBlocked: true`（单 Run 退出确认以 `agent_interrupt` 精确回执的 `writerExitConfirmed` 为准）、`reuse` 续问资格、授权 `corrections` 与 `presetSource`/`adoption` 采用对照；`recordFollowUp` 继承成员 `role`/`title`，`agent_interrupt` 回执与连续性摘要同步回显目标身份），不重复创建任务。`agent_spawn` 支持可选 `presetId`：先按原请求参数（`presetId`/`target`/`prompt`/`refs`/`role`/`title`/权限/隔离）计算载荷指纹并对同 `requestKey` 幂等重放或冲突拒绝，已受理重放不重新读取可变预设或目录；新请求按当前线程 `projectId` 可见范围读取预设并按 `explicit > preset > inherited` 合并选型，在隔离工作树前先经 [目标解析](target-resolution.ts) Stage 1 `resolveExecutionSpec`（拆层调用 [provider-availability.ts](provider-availability.ts) 与 [permission-policy.ts](permission-policy.ts)）核对实例、模型、选项、MCP 与权限上限；工作树就绪后、入库 `admit` 前在真实目录运行 Stage 2 `verifyWorkspaceContext`（调用 [workspace-skills-refs.ts](workspace-skills-refs.ts) 的 `verifyDriverSkills` 与 `verifyWorkspaceRefs`）重验 Skill 与参考文件，阻断时记录拒绝原因并在事务外尝试[回滚临时工作树](workspace-git.ts)（检出已改动则只解锁、保留现场），同时保留兼容错误码与有效选择并把安全诊断（具体缺项、实际目录、修复动作与 `repairPath`）透传至最终 MCP，不静默降级或破坏同 `requestKey` 重放。受理后在 `delegations` 结构化列（`preset_source_json`、`adoption_snapshot_json`、`adoption_settled_json`）与 `delegation_audit_events` 内固化请求目标、解析策略、预设版本快照（`presetSource`）、补充提示词及已选 Skill/资料，派发时经 [host-context-blocks.ts](../shared/host-context-blocks.ts) 统一格式化 `<delegation_preset>` 等只读指令块送达子运行（不把 Skill 名称拼入提示词冒充调用），并在 [执行仓储](../persistence/runtime/execution-store.ts) 结算时复用 [skill-receipt.ts](../persistence/runtime/skill-receipt.ts) 只承认匹配的原生 `adoptedSkills` 回执、缺回执标 `"unknown"`，随 `Run.result`、`agent_ps`、`agent_read_result` 与成员目录读回真实对照记录。[MCP 服务](../mcp/orchestration-mcp-server.ts) 保持 `isError: true`，全部 16 个工具（按 `board`/`root`/`parent` 三层 Scope 枚举与鉴权）在 [orchestration-handlers.ts](../mcp/orchestration-handlers.ts) 与共享契约中统一经纯 Zod 校验（其中 `agent_targets`/`agent_spawn`/`agent_ps`/`agent_read_result`/`agent_interrupt`/`agent_presets`/`board_read`/`board_write` 及 `agent_read_thread` 的 `rounds`/`input` 分支用 `z.strictObject` 拒绝多余字段，其余按共享契约校验），在 `content[0].text` 保留严格兼容对象（旧派发错误为 `{ code }`，`invalid_arguments` 保留 `field` 与 `hint`），并将目标复核新增的 `hint` 与完整 `diagnostics`（含 `sourceCode` 原码与脱敏字段）写入第二段可读 JSON `content[1].text`。`agent_follow_up` 与成员读写在异步目录/驱动/正文检查后复核父级与目标子线程授权；由父 Agent 经 MCP 发起续问时在 [委派仓储](../persistence/runtime/delegation-store.ts) `recordFollowUp` 同一写事务内原子写入 `agent_follow_up` 审计事件，与用户直发更正严格区分。

多个成员结果可能共用一个父输入。[委派仓储](../persistence/runtime/delegation-store.ts)先记录读取者；只有对应父 Run 成功且读取归属匹配才记消费。读后失败仍未消费，已消费也不等于采纳或业务验收。[普通队列编辑与插话](../persistence/runtime/queue-store.ts)不能用于成员通知。见[父级读后中断记录](../../../../docs/work/m1.7-runtime-policy-recovery.md)。

[父队列](../../../desktop/src/features/thread/queue-tray.tsx)按 `sourceKind` 标记只读结果通知，保留排序和取消排队。直接对 `delegation_result` 提交编辑或提为插话，Host 仍拒绝并返回 409 `Runtime:QueueConflict`。该错误也可能来自普通消息的片段冲突，不能据此推断执行或消费。见[复验入口](../../../../docs/work/m1.8-result-notification.md)。

## 共享工作区委派

从 [MCP 调用](../mcp/orchestration-handlers.ts)进入[编排接口](orchestration-facade.ts)。[委派内核](delegation-kernel.ts)协调子级运行，[委派仓储](../persistence/runtime/delegation-store.ts)记录任务关系、结果消费与审计。子级阻塞只代表等待决策。答复后由原运行继续，不能据此判定任务结束；父级读取结果时另查消费记录。

[待办投影](child-decisions.ts)筛选绑定尝试、隐藏敏感问题并标记 requiresUser，不负责裁决。父 Agent 答题时，[MCP 入口](../mcp/orchestration-handlers.ts)核验当前调用者，[编排接口](orchestration-facade.ts)核对所属任务、运行绑定与答题权限，[执行控制](attempt-control.ts)在锁内复核请求和会话，确保只裁决一次。[托管审批](attempt-events.ts)移除整会话及永久授权选项。

两个成员可以同时持有原生请求 0；单凭请求号不能路由。错配 Attempt、重复裁决或已取消的旧请求不能产生新动作。拒绝审批只拒绝该动作，运行结果以驱动回报为准。见[同号竞答与重连记录](../../../../docs/work/m1.7-f3d-child-decisions.md)。

[resolveDelegationPolicy](policy-resolver.ts) 在受理和派发时核对父 Run 权限、适配器能力与交互模式。缺省继承，必要时收窄；显式指定的 `runtimeMode` 不支持或越权时返回 `scope_not_enforceable`。只读审查明确传 `read-only`，要求驱动能禁写。追问沿用原模式。线程的 `readOnly` 单独限制直接发送。

同一规范化工作目录内，写任务可入队，但仅当没有已认领且未终结的写 Run 时才可启动。[认领](../persistence/runtime/execution-store.ts)和[队列预检](../persistence/runtime/queue-store.ts)在写事务中检查并把输入转为 `dispatched`。竞争失败仍为 `queued`，不返回权限错误、不暂停队列；其他目录与只读任务可继续。终结或清理完成后唤醒队列。结算只读取绑定的 Run 与 Attempt，不采集目录指纹。

委派默认共享检出，同目录可写运行严格保持单写者互斥：当 `agent_spawn` 或 `agent_ps` 看到可写子成员因共享目录被当前父写回合（或同目录其他活跃写者）占用而处于 `queued` 时，MCP 回执直接附带客观字段 `waitingForCheckout`（`"parent_turn" | "other_writer"`）与 `queueNotice`，提示并行写入应使用 `isolation: "worktree"` 或结束当前写回合，避免主线程盲等轮询或把 `queued` 误报为已启动/接手。并行开发使用 `agent_spawn` 的 `isolation: "worktree"`，运行权限由父级上限与适配器能力确定。Host 固定父检出当前 HEAD，忽略普通新工作树的远端起点偏好；子线程、槽位与首次执行上下文同事务登记。通过 `agent_ps` 的 checkout.root、branch、head 定位检出、分支与起始提交；工作区差异和提交均在该检出核对，不自动合并或删除。

### 成员提问与审批

父线程快照在 `delegations.items[].pendingRequests` 返回仍匹配绑定 Attempt 的子待办，父行计数包含自己的待办。父级与成员各自按 throughSeq 追平；收到成员阻塞或待办计数变化后重读快照，不能把旧事件当成仍可执行的请求。

普通提问会排队唤醒父线程；答复或撤回会撤销尚未发出的通知。父 Agent 从 `agent_ps` 读取 handle、boundRunId、attemptId、requestId，用 `agent_answer` 提交 answers（每项为问题 id 与 values 数组）。审批和敏感输入交给用户，从所属子线程走原答复接口。托管子级不接受整会话或永久授权。通知不代表任务结算，查看待办不会核销结果。

## 不能破坏的约束

取消投递 ACK 不是原生终态。ACK 后活跃 Run 仍显示 requested；重启清场另记 hostRestart。恢复使用原生历史，不把 SSE 正文写进 SQLite，见 [ADR 0013](../../../../docs/decisions/0013-t3-restart-recovery-and-process-cleanup.md)。

[历史查询](../persistence/runtime/thread-history.ts)通过 ThreadReadStore.history.page 从最新受理的轮次向前翻页，使用同线程的 nextBeforeInputId。未建 Run 的输入也独立占一轮。用 expand(threadId, inputId) 从首条或插话读回整轮输入的当前持久化正文，不还原队列编辑前的版本。跨线程或找不到定位项时返回 null。

[成员追问](orchestration-facade.ts)的显式插话可传 expectedRunId。目标参与命令判重，不能用旧命令改发新 Run。首发身份按子线程 Run 写入顺序确定，自动续跑的当前绑定不改写原始指令。

acceptedSeq 是输入事件序号。deliverySeq 只给确认送达的输入：首条指令以原生回合确认为依据，位置取该 Attempt 的派发事件；插话取送达回执事件。缺少序号时保留 null，不用时间戳补排，不跨线程比较。

每个 Thread 以 thread_events.seq 为唯一增量游标，thread_clocks 保留裁剪前的高水位。continuity_anchors 保存受理、插话确认和尝试顺序；continuity_facts 按版本记录所选材料的输入引用、覆盖位置和压缩断点，不保存材料正文。只有执行器确认的尝试才能用于恢复已补充的输入；旧版缺失的选择依据不从相邻运行推断。输入行变更由同事务 SQLite 触发器记录状态；其余因果事实经 appendThreadEvent 写入。Run 内节点仅记录首现和终结的引用及时间，正文从原生会话读取。快照在同一读事务内投影节点、系统标记及 throughSeq；下一页使用 afterSeq = throughSeq。

从 Host 库 v3 起，[SQLite 连接](../persistence/sqlite.ts)为 `thread_inputs` 输入触发器注册 `input_updated_payload`：触发器用共享 `threadChangeSchema` 校验后才写入账本，校验失败会回滚该语句；写入 `thread_inputs` 须使用已注册该函数的连接，普通 SQLite 客户端仍可只读检查。v15 基线（见 [schema.ts](../persistence/runtime/schema.ts)）在 `thread_inputs` / `delegations` 落地 6 个结构化列，并由 `sqlite.ts` 注册 `validate_prompt_fragments_json` 供 v14→v15 Drizzle 迁移回填旧片段（不合法旧片段安全回落 `NULL`；运行期写路径一致性由应用与契约层 `validatePromptFragmentsConsistency` 强制校验）。v16 正式迁移（`20261217225848_deliverable_responsibilities`）将 `deliverable_responsibilities`、`responsibility_handoffs`（含 `authorization_input_id`）与 `deliverable_associations` 纳入正式 Drizzle 迁移链，兼容空库、正式 v15 及历史旁路 v15 含数据三表升级并完整保留数据、索引与约束（旧库原地升级，保留数据和事件序号，重开幂等）。

## M1.9 连续性、精确中断与责任台账

- **连续性边界与增量恢复**：[context-continuity.ts](context-continuity.ts) 复用 [thread-history.ts](../persistence/runtime/thread-history.ts) `continuityLedger` 按 SQLite 账本顺序（非时间戳/UUID）与还原后的 `sourceKind`（区分用户原话与 `delegation`/`delegation_follow_up`）及 `targetRunId` 插话送达归属计算 `continue` / `delta` / `rebuild` 计划：同一原生会话中确认未送达并撤回/拒绝的输入不破坏连续覆盖，真实未知送达（`OutcomeUnknown` / `ackLost`）绝不跳过；A→B→A 首次切回注入一次 `delta` 并确认送达后，后续同会话回合回归惰性 `continue`（不重复 `delta`，且 `continue` 路径不读取 Board/委派摘要）；目标会话发生 `context_compaction(completed)` 后建立持久断点（压缩前输入永久不计入原生窗口覆盖，完成一次压缩后 `rebuild` 后后续回合不再无效重复重建）；恢复块统一受 12,000 字符硬预算约束并显式标明截断与补读指针（`nextBeforeInputId`、`omittedDelegations`、`paginationHint`）。压缩事件在 [session-entry.ts](session-entry.ts)、[attempt-events.ts](attempt-events.ts) 与 [execution-store.ts](../persistence/runtime/execution-store.ts) 按 `(instanceId, providerThreadId, providerTurnId)` 归属并去重，无活跃 Attempt 的迟到事件仍落盘，无法定位时保留未知归属且写入异常记告警不静默吞掉。[thread-read.ts](thread-read.ts) 合并 `attempts` 与 `bindings` 的历史会话谱系，避免换回旧驱动后原生历史断层。`delegation_result` 唤醒取线程当前有效执行者选型，同时保留原 `parentRunId` 归属。未确认退出的写者按目录登记，队列预检与认领将同目录后续写任务保持在 `queued`（不永久暂停队列，不阻断无关目录与只读任务），绝不超时自动放锁；仅在原生终态、会话回收且[进程监测](../process/provider-process-registry.ts)确认无存活子进程后自动解锁并唤醒排队与手动恢复。
- **成员原位切换、精确中断与成果处置**：托管子成员追问与排队编辑允许在 `validateManagedSelection` 校验既有权限上限后原位更换模型/驱动（不放宽 `runtimeMode` / `interactionMode`），同实例不同模型或选项绝不插话给旧 Run；因原模型/实例下线进入 `target_unavailable` 的成员仍可通过主线程 `@child_thread` 点名与成员工作台原位换模型续接（已取消/归档/检出不可用/无权仍拦截）。[编排接口](orchestration-facade.ts) 与 [member-reuse.ts](member-reuse.ts) 在单次 `listMembers` 内共享 `listSnapshots` 与适配器能力查询，在带替代 `selection` 的 `sendFollowUp` 中跳过已无意义的旧目标可用性探测与重复子线程鉴权，同时完整保留异步目录检查后的父/子授权复核；另提供按 `(handle/delegationId, expectedRunId, requestKey)` 幂等精确中断（不把委派打成终态取消，保留 `canFollowUp` 并诚实回报 `writerExitConfirmed`）与追加式 `resultDisposition`（`pending_review`/`adopted`/`rejected` 及实际候选引用）。恢复摘要独立投影读取（`completed_unread`/`completed_rereadable`）、技术消费（`consumed`）、业务处置与“候选引用不等于已落实”提示；[delegation-store.ts](../persistence/runtime/delegation-store.ts) 禁止对未完成委派标记 `adopted`、禁止对未结算委派标记 `rejected`，并对显式传入的 `basisInputId`/`boardBlockId` 核验其归属当前主线程。
- **自然交接补读、上下文剥离与正式接管台账**：[host-context-blocks.ts](../shared/host-context-blocks.ts) 统一 `<thread_references>`、`<context_continuity>`、预设与点名标签并按不动点循环顺序无关剥离（兼容旧版纯文本引用前缀与历史 `<responsibility_authorization>`），[Pi](../providers/pi/session.ts) 与 [Antigravity](../providers/antigravity/runtime.ts)（含 `STATIC_ORCHESTRATION_PREFIXES`）读史时完整剥离内部块防止误认用户原话。[thread-reference.ts](thread-reference.ts) 派发时仅注入有权来源的轻量索引与按需 `agent_read_thread` 指针（禁止整段历史复制），来源不可用或已删时明示 `source_unavailable` 缺口而不拖垮无关工作；跨线程 `agent_read_thread` 在 `rounds`、`input` 与默认 Run 页三视图统一按 [persistence/runtime/thread-reference.ts](../persistence/runtime/thread-reference.ts) `authorizedReferenceCutoff`（事件 `rowid` 截止点）隔离引用之后新增的未来消息，并剥离源线程私有 `tasks`、`delegation_result` 与 `child_thread` 点名，异步读史前后复核权限（托管子成员 `board` 仍严格限自身补读）。普通派发无需预登记或自转 v0；首次正式移交可直接以 `expectedVersion: 0` 原子登记 A→B 并关联旧委派/输入，既有 `deliverableRef` 写入仍校验当前归属。Agent 依据用户原话判断明确交付意图，清楚时先经 `handoff_read` 核对现场再一次调用 `handoff_transfer` 直接生效并落回执（模糊仅澄清缺失对象，仅调研不发起移责），不引入额外授权签字、审批卡或预填表单；[responsibility-store.ts](../persistence/runtime/responsibility-store.ts) 与 [handoff-candidate.ts](handoff-candidate.ts) 共用同一授权来源解析，支持跨 worktree 预检而不混用调用者与原责任方路径；普通 `handoff_read({})` 列表查询不扫描未跟踪文件内容，同时对已绑定项目的非只读根线程返回同项目未归档根线程的最小移交目标目录 `transferTargets`（仅 `threadId`/`title`/`updatedAt`，不含正文、不授予 `agent_read_thread` 读权，仅在唯一明确匹配时直接移交，零或多项匹配须请用户澄清，禁止猜测）；显式按 `deliverableRef`/`ownerThreadId`/`includeCandidate` 核验时采用有界流式 SHA-256（不凭 `mtime`/`size` 放过同长度改动，超限与不可读返回明确诊断）；写者冲突在 `checkAssociatedWritersIdle` 与 `transferHandoff` 统一按真实交付关联与物理目录冲突判定（独立 worktree 无关成员不阻断，真实关联、同目录冲突、无法判定目录以及被移交成员自身仍有未定归属的在途/排队写入仍以 `writer_active` 阻断，不事后推断其归属该交付，且保留明确归属其他有效交付的独立任务、只读成员与其他隔离工作树成员）。`checkInputResponsibilityStale` 移除成员最近委派猜测，仅沿输入/委派/续接真实因果链拦旧写入，授权内只读查证与复用成员无关任务不误杀且禁止旧写权复活；[runtime-store.ts](../persistence/runtime/runtime-store.ts) `commands.accept` 对托管子线程显式 `deliverableRef`（经 `followUpBodySchema` / MCP `agent_follow_up` / `sendManaged` 贯通并纳入 `commandId` 载荷指纹）统一按 `followUp.parentThreadId` 校验当前活跃归属并由 [delegation-store.ts](../persistence/runtime/delegation-store.ts) `recordFollowUp` 优先继承到新续问委派，在入队/插话与 `admit` 派生前直接拦截已继承失效责任、或可写成员曾关联已移交/结案交付却缺少法定有效归属的新续问（返回 `Runtime:PolicyNotAllowed` 与只读核对提示，HTTP 经 [error-mapper.ts](../transport/http/error-mapper.ts) 仅透传结构化 `params.reason = "deliverable_responsibility_stale"` 而不透传原始 `referenceId`，桌面端复用现有横幅本地化提示回主线程核对归属且不泛化其他 `Runtime:PolicyNotAllowed`；无预登记无关新任务须另派新成员），同时在 [runtime-store.ts](../persistence/runtime/runtime-store.ts) 与 [queue-store.ts](../persistence/runtime/queue-store.ts) 阻断用其他 `deliverableRef` 对旧 Run 插话/转插话洗权，并保留只读查证、同目录未移交兄弟、父线程有权的其他有效交付显式复用及原命令重放；`handoff_transfer` 校验 `associatedInputIds` 禁止直接绑定 `delegation_result` 系统合并通知，拒绝同时绑定仍派生有未列入且未单独归属的同轮委派的共同父输入，并对 Agent 仅传派生多个未绑定委派的共同父输入而未列 `associatedDelegationIds` 的歧义调用同样以 `association_conflict` 无副作用拦截（保留显式列出全部派生委派的合法整轮移交、非 Agent 调用与旧写权阻断）；此外，当原责任线程存在多个未取消委派且 Agent 调用方本轮（按 `(callerThreadId, callerRunId)` 隔离）尚未通过 `agent_ps` 或本轮核验回执核对权威委派身份时，`handoff_transfer` 在生效前无副作用返回包含本次尝试关联项与权威委派清单（`handle`/`delegationId`/`title`/`role`/`taskSummary`/状态/已绑定交付）的自纠提示与重试路径（`root` 无 `agent_ps` 亦可同轮自纠重试，幂等重放与既有权限/写者保护不受影响）。[workspace-store.ts](../persistence/runtime/workspace-store.ts) 在删除线程前全量复核并一次列出全部 `active` 交付的人类可读标题与自然语言处置途径（恢复归档线程或经同项目对话告知 Agent 移交/终止，不含版本号或内部 ID），阻断静默删除；已移交交付物的迟到委派回调按原委派拆分队列、仅记审计并通知新责任方（不唤醒旧责任方写入、不改写 `parentThreadId`）；[context-continuity.ts](context-continuity.ts) 与 [runtime-host.ts](runtime-host.ts) 在根线程派发时同步检查目标原生会话上次已确认连续性同步之后新增的 `responsibility_handoff`、`late_delegation_notice`、`stale_responsibility_blocked` 标记，存在未送达变更时即使复用原原生会话也将本轮 `materialMode` 升为 `delta`（重建、切换或压缩时亦随 `rebuild` 纳入当前授权活跃交付），并经既有 `responsibilities.read`（`callerKind: "agent"`）过滤后仅通过 `<context_continuity>` 注入最小可信事实与 `handoff_read` 按需读取提示（不内联未采信成员正文、不改写驱动权限、确认送达后恢复 `continue` 避免重复提示，托管子线程跳过）；历史已落库的 `responsibility_authorization` 标记与 `<responsibility_authorization>` 剥离规则仅作只读兼容保留。
