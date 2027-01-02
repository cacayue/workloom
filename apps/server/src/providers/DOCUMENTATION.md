---
owner: apps/server/src/providers
last_verified_at: 2026-12-18
recheck_when: host-program.ts、antigravity/auth.ts、antigravity/driver.ts、provider-registry.ts、driver-registry.ts、codex/codex-adapter.ts、pi/driver.ts 或 ADR 0010 变更
---

## 职责与非职责

[ProviderDriverRegistry](driver-registry.ts) 按驱动创建实例。[ProviderRegistry](provider-registry.ts) 查找启用实例、校验模型与选项并提供适配器。它不推进 Run/Attempt。空配置按驱动的 hasDefaultInstance 启用；已有实例按原 ID 和开关加载，缺失驱动补一个关闭项。列出关闭项不会触发首次探测。

驱动用 `historyScope` 声明导入范围：Codex 在实例内按原生线程 ID 查找，不要求原工作树存在；Pi、Antigravity 按项目目录核对绑定。Host 在首次探测前核对实例与适配器身份。Host 保存或观察到同名替换后，状态目录的 `native-bindings.json` 记录实例代次和该代新建的线程、原生 ID 对。重启后只接纳本代绑定。没有替换记录的旧实例沿用原生校验。设置提交前先作废旧代，再发布身份记录，最后发布设置；改名失败时恢复原记录，若进程中断则优先拒绝续接。原生请求已失效由驱动错误的 `requestGone` 标记表达，是否允许作答仍由 Host 核验。
损坏或部分损坏的设置仅供诊断，不作为实例身份。Host 暂停驱动访问，直到重载有效文件或确认重置。`provider-identities.json` 只记录实例名、随机盐和启动配置的比较摘要，不复制环境值或凭据。比较时两侧空配置都按已启用的默认实例展开，缺失驱动的关闭占位不继承已删除实例的绑定。恢复和启动时先对照最后有效身份再开放驱动；首次启动已损坏且无历史依据时，不将旧绑定交给默认实例。

项目管理的「导入本地会话」只展示驱动明确支持发现的本地记录。Codex 只读实例目录下的 state_5.sqlite，按项目根目录筛选未归档项，导入时 thread/read 再核对原生 ID 和 cwd。外部正文写入独立会话，不建立执行绑定。已有会话补缺仍按原 historyScope 校验。Pi 和 Antigravity 依赖原线程绑定，不参加跨线程发现。

Codex 工作区菜单按当前目录请求 `skills/list`，保留同名技能的不同路径。隔离草稿可预选项目技能；首发时按目标工作树重定位并复验，失败则回滚新工作树。已选标签随 `turn/start` 发送名称和路径；正文中的普通 $ 提及不推断路径。请求不代表模型已采用。


## 拥有的状态与唯一写入入口

[makeProviderRegistry](provider-registry.ts) 注册实例，首次列出能力或实际使用时才启动探测。并发调用共享实例作用域内的首次任务；列表先读已发布快照，执行等待首次结果。Codex 的模型与可用性快照由 [托管探测](codex/_internal/managed-snapshot.ts) 刷新。对话正文由 Provider 原生会话持久化；此目录不另建聊天库。

## 依赖方向与外部契约

[createCodexAdapter](codex/codex-adapter.ts) 实现 provider-core 的适配器契约。[resolveModel](provider-registry.ts) 按[快照策略](snapshot-policy.ts)取实例声明与适配器实现的交集，返回模型选择和 supportedRuntimeModes。launch 与 send 的权限裁决归 [runtime 的 prepare](../runtime/runtime-host.ts)。

历史阅读按已绑定、启用的实例走只读入口，与执行选型分离。Codex 向原生 App Server 请求 `thread/read` 并核对线程 ID；相同实例、目录和可执行身份的首检与历史可共享正在建立的只读连接，启动执行会话仍走独占路径。Pi 在核对原生会话 ID 与目录后用只读 RPC 取 `get_entries`。两者不等模型、账号、额度或 Skill 首检；缺失和原生 RPC 错误仍由线程读层报告。活动回合优先使用原执行会话的实时历史。

[派发](../runtime/run-dispatch.ts)在打开执行会话前按已发布快照核对目标实例、固定模型、档位与交互方式，读取当前适配器能力，不强刷模型。记录投递意图后及提交原生请求前仍复核该实例和快照版本；期间配置改变或开始刷新，本次标记未发送。输入框查询工作区时也不另开登录探测，实例登录和显式刷新入口照常可用。

Codex 首检只读取账号和模型，管理刷新仍查询额度并扫描用户技能；显式技能继续走工作区校验。观测用 Attempt 关联投递意图、派发耗时、原生启动通知（`provider/activity` 且 `reason=started`）和首段非空助手文本（`first_text`）。没有原生启动通知时不以 RPC 返回代替；Codex RPC 调试日志只记录方法、耗时和结果状态。

