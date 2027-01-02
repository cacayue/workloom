---
owner: apps/desktop/src/features/thread
last_verified_at: 2027-01-01
recheck_when: use-turn-retry.ts、use-conversation-controller.ts、draft-store.ts、legacy-draft-migration.ts、send-draft.ts、permission-toolbar.tsx、permission-copy.ts、use-thread-stream.ts、api.ts、reference-clipboard.ts、tiptap-composer.tsx、composer.tsx、composer-context-strip.tsx、conversation-stream.tsx、prompt-actions.tsx、thread-rewind.tsx、rewind-action.tsx、run-inspection.tsx、live-run-inspection.tsx、thread-reducer.ts、delegation-member.tsx、working-board.tsx、managed-conversation.tsx、../../components/workbench/use-execution-presets.ts、../../components/workbench/execution-team-dialog.tsx、../../components/workbench/crew-modal.tsx、../../components/workbench/crew-editor-view.tsx、../../components/workbench/selected-crew-card.tsx 或 ADR 0014 变更
---

## 职责与非职责

线程页面显示草稿、已受理消息、本地历史与实时事件。它不裁决执行权限，也不决定 Run 的最终状态。

## 拥有的状态与唯一写入入口

分支顶部仅显示一行来源链接。点击后用 threadId 和 runId 进入原线程，阅读器根据大纲加载目标所在页；分支不展示历史列表、计数或缺项警告。

分支首发继承子会话的 `branchDefaults`；旧 Host 从 `branchOrigin` 读取相同的模型选择和运行模式。来源链接不可见时，仍按分支处理查找和消息来源，不能把无法归属到本地轮次的原生历史当作本分支新增消息。显式草稿选择及已执行轮次的优先级不变。

[useDraftStore](draft-store.ts) 用 localStorage（`persist` version 2）保存草稿、输入和模型偏好。v0 先执行 `draftBinding` 清洗，v0/v1 再经 [legacy-draft-migration.ts](legacy-draft-migration.ts) 执行一次性 `upgradeDraftStateToV2`：无来源的旧 `lastRuntimeMode: "full-access"` 降为 `approval-required`；非冻结旧 `full-access` 记录保留原值并贴 `legacyPermission` 标记，由[工作台外壳](../../components/workbench/workbench-shell.tsx)在 Provider 列表就绪后调用 `applyLegacyPermissionMigration(providers)` 按精确 `selection.instanceId === provider.instanceId` 匹配 `driver` 结算（Antigravity 无 `turn` 转 `approval-required`，有 `turn` 或其他已知驱动保留 `full-access`，未知/缺失/冲突身份保留原值与阻塞标记并禁发）；升级时已存在的 `full-access` 冻结命令（`draft.pending`、`threadInput.pendingCommand`、`threadInput.pendingRetries`）只记 `legacyFrozenCommands` 标记，原载荷零修改，先经只读 `runDetails` + `snapshot` 双重核对（`verifyLegacyPromotedDraft` / `LiveRunInspection` / `useTurnRetry`）：核实已受理直接恢复原线程或清理标记，查无或不明绝不自动重发并保留 `LeaveRecovery` 退出路径（v2 新建记录与冻结命令不会被误标或重扫）。成员追问（[member-follow-up-pane.tsx](../../components/workbench/member-follow-up-pane.tsx)）通过 `previewMemberFollowUpPolicy` 获取权威策略，跟随不传 `runtimeMode`、手动选择仅本次传 `runtimeMode`、提交始终带 `expectedRuntimeMode` 防预览漂移，手动改档禁插话改走排队；重试先调 `readMemberFollowUpReceipt` 核实回执（已受理不重发，仅 404 才重发，其他错误保留尝试），受理后恢复跟随、失败保留选择与草稿；`sources` 与 `blockedReason` 经 [permission-copy.ts](permission-copy.ts) 本地化。未提交时编辑走 editDraft，首发走 promoteDraft。在途只开放下一稿的本地编辑，不允许改绑或重新提交。同项目可复用空草稿；切换工作树时更新绑定并清除旧隔离设置。有内容或待确认的草稿不参与复用。预留的 threadId 不是 Host 已建线程的证据。

新对话从 Host 设置读取默认团队。项目未指定时继承全局，显式“不使用”存为 null。新建或切换项目时记录选择，改默认值不追改当前草稿。左侧[团队菜单](../../components/workbench/team-picker.tsx)只调整当前对话的优先候选和管理弹窗初选，不改模型、正文或已点名的对象。输入 `@` 手动点名时，所选团队和成员优先显示。首发成功后，偏好随草稿交给线程输入；发送内容仍只认正文引用。团队失效时可改选或停用，不按同名替换。

