# 源码案例与采集链路

> 2026-12-23 范围更新：原正式责任、移交和看板裁决相关描述仅用于理解旧版本及迁移，不再作为建设或验收目标。以[五批完全清理计划](08-collaboration-simplification.md)为准。

[返回计划](PLAN.md) · 上游链接对应本地 Reference 快照：DSH `841f76d3`、Codex `39e7013b`、T3 Code `66cc44d7`。以下是源码核查与设计建议，社区插件仅作公开案例参考，不代表已安装或兼容实测。

## 三套源码，分别解决三个问题

### DSH：同一批事件，怎样同时画时间轴、算统计？

[事件词表](https://github.com/deepseek-ai/deepseek-harness/blob/841f76d3c51966375ebed9b25512ebce4ac02079/packages/core/session/src/known-event-types.ts#L22) → [会话事件监听](https://github.com/deepseek-ai/deepseek-harness/blob/841f76d3c51966375ebed9b25512ebce4ac02079/packages/session/session-projection/src/index.ts#L309) → [统计归并](https://github.com/deepseek-ai/deepseek-harness/blob/841f76d3c51966375ebed9b25512ebce4ac02079/packages/session/session-stats/src/projection.ts#L127-L182)。先读这三处。在同一会话内，模型阶段按轮和步骤匹配，工具用 callId 配对。完成一次就移除待匹配项，重复结果不会多算。

图形界面另读[工具定义](https://github.com/deepseek-ai/deepseek-harness/blob/841f76d3c51966375ebed9b25512ebce4ac02079/packages/client/ui-trajectory/src/client/trajectory-tool-definition.ts#L56-L84)、[轨迹快照构建器](https://github.com/deepseek-ai/deepseek-harness/blob/841f76d3c51966375ebed9b25512ebce4ac02079/packages/client/ui-trajectory/src/client/trajectory-snapshot-builder.ts#L151)与[时间轴](https://github.com/deepseek-ai/deepseek-harness/blob/841f76d3c51966375ebed9b25512ebce4ac02079/packages/client/ui-trajectory/src/client/TrajectoryTimeline.tsx#L51-L69)。统计与界面是两种读法。首 token 分段需要完整且有序的时间戳，缺一个就不画。

**可借鉴：** 在 Workloom 用同一批业务事实生成时间轴和汇总，不从聊天文本猜调用。并行工具时长的总和可以大于本轮用时，不能拿它当作用户等待时间。

### Codex：首次响应到底是什么？

[回合计时](https://github.com/openai/codex/blob/39e7013b3fe7639f6f64e5dd3c0f9ed16729dc4c/codex-rs/core/src/turn_timing.rs#L504-L550)分别登记首次 token 和首条消息。推理增量也可能触发前者。[回合耗时分解](https://github.com/openai/codex/blob/39e7013b3fe7639f6f64e5dd3c0f9ed16729dc4c/codex-rs/core/src/turn_timing.rs#L44-L62)把用户等待、工具、推理、额外开销和未知时间分开。[指标发布](https://github.com/openai/codex/blob/39e7013b3fe7639f6f64e5dd3c0f9ed16729dc4c/codex-rs/otel/src/events/session_telemetry.rs#L396-L406)把同一次测量写到指标与事件。

**可借鉴：** 首次驱动活动、首段非空助手正文、桌面可见正文分别计时。当前 Workloom 的 Codex 完成映射取回合起止，不能由此推算模型首 token。只有驱动明确提供原生指标及定义时才单列。

### T3 Code：怎样让诊断故障不拖住对话？

[客户端导出](https://github.com/pingdotgg/t3code/blob/66cc44d75b95b76933443b6864054a5354d52c27/apps/web/src/observability/clientTracing.ts#L84-L133) → [Host 接收](https://github.com/pingdotgg/t3code/blob/66cc44d75b95b76933443b6864054a5354d52c27/apps/server/src/http.ts#L438-L465) → [接收器](https://github.com/pingdotgg/t3code/blob/66cc44d75b95b76933443b6864054a5354d52c27/apps/server/src/observability/BrowserTraceCollector.ts#L14-L24) → [异步缓冲与恢复](https://github.com/pingdotgg/t3code/blob/66cc44d75b95b76933443b6864054a5354d52c27/packages/shared/src/observability.ts#L424-L532)。[装配入口](https://github.com/pingdotgg/t3code/blob/66cc44d75b95b76933443b6864054a5354d52c27/apps/server/src/observability/Observability.ts#L44-L78)把本地记录和可选外发分开，还能看到写入开销。

**可借鉴：** 限制队列和单批大小，写入跟不上时统计丢弃量，恢复后标出缺口。不要让导出请求再次产生追踪。只借鉴处理方式，不复制 T3 的文件存储和网络拓扑。

### 哪些界面值得借鉴

- [Session Profiler](https://github.com/jkzing/dsh-session-profiler)：用分类泳道分开模型、工具和等人；从慢调用榜定位到原区间。作为首版交互参考。
- [Task Graph](https://github.com/KevinZhangNothing/dsh-task-graph) 与 [dsh-maze](https://github.com/lamost423/dsh-maze)：用有来源的节点画委派和失败分支。实时窗口可能不完整，不能用已加载行数计算全线程总量。
- [LoongSuite](https://github.com/loongsuite/dsh-plugin)：按步骤组织模型调用、重试与工具，向外部系统发 OTLP。它能监听 DSH 内部流，Workloom 的外部执行器不一定公开这些信息。
- [Claude Code](https://code.claude.com/docs/en/monitoring-usage#span-hierarchy)：把工具的权限等待和执行时间分开。Workloom 只有在请求与调用能明确配对时才做同类拆分。

不直接扫描驱动私有日志：格式、鉴权和保留期限各不相同。也不增设模型代理或常驻收集服务。若本机数据无法回答跨设备问题，再评估标准导出。

## 六项职责与依赖方向

五处采集边界回答“在哪里能看见”，下面六个逻辑模块回答“谁解释、谁保存、谁展示”。按职责组织代码，不拆成六个服务。

| 模块 | 唯一职责 | 依赖限制 |
|---|---|---|
| Collector · 采集 | 接收公共边界提供的起止、结果和关联标识，形成受控测量 | 不读业务私有状态，不接收任意正文，不执行存储 I/O |
| Projector · 投影 | 将已确认事实与测量按版本映射为阶段、关联和证据来源 | 不访问数据库、界面或时钟；同样输入产生同样结果 |
| Recorder · 记录 | 有界缓冲、批量写入、保留及删除；分别管理 A 和获准的 C | 不裁决业务结果，不自行扩大内容权限 |
| Capture Policy · 录制策略 | 核验对象、类别、代次、撤权与敏感字段，决定哪些内容可以暂存及查看 | 不参与调度；默认关闭，不能证明授权时拒绝 |
| Query · 查询 | 按权限读取业务事实与限期测量，借助同一投影合并、分页和标注缺口 | 只依赖读接口，不发业务命令，不以诊断库替代账本 |
| Viewer · 展示 | 展示实时和历史时间轴、筛选异常、跳回原记录 | 消费查询结果；不直接读库，不自己推断状态 |

**接线方式。** Host 装配时注入可选的单向测量接口。调用方只交出阶段、操作 ID、可验证的业务键、时间和受控结果，不传执行器对象、事务、异常对象或任意字典。调用不等待写盘，接收端缺失、繁忙或异常都不改变原返回值。已提交的业务事实由查询端读取，不为监控再写一份。Collector 的新增测量由 Recorder 保存，Query 通过 Projector 解释，Viewer 只读 Query。正文另走[录制策略](02-recording.md#所有驱动共用一条录制路径)，不混入 A。

## 五处公共采集边界

以下链接按 `milestone/m1.9@67e92f9a` 核对。源码已有命令、事件与记录；表中的观测是拟议设计。每类事实只认一个来源，业务入口不再各自上报同一阶段。

| 公共边界 | 复用什么，在哪里补测量 | 不能据此判断什么 |
|---|---|---|
| Desktop 发出请求 | [oRPC 客户端](../../../apps/desktop/src/api/orpc-client.ts#L41)按过程名白名单记录发送序号、耗时、响应校验与网络错误。由[类型化调用层](../../../apps/desktop/src/features/thread/api.ts#L27)传递已有命令标识，不解析请求正文取 ID。 | 一次请求不一定是新命令。请求开始不等于用户点击；发送前准备只在有动作时间时另计。 |
| Host 接收与返回 | [HTTP 分流](../../../apps/server/src/transport/http/http-server.ts#L68)区分 oRPC、MCP、SSE。记录传输结果，交给对应协议入口解释业务拒绝；SSE 单列连接代次、游标、补发量和重读原因。 | HTTP 成功不能证明工具成功；连接已建立不能证明桌面已收到内容。 |
| 业务事务提交 | 事务内 [appendThreadEvent](../../../apps/server/src/persistence/runtime/thread-events.ts#L9) 写变化；[onWriteCommit](../../../apps/server/src/persistence/sqlite.ts#L16) 后由 [createThreadEventSource](../../../apps/server/src/persistence/runtime/thread-event-source.ts#L9) 通知。[提交通知是同步的](../../../apps/server/src/persistence/sqlite.ts#L38)，诊断侧只取必要标识，查询时再读账本。禁止在通知里写库、重扫历史或过滤正文。 | 回滚不产生已受理记录。订阅只提供增量，不能覆盖受理前拒绝，也不替代历史查询。 |
| 调度与执行器 | [领取与预检](../../../apps/server/src/runtime/runtime-host.ts#L569) → [准备会话、记录意图、调用 startTurn](../../../apps/server/src/runtime/run-dispatch.ts#L46) → [处理尝试事件](../../../apps/server/src/runtime/attempt-events.ts#L94)。出站包装只测调用，入站由 Runtime 校验后标出首活动、首段非空正文、工具和[审批答复](../../../apps/server/src/runtime/attempt-control.ts#L150)。 | [结算补齐](../../../apps/server/src/runtime/attempt-state.ts#L118)前须区分真实结束与仍未闭合的条目。不能用补齐时间推算等待，也不能用首活动代替模型首 token。 |
| Desktop 同步与呈现 | [实时流](../../../apps/server/src/runtime/live-stream-hub.ts#L86)与持久事件分开。由[线程订阅](../../../apps/desktop/src/features/thread/use-thread-stream.ts#L145)标注实时、补发或快照；在[公共回答行](../../../apps/desktop/src/features/thread/conversation-stream.tsx#L283)分别测量渲染提交和首次在前台可见。 | 收到不等于显示，显示不等于已读。恢复时不能补造原始首屏时间。 |

### 在哪一步才可以把事件归给用户？

- **请求和响应。** 现有客户端 fetch 接收过程路径，尚未显式传入观测上下文。拟由类型化调用层传入请求 ID 和已有命令键，Host 只按已验证的身份与业务结果补齐关联。oRPC 在过程返回处、MCP 在协议返回处分离业务结果与 HTTP 状态。不要靠截取请求体或响应正文解析错误。桌面观测批次沿用写保护并排除自身。
- **出站调用。** [prepare](../../../apps/server/src/runtime/runtime-host.ts#L417)、[执行前检查点](../../../apps/server/src/runtime/run-dispatch.ts#L54)和[结算检查点](../../../apps/server/src/runtime/attempt-state.ts#L123)各自计时。会话获取单列；[ProviderSessionRuntime](../../../packages/provider-core/src/session/session-runtime.ts#L20) 包装只测调用耗时与结果。不把工作区准备算作模型等待，也不在包装层复制活动尝试状态。
- **入站事件。** [handleSessionEvent](../../../apps/server/src/runtime/attempt-events.ts#L122) 在没有匹配尝试时也可能通知订阅者，且对回合事件先通知、后调用 [applyTurn](../../../apps/server/src/runtime/attempt-events.ts#L94)。原始回调不能证明归属。只有 Runtime 在回合分支校验会话、尝试、终态和原生回合后，才可把[标准事件](../../../packages/provider-core/src/session/events.ts#L12)计入该轮或交给 C 判断。锁内只确定归属与必要标识，不等写入。迟到、错回合事件不改首响应，不能进入 C。
- **共享尝试。** [ProviderTurnRef](../../../packages/provider-core/src/session/session-types.ts#L53) 没有 inputId。若[插话](../../../apps/server/src/runtime/attempt-control.ts#L128)将使授权输入和其他输入不可区分，在发出插话前停止该段录制并使旧代次失效，不等驱动回执。A 仍按尝试计量，不能把其余输出归给某条输入。录制不得阻止插话。
- **桌面恢复。** 连接代次与线程游标一起标记来源，按稳定的运行和消息身份归并。流式终态到达、原生历史经快照补齐、前台真正可见分开记录。回答行折叠或位置变化不重置第一次可见时间。

### 四条用户旅程，共用上面的采集点

下列入口用来核对覆盖，不是四套埋点清单。排队操作、恢复、审批答复等已有命令也应复用同一请求边界。

- **首发**：[promoteDraft](../../../apps/desktop/src/features/thread/draft-store.ts#L449) → [launch](../../../apps/server/src/transport/http/routers.ts#L181) → [launch-thread](../../../apps/server/src/runtime/launch-thread.ts#L6)。先查[原回执](../../../apps/server/src/persistence/runtime/runtime-store.ts#L69)，再按需隔离工作树、准备环境、领取附件、提交受理。受理前失败可只有命令或请求标识。
- **续聊**：[发送命令](../../../apps/desktop/src/features/thread/use-conversation-controller.ts#L374) → [send](../../../apps/server/src/transport/http/routers.ts#L201) → [send-message](../../../apps/server/src/runtime/send-message.ts#L52)。插话关联目标运行；[排队输入](../../../apps/server/src/persistence/runtime/queue-store.ts#L111)可先无运行，预检暂停不算模型故障。
- **重试**：[重试入口](../../../apps/desktop/src/features/thread/use-turn-retry.ts#L32)。主动重试生成新命令。上次重试丢了回执时，复用冻结命令。两次网络请求不一定是两次执行。
- **成员追问**：[followUp](../../../apps/desktop/src/components/workbench/managed-conversation.tsx#L467) → [sendFollowUp](../../../apps/server/src/transport/http/routers.ts#L215)。成员插话可能共用一次原生执行，结算后又有独立运行记录。[用量和时间线](../../../apps/server/src/persistence/runtime/execution-store.ts#L312)分别按尝试与条目读取。

## 换模型或压缩后，接上了哪一段？

**先区分两种交接。** `context_handoff` 说明 Host 本轮如何准备上下文，`responsibility_handoff` 说明哪个线程对交付物负责。前者不能生成后者；首次执行也可能留下接续标记。

| 已有证据 | 拟在同一条时间轴展示 | 不能推断 |
|---|---|---|
| [读取账本并构建接续方案](../../../apps/server/src/runtime/runtime-host.ts#L609) → [选择模式](../../../apps/server/src/runtime/context-continuity.ts#L596) | `continue` 沿用或首次开始、`delta` 增量补充、`rebuild` 重建；关联 previousRunId、coveredThroughInputId，分别计账本读取和材料构建耗时 | [首轮](../../../apps/server/src/runtime/context-continuity.ts#L365)可为 continue 且 sessionReused 为 false。有原生线程绑定不证明本轮投递成功。 |
| [记录派发意图](../../../apps/server/src/persistence/runtime/execution-store.ts#L567) → [调用 startTurn](../../../apps/server/src/runtime/run-dispatch.ts#L174) → 执行器事件 | 分开标记材料已准备、派发意图已提交、投递结果和首个可信响应。未确认时显示未知，后续尝试单列 | 记录意图不等于送达；有响应不等于模型理解、采用或已读完。 |
| [材料截断与来源](../../../apps/server/src/runtime/context-continuity.ts#L718) | 构建端仅提供已知截断数量、是否截断及受控缺口类别。未加载、未报告、零条分开 | 不为监控强制加载底稿或扫描正文；不能解析 gapSummary 猜回丢失的内容。 |

**压缩可能不属于当前回合。** [compaction.updated](../../../packages/provider-core/src/session/events.ts#L19) 的运行、尝试、原生回合与压缩 ID 均可缺失。[事件处理](../../../apps/server/src/runtime/attempt-events.ts#L129)走独立分支，以[持久化时核对的归属](../../../apps/server/src/persistence/runtime/execution-store.ts#L315)为准。保留能力声明、实际阶段和可证明的归属粒度；只能确认会话时不硬挂当前运行。实时通知不能证明写入成功，补发与重读不重复计数，压缩也不算首段回答。

- [Codex](../../../apps/server/src/providers/codex/_internal/notifications.ts#L152) 和 [Pi](../../../apps/server/src/providers/pi/turn.ts#L204) 按实际信号投影开始、完成、失败、取消。只有同一实例与原生线程下可唯一配对、时钟可比的起止才计时。只有结束通知就显示时间点，不明配对不计算耗时。
- [Antigravity](../../../apps/server/src/providers/antigravity/driver.ts#L27) 声明 unknown；[ACP](../../../apps/server/src/providers/acp/turn.ts#L125) 收到什么就显示什么。无信号不等于未压缩；摘要片段不代表完成，不能从压缩成功推断下一轮恢复成功。

### 只看 Run 会漏掉什么？

**MCP 工具可能在创建子运行之前就失败。** `MCP_PATH` 不经过 Desktop 或 oRPC 路由。[MCP 服务](../../../apps/server/src/mcp/orchestration-mcp-server.ts#L15)先校验来源、身份、协议，再交给[编排处理器](../../../apps/server/src/mcp/orchestration-handlers.ts#L189)处理 `agent_spawn`、`agent_follow_up`、`agent_read_result` 和看板操作。同一个 Host 请求标识要串起四层结果：

1. 传输层：未鉴权返回 401，只记类别和耗时，不用未验证的请求参数认领线程。
2. 协议层：HTTP 200 仍可能携带 JSON-RPC `error`，如参数无效，不能算工具已执行。
3. 工具层：协议返回 result 仍可能包含 [result.isError](../../../apps/server/src/mcp/orchestration-mcp-server.ts#L77)。从相应返回分支取受控错误码，参数错误和工具拒绝分列；不采集令牌、参数或原始错误。
4. 业务层：工具正常返回也可能被业务阻止。以用例的类型化结果分类，有真实委派、运行或责任回执才关联相应对象。[一次看板写入](../../../apps/server/src/persistence/runtime/board-store.ts#L193)可能向多个线程发出 `boardChanged`。这些是刷新通知，不是多次调用。工具调用数以 Host 请求为准，驱动工具事件只作关联；无法配对时分开展示。

**还有不经派发器的操作。** [providers.command](../../../apps/server/src/transport/http/routers.ts#L83) 直调 executeCommand；[forkFromRun](../../../apps/server/src/runtime/runtime-host.ts#L1063) 经 [createFork](../../../apps/server/src/runtime/runtime-host.ts#L678) 直接打开会话并分叉。需要下钻时，在调用边界保留操作 ID、起止和结果，不造 Attempt。[checkoutGate](../../../apps/server/src/runtime/runtime-host.ts#L131) 等锁和[隔离工作树](../../../apps/server/src/runtime/launch-thread.ts#L35)也可能发生在受理或领取之前。只由锁和工作区模块分别测量，拿不到边界时标为未细分。

### 交付责任以回执为准

以下为 39d739a3 旧版本迁移依据，入口已退役。

### 交付责任以回执为准

[用户入口](https://github.com/cacayue/workloom/blob/39d739a3/apps/server/src/transport/http/routers.ts#L264)与 [Agent 的 handoff_transfer](https://github.com/cacayue/workloom/blob/39d739a3/apps/server/src/mcp/orchestration-handlers.ts#L211)都进入 [Host 的移交用例](https://github.com/cacayue/workloom/blob/39d739a3/apps/server/src/runtime/runtime-host.ts#L887)。在用例输出处识别[业务结果](https://github.com/cacayue/workloom/blob/39d739a3/packages/contracts/src/runtime/responsibility.ts#L143)，协议入口补充各自结果。不要从响应正文二次解析，也不把调用者自报身份作为授权依据。

| 返回值 | 本次操作如何展示 | 责任是否改变 |
|---|---|---|
| transferred | 从回执 action 区分移交、完成和终止 | 按已提交回执计一次相应动作；只有 transfer 计为移交 |
| replayed | 关联原回执并标注重放 | 不新增版本，不用旧回执覆盖当前责任方 |
| conflict | 版本、责任方、请求键或关联冲突 | 不新增版本 |
| blocked | 显示受控阻止原因，如候选已变化 | 不新增版本，不计为模型失败 |

[责任账本](https://github.com/cacayue/workloom/blob/39d739a3/apps/server/src/persistence/runtime/schema.ts#L303)提供当前责任方和状态；[交接回执](https://github.com/cacayue/workloom/blob/39d739a3/apps/server/src/persistence/runtime/schema.ts#L326)按交付物与版本唯一，请求幂等按交付物与 requestKey 判断。操作计数看请求，正式变化按回执 ID 去重。[两端线程都可能收到标记](https://github.com/cacayue/workloom/blob/39d739a3/apps/server/src/persistence/runtime/responsibility-store.ts#L1597)，因此不能累加线程事件。执行中断、换模型、授权意图、旧版 [responsibility_authorization](https://github.com/cacayue/workloom/blob/39d739a3/packages/contracts/src/runtime/thread-read.ts#L210) 都不能代替正式回执。

### 新语义只在投影里解释一次

例如，[恢复队列的回执](../../../apps/server/src/persistence/runtime/execution-store.ts#L239)只指向队首，但同一事务可为多个挂起的插话分别写入 [steer_released](../../../packages/contracts/src/runtime/thread-read.ts#L181)。[桌面](../../../apps/desktop/src/features/thread/draft-store.ts#L286)按命令匹配待处理项。监控也按 `inputId`、`commandId` 关联每条标记，显示“已解除挂起，原投递结果仍未知”。即使正文相同，也不能用队首替代其他输入，或增加送达数、执行次数。

拟在投影层分别穷尽 [ThreadChange.kind](../../../packages/contracts/src/runtime/thread-read.ts#L372)、其 `systemMarkerRecorded` 内的 `markerKind` 和 `ProviderSessionEvent.type`。每个变体明确复用、映射或忽略，用 TypeScript `never` 暴露遗漏。类型检查发现不了未经过这里的新通道，也发现不了字段含义悄悄改变，仍需按[变更类型核对](03-delivery.md)。

## 关联与回放

| 关联键 | 能回答什么 | 注意事项 |
|---|---|---|
| scope + commandId | 这次命令受理了吗？ | 建议为每次网络发送另记本地序号。预检被拒也要能查，不能要求已有 runId。 |
| threadId + inputId | 它在排队、插话，还是已经派发？ | 续跑按来源运行关联；系统通知不计入用户发送数。 |
| runId 与 attemptId | 实际调用过多少次执行器？ | 原生回合按执行器实例与会话限定。共享尝试只计一次。 |
| attemptId + 类型 + 调用或请求 ID | 哪个工具、哪位成员在等人？ | 只有来源能证明归属时才用此键；否则保留运行级锚点。 |
| delegationId + 结果批次 + 适用的责任版本 | 这一份成员结果还在等谁？ | 连接父子运行、通知、读取和消费；无责任绑定时不猜版本。 |
| 回执 ID、交付物与版本 | 哪一次正式变更生效？ | 仅经授权查询业务账本，交付物原文和请求键不写进 A。 |

**现有事件有一个关键限制。** [thread-events.ts:20–35](../../../apps/server/src/persistence/runtime/thread-events.ts#L20) 的时间线条目有 runId，但只有 attemptUpdated 直接填写顶层 attemptId。若同一运行有多个候选尝试，不能按最后一次尝试推定归属。新测量在 Host 仍持有活动尝试时绑定 ID，旧数据只显示能证明的粒度。

### 委派历史由编排模块保存

**现状。** [通知合批](../../../apps/server/src/persistence/runtime/delegation-store.ts#L264)可复用一个输入，不能用该输入的创建时间替代每个成员加入的时间。[读取结果](../../../apps/server/src/persistence/runtime/delegation-store.ts#L699)保留第一次 readAt，却会更新 readByRunId。[父运行结算](../../../apps/server/src/persistence/runtime/execution-store.ts#L61)仅在成功时[确认消费](../../../apps/server/src/persistence/runtime/delegation-store.ts#L429)。因此当前状态能回答“是否已消费”，不能单独证明“哪些运行何时读过”。

**分开读取三种证据。** [技术消费](../../../packages/contracts/src/runtime/delegation.ts#L32)有等待读取、处理中、已消费、中断后可重读四态。[成果处置](../../../apps/server/src/persistence/runtime/delegation-store.ts#L1028)已有 `result_disposition` 审计，按记录区分 pending_review、adopted、rejected；未记录不等于待审。读取已有处置，不重复造表。执行配置的 [adoption](../../../apps/server/src/persistence/runtime/adoption-record.ts#L95) 也不代表成果已采用。人工验收只认对应版本的签字依据。

**P0-A 实现。** 编排模块在业务事务内写入[委派历史](../../../apps/server/src/persistence/runtime/delegation-history.ts)。通知的领取、退出更新同一成员项，读取和消费分别追加，原审计继续保存成果处置。读取按委派与挂载会话、父运行、尝试、RPC ID 组成的请求身份去重，不保存原始请求号和正文。保留现有当前值供业务使用；读回的历史不参与重新调度。监控停用时这些业务记录仍然成立。

| 事实 | 需要保留的证据 | 重放规则 |
|---|---|---|
| 成员结果加入通知 | 委派及结果批次、通知输入 ID、本成员实际加入时刻 | 合批只复用通知输入，不合并不同成员的加入时间 |
| 结果离开通知 | 原通知输入、结果批次、关联责任版本、实际撤出时刻和原因 | 优先用已有可定位的审计；无法证明时由编排事务补记，不把撤出等同于消费 |
| 父运行读取结果 | 委派及结果批次、读取运行 ID、读取时刻，尝试明确时附其 ID | 同一运行重放同一次读取不重复计；另一运行重读另留一条 |
| 父运行成功消费 | 同一结果对应的消费运行 ID 和消费时刻 | 以成功状态转换为准；失败沿用该运行的失败事实，不生成消费 |

**合批与迟到。** [责任变更后的队列核对](https://github.com/cacayue/workloom/blob/39d739a3/apps/server/src/persistence/runtime/responsibility-store.ts#L505)可以撤出部分结果，保留其他项；全部失效才取消这一批。[迟到结果](https://github.com/cacayue/workloom/blob/39d739a3/apps/server/src/persistence/runtime/responsibility-store.ts#L410)已有 late_transferred_result 审计，新责任方收到提示不代表任务被重派或结果被消费。旧责任执行被阻止时单列 stale_responsibility_blocked。

结果批次由原委派及其绑定的子运行、尝试等已有身份限定，避免追问后串轮。验收时按同一委派还原“甲读后失败，乙重读并消费”；采用成果另需明确决定。跨轮关系可借鉴 [Span Link](https://opentelemetry.io/docs/concepts/signals/traces/#span-links)，不强制组成一棵调用树。

**实时和历史共用一种读法。** [thread-read-store.ts:178,208](../../../apps/server/src/persistence/runtime/thread-read-store.ts#L178) 取时间线和同一快照游标。每个线程分别从 throughSeq 补读；倒挂、缺口或超过 500 条时按现有协议重读。[桌面刷新委派](../../../apps/desktop/src/features/thread/use-thread-stream.ts#L30)、[终态后重读](../../../apps/desktop/src/features/thread/use-thread-stream.ts#L229)和[责任提示](https://github.com/cacayue/workloom/blob/39d739a3/apps/desktop/src/features/thread/responsibility-readback.tsx#L51)分别反映不同视图进度。delegationSeq 是本地刷新信号，不是业务变更数；原生历史按当前权限取回。恢复时只重建视图，不触发工具或派发。

## 驱动用量不能用一个加法公式

| 驱动入口 | 当前读到的数据 | 展示与聚合规则 |
|---|---|---|
| [Codex](../../../apps/server/src/providers/codex/_internal/notifications.ts#L116) | 终态取回合起止。[用量](../../../apps/server/src/providers/codex/_internal/notifications.ts#L169)取最近样本，输入已含缓存读取 | 标为部分数据，不重复加缓存，不称完整轮次总量。 |
| [Pi](../../../apps/server/src/providers/pi/turn.ts#L23) | 同会话前后差值；输入含缓存写入，读取单列 | 仅使用合法非负差值。没有有效费用时保留未知。 |
| [ACP](../../../apps/server/src/providers/acp/turn.ts#L193) | 在一次执行中累计已返回的响应使用量 | 按已报告范围展示。不把总量拆成虚构的模型调用。 |

按尝试和来源去重，不按页面刷新或派生运行数累加。新指标复用 [usageSummary](../../../apps/server/src/persistence/runtime/thread-read-store.ts#L222) 的已有口径；若需要更细数据，另列覆盖率与分母。未报告的用量不是零。
