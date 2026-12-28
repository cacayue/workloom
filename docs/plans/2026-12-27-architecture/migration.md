# 文件迁移与数据合同

[返回计划](PLAN.md) · [公开协议与角色矩阵](contracts.md) · [状态与恢复](state-and-recovery.md) · [用户旅程](user-journeys.md)

先在原地切换调用，不要求批量改名。下表同时列出拟改文件及需要核对的消费者，未列文件默认保留。切片开始前复核实际调用，不以删文件数判定完成。

## P0 交接

以[基线清单](baseline.md)确认的干净提交为起点。4cdfecde 是原研究坐标，998655e3 是普查坐标；用获准提交核快捷键、成员阅读、右栏、Diff、设置及工具链的真实差异。并行工作由原负责人交接，不复制或覆盖。保留 4cdfecde 的离线用量入口和 e1c2303a 的工作树目录编辑行为：错误消退时输入区不自动折叠。

## 依赖与文件去向

- Desktop 视图 → 状态选择器或命令 → RPC、流、原生桥。文件流保留独立的授权、取消与二进制处理，不经 JSON 编码。
- HTTP、MCP、CLI → 绑定主体的用例 → 事务与驱动。内核不导入路由或 UI。组合根负责注入，只有驱动实现依赖品牌协议。共享契约只放可序列化定义，授权函数在 Host。
- 根 D 为 apps/desktop/src，E 为 apps/desktop/electron，H 为 apps/server/src。目标为同根相对位置，现有公开包导出不变。

