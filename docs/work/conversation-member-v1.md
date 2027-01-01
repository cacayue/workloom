---
milestone: M1.11
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/807
---

# 会话与成员栏 V3.1：统一每轮过程、回答、成果与操作

## 验收标准
- 用户修订（#813）：可发消息的成员直接显示统一输入框，取消追问展开与收起；只读限制不变。下方旧版折叠验收记录仅作历史证据。
- 成员侧栏每次打开或切换成员时定位到最新进度；在同一次打开期间允许上翻阅读，不因新输出强制跳回底部。

### V3.1 重构计划（2026-12-31，V8 同构 Story 已签字）

入口：主会话与成员追问。用户发送后，先看到顶部计时和当前动作；完成后直接读回答。V2 把计划和工具压成一行，完成后过程栏换位，取消后恢复按钮挤入新草稿。下方 V2 记录不作为本版验收。项目设置另案。

1. [x] 前端开发共享单轮与输入组件，组合成可连续操作的 Story。思考 → 播报 → 任务与工具同时可见 → 完成，耗时始终在顶部，仅其下保留细线。展开查计划、对齐的调用步骤和完整详情；工具用可读名称，原始信息按需查。正文不折叠，成果与差异可达，无重复页脚摘要或文件上下边线。复制、分支、撤销、更多、时间随悬停或聚焦出现，不挤动下一轮，触屏可用。
2. [ ] 主会话输入框按方案 A 替代原“停止与排队并存”：运行中空稿右侧停止，可投递草稿切换排队或引导，编辑时保存，清空恢复停止。停止等待时输入保稿，10 秒未确认可重试同一运行，确认后 500ms 内连点不得误发或续跑。待发队列弱底、间隔 8px，保留编辑、移除、排序和插话。停止后输入新草稿，继续入口属于原轮，确认后只续原指令，草稿与队列不丢不误发；失败可重试，审批不能收进历史。
3. [x] 独立验收同一候选：宽窄屏、浅深色、纯问答、文件变更、等待授权、取消恢复，检查未悬停与键盘路径。记录首次失败、操作和截图至 #807，交用户审阅 Story 版本。
4. [ ] 人工签字后接正式入口，撤旧单行、底部重复计时与正文折叠，沿用 Host 权限和运行归属。隔离 Host 从主会话和成员入口复验首帧、取消后续跑、切换和重启，核对原轮、队列、草稿、差异与审批记录；不以 Story 代替。P4 已停收。

### V3.1 候选 2 补验：成员侧栏与混合成果

- [x] 同一轮数据在主窗口和 360/400px 成员侧栏使用相同字号、节奏、过程入口、成果与操作显隐。长列表、行内代码、长文件名不撑宽会话；只有宽代码块或表格可局部滚动。正文不出现收起按钮、尾部耗时。
- [x] 成员结果全为内部引用时无标题、计数、占位或裸 ID；混合时只列安全可读的有效成果并去重。保留诊断数据，真正交付失败仍可见。主回答结束、成员仍在验收、有版本可打开时，成果链接与成员进度各出现一次；未知文件数不常驻，未读消息、成员会话和停止入口可达。
- [ ] 签字后复验真实成员追问面板及其外层追加内容，不以短文变体替代。首例为取消折叠仍存在、尾部耗时、附带引用 1 仅含未解析占位及整栏横滚。

### V3.1 送验记录（2026-12-31）

[正式入口复验](../../artifacts/issue-807/20261231/published/verification.md)：2f494eb 在主会话和成员侧栏均已验证续跑归属、双项保留和显式放行，主会话旧确认被拒绝。人工终审待定。

正式候选 b4438236f（PR #833）隔离 Host 补验失败：原轮 ccdf0473 已取消，确认继续后却派发了已编辑的队列项（11e3fd4c）。复验条件：停止后保留新草稿与暂停队列，确认只续原轮，核对来源和队列顺序；续跑结束不自动投递，显式恢复队列才派发。保留首次未触发与补验失败的独立记录。已处理审批重启可查，待审批中断后新发请求不等同原请求恢复。

V8 离线构建 `.local/storybook-static-v31-v8` 共 15 个场景，同版离线交互验收通过。2026-12-31 用户明确通过 V8，授权正式开发并合并 PR 至 milestone/m1.11；真实 Host 验收独立记录。宽窄屏、浅深色按风险组合实测，含主成员多轮、键盘操作、文件、队列、取消恢复、审批和重试；见本地 `artifacts/issue-807/run/v31-independent/v8-review/verification.html`。首次多轮、详情、工具名称失败后，V4 修复这三项；V5 修复文件打开，V7 修复正文与成果授权反馈不一致，但误覆盖非目标成果。V8 按线程和路径限定失效对象，独立复验确认正文与成果恢复正常，其他文件和主线程同路径可读，report.md 始终为路径不可用。记录见本地 `artifacts/issue-807/run/v31-independent/recheck-v8/verification.html`。跨线程对照为离线预览，正式切换与恢复留给隔离 Host。

