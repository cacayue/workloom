---
milestone: M1.10
feature: foundation
status: done
ref: https://github.com/cacayue/workloom/issues/704
---

# P2.2 父子对话与检视签认 · 本地编号 2026122813

基线 e373916f，按[用户旅程](../plans/2026-12-27-architecture/user-journeys.md)评审桌面同构 Story。第六版签认后接入正式业务，以隔离 Host 和生产桌面复核。

## 验收标准

- [x] 宽屏父子并排，窄屏逐层回焦；请求换代不误批，切换不串稿。
- [x] 检视三组按需打开，输入区直选角色和团队，全局用量按线程筛选。
- [x] 用户签认 31f87f95：「可以，按照这个方案接入正式业务，继续推进。」

## 执行步骤（Tasks）

- [x] 实现隔离候选并自验，交用户签认。
- [x] 接入正式桌面，连接隔离 Host 自验。
- [x] 主线程独立复验后交付。

## 验收证据

候选组件 [ConversationReview](../../apps/desktop/src/components/workbench/conversation-review.tsx)，Story ID 为 workbench-conversation-review--parallel。根目录 pnpm storybook:build 后 pnpm storybook:preview，打开 http://127.0.0.1:6007/iframe.html?id=workbench-conversation-review--parallel&viewMode=story 。

- 宽屏核对父稿、B 审批和 A 差异是否容易区分。Replaced 旧请求拒绝后核对新目标，Revoked 仅 A 运行受限。取消成员需二次确认。
- 窄屏从父稿到成员、检视和源码，Esc 逐层返回。首次长行截断，改为可选择的折行文本；复验选区终点 88、返回原按钮，父稿仍在。
- 从输入区编辑发布检查，调序、编辑职责、应用建议后保存选用。用量从全部会话 35 次执行切到当前会话 7 次。Offline 查未知采样。
- 1440×900、400×900 双主题离屏检查；窄屏浅色默认主区 axe 无违规。快检、Token 和 Storybook 构建通过。仅隔离交互，审批、发送、建议、采用、模板保存和权限变更均为演示；未验证真实写入、并发流、跨重载持久化、完整键盘及辅助技术。用户按当前屏幕对候选提交明确批准或退回。

### 第二版 · 已退回

916d118f 已退回：待审批成员没有草稿区，检视弹窗阻断父对话。第二版在成员区内切换检视正文，保留每个对象的编辑器。运行只读与无追问权限分开；有待处理请求时可起草但不能发送。只读历史提供原因和返回入口。

- 6007 实际加载原 8 个场景的索引。Parallel 同时填写父稿和 B 稿，打开 A 差异后继续编辑父稿，C 排队，返回 B 选区 2–6。顶部审批入口定位到请求；输入不触发审批。
- Replaced 窄屏回到最新请求按钮，再核对新目标；Esc 逐层退出，父稿选区 4–9、滚动 82 px 恢复。Long Read Only 核对底栏。角色可选用，当前会话用量 7 次执行。
- 1440×900 和 400×900 双主题无横向溢出或页面错误；宽屏浅色默认主区 axe 无违规。Token、快检、静态构建通过。当前屏幕人工体验待确认；仍为隔离 Story。

### 第三版 · 已退回

1fc03aba 因信息重复退回。父子输入不再重复面板标题，仍以可访问名称和占位文字标明对象。成员顶部收纳检视和更多，命令审批合为一条消息，换代后按新请求显示目标。

- 6007 八个场景均打开。两种主题、1440×900 和 400×900 无页面错误或横向溢出。宽屏浅色默认主区 axe 无违规，Token、快检和构建通过。
- 更多 → 键盘选择取消 → Esc 回更多，选区 1–5 保留；中断后菜单只剩取消，二次确认后进入只读。待审批可写不可发送；旧请求拒绝后核对新目标，返回父稿选区 4–9、滚动 82 px。查看差异时仍可编辑父稿。
- Story 内父子共用候选 ConversationPane；编辑器为本地 textarea，审批为隔离展示，复用现有 Button、Dialog、UsagePanel。正式父子已共用 UnifiedComposer 和 RuntimeRequestView，分别见 composer.tsx、runtime-request-card.tsx 与 delegation-workbench.tsx。后续侧边聊宜沿用正式输入与请求组件，由容器提供线程、权限和草稿归属。此版只评审布局与交互。