[Pi](pi/models.ts)逐模型读取推理档位，设置后校验模型和档位。[Antigravity](antigravity/models.ts)对未探测选项标记 optionsPending。选择时通过 refresh-instance 的可选 model 字段在探测会话内切换并读回描述符，实际执行时再次核对。两者换选型重开会话。[Codex](codex/_internal/model-options.ts)从原生模型描述生成选项，按回合编码；策略变化仍须重新建立会话。

## 不能破坏的约束

显式请求不可用模型或非法选项时抛 Runtime:ModelUnavailable，不用其他模型顶替。找不到启用的适配器时报 Runtime:ProviderNotFound。不能把协议不支持的操作报告为成功。

## 登录、检测与可发送性

[默认 Host](../host-program.ts)装配 Codex App Server、Pi RPC、Antigravity ACP。按实例查驱动、认证、能力快照和运行模式，再单独核对[委派边界](../../../../docs/architecture/09-subagent-matrix.md)。只查 Codex 会漏掉另外两条协议路径。

[实例控件](../../../desktop/src/components/workbench/provider-instance-controls.tsx)按驱动展示 CLI 指引或 Antigravity 登录入口。[登录流程](antigravity/auth.ts)在继续、取消和查询时核对 owner 与 flow；[桌面](../../../desktop/src/features/providers/api/login.ts)按当前实例发起请求并丢弃过期响应。切换后不要把旧窗口的成功反馈当作新实例已就绪。实例间共享 CLI 登录也不共享检测结果。

[路由](../transport/http/routers.ts)分别提供快照、全量检测与单实例检测。按实例读回可用状态、模型和选项；用量汇总来自[历史读仓](../persistence/runtime/thread-read-store.ts)，不是当前账号限额。见[登录探测与发送限制](../../../../docs/work/m1.6.1-agy-probe.md)。

## 运行权限映射

- [Codex 策略](codex/_internal/turn-options.ts)：只读使用 read-only 沙箱且不升级；逐次审批使用 read-only 沙箱和 untrusted 审批；自动接受编辑和自动审批都用 workspace-write，额外审批分别交用户和 auto-review；完全访问使用 danger-full-access。
- [Pi 策略](pi/policy.ts)：只读使用读工具清单、检出路径检查和调用拦截；逐次审批允许检出内读操作，其余受限工具请求用户确认；完全访问允许普通工具。已挂载的协作工具仍受服务端鉴权。
- Antigravity 仅声明逐次审批、完全访问，不承诺可强制禁写。

## Codex 原生分叉与续发

创建分支时，[适配器](codex/codex-adapter.ts)核对新会话 ID、父会话 ID 和指定的最后一轮。首次续发和重开后，若需要 `thread/resume`，回执中的会话 ID 必须与请求绑定一致。目标不符时在 `turn/start` 前返回未发送，不采用回执中的其他会话，也不自动新建。历史能否展开不能代替这项核对。

## Codex 原生计划

[适配器](codex/codex-adapter.ts)每轮在 `turn/start` 显式发送 `collaborationMode`（`plan` 或 `default`）。省略它可能让恢复的原生线程沿用计划模式。模式设置优先于顶层选型，因此其中的模型和推理档位取自本轮选择；沙箱和审批仍按有效权限下发。确认方案本身不构成执行授权。

[通知](codex/_internal/notifications.ts)按原生条目 ID 累积 `item/plan/delta`，完成时用 `plan.text` 替换草稿，不能假定拼接结果等于终稿。[历史](codex/_internal/transcript.ts)从 `thread/read` 按同一 ID 读回一条助手消息。提案正文与 `turn/plan/updated` 的执行进度分开。

## Pi RPC

在「设置 → 服务商」打开 Pi 开关，选择 CLI 和可选的 Pi 用户目录；在对应的 Pi 环境运行 `/login` 后重新检测。模型来自各后端的配置快照，不能据此断言整个实例已认证。探测失败时保留上次目录，但禁止向失效实例发送。项目 Skill 只展示 Pi 已信任并经原生协议返回的条目；单轮可调用一个原生 Skill。

[驱动](pi/driver.ts)为每个活动线程启动独立的 [RPC 进程](pi/rpc.ts)，关闭扩展自动发现并显式加载[审批扩展](pi/policy.ts)。只读工具白名单和单次审批是客户端策略，不是系统沙箱。审批超过五分钟默认拒绝。完整访问仍受 Host 上限约束。

[配置助手](configuration.ts)复用已选实例及其模型，在临时空目录执行受限的一轮请求。多轮上下文来自编辑器，不创建工作台 Thread、Run 或委派。完成和中断都释放进程作用域。

- [Codex](codex/_internal/configuration.ts)使用独立 app-server 客户端、临时原生线程、空环境列表和只读策略。按注册名禁用 MCP，核对实际状态，禁用子代理和 Shell 等能力；收到额外授权请求即终止。无隔离能力时不转普通执行。
- [Pi](pi/configuration.ts)关闭会话保存、工具、MCP、Skill 和上下文自动加载。权限扩展须确认活动工具为空，并拒绝全部工具调用。
- Antigravity 的 ACP 配置仅声明审批或完全访问，未提供等价的隔离调用；保留手填，不换实例。

