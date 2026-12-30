---
milestone: M1.11
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/782
---

# Desktop 决策回执生命周期：待办与历史分离且重连不重弹

## 背景与问题定位

A2 #743 派工暴露独立缺陷（不改 #743）：Codex `full-access` 派发前端预设 `agy 1.6.5` 被降为 `approval-required` 后产生 24 个不同批准 ID（其中 `update_steps` 5 次），暴露两类桌面端独立缺陷（本工作项仅处理 Desktop 及直接文档，Host 授权决策由独立项 `delegation-permission-policy` 负责）：

1. **已处理权限常驻输入区**：`#583` (`a9d1037c`) 在 `apps/desktop/src/components/workbench/member-decisions.tsx` 与 `apps/desktop/src/features/thread/Threads.tsx` 中将权威 `requestDecisions`（`allowed`/`declined`/`cancelled`/`answered`）及本地终态回执直接展开渲染在输入区上方待办 dock（`section[aria-label=decisionInbox]` / `RuntimeRequestDock`）内；即便 0 个待办、在线、无待审，只要存在历史决定，dock 仍常驻占空间。
2. **重连/滞后快照重弹与共性逻辑分散**：
   - `apps/desktop/src/features/thread/use-conversation-controller.ts` 的 `currentRequests()` 仅过滤 `snapshot.requestReviews`，未过滤 `snapshot.requestDecisions`；当 `live.pendingRequests` 或滞后快照短暂仍含已决请求时可能重新弹出可操作请求卡。
   - `Threads.tsx` 中 `RuntimeRequestCard` 提交成功返回 `{ status: "resolved", decision }` 后未立即将该权威决定归入历史，仅依赖异步 `refresh(true)`；且流断线时仅传 `hostOffline` 未覆盖 `error`。
   - `member-decisions.tsx` 对本地终态 `user_input` 回执回退读取 `entry.request.questions[0]?.prompt` 时未排除 `isSecret: true`，存在泄露敏感问题摘要的隐患。

## 方案与开发前四项检查

### 1. 归属与边界
- **新增共用模块**：`apps/desktop/src/features/thread/decision-receipt-lifecycle.ts`（纯逻辑）与 `apps/desktop/src/features/thread/decision-receipt-history.tsx`（折叠历史组件，拆离以符合 Fast Refresh 零告警规范），集中维护：
  - `decisionKey(threadId, attemptId, requestId)`、`requestIdentityKey(threadId, request)`、`hasMatchingDecision(...)`、`filterActivePendingRequests(...)`、`isDurableDecisionOutcome(...)`、`decisionPromptSummary(...)`。
  - 默认折叠的历史查看组件 `DecisionReceiptHistory`（复用既有 `DecisionReceiptRow` 与 `decisionReceiptsLabel` 双语词条，不新增独立面板、不新增翻译 key）。
- **直接调用方**：
  - `apps/desktop/src/features/thread/use-conversation-controller.ts`（`currentRequests()` 复用 `filterActivePendingRequests`）。
  - `apps/desktop/src/features/thread/runtime-request-card.tsx`（`RuntimeRequestCard` 新增可选 `onResolved(decision)`，仅在 Host 返回 `status === "resolved" && decision` 时触发）。
  - `apps/desktop/src/features/thread/Threads.tsx`（按线程隔离记录刚确认的 `decision`；待办 dock 只含待办/提问/待审；已处理历史经 `DecisionReceiptHistory` 移至 dock 外默认折叠；流断线传 `offline={offline || (!!error && !denied)}`）。
  - `apps/desktop/src/components/workbench/member-decisions.tsx`（>400 行文件，抽离共用逻辑以净减分支职责；`dock()` 将 `reviews` 待审留在待办 dock，将 `visibleDurable` 与本地终态决定移出待办 dock 并以 `DecisionReceiptHistory` 默认折叠呈现；`decisionSurface.detail()` 内同步提供该任务历史查看）。
