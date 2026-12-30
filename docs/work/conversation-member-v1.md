---
milestone: M1.11
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/807
---

# 会话与成员栏 V2：统一每轮过程、回答、成果与操作

## 验收标准
- 用户修订（#813）：可发消息的成员直接显示统一输入框，取消追问展开与收起；只读限制不变。下方旧版折叠验收记录仅作历史证据。
- 成员侧栏每次打开或切换成员时定位到最新进度；在同一次打开期间允许上翻阅读，不因新输出强制跳回底部。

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