选用主线程预设时，[控制器](use-conversation-controller.ts)把模型、完整选项和权限基准记为本地输入基准：固定预设使用 `preset.runtimeMode`，跟随预设继承项目/全局默认 `defaultBaseMode` 而不把默认值写死为预设固定档位；`runtimeModeReselectionRequired` 预设阻断发送。预设保存通过 [presetsApi.savePreset](api.ts) 保留 `runtimeMode` 三态语义（更新省略保留、`null` 明确清除为跟随、档位覆盖；复制省略 `id` 并带固定档位）。续用旧 Run 档位优先读取 `Run.continuationRuntimeMode`，历史展示仍按原 `firstContext.policy.runtimeMode`；`continuationBlocked: true` 时阻断直接发送、插话与人工续跑，要求重选实例和档位。同项重选在非阻塞态幂等无副作用。调整只改本轮选择。比较时按同一实例与模型补齐有效默认值，逐项对照推理强度、服务优先级等实际选项，未指定与采用该模型默认值不算覆盖。仅存在真实预设基准且不在队列编辑态时才在[工作台](../../components/workbench/managed-conversation.tsx)展示 `TemporaryOverrideBanner`（非 Preset 普通线程切模型/权限不误报临时覆盖）。首发被拒保留草稿，回执未知保留冻结请求；匹配受理后把基准（含预设固定 `runtimeMode`）交给线程输入，不把临时选择记作模型偏好。刷新、撤销覆盖和下一轮发送均优先使用这份基准，不从已执行的 Run 反推。后续输入不携带主预设 ID。

升级前的旧草稿可能只有主预设 ID 和本轮选择。匹配首发回执后，[草稿交接](draft-store.ts)按回执输入 ID 从 `snapshot.inputs[].mainPreset` 读取主预设记录（SQLite v15 结构化列，不再扫描系统事件标记），仅在项目可见的预设 ID 与更新时间均匹配时恢复模型及完整选项。旧记录没有保存默认权限，按当前项目和设置取默认值。无法确认版本时记录 `presetBaseline: null`，不从首轮推断模型，提示重新选择。延迟回执不替换另写的正文和选择。删除 Crew 时通过 `clearDeletedCrewMix(crewId)` 同步清理草稿与线程输入中的临时混搭绑定，同时保留输入区 `@Crew` 红色失效胶囊阻断发送，交由用户移除或替换。

[草稿迁移](draft-transfer.ts) 只在用户确认后合并编辑态内容和侧栏偏好。先按 Host 的项目、工作树、对话和附件核对目标；新草稿重新分配预留 ID。待确认命令、审批、模型权限和原生会话不随文件迁入。冲突另存，不调用发送入口。

[索引](thread-index.ts)按摘要更新时间接受行，完整列表决定哪些线程仍可见。[详情](thread-store.ts)按线程和 throughSeq 接收：相同序号的快照可以补全历史，增量必须前进，缺口重读。详情和列表不互借游标。项目范围内的洞察 404 只关闭当前读取；线程读取确认无权或线程已不存在时撤销线程视图。

主对话和成员由[运行状态](run-activity.ts)区分排队与执行，只有执行中的原 Run 可插话。[恢复命令](resume-command.ts)按线程和请求保留结果。[右栏](../../stores/right-panel-store.ts)只持久化最近 30 个对象的导航信息，旧记录重建引用，不恢复预览正文。

## 依赖方向与外部契约

[threads](api.ts) 调用共享 oRPC 契约。[useThreadStream](use-thread-stream.ts) 将增量与热流写入线程缓存，并在终帧后按 Host 消息 ID 从本地快照接续正文。普通启动直接进入草稿；显式打开会话才读取最近 24 轮，不做悬停预取。离开会话后按最近访问顺序保留最多 12 份快照，正文按 UTF-16 估算不超过 8 MiB；超大在读页完整展示，最后一个订阅者离开后驱逐。

[打开线程](thread-admission.ts)先复核访问权，再[提前订阅](opening-stream.ts)，与正文挂载并行。挂载前最多暂存 64 帧；超限关闭后由视图从原游标重订，不跳过事件。Host 最近页从 SQLite 读取，当前尝试的未完成消息可用同标识、更高版本的实时正文补齐。客户端重同步遵循同一规则，不从正文恢复审批权限。页面重载依赖 Host，未写入本地的增量在 Host 退出后不能保证恢复。

## 归档后如何找回原线程

[线程索引](thread-index.ts)保留 Host 索引流中的归档摘要，供顶栏按 ID 显示项目和标题。常规列表和分支查询只使用非归档项。[侧栏](../../components/workbench/thread-sidebar.tsx)在搜索或「已归档对话」筛选下单列匹配结果，打开不修改归档状态。归档前缓存的快照与归档索引同时间戳时按只读显示。

[只读栏](Threads.tsx)只为索引中的归档主线程提供恢复操作。项目已归档时先提示恢复项目。恢复按线程 ID 防重，原线程流或命令回执确认后才能续发；失败可在原处重试。立即撤回仍走同一恢复命令。

## 切回线程时如何恢复阅读位置

[对话目录](reading-outline.tsx)与预览共用组件。入口始终悬浮在正文左侧，多轮另显示刻度；左侧余量不足 268px 时展开为浮层，选择后关闭，Esc 返回开关。目录按阅读位置标橙线，执行中另标绿点。长列表只滚动目录自身。跨页取数仍由阅读器负责。