### V2 验收标准

- [x] 概念稿通过；同构候选 v2-inline 包含已完成、执行中、待授权、普通问答四场景。
- [x] 2026-12-30 用户明确通过 v2-inline 同构 Story（下列四场景），授权正式接线及 PR 交付。
- [x] 接入正式主会话和成员会话；过程、回答、成果、操作按轮归属，纯问答没有空栏。
- [x] 成功轮次折叠历史失败，展开仍能定位；实时进度跟随回复，审批仍在输入区。历史审批及内部标识不常驻。
- [x] 保留真实成员切换、草稿隔离、差异、审批、队列与恢复能力；窄屏返回及弹窗焦点正确。隔离 Host 独立复验。

## 执行步骤（Tasks）

- [x] 完成候选及独立补验。Story ID 前缀 workbench-conversation-member-v1--，后缀 completed、running、approval、plain-qa。
- [x] 正式接线、核对与候选的偏离、通过项目门禁，提交 PR 至 milestone/m1.11。保留人工终审，不含发版。

## 验收证据

[正式工作台独立复验与截图](../../artifacts/issue-807/20261230/published/verification.md)：PR #816 已提交，A2 人工终审待签。以下按验证阶段保留首次结果。

2026-12-30：首次发现报告跳转略过摘要、消息链接操作缺失及键盘焦点丢失。修复后发现菜单弹窗焦点逃逸及中文注入改写背景草稿。v2-draft-build 三入口自动化复验通过，真实输入法未验证。v2-inline 补验通过：成功轮次展开可定位第 8 步，收起后无红条；进度随对话滚动，宽窄屏审批允许与拒绝均可用。共享树首次快检服务端委派测试失败，交付切片需独立验证。

### 正式接线与偏离说明（2026-12-30，feat/issue-807-conversation-member-v1）

- **共享单轮 TSX 原语与单向依赖**：已将获签候选中的核心单轮原语抽取至 [turn-reading-layout.tsx](../../apps/desktop/src/features/thread/turn-reading-layout.tsx)（`TurnReadingFrame`、`TurnArtifactList`、`TurnActionMenu`、`TurnToolbar`），由正式主/成员入口与获签 Story [conversation-member-v1.tsx](../../apps/desktop/src/components/workbench/conversation-member-v1.tsx) 共同消费；正式入口不反向依赖 Story 文件。候选内重复的 `TurnMoreMenu`、`ArtifactIcon` 及手写成果/工具栏已删除。
- **正式接线要点**：
  - [conversation-stream.tsx](../../apps/desktop/src/features/thread/conversation-stream.tsx) 与 [assistant-turn-footer.tsx](../../apps/desktop/src/features/thread/assistant-turn-footer.tsx)：向 `AssistantTurnFooter` 透传 `onOpenReview`；`MessageActions` 委托共享 `TurnActionMenu`（保留 `onOpenChangeComplete` / `suppressFinalFocusRef`）；`compact` 工具栏委托共享 `TurnToolbar`（去重菜单内复制与分叉）。
  - [reply-footer.tsx](../../apps/desktop/src/features/thread/reply-footer.tsx)：移除底部 `ReplyCompletionLine` 重复渲染的 `ToolTimeline`；复用共享 `TurnReadingFrame` 与 `TurnArtifactList` 展示单行本轮成果（左侧 `files.toggle` 展开文件树，右侧 `data-file-link` 查看差异，并支持追加真实成果行）；纯问答无空耗时/过程/成果按钮壳。
  - [delegation-member.tsx](../../apps/desktop/src/features/thread/delegation-member.tsx)：向 `ServerConversation` 传入 `onOpenReview`（并记录对应 `runId`）；真实 Host `deliverables`（经 `buildDeliverableArtifacts` 投影，绝不读取 `result.refs` 或假造 PR 数据）经 [member-decisions.tsx](../../apps/desktop/src/components/workbench/member-decisions.tsx) → [member-follow-up-pane.tsx](../../apps/desktop/src/components/workbench/member-follow-up-pane.tsx) 传入 `TurnArtifactList` 在回复下方展示；`formatSafeRefLabel` 替代 `JSON.stringify(ref)`；无 `headerSlot` 时 `evidence` 收拢进默认折叠的 `memberOutputs` `<details>`。
  - [member-follow-up-pane.tsx](../../apps/desktop/src/components/workbench/member-follow-up-pane.tsx)：增加按成员 ID 控制的按需追问折叠态，默认显示 `追问 {{name}}…`（有草稿时 `继续编辑 · {{name}}`）；编辑队列、目标不可用/失效、待审批响应或发送失败时自动展开；展开聚焦 `#member-message-input`，收起保留草稿并还焦触发器。
  - [decision-receipt-history.tsx](../../apps/desktop/src/features/thread/decision-receipt-history.tsx)、[member-decisions.tsx](../../apps/desktop/src/components/workbench/member-decisions.tsx)、[managed-conversation.tsx](../../apps/desktop/src/components/workbench/managed-conversation.tsx)、[delegation-workbench.tsx](../../apps/desktop/src/components/workbench/delegation-workbench.tsx)、[Threads.tsx](../../apps/desktop/src/features/thread/Threads.tsx)：已处理回执历史从 `composerLead` 及顶栏常驻计数按钮收进右上角 `TurnActionMenu`（`主会话更多操作`）；`managed-conversation.tsx` 透传 `lifecycleTarget` 作为 `headerActionSlot`，不因单纯历史撑出额外顶栏行；菜单通过 `onOpenChangeComplete` + `finalFocus: () => false` 无竞态打开 `Dialog`（`embedded` 直出列表），打开期间背景加原生 `inert`，`Escape`/关闭还焦至右上角更多触发器；成员详情中的 `decisionRuns` 标题改为 `技术关联` 并保持折叠；待审批/问答仍保留在主输入区（`RuntimeRequestDock`）。
  - [thread-controls.ts](../../apps/desktop/src/i18n/thread-controls.ts)：补齐中英文文案键（含 `sessionMoreActions`）。