[会话](pi/session.ts)按实例与线程隔离，在 Host 状态目录的 pi-sessions 下保存原生文件。读取历史不变更模型；恢复前检查文件头、工作目录和原生 ID，失败时不自动新建。[执行事件](pi/turn.ts)在 agent_settled 后结算同会话用量差值。Pi 的 message_end 可原样回显用户输入，包括形似 Skill 展开的 XML。当前没有独立的原生采用回执，已选 Skill 记为 unknown；命令可见、已请求和正文回显均不能确认采用。

## Antigravity ACP

在「设置 → 服务商」打开 Antigravity 开关，使用 PATH 中的 agy 或指定绝对路径。各实例共享官方 CLI 登录。[每次检测](antigravity/driver.ts)分别确认可执行文件、登录状态和模型能力。仅 `agy login --status` 明确未登录时显示 Google 入口，此时 CLI 已安装但不能发送。登录使用 [一次性流程](antigravity/auth.ts)，由 CLI 接收授权码或回调；Host 仅在流程存活时返回授权链接。

已登录后才启动 `agy acp`。握手、模型或会话模式协商失败时，保留本次已核实的安装和登录状态，上次模型目录仅供查看。只有模型与 ACP 会话模式均确认可用时实例才为 `ready`。

[会话](antigravity/runtime.ts)使用 checkout 的绝对路径；恢复只走 session/resume。历史读取和恢复均须先核对实例登记的原生 ID、线程和 checkout，未登记的旧会话保留但不自动续接，不开放只读执行。[启动](antigravity/profile.ts)统一用 `agy acp`。实例探测、创建、恢复和模型配置后均检查原生 `default` 模式；不按版本号授权，也不跳过原生审批。

[客户端策略](antigravity/permission.ts)在完全访问下，对普通工具（包括类别为 `other` 或 `null` 的工具）和已验证挂载的 Workloom MCP 工具自动选择唯一有效的 `allow_once`。缺少该选项、选项重复或 ID 无效时拒绝。未验证的 MCP 身份、原生安全告警和非工具请求不自动批准。父级上限、受限模式、模式切换和畸形提问的拒绝规则保持有效。逐次审批不自动批准工具请求；客户端裁决不改变 MCP 服务端授权。

合法 `interaction_` 单选继续走 `user_input`，不按工具批准。[回合](acp/turn.ts)负责请求身份、决定、取消和终态，[原生观察](antigravity/outcome.ts)只检查本轮起点以后的步骤。上下文通知不计入 Attempt。

[协议客户端](acp/protocol/client.ts)取自 T3 66cc44d75b 的 packages/effect-acp，保留 [MIT 许可](acp/protocol/LICENSE)。生成文件来自同版本，按客户端依赖裁去未使用的导出和声明。升级时按[迁移清单](../../../../docs/plans/2026-12-12-m1.6-antigravity-acp-driver/analysis.md)重新对照 v1/v2 解码、进程退出和审批响应。

## 上下文压缩观测能力

各驱动通过 `ProviderCapabilities.compactionObservation` 诚实声明压缩观测层级并通过 `compaction.updated` 事件上报，由运行时落盘为 `context_compaction` 系统标记：Codex（`post_notification`，解析 `contextCompaction` 条目与 `thread/compacted`）、Pi（`post_notification`，区分 `auto_compaction_start` 与 `auto_compaction_end` 的完成/失败/取消）、Antigravity ACP（`unknown`，握手声明 `clientCapabilities.session.compaction` 并按实接收 `compaction_update`/`compaction_summary_chunk`，协议无信号时不伪造压缩完成）。

Codex 普通会话的新建、恢复与分叉在请求中启用 `tools.update_plan.enabled`，不修改用户全局配置或配置编辑专用会话。工具是否调用由模型决定。`turn/plan/updated` 是按原生回合匹配的完整快照，`item/plan/delta` 仍是提案正文。

Antigravity 使用单次派发的 ACP 连接。握手向 v1 形状的 Agent 声明 `clientCapabilities.plan`；v2 接收原生 `plan_update` 和 `plan_removed`。旧式 `plan` 替换未命名组，`plan_update(items)` 替换对应的 `planId` 组；空条目或 `plan_removed` 移除该组。移除最后一组时发送空数组。同一回合内保留最近 1024 个已移除的组 ID；其删除重发时再次上报当前全量快照，使上次写入失败可以恢复。同内容由 Host 去重，从未出现或已淘汰的组 ID 不触发上报。非法条目、未知状态和非结构化计划不覆盖已知结构化计划。现有三态契约不展示 ACP 的 `cancelled` 条目。

这两条驱动路径通过 `turn.plan` 上报结构化计划，均无源序号。Pi 未生产 `turn.plan`；Host 不从工具调用、思考或 Markdown 推算进度。计划的持久化与重订阅见 [Host 任务计划](../runtime/DOCUMENTATION.md#任务计划)。