[TranscriptReader](transcript-reader.tsx) 按线程重挂载。即使视图缓存已淘汰，也要等末页到达后再选择锚点所在页；占位页不写回位置。[阅读视口](viewport-scroll-store.ts) 在内存中保存实际页起点、首个相交 Run 及它相对阅读区顶部的像素偏移。翻页会重叠一轮，按固定页长取整可能把锚点挤到页尾。长输入先测量再折叠，因此在尺寸通知时定位，而不是用首次渲染的高度滚动。跨页点目录等新页完成折叠后直接对齐目标轮，同页仍可平滑滚动。搜索按命中的消息定位，前一轮差异卡的高度变化不应挤走命中；用户自行滚动后不再追踪。

贴底时跟随新内容，主动上滚后保留阅读位置。展开或收起内容时优先保持按钮位置，正在进行的滚动不被尺寸校正打断。此状态只用于当前桌面会话内切换，与草稿持久化分开。

## 父子线程如何恢复

[工作台](../../components/workbench/managed-conversation.tsx)订阅一次父线程，把同一条流交给[父会话控制器](use-conversation-controller.ts)和底稿；任务行使用只核验读取权限的名册，完整 `listMembers` 保留给主输入框点名。成员授权、子流及重试由 MemberSession 订阅，子流更新不再重新执行父会话的目录和预设查询逻辑。右栏与父任务行共用按任务顺序计算的成员身份。[父正文](Threads.tsx)只从委派上下文接收任务和审批归属，审批栏独立订阅。资格变化不重建父任务列表；名册缺失或改名时使用已授权目标的显示名。右栏由活动标签确定目标，任务行固定委派，名册跟随成员最新任务。[成员读取](use-member-reading.ts) 每次进入通过 `readMemberAccess` 核对父子关系和指定委派，授权后才读取快照、结果并订阅。热开时立即按缓存游标复核访问，只有同一份快照能交给本次流复用；快照已替换时由流重新核验。索引失效立即重查，无通知时每 3 秒复核访问。独立的 `checkMemberReuse` 决定是否可续问，失败不遮挡正文。完整 `readMemberDetail` 仍用于原始执行记录。[流处理](use-thread-stream.ts)在作用域或激活切换时重置旧流错误状态且对 403/404 不再循环重试。两者各有快照和游标；切换成员不能沿用上一人的进度。Storybook 无真实 Host 时由 Story 夹具直接提供 `listMembers` / `readMemberDetail` 桩数据（[member-projection](member-projection.ts) 仅保留轻量展示辅助函数，不再维护平行回退投影）。

成员详情、原轮和[文件预览](../inspector/thread-inspector-surface.tsx)共用[右侧面板状态](../../stores/right-panel-store.ts)处理明确拒绝。拒绝只作用于当前父线程下的该成员，同步删除该成员的详情与文件标签，结束对应读会话。恢复授权后仍需主动选择或重开；断连只走读取失败与重试，不删除标签。

共享底稿只读投影由 [useThreadStream](use-thread-stream.ts) 在当前订阅会话持有。收到 `sync.ready` 或在线 `boardChanged` 后，从 [threads.board](api.ts) 按此线程重新读取并在线原子替换投影（无中间 `"refreshing"` 占位态）；当 `collaborationEnabled` 从 `true` 撤销为 `false`、断线、重同步、切换线程、撤权或读取失败时立即零延迟 `clearBoard()` 清除旧投影，已取消的请求不能覆盖新结果。正文不写入线程快照缓存或本地草稿。

[配置弹窗](../../components/workbench/execution-team-dialog.tsx)按当前编辑层处理返回。Esc 先收起助手，未保存修改、未发送的需求或助手对话需要明确放弃；补建时只放弃子预设，返回原 Crew。子项独立保存后不随父组放弃而删除。保存中不允许退出。写请求断线或成功响应无法解析时，保留表单、禁用再次提交，允许[只读核对原目录](../../components/workbench/unconfirmed-save.tsx)。编辑按原 ID 查找，新建没有回执 ID 时只列出同名同作用域的候选，不推断写入成功。

[预设与 Crew 查询](../../components/workbench/use-execution-presets.ts) 通过单一 `GET /api/presets/catalog` 快照与按需 `getCrew` 驱动（切线程无活跃 `baseCrewId` 时 0 次 `getCrew` 调用）；目录、成员或 Provider 尚在加载期时不将已有有效引用误标 `missing` / `unavailable`，并将 `target_unavailable` 的 `@child_thread` 保持为可选可原位换模型续接；[输入目标校验](composer-target-validation.ts)在相同查询键的窗口聚焦后台刷新期间保留已校验快照，避免闪烁或误锁发送（真实报错仍阻断并提供重试）。删除 Crew 成功后同步过滤 `requestedState`、从缓存 `catalog` 快照移除该 Crew 并清理各作用域 `crew` 详情查询后再失效重取，避免删除后 404 竞态。[预设编辑器](../../components/workbench/execution-preset-editor.tsx)保留整组选项。修改推理档位时按模型描述符写入 Pi、Antigravity 的 `thinking` 或 Codex 的 `reasoningEffort`，改名不重建选项。列表、点名菜单、主线程预设栏和临时覆盖共用[档位读法](../../components/workbench/preset-selection.ts)。项目 Skill 按当前 checkout 的相对路径、作用域与名称选中，用户级 Skill 保持原路径；同名但来源不同的条目不能顶替缺项。