- **严格不做**：不改共享契约、不改服务端、不改测试、不改治理或索引、不改 #743、不按标题/prompt 去重、不新增面板、不另派代理、不远端同步/推送/合并、不用真实账号发起额外调用。

### 2. 实现选择
- **复用并抽离**：复用既有 `DecisionReceiptRow`、`RuntimeRequestView`、`decisionReceiptsLabel` 及 HTML 原生 `<details>` 折叠语义，避免引入新依赖、新面板或新状态库。

### 3. 多阶段状态与合法转换
- 严格按 `(threadId, attemptId, requestId)` 唯一识别请求与决定；**绝不**按标题/`prompt` 去重，缺 `attemptId` 时不参与跨请求匹配。
- 状态分流：
  - **留在待办 dock（可见）**：`approval` 与 `user_input` 待办、提交中（`sending`）、未确认提交（`unknown`/`unverified`/`checking`/`pending`/`gone`/`replaced`）、失败重试/核对、过期/丢失提示、离线横幅与 `requestReviews` 待审（`unconfirmed`/`auditPending`）。
  - **退出待办 dock、归入历史（默认折叠可查）**：仅限收到权威终态决定（`allowed`/`declined`/`cancelled`/`answered`）——来源于 Host `requestDecided` 事件、快照 `requestDecisions` / `task.requestDecisions` 或 `respondRequest` 返回 `{ status: "resolved", decision }`。
  - **禁止转换**：提交失败、网络错误、`OutcomeUnknown` 或缺少 `decision` 字段的返回绝不推断为已处理历史；撤权成员从 `ordered` 移除后同时清除其本地回执。

### 4. 旧入口退役
- `member-decisions.tsx` 内部私有 `decisionKey`、重复 `DURABLE_OUTCOMES` 及 dock 内混排的 `readOnlyReceipts` 历史分支同切片移除，统一走 `decision-receipt-lifecycle.ts` 与 `decision-receipt-history.tsx`。
- `Threads.tsx` 原 dock 内直接摊开的 `snapshot.requestDecisions.map(...)` 同切片移除。
- `DecisionReceiptRow` 保留为只读行渲染原语供 `reviews` 与 `DecisionReceiptHistory` 复用。

### 自主取舍
1. **已处理历史归宿**：不新增侧栏/弹窗面板，也**不**放回 `section[aria-label=decisionInbox]` / `RuntimeRequestDock` 容器内，而是作为独立于待办 dock 外的默认收起 `<details data-decision-history="">` 摘要行（展开后限高滚动并保留全部独立请求行）；同时在子成员 `detail()` 中提供该任务历史。备选方案：（a）继续放在 dock 内折叠——否决，因 0 待办时 `decisionInbox` 容器仍常驻输入区；（b）仅放右侧洞察面板——否决，因用户要求不新增面板且普通对话无默认打开入口、成员视图不挂载 `ThreadRunReview`。
2. **敏感提问摘要**：`decisionPromptSummary` 对含 `isSecret: true` 的 `user_input` 不回退读取 `questions[0].prompt`，仅展示服务端允许返回的 `decision?.promptSummary`。

## 验收标准