### 第四版 · 发送行为基线

624c1056 已退回：拒绝审批后按钮变成排队，队列状态写进正文。父子现在共用同一发送箭头和提交函数。审批回执与运行状态分开；仅提交时调用正式 composerAction，使用隔离偏好、运行快照、执行目标与能力。独立待发送列表仅表示本地示例已入队，不表示 Host 送达。

- 6007 复走拒绝后发送 safd。Parallel（默认优先插话）正文只有原文；Prefer Queue 与 No Steer 只出现一个待发送项，正文无该消息。三者提交前都是发送箭头。
- 优先排队时空闲父子仍普通发送；优先插话时 /compact 入队。换代保持草稿并锁定发送；无追问权限时仅显示只读栏。
- Token、快检与 Storybook 构建通过。1440×900、400×900 双主题默认页无横向溢出或页面错误。真实接受、派发、队列推进待签认接线后验证。

### 第五版 · 输入组件复用基线

父子由同一 ConversationPane 渲染正式 [UnifiedComposer](../../apps/desktop/src/features/thread/composer.tsx)，复用 Tiptap 编辑、模型选择、发送箭头、上下文栏及焦点接口。传入不同的对象、权限、草稿与工具栏内容。角色团队通过输入插槽打开，项目与权限限定为示例值。侧边聊后续可沿用此接口。审批展示、队列和提交回执仍为隔离候选。

- 6007 拒绝后提交 safd：Parallel 插话正文一次，Prefer Queue 和 No Steer 仅待发送列表各一条。待审批按 Enter 不发送；主对话空闲 Enter 正常发送，换代保稿、只读栏和团队选择可用。
- 窄屏切换父子各自回焦。540 字父稿恢复选区「89」和滚动 201 px，成员稿恢复选区「稿」。宽屏检视差异时父稿可继续输入。
- 1440×900、400×900 双主题默认页无横向溢出或控制台、页面错误；宽屏深色主区 axe 无违规。Token、快检和静态构建通过。当前屏幕人工签认待用户决定。

### 第六版 · 31f87f95 已签认

[ConversationPane](../../apps/desktop/src/components/workbench/conversation-review.tsx) 统一父子展示。两个正式入口 [TranscriptReader](../../apps/desktop/src/features/thread/transcript-reader.tsx) 和 [DelegationMember](../../apps/desktop/src/features/thread/delegation-member.tsx) 都用 [ServerConversation](../../apps/desktop/src/features/thread/conversation-stream.tsx)，候选直接使用这一层的快照与 pendingMessage 渲染。仅候选禁用历史导入，正式默认行为不变。审批和问答使用 [RuntimeRequestView](../../apps/desktop/src/features/thread/runtime-request-card.tsx)，[QueueTray](../../apps/desktop/src/features/thread/queue-tray.tsx) 传入 [UnifiedComposer](../../apps/desktop/src/features/thread/composer.tsx) 的编辑器队列插槽。未接正式路由；提交、请求响应和队列变更均为隔离回调。

- 首次读取旧时间显示异常时长；修订终态快照时契约先后拦下缺失的 observedAt、endedAt，补齐两项后重新构建并从 6007 验证。
- Questions：主对话允许本次、成员选择计入上限并提交，分别回显已允许和已回答。换代拒绝不误批，旧稿仍在。主对话 Enter 一次显示一条消息；只读成员保留返回栏。
- 拒绝后 safd：Parallel 正文一次；Prefer Queue 和 No Steer 各进入待发队列一条。两条队列调序、拉回编辑、保存后恢复原稿、取消排队、立即插话均操作读回。
- 窄屏父稿 540 字恢复选区 89、滚动 201 px，成员恢复选区「稿」。宽屏检视中继续编辑主稿。1440×900、400×900 双主题默认页无横向溢出或页面错误，宽屏深色主区 axe 无违规。Token、快检与构建通过。