已有主对话的[工作底稿](../../components/workbench/working-board.tsx)在宽屏从成员列表上方打开，在窄屏从顶栏打开；未启用协作也可查看。已选 Crew（[selected-crew-card.tsx](../../components/workbench/selected-crew-card.tsx)）只读展示，配置与增删改收口在输入区统一弹窗（[execution-team-dialog.tsx](../../components/workbench/execution-team-dialog.tsx)、[crew-modal.tsx](../../components/workbench/crew-modal.tsx)、[crew-editor-view.tsx](../../components/workbench/crew-editor-view.tsx)）。关闭或 Esc 还焦入口，对话输入框保留草稿。用户在对话中更正，已替代的决定默认收起。

署名来自最后写入线程，不代表发言人。只在展开时通过 [boardSource](api.ts) 按区块、来源线程、输入和受理序号取单条原文与时间；委派追问不猜操作者，缺时间不借用修订时间。在线失效和回合结束时只保留阅读位置，用新投影重新核对已展开的定位；失权处移除入口并提示，原文请求取消。断线或切线程清除位置和内容，重连从新投影开始。

[流处理](use-thread-stream.ts)断线后按该线程缓存的 throughSeq 作为 afterSeq 重连。忽略其他线程和已应用的增量；序号缺口、解码失败或 sync.resync_required 触发重读。快照重建后从新游标继续。成员阻塞或待办数量变化时刷新委派投影；旧通知不能代替 Host 的有效性检查。

[成员面板](../../components/workbench/delegation-workbench.tsx)按子线程保存草稿、原位替代选型和选中插话的 Run：成员进入 `target_unavailable` 时保留输入框与草稿，按成员既有权限上限严格筛选合规 Provider（不回退到越权或无法强制只读的 Provider）供原位换模型续发；比较活跃 Run 目标前规范化默认选项，同实例换模型或换档位时禁用插话并切回排队。切换运行后旧选择失效，明确改选排队或重新选择插话再发送。提交时携带 expectedRunId，失败不清草稿；重试仅在正文、模式、目标一致时复用命令。选中追问的插话待确认时，用该任务的 `followUpInputId` 在成员滚动区保留回执和发送详情，不因长输出滚出视野。追问方式标示本轮是否还可插话，不代替送达结果。未知送达的暂存取消后仍提示可能已送达。已确认的插话在原运行下显示一次；结算生成的结果 Run 与原运行同时可见时不另绘重复消息。