| 批次 | 现有文件 | 目标、调用方和撤旧条件 |
|---|---|---|
| P0 发行/H | apps/desktop/README.md 所引指引、H shared/runtime-paths.ts、persistence/host-state-db.ts、persistence/runtime/deletion-evidence.ts | A29/A30/A34 先核真实目录、身份和删后恢复。发行负责人另行修订适用版本指引，按新指引在隔离副本重演 |
| P0 H/E | H transport/http/http-server.ts、transport/http/error-mapper.ts、transport/run-details/server.ts、E host.mts | 私有读、参数错误、旧端点和监督策略按[入口例外](contracts.md#入口例外由谁核对)核对；发现差异单独裁决，不夹进工具切换 |
| P3.1a H | runtime/attempt-control.ts、persistence/runtime/execution-store.ts 的 recordRequestDecision、shared/ports/runtime-stores.ts | 先沿原控制入口补答复意图和对账，保留锁内复核，原生成功不重答。未决请求有安全读法才交接控制文件 |
| P3.2a H | runtime/runtime-host.ts 的 createFork、providers/codex/codex-adapter.ts、persistence/runtime/workspace-store.ts 的 recordFork | 先记录身份再发起；按[两种外部动作](state-and-recovery.md#两种外部动作各自对账)接回或留未知。保留进程内合并在途请求，不以此替代持久身份 |
| P1.1 H | host-program.ts、providers/pi/driver.ts | 组合根向 Pi 工厂注入只读工具定义解析器。核对 shared/ports/session-mount.ts、runtime/run-dispatch.ts 和 runtime/session-entry.ts 的就绪、选角、签发与绑定顺序；不改替代驱动的注册方式 |
| P1.1 H | mcp/orchestration-tools.ts、mcp/mcp-session-registry.ts、mcp/orchestration-mcp-server.ts、mcp/orchestration-handlers.ts | 角色定义同源，注册表绑定会话。检查 Run 查询、board、线程读取等前置分支和剩余 parent 守卫，名单不代替对象授权。按下文对照后才撤各自的选择表 |
| P1.1 H | providers/pi/session.ts、providers/pi/rpc.ts、providers/pi/orchestration-extension.ts | 按已签发挂载生成扩展，不从 parent 清单二次过滤。与 MCP 的角色、顺序、说明、参数一致；旧驱动不改公开类型 |
| P1.2 E/D | E menus.mts、D lib/desktop.ts、D components/workbench/ 下的 workbench-shell.tsx、workbench-shortcuts.ts、settings-keybindings-section.tsx、thread-sidebar.tsx、sidebar-filters.tsx、workbench-top-bar.tsx | 四个菜单命令与 Web 快捷键、只读设置表、工具提示同源。按 P0 采用版本接手并行差量，核对顶栏 sidebar、surface 提示与实际切换键。保留 Electron Ctrl 与 Mac Web ⌘、禁用、输入法及长按语义；不新增用户重绑 |
| P1.2 D | components/ui/command-palette.tsx、components/workbench/add-project-palette.tsx、components/workbench/add-project-palette-views.tsx | 核现有项目命令面板的选择、取消、回焦与菜单互斥；同一操作只触发一次，不假定已有全局命令搜索 |
| P1.3 H | providers/driver-registry.ts、providers/provider-registry.ts、runtime/attempt-control.ts、providers/provider-host.ts | 保留注册，驱动声明导入范围与原生请求失效，Host 核目录、实例兼容和当前权限。登录与可用性分开；同名替换不误接旧会话 |
| P1.3 H | providers/antigravity/runtime.ts、mcp/mcp-session-registry.ts | 历史静态前缀迁至共享只读定义，注册与解析各自引用；核旧前缀只精确去掉一次、相似用户正文保留，验证驱动不再反向依赖 MCP 实现 |
| P1.3 H | settings/settings-service.ts、providers/codex/_internal/editable-config.ts、transport/http/routers.ts | A20 先查显式 resolver 与缺省调用。由装配点提供驱动声明，保留无显式参数的旧行为。无驱动、环境锁、掩码回填及外部调用等价后才撤设置层对 Codex 私有实现的依赖 |
| P1.3 H | providers/antigravity/paths.ts、providers/antigravity/runtime.ts、packages/provider-core/src/session/session-runtime.ts | 绑定只在同实例、原生身份、线程与真实目录一致时复用。写入中断或占位残留拒绝猜测；可选旧 events 仍有消费者则不撤 |
| P2.1 D | api/query-client.ts、features/thread/thread-store.ts、features/thread/thread-index.ts、features/thread/use-thread-stream.ts | 统一快照与流的接收条件，保留列表摘要和详情投影，各持游标。仅撤重复写同一事实的路径，不合并流序号 |
| P2.1 D | features/thread/draft-store.ts、stores/right-panel-store.ts | 保留草稿权威，右栏只记对象引用、版本和位置。旧草稿可读再撤旧键 |
| P2.2 D | features/thread/Threads.tsx、components/workbench/delegation-workbench.tsx、components/workbench/workbench-shell.tsx | 抽 conversation/ConversationPane 供主辅位复用。保留成员专用权限与操作，旧视口在签字和实机复验后退役 |
| P2.2 D | features/inspector/inspector-panel.tsx、features/inspector/diff-tab-view.tsx、components/workbench/use-overlay-focus.ts | 检视、返回按版本恢复行号，不跨对象继承选区；差异与文件、运行与洞察、底稿与成果三类内容按需切换 |
| P2.2 D | features/thread/composer.tsx、components/workbench/crew-modal.tsx、components/workbench/workbench-settings.tsx、features/usage/usage-dialog.tsx | 输入区保留角色和团队直选。用量从全局入口直达，不塞入线程右栏；保留线程筛选 |
| P3.1b H | runtime/runtime-host.ts、runtime/run-dispatch.ts、persistence/runtime/queue-store.ts、persistence/runtime/execution-store.ts | 承接 a 段结果，按受理、认领、派发和结算逐个收拢重复判定。保留调用者各自的授权、写锁和错误解释；没有独立用例就不新建 core/execution 层 |
| P3.1b H | providers/provider-registry.ts、runtime/policy-resolver.ts、runtime/permission-policy.ts | A22 只共享模式缺省值和能力包含判断。取目标、委派预检、实际认领各自重算；不合并错误转换与主体上限 |
| P3.1b H | host-program.ts 的游标、persistence/runtime/conversation-store.ts、transport/http/http-server.ts | A35 对照删除、清理中与恢复后 SSE 游标和快照。优先共用可见性判定，不牺牲订阅前授权；若同库作用域不成立则分别读取 |
| P3.2b H | runtime/launch-thread.ts、runtime/send-message.ts、runtime/runtime-host.ts 的队列编辑、runtime/attachment-store.ts | A03 三个入口分开核对认领失败、存活线程孤件与并发引用。回收不依赖线程已消失 |
| P3.2b H/D | H runtime/message-recording.ts、runtime/history-import.ts、persistence/runtime/thread-read-store.ts；D features/thread/history-import.tsx | 由现有历史用例管理正文、批次和来源；界面按本地批次重开。原文件、旧版导入和库外删除证据都可核验前不删兼容读取 |
| P3.2b H | transport/http/routers.ts、persistence/runtime/usage-report.ts、persistence/runtime/usage-calculation.ts、runtime/thread-title.ts、settings/storage.ts | 报表组装按 A26/A55 迁入用量用例；A62 仅核可选动作的失败分类，诊断不能改变业务结果 |
| P3.2b H | persistence/runtime/conversation-store.ts、persistence/runtime/import-store.ts、persistence/runtime/deletion-evidence.ts | 原文、批次和库外证据按恢复合同验收；撤旧条件见下文 |
| P4 H | runtime/orchestration-facade.ts | 复用 P1.1 的静态装配。只把可停用新增操作交给功能模块，受管分类、成员写锁和历史读取常驻 |

### 文件交接而非并行覆盖

- **恢复线**：P3.1a 先交接决策存储和迁移顺序，再由 P3.2a 处理分叉。runtime-host.ts 依次由 P3.2a、P3.1b、P3.2b 负责；同一主库迁移序列一次只有一个写入方。先核实际调用方和现有迁移位置，不预建通用操作日志。
- **装配与控制**：host-program.ts 的工具接线归 P1.1；P1.3 接手已签发接口，并在 P3.1a 交接 attempt-control.ts 后处理品牌错误。P3.1b 先比对读取器；确需再改组合根时重新交接。P4 只消费已验收接口。
- **桌面**：P1.2、P2.1、P2.2 依次交接 workbench-shell.tsx 及相关订阅。输入、停止、右栏和焦点先核[体验专项](../2026-12-27-experience/PLAN.md)及已采用候选；同一用户行为只验收一次，同文件不得两边同时改。交接记录包含版本、仍在使用的旧路径、失败反例和最后可退版本。

## 哪些重复判断可以撤

- **P1.1**：冻结 parent、root、board 各自的发现、挂载、直接调用与撤权后结果。历史直调与发现不一致时逐条记录并确认兼容策略，不能直接把未列出的工具全部封禁或放行。用仅 root 可见的工具作为反例，复核 MCP 与 Pi 两条真实路径及启动就绪时机。保留 [ProviderOrchestrationMcpMount.tools](../../../packages/provider-core/src/session/session-types.ts) 的只读名称数组及会话指纹语义。出现差异则停切换，不扩大旧授权。
- **P1.3**：[ProviderHost](../../../packages/provider-core/src/host/provider-host.ts) 的 settings、credentials、awaitServerReady 在撤除前须核所有驱动、外部调用和旧版本。当前 credentials 的操作返回失败，不能作为实际登录实现。先保留公开声明；未证明兼容不缩签名，不计减量。零驱动仍可读旧正文，不自动切换账号。
- **P2.1**：主对话与成员共用活跃 Run 判定、恢复失败分类；详情请求复用刷新订阅和不可用分类，项目错配的 404 不等同撤销整个线程。核 D features/thread/ 下 use-conversation-controller.ts、use-run-review-page.ts、use-conversation-insights.ts、thread-index.ts；用量查询统一持有缓存键，索引只通知失效。
- **P3.1**：H runtime/runtime-host.ts 与 persistence/runtime/execution-store.ts 对照队首，候选 matchesSteerContext、selectResumeCandidate 只复用判定，锁内认领仍须重核，不能把已取消 A 的许可传给 B。核 [send-eligibility.ts](../../../packages/contracts/src/runtime/send-eligibility.ts)，保留送达未知优先于取消、模式缺省与包含判断；本机和委派授权结果仍分开。H host-program.ts 与 persistence/runtime/sqlite-runtime-stores.ts 只有在库、作用域和生命周期一致时才合用 ThreadReadStore，不计为减少连接。
- **P3.2**：H transport/http/routers.ts 的用量投影下移到用量用例，trace 不随报表停用；核 persistence/runtime/ 下 usage-report.ts 与 usage-calculation.ts 的混合金额，实报与估算不能强加，旧摘要无观测不作零。涉及新行为须另核权。

## 需要补齐的切换条件

- **驱动错误与绑定（A19/A27/A52）。** 按 Codex、Pi、Antigravity 分别核登录、探测、导入与绑定。驱动报告确定的原生请求失效；Host 仍管理过期、权限和请求归属。暂时拒绝、超时不能按确定失效移除请求。Antigravity 绑定文件独占创建，首次写入中断、内容冲突或外部已建但本地未知时保留现场，只有身份可核才恢复。保留历史读法；发现具体历史绑定或注入对象时按 [P0 的范围](baseline.md)单列，不因排除未具名的第四种驱动而撤旧。
- **桌面编辑与恢复（A16/A28/A39/A40/A66）。** 首发、续发、编辑队列分别冻结修订；回执只结算原稿。停止中、已请求和已终止按线程与 Run 匹配，快照过期不覆盖新运行。主辅位共用失败分类，各自刷新。保留右栏按更新顺序至多 30 个线程的现状作为对照；第 31 个只淘汰检视位置，不触碰对话草稿。旧 v1 键按合法对象迁入，过期、换版或失权不恢复旧内容。本地存储拒绝时保留内存稿，明确未保存，允许原位重试；审批秘密从入口排除。
- **费用口径（A26/A55）。** 用量用例区分逐次流量、累计快照、会话成本和旧摘要。仅同来源、同币种、同范围且不重叠的可加观测才合计。连续累计值只在同一计数范围、有可靠前值且未回退时取差。会话原币金额逐条保留，不并入美元、不重复累加。实报和估算分栏，无法给出可比总价时返回未知。新增对外字段或改变合计语义由产品另批。
- **失败诊断（A62）。** 标题生成失败保留摘录，目录失败沿用 missing / unavailable。若现有观测无法区分用户可恢复的原因，建议在现有诊断出口仅记录操作类别、失败类别及计数。禁止正文、完整路径或原始异常；不为诊断重试或另建遥测系统。

## 最小用例合同

下列签名描述内部语义，不新增线上路由。主体来自入口，不能由请求体指定。命令、事实、资源是职责分类，不要求三层转发。

| 用例 | 写权与失败处理 |
|---|---|
| submit(actor, key, target, frozenInput) → receipt | 复核目标与检出，线程、输入、回执同事务。同主体同键同指纹核权返回原回执，异指纹拒绝。附件先认领，失败后只回收无引用且不在途的孤件 |
| dispatch(run, attempt, lease) → evidence | 认领时重新核队首与权限；外部调用前写可能送达。明确未发送与未知分开。重启不得盲发；停止不等于写者退出 |
| answer(actor, session, attempt, request, decision) → result | 锁内复核受众及当前尝试。原生成功但审计失败只补审计，不重答；秘密不进正文、缓存或日志 |
| snapshot(actor, thread, window) / changes(actor, thread, cursor) | 读前与交付前核权，缺口重读；对话正文独立于驱动。正常结束补存尾段，崩溃只承诺已落盘版本，部分内容不能标完成 |
| readRef(actor, ref, cutoff) → content | 核路径、版本、归属及引用截止；撤权停止展示并清缓存。分叉先记操作身份，外部成功本地未知须对账 |
| settle(parentRun, evidence) | 父运行成功、消费凭证、事件同事务。只读打开、登记、采用和实际合并分别表达 |

| 桌面容器 | 写入、订阅与失效边界 |
|---|---|
| 事实缓存 | 同步协调器合并快照与流，按主体、权限代次、线程和版本隔离。撤权先停止展示，拒收旧代响应，清相应缓存与预览。三成员并发时仅订阅变化字段，正文增量不得重绘整个工作台 |
| 草稿 | 提交协调器按线程或临时键及编辑修订冻结提交。同一目标只有一个活动编辑器；迟到回执只结算原命令，不清新稿。秘密不进持久草稿 |
| 工作区交互 | 视口绑定、焦点、阅读位置分别订阅和失效。切换先递增激活代次，旧流不得更新新视口；选区与行号按视口、对象、版本恢复，失权清除，关闭回到仍可见的触发点 |

## 数据与回退

P3.2 以已批准的 [ADR 0036](../../decisions/0036-conversation-records.md) 为准：已修订 0007、0010、0011 的正文归属，无须重复审批。核对 0008 双库与备份、0018 因果序号、0031 工作上下文、0033/0034 知识与授权；对照[会话记录冻结清单](../2026-12-25-conversation-records/features.md)逐项查已采用版本与证据。未覆盖的合同变更另行评审，不能以 ADR 已批准代替实施与验收。

旧读法逐项退役：P1.3 在 shared/host-context-blocks.ts 保留旧引用前缀和退役授权块的识别；P2.1 保留仅 ID 草稿的不可重放语义；P3.1 保留旧点名标记、v0 连续性记录及 runtime/__tests__/run-details.test.ts 的三参数运行查询调用；P3.2 保留旧用量摘要。数据格式须有旧样本读回、迁移覆盖及恢复验证，函数签名须证明调用方全部切换；否则保留对应读者。见[恢复合同](state-and-recovery.md)。

P1.1、P1.2 不改库；P3.1a、P3.2a 的持久意图须先核恢复前置。若后续需要新字段，按现有迁移链先扩后收；在隔离副本保留主库一致快照、附件、版本及库外删除证据。核验外键、历史分页、旧摘要、导入版本、未确认尝试及恢复后不复活已删正文。读路径可影子比较，写路径只选一个，禁止向驱动双发。

切换前记录旧入口、读写格式和最后安全版本。兼容才回旧程序；已有新写入且旧版不兼容时停止受影响写入、保留新数据并前向修复，禁止直接覆盖旧备份。撤旧需调用清零、对应矩阵读回通过、恢复演练完成并由切片负责人记录证据。
