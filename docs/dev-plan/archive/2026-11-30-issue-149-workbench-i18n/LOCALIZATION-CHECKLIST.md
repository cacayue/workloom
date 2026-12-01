# #149 多语言改造对照清单

配套 [实施计划](PLAN.md) · [Issue #149](https://github.com/cacayue/workloom/issues/149)

**盘点基线：** 分支 `feat/issue-149-workbench-i18n`，源码 `0f7e430b`，2026-11-30。以生产入口为准，扫查桌面可见字面、文案拼接、无障碍名称、错误显示和格式化，并向下追到相关 Host 与共享契约。原型、测试、第三方参考与生成物不计作产品改造项；必要时只作为不变量证据。

**使用方式：** 按[实施计划的阶段门槛](PLAN.md#2-实施顺序)先做 P01–P03，通过后才接 P04–P15。阶段一只接语言选择和设置标题；P07 仍在阶段二整项验收。L 项是已有的后续入口，不扩大本 Issue；K 项是保护边界。各条的现状描述以盘点基线为准。每个勾选项代表一个可独立核对的行为。交付与 M1.3 对齐后，#151 移除的「待核对」及人工解除不再是迁移目标；L01–L07 的后续实施归 [#156](https://github.com/cacayue/workloom/issues/156)。修改后在简中和 English 两侧验证再勾选，未验证保留空框。

## P · #149 首期要改

### 阶段一：启动、偏好与词典

- [x] **P01 · 首屏语言。** [`index.html`](../../../../apps/desktop/index.html) 当前写死 `lang="zh-CN"`；[`main.tsx`](../../../../apps/desktop/src/main.tsx) 直接挂载 React。先应用包内词典及实际 `html[lang]` 再渲染，刷新不闪错语言，不重建 Router 或 QueryClient。
- [x] **P02 · 用户偏好与设置。** [`ui-store.ts`](../../../../apps/desktop/src/stores/ui-store.ts) 目前只处理主题等 UI 状态，[`SettingsDialog`](../../../../apps/desktop/src/components/workbench/settings-dialog.tsx) 没有语言项。增加跟随系统、简体中文、English；单独订阅偏好。系统已是简中时切显式简中再切回系统，控件仍应更新；繁体候选不能当简体。
- [x] **P03 · 离线资源与门禁。** [`package.json`](../../../../apps/desktop/package.json) 尚无 i18next 依赖；[`vite.config.ts`](../../../../apps/desktop/vite.config.ts) 未校验词典。按 `workbench / settings / errors` 放静态词典，检查语义键、空值、插值和复数。缺英文 `_one` 或简中 `_other` 要在构建时报明键名；切换不请求网络语言包。

### 阶段二：壳、设置与诊断

- [x] **P04 · 图标轨和外壳反馈。** [`IconRail / WorkbenchShell`](../../../../apps/desktop/src/components/workbench/workbench-shell.tsx) 的「跳至消息输入框」「工作台」「返回对话」「对话与执行」「有运行中线程」「Provider 诊断」「正在检查 Host／Host 不可用／Provider 状态未知／正在读取 Provider 状态」「切换到…」「设置」「对话工作台」、外壳空态（「正在进入工作台…」「新建对话」）和错误横幅。翻译可见文本、工具提示与读屏名称；主题名和快捷键不改。[`providerSignal`](../../../../apps/desktop/src/features/providers/provider-format.ts) 的就绪、异常、警告、无可用状态按语义翻译，`tone` 不变。
- [x] **P05 · 顶栏与跨组件注入。** [`WorkbenchTopBar`](../../../../apps/desktop/src/components/workbench/workbench-top-bar.tsx) 的「切换对话侧栏」「切换右侧面板」及面包屑读屏名称；[`Threads.tsx` 中的 `lifecycleTarget` Portal](../../../../apps/desktop/src/features/thread/Threads.tsx#L245) 的「收尾会话／取消收尾」。分别用侧栏展开、收起验证；禁用条件、当前焦点和窗口快捷键保持。
- [x] **P06 · 右侧面板外框。** [`RightSurface`](../../../../apps/desktop/src/components/workbench/right-surface.tsx) 的「右侧 Surface」「运行概览」「Provider 详情」「关闭面板」，及 [`ResizeHandle`](../../../../apps/desktop/src/components/workbench/resize-handle.tsx) 的「拖拽调整右侧面板宽度」。检查标题、读屏名称和关闭后焦点；内部 Provider 列表与详情见 L05、L06。
- [x] **P07 · 设置整页。** [`SettingsDialog`](../../../../apps/desktop/src/components/workbench/settings-dialog.tsx) 的「工作台设置」「外观主题」「快捷键」及说明；[`Dialog`](../../../../apps/desktop/src/components/ui/dialog.tsx) 的「关闭」由设置传入译文，其他调用继续使用原默认。换语后验证键盘打开、选择、关闭，以及焦点返回。
- [x] **P08 · Host 概览和状态。** [`HostOverview`](../../../../apps/desktop/src/components/workbench/host-overview.tsx) 与 [`HostStatus`](../../../../apps/desktop/src/features/host/host-status.tsx) 的「本机 Host 诊断」「正在检查 Host」「Host 可用／不可用」「已注册 N 个 Provider 实例」、徽标计数与加载/未知状态。设置内和右侧面板复用同一翻译；计数使用目标语言完整句与复数。
- [x] **P09 · Host 错误提示与详情。** 设置内 Host 概览通过 [`DiagnosticError`](../../../../apps/desktop/src/components/workbench/diagnostic-error.tsx) 将已知码映射为本地提示，未知或缺码用操作对应的通用提示；详情及复制保留 [`ApiClientError.errorInfo`](../../../../apps/desktop/src/api/orpc-client.ts) 原文。浏览器回放已核对未知码和缺码；对齐 M1.3 后，真实 Host 5xx 已复验 HTTP 500、换语不新增请求、诊断粘贴读回及故障撤除后的恢复。

### 阶段二：侧栏、占位、时间与错误

- [x] **P10 · 导航与搜索。** [`ThreadSidebar`](../../../../apps/desktop/src/components/workbench/thread-sidebar.tsx) 的「对话列表」「后退／前进」「搜索对话」和搜索框提示、「筛选与分组」菜单、清除控件及无结果。保留真实标题、分支和 Provider 搜索字段；占位标签在展示与匹配时口径一致。换语言不清空查询或改变筛选值。
- [x] **P11 · 列表分区和空状态。** `ThreadSidebar` 的「未发送草稿」「置顶对话」、项目分组、新建入口、收尾区、加载和空状态；「在 {project} 新建对话」用整句模板。草稿数和分组状态保持，替换界面名称而不翻译项目名。
- [x] **P12 · 行状态与操作。** [`DraftCard / ThreadRow / SettledRow`](../../../../apps/desktop/src/components/workbench/sidebar-items.tsx) 的「草稿」「发送未确认」「丢弃草稿」「钉选对话／取消钉选」「完成」「运行中」「排队中」「收尾／取消收尾」「Worktree 分支未知／项目目录／无分支」「Provider: …」及组合 `aria-label`（含 [`threadStatus`](../../../../apps/desktop/src/features/thread/thread-index.ts#L32-L41) 的「状态未知／空闲／已收尾」）。由 [`sidebar-status.ts`](../../../../apps/desktop/src/components/workbench/sidebar-status.ts) 的原有状态分类驱动；不能让不同译文改写状态、键值或操作可用性。
- [x] **P13 · 相对时间与悬浮绝对时间。** `sidebar-items.tsx` 的 `formatTime` 使用固定 `zh-CN` 与「刚刚」；普通行和已收尾行的 `title` 用无 locale 的 `toLocaleString()`。三处一致使用生效语言；核对分钟、小时、日的边界与悬浮值，`dateTime`、原始时刻和时区语义保持。
- [x] **P14 · 项目与对话标题占位。** [`resolveThreadContext / threadTitle`](../../../../apps/desktop/src/features/thread/thread-index.ts) 和 [`draftTitle / draftHasUserContent`](../../../../apps/desktop/src/features/thread/draft-store.ts) 的「项目不可用」「无项目」「新对话」分别沿壳、侧栏行和分组检查。按真实 ID、项目是否存在和草稿是否含原文区分占位，不按字符串相等判断；同名真实项目、已存标题原样，现有辅助函数契约不变。
- [x] **P15 · 查询错误与收尾失败。** [`useThreadIndex`](../../../../apps/desktop/src/features/thread/thread-index.ts) 预拼「读取对话失败」，并把「收尾会话失败／取消收尾失败」串成字符串存入状态。保留原因与动作，查清壳和侧栏各自消费点并在渲染时翻译；切换不清除失败、不改变加载或防重。

## L · #156 接续的本地化范围

以下源码与原文描述来自 #149 的盘点；L 项由 [#156](https://github.com/cacayue/workloom/issues/156) 在 `milestone/m1.3@2aea6c46` 之后实施，勾选表示该工作树的双语技术验收。#151 已移除的「待核对」及人工解除不恢复。

| 批次 | 验收结论与本地记录 |
| --- | --- |
| L01–L02 | 真实 Host 重启后，原窗口通过轮询显示运行已中断，未发送草稿保持；删除真实 Git worktree 后可重选并继续。原 SSE 未自动续接，与新订阅能收到事件分开记录。见 `artifacts/issue-156/l01-l02/verification.md`。 |
| L03–L04 | 切语保留打开的选择器、键盘焦点和半填答案。显示名相同的不同稳定选项也能识别；审批请求、答案及第三方原文不变。见 `artifacts/issue-156/l03-l04/verification.md`。 |
| L05–L06 | Provider 详情换语保留检测时间原值；重新检测失败时保留列表，诊断原文独立可查。返回聚焦原卡，实例移除则聚焦标题。见 `artifacts/issue-156/l05-l06/verification.md`。 |
| L07 | 用与系统候选相反的显式偏好直达未知地址，首个标题和返回首页后的语言均正确。见 `artifacts/issue-156/l07-final/route.md`。 |

### 对话正文区、Composer 与审批

- [x] **L01 · 对话流与运行详情。** [`conversation-stream.tsx`](../../../../apps/desktop/src/features/thread/conversation-stream.tsx) 的 `runLabels` / `nativeLabels` / `lossLabels` / `phases` / `attemptLabel`（如「排队中」「已人工解除」「未收到启动回执」）、`duration` 与 `WorkingTime`（「秒」「分」「已耗时」）、`RunRow`（「运行详情」「待核对」「中断中」）、写死 `zh-CN` 的 `dateTime` (`Intl.DateTimeFormat`)、工具时间线（「工具操作」「退出码」「失败／已拒绝」「已结束 N 项工具操作」）、空草稿引导 `DraftConversation`（「有什么可以帮忙？」「在 {project} 中要做什么？」及预设 `starterPrompts`）、历史不可读横幅、折叠思考/过程（「正在思考」「思考过程」「查看 N 步过程」），以及 #151 保留的 Host 重启中断提示。
- [x] **L02 · 会话主容器、发送链路与重连提示。** [`Threads.tsx`](../../../../apps/desktop/src/features/thread/Threads.tsx) 除 P05 已覆盖的 `lifecycleTarget` Portal 外，原列入后续的文案为：`ServerConversation`（「正在读取对话…」）、Worktree 校验与收尾前置提示（「项目或 Worktree 已不可用…」「无法核对 Worktree…」「运行结束或停止后可收尾。」「该会话已收尾，发送新消息将自动恢复活跃」）、发送/停止/绑定失败回退（「无法切换上下文」「当前运行未结束，草稿已保留。」「发送受阻／未确认，草稿已保留」「上次发送未确认，按 Enter 重试原消息。」）。同链路的 [`draft-store.ts`](../../../../apps/desktop/src/features/thread/draft-store.ts) 内 `promoteDraft` / `finalizePromotion` 错误回滚（「无法确认首条消息的回执…」「首条消息未受理，草稿已保留」等）与 [`conversation-state.ts`](../../../../apps/desktop/src/features/thread/conversation-state.ts) 的轮询断线提示（「连接已断开，正在重连」）一并归入后续迁移。
- [x] **L03 · Composer 与模型/上下文选择器。** [`composer.tsx`](../../../../apps/desktop/src/features/thread/composer.tsx) 的 `permissionCopy`（「只读」「每次询问」「自动编辑」「自动」「完全访问」及说明）与权限浮层、只读警告、`ModelPicker`（「选择 Provider 与模型」「读取模型…」「模型不可用」「无就绪模型」「搜索模型」「可用模型」「无匹配模型」「开／关」「没有可用于对话的 Provider…」）、输入框与发送按钮（「统一对话输入框」「消息」「输入开发指令或问题…」「附件暂未开放」「正在停止／停止运行／发送（Enter）」）、项目/Worktree 菜单（「切换项目」「选择项目」「无项目」「暂无已登记项目」「切换 Worktree」「重新选择 Worktree」「核对 Worktree…」「项目目录」「槽位已失效 · 」「只读 · 」「正在读取 Worktree…」），以及 [`composer-options.ts`](../../../../apps/desktop/src/features/thread/composer-options.ts) `slotLabel` 的 `Detached · …`。
- [x] **L04 · 运行请求审批与配置分割线。** [`runtime-request-card.tsx`](../../../../apps/desktop/src/features/thread/runtime-request-card.tsx) 的 `labels`（「允许本次」「本会话允许」「始终允许」「拒绝」「取消」）、审批/提问卡片文案（「操作审批」「需要你回答」「请先处理待确认请求…」「请回答全部问题后提交」「其他 / 自定义输入」「提交回答」与「响应未确认」）；[`selection-divider.tsx`](../../../../apps/desktop/src/features/thread/selection-divider.tsx) 的 `optionLabels`（`reasoningEffort: "推理强度"`、`serviceTier: "服务档位"`）、`valueLabels`（「低」「中」「高」「极高」「最高」「默认」「优先」「开」「关」）及「实例切换」「下次使用」「+N 项」。

### Provider 面板与未匹配路由

- [x] **L05 · Provider 列表与卡片。** [`providers-view.tsx`](../../../../apps/desktop/src/features/providers/providers-view.tsx) 的「Provider 实例」「正在检测…／重新检测」「重新检测失败／加载 Provider 状态失败」「正在加载实例…」「暂无已注册的实例。」，以及 `ProviderCard` 的字段名和值（「驱动」「CLI」「已安装／未安装」「版本未知」「认证」「模型 / 模式」「未声明」「最近检测」）。
- [x] **L06 · Provider 详情与状态格式化。** [`provider-detail-surface.tsx`](../../../../apps/desktop/src/features/providers/provider-detail-surface.tsx) 的「返回概览」、`fields`（「实例 ID」「驱动」「状态」「CLI」「认证」「Home」「Shadow Home」「运行模式」「未声明」「未提供」「最近检测」）、模型/命令/Skill 分区（「模型 · N」「默认／自定义／旧版」「暂无可用模型」「无」「启用／停用」「版本 · 」「兼容性 · 」）；[`provider-format.ts`](../../../../apps/desktop/src/features/providers/provider-format.ts) 的 `PROVIDER_STATUS_LABELS`（「就绪 (ready)」等）、`PROVIDER_AUTH_STATUS_LABELS`（「已认证 (authenticated)」等）与无 locale 的 `formatProviderCheckedAt` (`toLocaleString()`)；`providerSignal` 已由 P04 覆盖。
- [x] **L07 · 未匹配路由兜底页。** [`not-found-view.tsx`](../../../../apps/desktop/src/components/workbench/not-found-view.tsx)（经 [`router.tsx`](../../../../apps/desktop/src/router.tsx) `defaultNotFoundComponent` 挂载）的「页面不存在」与「返回首页」。

## K · 原样保留的边界

以下标识、报文、原文和用户数据在语言切换时保持原样，不参与翻译、替换或逻辑推断。

- [ ] **K01 · Host 诊断与底层原文。** [`codex-driver.ts`](../../../../apps/server/src/providers/codex/codex-driver.ts) 上报的 `ServerProvider.message`（如 `"Codex is not authenticated..."`、`"Failed to read the Codex model list..."`）、`auth.label`（如 `"ChatGPT Plus Subscription"`、`"OpenAI API Key"`）、`model.capabilities` 原始描述符标签（`"Reasoning"`、`"Service tier"`、`"Fast"`），以及 [`thread-read.ts`](../../../../apps/server/src/runtime/thread-read.ts) 的 `"Native history unavailable"` 等底层诊断文本，原样传递并可供详情/展开区复制；不改写 Host 上报内容。
- [ ] **K02 · Provider pending 精确比较与健康轮询。** [`providers/api/queries.ts`](../../../../apps/desktop/src/features/providers/api/queries.ts#L10-L13) 以精确相等 `provider.enabled && provider.status === "warning" && provider.message === "Codex status check has not completed yet."` 驱动 1 秒轮询，对应 [`codex-driver.ts`](../../../../apps/server/src/providers/codex/codex-driver.ts#L595) 的初始占位；[`host/api.ts`](../../../../apps/desktop/src/features/host/api.ts) 依赖 [`shared/health.ts`](../../../../packages/contracts/src/shared/health.ts) 的 `status === "ok"`。上述比较字面与轮询策略不得翻译或变动。
- [ ] **K03 · SSE 事件名与流契约。** [`runtime/thread-live.ts`](../../../../packages/contracts/src/runtime/thread-live.ts) 定义的 `THREAD_LIVE_PHASES`（`preparing`、`thinking`、`tool`、`responding`、`waiting_request`）与 `threadLiveStreamEventSchema` 事件名（`live.snapshot`、`live.phase`、`live.message`、`live.tool_call`、`live.reasoning`、`live.notice`、`live.request`、`live.terminal`、`live.heartbeat`），以及 [`live-stream-hub.ts`](../../../../apps/server/src/runtime/live-stream-hub.ts)、[`http-server.ts`](../../../../apps/server/src/transport/http/http-server.ts)（`/api/threads/:id/stream`）和 [`use-thread-stream.ts`](../../../../apps/desktop/src/features/thread/use-thread-stream.ts) 的流消费协议保持不变。
- [ ] **K04 · 共享错误契约、错误码与语义状态。** [`shared/error.ts`](../../../../packages/contracts/src/shared/error.ts) 的 `ErrorInfo` / `ErrorEnvelope`、[`error-mapper.ts`](../../../../apps/server/src/transport/http/error-mapper.ts)（5xx 映射 `Server:InternalError`；无有效错误封套时，400 回退到 `Http:InvalidInput`）、[`runtime-errors.ts`](../../../../apps/server/src/runtime/runtime-errors.ts)（`Runtime:PolicyNotAllowed`、`Runtime:WorktreeUnavailable`、`Thread:AlreadyExists` 等）、[`write-guard.ts`](../../../../apps/server/src/transport/http/write-guard.ts)（`Http:ForbiddenCrossSite`）、[`routers.ts`](../../../../apps/server/src/transport/http/routers.ts)（`Attempt:NotFound`、`Attempt:NotPending`）与 [`orpc-client.ts`](../../../../apps/desktop/src/api/orpc-client.ts) 的 `ApiClientError.errorInfo` / `Client:*` 稳定错误码原样保留；[`server-provider.ts`](../../../../packages/contracts/src/provider/server-provider.ts)、[`provider-policy.ts`](../../../../packages/contracts/src/provider/provider-policy.ts)、[`run.ts`](../../../../packages/contracts/src/runtime/run.ts)、[`attempt.ts`](../../../../packages/contracts/src/runtime/attempt.ts)（`ackLost` / `streamLost` / `hostRestart`）、[`send-command.ts`](../../../../packages/contracts/src/runtime/send-command.ts)（`threadBusy` / `needsReconciliation`）及 [`sidebar-status.ts`](../../../../apps/desktop/src/components/workbench/sidebar-status.ts) 的内部枚举仅作分类键，只在渲染层映射译文。
- [ ] **K05 · 本地存储键、品牌、主题与快捷键。** 持久化存储键（`workloom-theme`、`workloom:pinned-threads:v1`、`workloom:thread-visited:v1`、`workloom:draft-sessions:v1`）保持兼容；`workloom:locale-preference` 是计划新增键，不迁移既有状态。品牌名 `Workloom`（含 [`index.html`](../../../../apps/desktop/index.html) `<title>` 与侧栏标题）、主题名 `Orca Dark` / `T3 Light` 及快捷键标识（`⌘B` / `Ctrl+B`、`⌘N` / `Ctrl+N`、`⌘\` / `Ctrl+\`、`Esc`）保持原名。
- [ ] **K06 · 存量用户标题、项目名与默认派生契约。** [`runtime/thread.ts`](../../../../packages/contracts/src/runtime/thread.ts#L6-L11) 的 `DEFAULT_THREAD_TITLE`（`"新对话"`）与 `deriveThreadTitle`，以及 [`thread-index.ts`](../../../../apps/desktop/src/features/thread/thread-index.ts) 的 `threadTitle` / `resolveThreadContext` 和 [`draft-store.ts`](../../../../apps/desktop/src/features/thread/draft-store.ts) 的 `draftTitle` / `draftHasUserContent` 契约不变；已持久化对话标题（含与「新对话」同名的真实标题）、真实项目名与用户草稿原文原样显示，不得用字符串相等判作占位符。对话里的用户消息、Agent 原文、命令和路径也不随界面语言改写。
- [ ] **K07 · 原始时间戳与时区语义。** 契约与接口返回的 ISO-8601 时间戳（如 `thread.createdAt`、`thread.updatedAt`、`thread.settledAt`、`provider.checkedAt`、`run.createdAt`）及 `<time dateTime={...}>` 原始属性值原样保留，默认本地时区语义不变；切换语言仅改变格式化 locale（如 P13）。