[成员页](delegation-member.tsx)读取失败后的重试只恢复视图，并在存在 `resultDisposition` 时读回成果采用/否决/待核结论，同时提供针对当前活跃 `boundRunId` 的精确中断入口（调用 [threads.interruptDelegation](api.ts) 并按 `writerExitConfirmed` 诚实提示结果，不取消成员身份）。若是发送失败，先[区分重新执行与确认回执](../../../../../docs/product/glossary.md#重试重放与重连)。[双流实页记录](../../../../../docs/work/m1.7-f4b-delegation-ui-wiring-and-4a-verify.md)只证明当时版本。

用户从侧栏归档线程，再从已归档只读栏调用 [threads.deleteThread](api.ts) 删除线程。[useThreadIndex](thread-index.ts) 按 `threadId` 隔离存储生命周期错误并以单线程递增请求序号拦截迟到异步错误，避免某已归档线程的删除阻断提示串显到其他线程，并在恢复、删除成功或快照同步移除时清理对应错误。

## 刷新前后还能重放同一命令吗

[回合重试](use-turn-retry.ts)用当前模型和权限新建命令。[对话流](conversation-stream.tsx)按原输入 ID 取最后一版结构化点名（统一 4 类 `preset|crew|child_thread|target`，不再写入旧独立 `delegationTarget` 字段）及 `promptFragments`，连同线程引用与附件重发。普通同名文本不参与解析；Crew 子集保留逐个预设 ID，整组带上原成员列表供 Host 核对。旧输入无片段则不猜位置。旧整组记录缺少成员列表时不新建重试命令，提示重新选择。若已有冻结命令，按原正文和命令 ID 交给 Host 查回执。

[编辑器续发](use-conversation-controller.ts)的 pendingCommand 与回合重试的 pendingRetries 分开保存。后者按线程和原输入 ID 冻结完整请求。回执未知时，刷新或更改编辑器也不重组命令；再点原回合只重放原请求，受理或明确拒绝后解除。先读回原输入、回执和运行；没有原命令时不能按同文重建并声称是重放。见[Host 受理边界](../../../../server/src/runtime/DOCUMENTATION.md#命令受理与恢复)。

普通线程收到 `Runtime:OutcomeUnknown` 时，冻结命令留在原线程。原 Run 结束、继续失败、取消暂存都不清原稿。[草稿仓储](draft-store.ts)从快照或实时流读到 [Host 的恢复记录](../../../../server/src/runtime/DOCUMENTATION.md#命令受理与恢复)后，仅当本线程的 `pendingCommand.commandId` 仍与记录一致，才按发送已受理清理原稿。恢复记录可能指向非队首输入，不能按队首、正文、运行状态或 HTTP 回包顺序判断。

同窗切回未发送草稿或已有会话时，[编辑器](tiptap-composer.tsx)按原输入对象恢复选区，不把光标写入持久化数据。从侧栏和历史按钮返回时由[导航](../../components/workbench/use-sidebar-navigation.ts)交接焦点，编辑器不会自行抢焦。选定模型或档位后可在原选区继续输入。[查找栏](thread-find.tsx)内按 Esc 回原位置；组词中的 Enter 和 Esc 交给输入法。[附件](use-attachment-input.tsx)按选择、拖入或粘贴顺序排列，重试沿用原位置，只有成功上传的引用进入草稿。

发送时，[草稿交接](send-draft.ts)把原命令与后写的内容分开。已有 v1 记录仍可读；本地附带原文排版、点名和另存稿，不写入命令。首发只用预留编号保持组件和选区，不提前订阅线程。仅在受理对象匹配后把新稿交给正式线程；迟到时若目标已有另一稿，两份分别保留。确认拒绝时，无新稿就恢复原件，否则在原处切换未发送草稿。切换本身不发送。重试被拒不等于早先的请求没有送达；明确放弃首发重试时，保留当前稿，另取预留编号，避免把新稿发给可能已受理的旧线程。

[本机拒写](draft-persistence.ts)时保留窗口里的内容并提示复制或重试保存。新命令无法保存恢复编号时不发出，回到原编辑内容。已发出的请求仍须核对；存储恢复不代发。

编辑器区分受控内容回填和用户编辑。续发结果未知时，原生输入、粘贴、历史召回、修改附件和点名标记为新稿，即便替换成同文。冻结命令保留原载荷；移除附件或 /clear 不释放它引用的附件。确认受理只清理未改写的原稿。空框回车不会代点停止或继续。控制键只接受明确激活；从编辑器提交不会触发取消或恢复。停止回包不明时只重读。原运行已结束就以它的实际终态为准，外部是否收到中断仍看执行详情。运行中空稿时右侧红色方块停止；带稿时输入框底栏同时保留停止按钮与引导/排队主键（不再在输入框上方额外插入运行条），编辑队列时显示保存。主会话和成员已取消轮次的「继续上次运行」归属原轮。确认框固定打开时的原轮、绑定和待发快照；确认只续原指令，保留当前草稿与待发队列。续跑结束后原队列仍暂停，只有显式恢复队列才放行待发项。待发队列采用弱底与 8px 间距，保留编辑、移除、排序与插话。[模型选择器](composer.tsx)（主线程与托管成员输入区共用 `UnifiedComposer`）在选定模型/选项或从输入区打开后按 `Escape` 关闭时，立即通过 `editor.view.focus()` 同步归还输入焦点与 ProseMirror 选区并抑制退场动画结束后的二次 `finalFocus`，避免淡出期丢键或选区脱节，保留草稿与既有光标；点击外部控件、按 `Tab` 离焦或 IME 组合期间不抢焦。[实机复验](../../../../../docs/work/m1.8-queue-draft.md)覆盖刷新、回包丢失和另写草稿。

## 从对话回看运行或核对发送回执

V3.1 统一主会话与成员侧栏单轮阅读流：耗时与状态始终固定在每轮顶部并仅在其下保留一条细线（运行中与完成后均不换位）；执行中展示过程轨迹与当前工具可读动作，不压成一行；助手正文始终完整展开不折叠。结构化任务进度统一经 [derive-task-progress.ts](task-progress/derive-task-progress.ts) 投影，由 [FloatingJobs](../../components/workbench/floating-jobs.tsx) 右上同一「概览」入口与 `1040px` 宽屏 `280px` 常驻区 / 窄屏弹出层渲染（[TaskPlanPanel](task-progress/task-plan-panel.tsx) 与 `OverviewPlanBadge`，输入区无进度），并按 `(threadId, attemptId)` 经 [disclosure-store.ts](task-progress/disclosure-store.ts) 记住展开选择（观看中首次出现未完成计划自动展开一次，中途进入/重启/收尾默认收起，手动选择与关闭概览优先）；审批/输入/离线/异常提示与计数并列且优先定位原请求。原回复「运行详情」中的 [ConversationInsightRun](conversation-insight-run.tsx) 与 `HistoryAttemptsDialog` 共用 [AttemptPlanHistory](task-progress/attempt-plan-history.tsx) 按尝试只读展示最后计划快照（默认收起、空数组视为清空、缺值不借用其他尝试）。成功后顶部折叠入口可查对齐的调用步骤与「查看完整运行详情」，底部无框成果行仅列本轮文件变更/成果，复制、分支、更多与时间随悬停或键盘聚焦显现且固定 `h-8` 不挤动下一轮（触屏常显），无底部重复耗时或重复运行详情。成员侧栏共用 [member-safe-refs.ts](member-safe-refs.ts) 过滤 `result.refs`（全为内部/未解析引用时隐藏标题、计数与占位，原始记录仅保留在「检视 → 原始引用记录（仅诊断）」中），并共用 [conversation-v3-prose.css](conversation-v3-prose.css) 保证 360/400px 单一文本流路径引用换行。明确标记的最终回答之前的过程播报收进记录；未明确区分时保留原文。失败时在顶部下方显示错误、重试与「运行详情」；从对话顶栏打开整段对话。无文件变更也可打开洞察，文件差异仍走独立 Diff 标签。

整段先展示最近一次非排队运行及其回复摘录，另列仍在执行的成员、待处理请求和失败运行。其余运行列在窗口趋势下方。窗口读数取该线程最新观测。选历史点、加载较早的观测或进入旧运行，不会改变顶部读数。趋势在压缩、换模、会话或统计口径变化处断开；Host 无法定位缺样时只画点。「上下文记录」是已读取的采样和断点，不是发送给模型的内容。从旧运行返回整段，保留图表选点与运行列表位置。

本次运行的回复摘录来自该次执行的助手消息，不代表整个任务结论。轨迹行详情只显示该次调用实际保留的信息。本次运行保留终态、时长、已记录调用和已知失败。重试与已关联的追加输入归入原轮；同一轮可打开各次运行。相邻的同类、同目标且参数摘要一致的成功调用合并显示次数，点整行可逐条核对时间和已保留的结果。原回答「调用记录」中的「命令无输出」表示输出确实为空。重开后仅有摘要或退出码时，不能据此推断原输出为空。左击、右击或用键盘打开同一个浮层，Esc 回到触发行。用量按运行和尝试读取，标明缓存是否计入输入；未读、失败和无数据不显示空详情。

成员结果通知和系统续接按来源标记；父运行结束不表示成员已结束。原成员跳转按委派归属，待办审批的「返回原操作」只定位原审批卡。关闭洞察后，消息摘要入口回原摘要，顶栏入口回顶栏。

排队项旁的「查看发送详情」按输入 ID 查询，转入运行后仍跟踪同一条输入。发送被拒或回执未知时从发送提示查原命令；首发或续发未确认时，展开「恢复选项」核对原文、目标、权限及附件，只有「按原请求重试」沿用原编号重放。核对原请求不发送；续发详情的命令、输入与当前线程快照一致且证实排队或已送达时，返回后解除冻结。空记录、插话送达未知或局部记录不算受理。

普通首发和空闲续发先显示本地正文。受理后用回执的 `runId` 衔接同一条消息，启动期间可按该 ID 停止。若事件先到，同文、同附件的新回合只用于隐藏视觉重复，不据此清稿或取消。

空 `runId` 不代表排队。快照到达前保留原气泡；按 `inputId` 找到运行后交给正文，待发区只展示 Host 返回的待发输入。回执丢失时核对原命令与本线程输入，沿用同一受理路径，不自动重发。

续发时在本地草稿保存原项目和工作树编号，明确的无项目也是目标。待确认期间不可换绑。重试先只读获取当前线程快照；目标变化、工作树失效、读取失败、旧稿缺少目标或仅有命令编号时不重发。可继续编辑并核对原请求；无法核实原目标时保留冻结记录，需要另发时先核对是否已受理。在已有对话展开「恢复选项 → 不再重试此请求」，确认后仅移除匹配的本地重试编号和冻结记录，保留当前稿和附件并返回编辑器。此操作不取消 Host 任务，下一次发送是新请求。原绑定不进入续发载荷。桌面核对不能保证读取后到 Host 受理前没有其他进程换绑。

[正式容器](thread-run-review.tsx)与 Story 复用[双视图组件](conversation-insight-panel.tsx)。[读模型](use-conversation-insights.ts)分开读取窗口和用量，换项目、换线程或失去读取权限时清除洞察，重连重读首页。需要时只补读当前运行的延迟工具记录。「更多运行操作」保留复制摘要、复制诊断和打开执行时间轴。

发送回执、恢复、队列和成员运行仍按原命令、输入或运行查询 [Host 投影](../../../../server/src/persistence/runtime/run-query.ts)，不把排队或送达回执当作已有运行。[执行时间轴](live-run-inspection.tsx)按原游标续查，以条目键覆盖增量，游标失效时替换快照，失权清空。从发送回执定位审批只读查看对应尝试的待办。「返回消息」回到原入口，不提交审批或重发命令。

从名册进入成员会话时默认看最近任务。同一成员有多条任务时，标签前的任务号区分初次委派和追问。点任务摘要可切换任务；从成员消息打开「运行详情」时，时间轴留在该成员标签中，返回后仍读原任务。从父对话定位成员时，[原任务阅读](original-member.tsx)按父子线程、委派、运行和尝试核对，标题取原任务，关闭后回到父对话的原视图。

发送回执弹窗只滚动正文，切页保留各页阅读位置。原消息下的[本轮变更](turn-evidence.tsx)仅接受同一运行的 checkpoint 摘要。首次执行上下文明示只读或没有检出目录时，Host 不采集快照，正文直接保留工具记录；缺少该上下文的旧运行仍查询快照。单文件和整轮补丁按原线程与运行读取，返回时还焦文件或总入口。截断清单沿用原差异检查器。没有快照时只展示本轮有文件路径或目标的编辑记录，全部为空时隐藏工具报告，不能用它核实 Agent 原文中的提交范围。文件入口折叠后返回本轮标题。审批预览锁定打开时同一线程、尝试和请求，队列移除只表示无法继续办理，不推断决定或过期。实时待办独立提交，由 Host 核权。待办 dock（[member-decisions.tsx](../../components/workbench/member-decisions.tsx) 与 [Threads.tsx](Threads.tsx)）共用[decision-receipt-lifecycle.ts](decision-receipt-lifecycle.ts)与[decision-receipt-history.tsx](decision-receipt-history.tsx)：严格按 `(threadId, attemptId, requestId)` 识别并过滤已决记录，绝不按标题去重；权威终态决定（`allowed`/`declined`/`cancelled`/`answered`）退出待办 dock 并在 dock 外默认收起为「已处理操作 · N」历史，重连或滞后快照不重弹；提问、提交中、未确认提交、失败核对、离线锁定与 `requestReviews` 待审仍留在待办 dock，含 `isSecret: true` 的提问摘要不从本地问题文本回退。

## 怎样核对一次发送的桌面耗时

仅在隔离环境为 Desktop 设置 `VITE_WORKLOOM_MEASUREMENTS=1` 并开启 Host 限期测量。按 [F2B](../../../../../docs/work/m1.10-f2b.md) 从发送按钮或键盘提交，核对[发送测量](../../api/send-measurement.ts)的同代单调时间。点击到请求发出是准备时间；准备中断不记网络请求，网络失败不代表 Host 未受理。冻结命令重送生成新请求键，原命令不变；自动查回执不补记点击。

桌面按当前页面实际发起的命令及回执绑定输入，再按 Run 的输入标识关联回答。回执前到达的帧只暂存测点，匹配后才上报。排队输入等自己的 Run，插话不借用原 Run 的回答。限期关联只在内存中保留，原始请求和回答各最多 128 项，24 小时到期；刷新页面后不从历史重建首次呈现。

[订阅](use-thread-stream.ts)分别记录首段非空实时正文（`stream`）、同步就绪前的输入或运行变更补发（`replay`）和快照（`snapshot`）。补发和快照本身都不证明正文可见。[呈现测量](use-reply-measurement.ts)在助手正文提交时记 `render`，只在前台获焦、正文展开且实际进入视口时记一次 `visible`。两者保留呈现来源；切回前台、折叠后再展开或历史接替不重置已有记录。可见不代表已读。

在「更多运行操作 → 技术详情 → 执行时间轴」查看已有阶段记录。「返回上一视图」回到同一标签内的本轮轨迹。
## 不能破坏的约束

启动结果未知时保留冻结的请求，重试沿用 commandId。只有受理回执与原请求匹配才移除草稿。续发结果未知时也保留完整请求，重试不按当前模型、权限或队列状态重新组装；编辑输入会形成新稿，原请求仍保留。收到受理回执后清除待确认请求，包括尚未分配 Run 的排队输入，并按最新线程快照核对已分配的 Run。已有 Run 的正文与下一条未发输入分开保存。

有保留项时，队列先执行尚未开始的队首任务，其余待发项从第 2 条显示，编辑、重排仍使用原待发列表的索引。标题栏与退出确认分开计入执行和暂停任务，暂停不放开退出保护。取消保留项只取消该任务。已取消、无启动时间、无尝试且输入也已取消时，既有手动指令仍可显式发出，但它既不重发原任务，也不投递草稿，不能用普通的继续图标代替说明。

[队列操作](queue-actions.ts)按输入来源和目标判断是否可编辑或提为插话。成员结果通知只读，可调整顺序或取消排队。单条通知仅在委派、运行和尝试均匹配且成员卡可见时收在该卡内；混排、批量、暂停或预检失败时保留底部队列。通知交给主对话不代表结果已读或已采用；已指定目标、送达未知的插话只能取消暂存。拉回、恢复旧编辑和提交共用同一判断。旧编辑失去资格时，修改转入空闲草稿；原草稿已有内容时提示先复制修改，按 Esc 返回。保存失败保留修改。若保存按钮禁用后焦点落空，等输入框恢复可编辑再还焦，可直接按 Esc 返回原稿；已移焦或切换线程时不抢焦。取消编辑或保存成功后撤下该次失败提示。

继续时若回包丢失，[控制器](use-conversation-controller.ts)按操作前的线程游标和暂存输入 ID 核对 `steer_released`，从实时流或快照看到匹配的新记录才撤下未确认提示。旧记录、其他线程和仅有运行状态变化都不算确认。草稿清理另按原命令判断。见[同队列复验](../../../../../docs/work/m1.8-result-notification.md)。

队列重开编辑（[Threads.tsx](Threads.tsx)、[queuedDocument](reference-clipboard.ts)、[控制器](use-conversation-controller.ts)与[事件归并](thread-reducer.ts)）保持完整执行菜单、团队弹窗与失效芯片修复栏，优先使用与当前正文及已受理 `references` / `executionMentions` 一致的持久化 `promptFragments` 原位重建芯片与普通文本（含多行 Unicode、`file`/`skill` 与混合线程引用）；无结构化片段的旧记录降级仅在非重名、非重叠且带词边界（`findMentionTokenMatches` 不误切 `@AmberReview` / `user@Amber`）下精确出现 1 次时行内绑定，遇多处或 0 处匹配时保持普通文本原样并前置芯片交由用户确认保存，绝不做首次名称猜测；保存时同步提交 `promptFragments`、`references` 与 `executionMentions`。纯 `@file` / `$skill` 芯片不再无端禁用插话，仅 `@thread` 引用与执行点名（`preset`/`crew`/`child_thread`/`target`）及不支持插话的驱动保持安全排队。

取消请求不等于执行已结束，最终状态以 Host 读回为准，见 [ADR 0014](../../../../../docs/decisions/0014-lazy-thread-launch-draft-reuse-and-settle.md)。

## 项目与输入

在已有对话中，悬停或用 Tab 聚焦[线程芯片](composer-chip-extension.tsx)，可查看来源最近一条已派发用户消息的前 160 个字符。只有打开预览才[请求摘录](api.ts)，普通标题查询不取正文。预览打开期间定期重新核权，关闭、切换引用或失权后不沿用旧摘录。改绑后按当前工作区重新核对历史引用和草稿，原地修复目录后从绑定入口重新检查。重读不续期，也不替用户发送。摘录不写入草稿或发送内容；发送后从消息回到来源。已发送的用户引用按接收线程、来源线程和本次输入 ID [分别核对截止点](verified-thread-link.tsx)。待受理时不借用上一次授权时间。再次发送同一来源，只更新新输入的可读范围。

自由草稿可先写作再选择项目；隔离分支在发送时创建工作树。已有对话沿用原绑定。输入区展示本次请求，权限菜单区分默认与上次运行。模型列表读取失败且没有缓存时，[输入区](composer.tsx)在原稿旁显示原因和重试入口，展开模型菜单时由菜单提供重试。重试只重读服务商列表并回焦，不发送草稿。成功读取后仍没有就绪模型时，服务商按钮和 /model 打开现有服务商设置，关闭后回到原稿。预设缺模型时须先补齐；Crew 仅统计有效选择，不自动派发。

### 本轮历史与当前任务

[对话流](conversation-stream.tsx)保留各段正文和搜索锚点。[实时状态行](latest-process.tsx)在回复下方显示阶段、当前步骤或工具动作和耗时，展开可查计划和调用。新运行排队时显示「排队中」和等待时长，启动阶段显示「正在启动」，与等待上一轮结束的后续消息分开。停止操作由输入框提供；翻阅历史时保留返回和停止入口。

展开[命令步骤](command-reading.tsx)可分别复制命令和输出，视觉折行不改变原文。只收到末尾时，复制范围也仅限末尾。错误摘要在可滚动的输出中有原文时，「定位原文」跳到最后一处匹配，并把输出框滚入正文可见区。已展开的实时输出可读到本轮结束；收起再打开时，只显示历史实际保留的详情。

## 消息撤销与用户消息操作栏

[对话流](conversation-stream.tsx)通过 [PromptActions](prompt-actions.tsx) 在用户消息下方预留 48px 固定最小留白（并抵消容器原 12px `space-y-3`/`gap-3` 间距避免叠加），桌面悬停/键盘聚焦或错误态时显现，触屏常显；依次展示发送时间、从这里编辑（替换原过程行与独立 [撤销入口](thread-rewind.tsx)）、复制全文与消息链接（`?threadId=&runId=&inputId=`，由 [router.tsx](../../router.tsx) 与 [TranscriptReader](transcript-reader.tsx) 定位并聚焦原消息或插话）。折叠长消息仍复制未裁剪原文；待发送或尚未落盘消息不提供未落盘链接与伪造时间，无运行锚点的历史记录与委派内嵌卡保持纯气泡渲染。

[撤销入口](thread-rewind.tsx)复用 [确认框](rewind-action.tsx)，语义保持不变。先按 `sourceInputId` 幂等持久化待恢复草稿，再请求 Host；保存失败不发撤销，明确拒绝撤回暂存，结果未知保留恢复副本。输入框为空或仅空白且无附件、芯片和 `crewMix` 时直接回填；否则保留当前输入，通过[线程级提示](rewind-notice.ts)显示「已撤销，原消息已存入草稿」并提供「查看草稿」展开 [OtherDrafts](recovery-exit.tsx)。发送中、结果未知或待重试时阻止确认，支持悬停/聚焦/触摸查看原因，待重试可定位原入口。文件部分失败以线程级告警单独提示。未派发末轮不依赖模型选择，已执行轮需先核对范围。`historyChanged` 触发重新读取。