### 正式桌面 · 实施自验

用户签认第六版后接线。里程碑较 e373916f 新增 #703 文档调整，无代码交叉。原草稿布局及直接调用方迁至 [ConversationPane](../../apps/desktop/src/features/thread/conversation/ConversationPane.tsx)，位于 thread 内避免反向依赖。正式父子和 Story 共用视口、消息流、请求、队列、输入；正式成员由 [MemberFollowUpPane](../../apps/desktop/src/components/workbench/member-follow-up-pane.tsx) 读取线程、能力与权限，复用 Host 追问、队列、响应、中断和取消命令。未引入演示回执。

- 隔离 WORKLOOM_HOME，生产 Vite 产物连接真实 Host，独立项目和本地 Codex 协议回放。1440×900、400×900 深浅色。审批前 Enter 未代答，拒绝后 safd 原稿保留，追问后收到实际回执；成员问答与其他成员审批分开。插话、两次反向快捷键入队、调序、拉回编辑、恢复原稿、取消一项、中断运行、继续余项均读回。
- 日期示例从 28 日改到 29 日，成员差异打开 date.ts:1 本轮快照；Esc 返回差异、成员、父区，恢复父稿及成员选区。输入区保存并插入角色与团队，保留原文。全局用量切到当前线程，断网重开显示缓存和刷新失败，缺采样为未知。
- 首败：首轮类型检查拦下草稿字段类型；窄屏计时挤掉成员名；已绑定 Run 的输入重复列入队列；取消末项后运行中的中断入口消失；暂停余项缺继续；编辑器初始化覆盖选区。已分别修正并重走相关路径。pnpm tokens:check、pnpm run check:fast、生产构建、Storybook 构建、6007 双主题宽窄 ui:inspect 通过。
- UI 偏离：正式页保留原工作台导航、成员页签、历史导入与决策凭据；角色与团队使用已有完整配置编辑器。检视位于成员区内，源码进入有版本与权限校验的正式文件页签。没有用模拟数据遮盖历史缺失。
- 证据目录：~/.local/share/agent/artifacts/Workloom/704/production/。本轮未实测真实帐号、原生 Electron、动态撤权与请求换代；后两项由主线程在隔离环境独验。

### 独验退回修正 · 长流上翻后的队列

13a3ca84 在 1440×900 上翻后，成员输入框 y=728，继续按钮 y=15514。首败见本机证据目录 Workloom/704/ind-13a3ca84。父对话在已有 Run 时也将队列渲染在正文尾部。

父子均改用 UnifiedComposer 的 editor.queueTray。成员通过 Portal 保留运行检视上下文，移除入队后强制滚底；无编辑权的成员只展示原有只读信息，历史任务不显示当前队列。移除父区旧 ReviewQueue 出口。

生产桌面连接隔离 Host 355597c7-3a37-4e53-b99f-a3fbcf344c27，本地协议回放。上翻后中断，1440×900 和 400×900 分别只有一个成员继续按钮，y=636.5 / 638.5，编辑器均 y=727.5。点击继续，成员收到对应排队文本，保留 B-draft；暂停至恢复 scrollTop 分别保持 31627 / 18671。父对话上翻后继续 y=666.5，恢复请求命中父线程，P-draft 保留。快检与 desktop 生产构建通过。截图及日志：Workloom/704/tray/index.html。

### 正式桌面独立复验 · 通过

13a3ca84 的父子并发、停止目标、审批换代及草稿隔离通过。修正后的 c29b3c90 在打包 Electron 宽窄屏上翻后，父子队列均可见；继续派发保留草稿和阅读位置。真实隔离 Host 撤权后拒绝恢复请求（404），界面刷新前约 1.8 秒时仍显示旧内容，刷新后隐藏历史、队列与操作。重新授权并重试后，原队列仅派发一次。未调用付费模型。

六项全检、43 文件 436 项测试通过。原树早期测试受独验目录依赖链接及 Vitest 模块缓存影响，恢复本地链接、隔离旧缓存后通过。证据：本机 Workloom/704/ind-c29b3c90/index.html、tray/full-c29.log 和 tray/tests-c29.log。