- [x] **已处理权限退出输入区**：批准/拒绝/取消/回答成功返回权威 `decision` 后，对应请求立即退出待办 dock；0 待办且无离线/待审时，`section[aria-label=decisionInbox]` / `RuntimeRequestDock` 不再渲染。
- [x] **保留历史可查且不按标题去重**：默认收起的 `已处理操作 · N`（英文 `Completed decisions · N`）展开后可见全部独立记录；同标题/同 `prompt` 的多个不同请求 ID（如 24 个不同批准 ID、5 次 `update_steps`）各自保留独立行不合并；成员详情可查对应任务历史。
- [x] **重连不重弹**：断线重读或滞后 `live.pendingRequests` / 快照短暂包含已决 `(threadId, attemptId, requestId)` 时，主线程 `currentRequests()` 与 `MemberDecisions` 均拦截不重弹。
- [x] **保留关键未决与异常态**：`user_input` 提问、未确认提交（`unknown`/`unverified`/`checking`/`pending`）、失败重试/核对按钮、离线告警与只读锁定、`requestReviews` 待审（`unconfirmed`/`auditPending`）、过期/丢失提示均保留在待办 dock。
- [x] **父子跨驱动与权限边界**：父子会话互不串单；显式收窄只读态保持 `仅可查看` 不误归历史；拒绝显示 `已拒绝`；提交失败/缺 `decision` 保留待办核对；敏感 `user_input` 不泄露答案与问题摘要；撤权后不展示受限回执。
- [x] **检查与实际目视**：沿原入口（`MemberDecisions` 与 `Features/Conversation` / 隔离真实组件页）完成双主题/窄屏实际目视与交互验证，运行授权范围内的已有检查并记录首败、差量与缺口。

## 执行步骤（Tasks）

- [x] 核查工作树、`pnpm flow`、本地 PM、共享板与目标源码（`member-decisions.tsx`、`Threads.tsx`、`use-conversation-controller.ts`、`runtime-request-card.tsx`）。
- [x] 创建共用模块 `apps/desktop/src/features/thread/decision-receipt-lifecycle.ts` 与 `decision-receipt-history.tsx`。
- [x] 更新 `use-conversation-controller.ts`、`runtime-request-card.tsx`、`Threads.tsx` 与 `member-decisions.tsx`。
- [x] 更新 `apps/desktop/src/features/thread/DOCUMENTATION.md` 中相关直接描述（仅必要处）。
- [x] 运行已有静态检查与测试（不改测试），并沿原入口完成实际目视与关键情景验证。
- [x] 回填验收证据、更新共享板并总结差量、首败、结果与缺口。

## 验收证据

- **工作树与基线**：`wl/20261229-7e0ccf`（HEAD `056281daad84f9246a6a8a5ded4f089b59e2fa4f`）。仅修改 `apps/desktop/` 与本文件、直接文档 `apps/desktop/src/features/thread/DOCUMENTATION.md`；未改共享契约、测试、治理、索引、`#743` 或 `story-transport.ts`。
- **首败记录**：
  1. `pnpm flow` / `pnpm run check:fast` 无 `--base` 时退出（托管分支 `wl/20261229-7e0ccf` 无法自动推断切片目标里程碑），改为逐项运行等价检查与 `pnpm test`。
  2. 初版 `decision-receipt-lifecycle.tsx` 混合导出纯函数与组件，触发 6 条 `react(only-export-components)` Fast Refresh 告警；已拆分为 `decision-receipt-lifecycle.ts` 与 `decision-receipt-history.tsx`，复跑改动文件 `oxlint` 0 错误 0 告警。
  3. 隔离 Storybook 目视 `features-conversation--responded` 截图发现两个问题：
     - **真缺陷（已修）**：`RuntimeRequestView.submit()` 仅在 `catch` 复位 `busy`，当 `member-decisions.tsx` 内部捕获异常或收到无 `decision` 响应返回 `unknown` 时，卡片永久同时显示 `提交中…` 与 `结果未确认，请先核对当前请求。`。已在 `runtime-request-card.tsx` 改用 `finally { setBusy(false); }` 修复并在实测中验证 `stuckSpinner: false`。
     - **既有夹具漂移（未改）**：`#678` (`86417a98`) 将 `member-decisions.tsx` 收紧为缺失 `decision` 返回 `unknown`，而 `apps/desktop/src/stories/workbench/story-transport.ts:429,437` 仍只返回 `{ status: "resolved" }`，导致 `features-conversation--responded` 的 `play` 函数在 `waitForElementToBeRemoved` 超时（非本次回归，未擅自改夹具）。