- **架构边界说明（保留真实能力）**：未将 Story 壳 `ConversationMemberV1` 直接替代 `Threads.tsx` / `DelegationWorkbench`，而是通过共享 `turn-reading-layout.tsx` 复用关键单轮 TSX，完整保留队列编辑/重排/steer、审批恢复与回执、rewind、查找定位、访问撤销、分支历史、提案、后台任务与检查点差异能力；保留上游 #793 成功轮次历史失败折叠（`latest-process.tsx`）与运行进度跟随回复末尾（`conversation-stream.tsx` `[&>[data-process-trace]]:order-last`）。

### 正式接线自验记录

- **门禁与构建（返修后全部通过）**：
  - `pnpm tokens:check`：通过。
  - `pnpm run check:fast`：通过（`conventions`, `storyboards`, `lint`, `knip`, `typecheck:desktop`）。
  - `pnpm --filter desktop run build`（`tsc -b && vite build`）：通过。
  - `pnpm --filter desktop exec storybook build -o ../../.local/conversation-member-v1-storybook`：通过。
  - 返修期首败记录：`turn-reading-layout.tsx` 初版将 ref 闭包传给 render prop 触发 `oxlint react(refs)`，改为声明式 `items` 内回调分发后通过；未引用的 `TurnArtifactKind` 导出已收敛；`member-decisions.tsx` 误用 `item.key` 与未收敛 `statusReasonKey` 已按 `DeliverableArtifactItem` 修正为 `item.sourceKey` / 可选 `statusReasonKey`。
- **Playwright 实看与交互（0 console/page errors）**：
  - `workbench-conversation-member-v1--completed`（消费共享原语）：`mainTurnReading: 1`，顶栏无常驻 `会话历史 · N`；点击右上角 `主会话更多操作` 打开 `TurnActionMenu` 并进入 `会话历史` `Dialog`，`inertCount: 1`，CDP 中文注入未写入背景（`bgDraftUnchanged: true`），`Escape` 还焦至 `主会话更多操作`（`focusBackToMore: true`）；消息 `更多消息操作` 弹窗交接正常（`msgDialogVisible: true`, `msgDialogInert: 1`）。
  - `workbench-reply-footer--finished`（消费共享原语）：单行成果（`1 个文件 >` + `查看差异 >`）无重复文案（首轮曾重复显示 `1 个文件`，已修复）；纯问答无空壳。
  - `workbench-stream-review--answer`：纯问答无 `[data-process-trace]` / `[data-file-link]` / `[data-review]` 空壳。
  - `workbench-stream-review--approval`（dark 1440）、`--latest`（light 1440）、`--members`（light 400）：待审批停留主输入区，运行中进度随回复末尾，窄窗无溢出。
  - `design-only-memberdecisions--history` / `--mixed`：无常驻 `会话历史 · N` 按钮，输入区无 `[data-decision-history]`；`--mixed` 400×900 暗色下待审批正常可见。
  - `thread-delegationsurface--active-member`：成员追问默认折叠（`追问 检查跨日与长文件名…`），无原始 JSON；展开聚焦、草稿保留、收起显示 `继续编辑 · 检查跨日与长文件名` 并还焦触发器。
- **未覆盖 / 待独立真实 Host 验收缺口**：
  - 正式 `DelegationWorkbench` / `Threads` 的右上角更多菜单 → `会话历史` 弹窗运行时 4A 未在现有 Story 触发（现有正式 Story 均未注入 durable `requestDecisions` / `parentDecisions` 或在 mock `respond` 返回 durable `decision`）；共享 `TurnActionMenu` 同一交接链路已在获签 Story 实测通过，正式端需在隔离 Host 独立验收补测。
  - 成员真实 Host `deliverables` 下方 `TurnArtifactList` 呈现与打开/权限过期态、真实流式执行、审批持久化/重连恢复、rewind、查找定位与真机 IME 组合输入待隔离 Host 独立验收。