- **静态检查与已有测试**：
  - `pnpm tokens:check`：通过。
  - `pnpm run check:conventions`：仅输出既有 C18 超长文件提醒，无新增报错。
  - `oxlint`（6 个变更/新增文件）：`0 warnings and 0 errors`；全仓 `pnpm run lint`：126 warnings / 0 errors。
  - `pnpm run check:knip`：通过。
  - `pnpm --filter desktop run typecheck`：通过。
  - `pnpm run pm:check --scan`：通过。
  - `pnpm test`：43 文件 / 436 项通过（未增改测试，耗时 17.15s；因后续仅在 `runtime-request-card.tsx` 增加 1 行 `finally { setBusy(false); }` 并单独通过 `oxlint` 与 `typecheck`，未重复跑全仓 server 测试）。
- **纯逻辑探针**（Node `--input-type=module` 直接导入 `decision-receipt-lifecycle.ts`）：`ALL_DECISION_LIFECYCLE_PROBES_PASS`（覆盖 24 个不同批准 ID 含 5 次 `update_steps`、跨 `attemptId`/跨线程隔离、缺 `attemptId` 不误匹配、Host 权威优先、终态谓词、敏感 `user_input` 不回退 `question.prompt`）。
- **隔离 Storybook 目视**（输出至 scratch，临时随机端口自动关闭，未触碰 `6012` 与 `apps/desktop/storybook-static/`）：
  - 8 个原入口 Story（`design-only-memberdecisions--{six,mixed,failure,history}`、`features-conversation--{approval,responded,required-input,answer-submitted}`）× 双主题（`dark`/`light`）× 双视口（`1440x900`/`400x900`）共 32 组：`phase: finished`、`overflowX: false`、`pageErrors: 0`、`blockedExternal: 0`。
  - 抽查截图确认 `mixed`、`failure`、`approval` 清晰无溢出；`mixed` 点击批准触发失败后显示 `结果未确认，请先核对当前请求。` + `查看当前请求` 且 `historyCount: 0`。
- **隔离真实组件全场景实测**（scratch Vite 挂载真实 `MemberDecisions` / `RuntimeRequestView` / `DecisionReceiptHistory`）：
  - `burst24`（dark 1440×900）：初始 24 待办 → 批准 23（含 5 次 `update_steps`）剩 1 且历史默认折叠 `已处理操作 · 23` → 拒绝第 24 项后待办 dock 归零（`dockAfterAll: 0`）、历史默认折叠 `已处理操作 · 24` → 展开可见 24 条独立 `data-receipt-id`（5 条 `update_steps`、23 `已允许`、1 `已拒绝`、0 提交按钮）→ 断线显示离线横幅 → 重连且故意回放全部 24 条滞后 `pendingRequests` 后 `dockAfterReconnect: 0`、`cardsAfterReconnect: 0`、`historyAfterReconnect: 24`。
  - `edge`（light 400×900）：提交失败显示 `结果未确认` 且 `stuckSpinner: false`；`requestReviews`（`unconfirmed` 与 `auditPending`）保留在待办 dock；敏感 `user_input`（`isSecret: true`）回答成功后退出待办并归入历史（显示 `已回答`），`leakedSecretPrompt: false`、`leakedSecretAnswer: false`。
  - `readonly`：显式收窄只读态显示 `仅可查看`，`historyCount: 0`。
- **未覆盖缺口（待独立/真实联调验收）**：
  - 未启动真实 Host 或用真实账号调用 Codex `full-access` → `agy 1.6.5` 端到端链路；须待独立项 `delegation-permission-policy` 合入后由独立验收者在真实集成环境复核。
  - 既有 `apps/desktop/src/stories/workbench/story-transport.ts` 的 `respond` stub 缺少 `decision` 返回值，需单独维护夹具以恢复 `Features/Conversation` 的 `Responded` / `AnswerSubmitted` play 断言。
  - 本文件保持 `verifying`，等待独立验收与人工确认。
