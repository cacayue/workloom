---
milestone: A2
feature: foundation
status: open
ref: https://github.com/cacayue/workloom/issues/743
---

# 撤回未派发输入并从消息回退对话与文件

## 验收标准

- [ ] 从末条已取消用户消息点撤销。Host 确认未派发且没有待决请求时，无需快照或二次确认，按下方规则恢复原文、附件和引用，不自动发送。重开仍无旧轮且草稿可编辑。
- [ ] 已派发的 Codex 轮先停止，再从目标消息确认移除范围。默认仅回退对话，保留文件；重连后原生上下文和时间线均停在目标消息之前，后续发送不带被撤销内容。
- [ ] 有可信基准才可另选恢复文件，确认前列出范围；遇到后续编辑不得覆盖。无快照不阻止仅回退对话。部分失败分别说明实际结果与恢复入口。
- [ ] 派发未知、仍在运行或版本变化时不误撤。Pi、Antigravity 等无原生回退能力时不隐藏已派发历史，允许复制。普通取消、重发和分支语义不变。

### 2026-12-29 · 保留当前输入并找回撤回内容

从 056281da 的消息操作进入。替代 V1 的普通草稿禁用规则，不改变 Host 对派发、版本、文件和回退范围的裁决。阅读时只显示撤销操作，不常驻草稿说明。已派发轮沿用确认框，说明原消息去向，不增加确认层。

- [ ] 输入框为空或只有空白且无附件、引用等有效内容时，撤销后可直接编辑原消息。保留之前的其他草稿。
- [ ] 在同一线程写 B、附文件，再撤销含引用和附件的 A。无需先保存或清空 B。B 仍可编辑，短提示「已撤销，原消息已存入草稿」提供「查看草稿」。从该入口找回 A 不丢 B；切换线程再返回、重开客户端后均核对两份内容、引用和附件归属，A 只恢复一次且未派发新请求。
- [ ] 发送中、结果未知或待重试时阻止确认。通过焦点、悬停或触摸可查具体原因，待重试可定位原处理入口。状态解除后可继续，不自动重发。
- [ ] 打开确认后或等待回执时新写的内容也不能被覆盖。取消、保存失败或明确拒绝不产生重复草稿；保存失败不发撤销。结果未知保留恢复副本，不报成功；文件部分失败单独提示。

## 执行步骤（Tasks）

- [ ] 前端沿用 ThreadRewind、线程草稿存储和现有恢复入口，先核对写回与消费，再调整提示和操作。沿正式消息入口对照空输入、已有输入及待处理请求，记录首次失败与重开读回。此前 V1 证据不覆盖本次变更。

- [x] 本地切片 #2026122906。以 T3 useTimelineRewind 为交互参考；桌面沿用消息操作和草稿存储，复杂确认弹窗先做同构 Story 并人工签字。
- [x] 共享契约定义撤销目标及结果，Host 核对输入回执、线程版本和派发记录，协调 Codex 原生回退、历史投影与 Git 快照恢复。不得以仅删本地消息替代。
- [ ] 执行全检和已有测试；隔离 Host 从原消息操作验证重连、草稿、文件及派发次数，交独立验真。

## 验收证据

基线 bd652dee。三个驱动均声明 supportsRollback: false。

### 交互候选 V1 · 2026-12-29 用户批准

本地 #2026122906，基线 bd652dee，Design-Only/ConversationRewind，组件 [RewindAction](../../apps/desktop/src/features/thread/rewind-action.tsx)。首次检查发现状态输出语义和复数占位问题，修正后快检及 Storybook 构建通过。Chrome 明亮 1440×900、深色 400×900 操作 Executed、Cancelled、Draft、Conflict、NoSnapshot、Pending、Retry。已有草稿时禁用撤销并提示先保存或清空，避免覆盖。此处为模拟交互；用户明确批准 V1 后正式接入。

### 正式接入与首次失败

复用批准的 RewindAction。入口在用户消息后，文件范围从 Host 查询，查询完成前锁定确认。普通取消与撤销分开；Host 用 throughSeq 拒绝过期请求，保留回执和原运行事实，以 rewound_at 区分历史投影。Codex 通过上一轮原生 turn ID 分支并切换绑定，首轮撤销清除绑定，下次新建会话。无法确认边界时拒绝，避免只隐藏消息。文件只还原工作区，不重写 Git 索引或提交。

隔离 Host 与 Chrome：无可用模型时首次未显示入口，解除对重发可用性的依赖后，取消未派发末轮 → 撤销 HTTP 200 → 输入框恢复 demo，刷新保留，Host runs、inputs、attempts 为空。SQLite 另验旧序号和重复撤销被拒、重开无旧轮。隔离仓库真实 captureCheckpoint 首次误判新增文件，改用临时索引复验修改和新增文件恢复、后续编辑拒绝覆盖。使用隔离已完成首轮记录验证文件预览、恢复及解除绑定，非真实账号多轮验收。

独立源码审查后修订：预览绑定 throughSeq，变化时重挂载；续问重建只纳入仍可见父轮的协作记录；Git 恢复要求原生编辑路径与增删行证据。隔离输入经 Codex 转换器与快照复测，额外文件及同文件额外行均拒绝恢复。缺少逐文件记录、跨轮快照不连续或文件超过 200 时仅允许撤销对话。

最终 pnpm run check 六项通过。普通 pnpm test 首次 436 通过，后续 P15 在 5000ms 超时，最近一次 5642ms；pnpm test --maxWorkers=2 原时限下 43 文件 436 通过。隔离 Host 正式页面复测草稿禁用、清空后撤回、刷新回填，原线程可见运行、输入、尝试均 0。待真实 Codex 多轮续问与附件引用、协作上下文独立验收。

### PR #744 首轮独立验真与退回

b452427f 全检与 436 项通过，独立 4A 已验证未派发撤销、草稿保护、附件引用恢复及受控驱动绑定。文件恢复退回：相同增删行被移动到另一位置，或同时发生执行位改变时，原判断会误撤。修订后比对原生补丁旧行和新行的绝对位置与内容，拒绝无法归属的权限变化和不确定补丁。隔离 Git 复验：正常修改可恢复，错位修改保留 beta=on，执行位保留 755。真实账号续问未验，工作项保持开放。

c45826ca 独立复验发现 Git apply 重建文件会放宽 600、644 权限至 664。改为核对快照原始字节后，以同一文件描述符原位恢复，拒绝链接、执行位变化和不匹配内容；已删除文件仅独占创建，权限 600。复测预览后设为 600、644 均原样保留，改为 755 时拒绝恢复。

## RC.16 复核 · 转入 A2

PR #744 的 f167d277 复验保留 600/644，拒绝错位修改和执行位变化；未派发撤回、草稿及附件引用已有受控证据。

下一步：获授权后用真实 Codex 多轮回退并重连续问，核实原生上下文和协作记录不含撤销内容；补验部分失败、未知派发、其他驱动、重发和分支。

### 2026-12-29 · 保留当前输入并找回撤回内容（开发自验）

基线 056281da，分支 `wl/20261229-d7a895`（未提交推送，未新增测试文件，未接真实账号）。

**实现摘要**

- `apps/desktop/src/features/thread/rewind-notice.ts`（新增）：维护线程级内存撤销提示（`saved` / `files_failed`）、`OtherDrafts` 展开定位令牌、`inFlightSends` 发送中计数、`getRewindBlockerToken`（统一唯一阻塞判定来源，区分 `sending` / `unknown` / `retry:<inputId>`）与 `locateRetryEntry`。
- `apps/desktop/src/features/thread/send-draft.ts`：`DraftContent` 增加本地去重字段 `sourceInputId`；新增 `hasDraftBody`（空白文本且无附件、芯片、`crewMix.selectedPresetIds` 视为为空）；`exchangeDraft` 按有效内容保存当前稿，避免写入纯空白草稿。
- `apps/desktop/src/features/thread/thread-rewind.tsx`：移除普通草稿禁用规则，统一复用 `getRewindBlockerToken` 与 `hasDraftBody`；按 `sourceInputId` 幂等暂存并加 `confirmingRef` 防重入；保存失败不发撤销且提示 `rewindSaveFailed`；明确 `blocked` 时仅清理本次新建暂存（`staged === true`），不误删重试复用的既有恢复副本；网络/异常等结果未知保留恢复副本且不重复写入；`done` / `files_failed` 在原子更新中二次核对当前输入与阻塞态，有新内容时保留当前输入并留存原消息，空/空白时直接回填并保留其他旧草稿；去掉 `window.alert`，改发线程级提示并在成功/部分失败时返回 `true` 立即收起确认框。
- `apps/desktop/src/features/thread/rewind-action.tsx`：阅读态只显示「撤销」按钮，不再常驻草稿说明；已派发确认框在有草稿时使用 `rewindScopeWithDraft` 说明原消息去向（不增加确认层）；阻塞按钮改为 `aria-disabled="true"` 并封装 `BlockedButton`（悬停、聚焦、点击/触摸可查具体原因，待重试提供「定位原处理入口」并避免对话框 `finalFocus` 抢焦）。
- `apps/desktop/src/features/thread/recovery-exit.tsx` & `Threads.tsx`：新增 `RewindNoticeBar`（「已撤销，原消息已存入草稿」+「查看草稿」与独立的 `files_failed` 告警）；`OtherDrafts` 支持受控展开、滚动并聚焦目标草稿切换按钮、展示 `chipDoc` 引用标签；`use-conversation-controller.ts` 在 `threads.send` 期间维护 `beginInFlightSend` / `endInFlightSend`；`conversation-stream.tsx` 与 `assistant-turn-footer.tsx` 补充 `data-retry-input` 定位锚点；`i18n/thread-controls.ts`、`rewind-action.stories.tsx` 与 `DOCUMENTATION.md` 同步中英文与说明。

**首次失败与修复**

- `pnpm run check` 首次 `lint` 报 3 项错误（`<output role="status">` 冗余角色、`BlockedHint` render-prop 触发 React Compiler `refs` 规则、异步函数重赋值 `keptInSaved`），修复后 `check:knip` 报 2 项未消费导出（`useRewindFeedbackStore`、`RewindTarget`），收口为内部符号后 6 项全通。
- `ui:inspect` 首次因长 `TMPDIR` 触发 Chrome `SingletonSocket` 限制，设置 `TMPDIR=/tmp` 后 24 组双主题/双语言/双视口（1440×900、400×900）零溢出零报错通过。
- 真实 4A 交互自验抓到 3 处问题并全部修复复验：
  1. `BlockedButton` 先触发 `pointerenter`/`focus` 打开提示、紧接着 `click` 又把 `open` 反转关闭 → 增加 `openedAtRef` 时间窗口防同一次点击/触摸误关。
  2. `QuotaExceededError` 保存失败导致 `useDraftSaveError` 停在 `"unsaved"` 后，腾出空间再点「确认撤销」被前置判断永久拦截 → 改为仅复用已有副本时检查 `"unsaved"`，新暂存直接经 `saveBeforeSend` 试写并自动清除错误态。
  3. 截图审阅发现 `files_failed`/`done` 返回后若 `historyChanged` 未到，确认框仍短暂盖在线程级告警上方 → `onConfirm` 返回 `Promise<boolean>`，仅在 `done`/`files_failed` 时立即关闭弹窗。

**验证证据**

- 最终 `pnpm run check`（`gov:all`、`lint`、`check:knip`、`typecheck`、`build`、`storybook:build`）：全部 6 项通过（76.7s）。
- `ui:inspect`（`Design-Only/ConversationRewind` Executed/Draft/BlockedRetry × 明暗 × 中英 × 1440×900/400×900）：24/24 通过，`overflowX: false`、`consoleErrors: []`、`pageErrors: []`。
- 隔离 Host（`apps/server/dist/main.js` + 临时 `WORKLOOM_HOME` + SQLite）+ 正式构建桌面产物（`apps/desktop/dist`）+ Playwright Chrome 4A 自验：20/20 功能断言通过（`pageErrors: []`；控制台仅出现 S4e 主动注入的 2 条 HTTP 500 错误）：
  - S1 空/空白输入 + 已有旧草稿（真实 Host HTTP 200）：阅读态无草稿提示；点撤销直接回填「恢复我到空框」，保留既有草稿且无存稿提示；重开后旧轮消失、草稿可编辑。
  - S2 写 B 附 `b-note.txt`，撤含 `t-ref` 引用与 `a-note.txt` 的 A（真实 Host + 真实 `/api/attachments` 上传）：B 仍可编辑，短提示「已撤销，原消息已存入草稿」+「查看草稿」可用；展开可见引用标签与 `a-note.txt`；切回 A 不丢 B、A 仅出现一次；切往 `t-other` 再返回并重开页面后两份内容、引用芯片与附件归属均保留，`sendCount=0`。
  - S3 阻塞态（`unknown`、`retry`、`sending` 与解除）：`aria-disabled="true"` 保持可聚焦/悬停/点击；点击/悬停/聚焦均显示对应具体原因；`retry` 点击「定位原处理入口」准确聚焦 `in-block` 轮次；清除后立即解除阻塞且不自动重发。
  - S4 已派发确认框（受控 Playwright 路由模拟 Codex `attempts` / `preview` / `rewind` 返回）：确认框说明当前输入保留且原消息存入草稿；取消零请求零草稿；`QuotaExceededError` 保存失败零撤销请求零草稿；`blocked` 显式拒绝清理暂存且不报成功；连续两次 500 未知结果仅保留 1 份恢复副本且不报成功；`files_failed` 无 `window.alert`、立即关闭弹窗并显示线程级告警与「查看草稿」；等待未派发撤销回执期间真实键入新内容 C 时，C 未被覆盖且原消息 R 存入草稿。

- **复审补修（`500 → blocked` 与阻塞判定去重）**：审查发现 `thread-rewind.tsx` 在首次 500 保留恢复副本、重试复用 `existing` 后若本次返回 `blocked`，原代码按 `sourceInputId` 删除会把唯一恢复副本误删；同时 `blockerToken` selector 与 `getRewindBlocker` 存在重复判定。已改为仅在本次 `staged`（`!existing`）时按对象引用清理本次副本，并统一为 `getRewindBlockerToken` 单一来源。
  - 最终 `pnpm run check`（6/6，78.3s）通过。
  - 沿 S4 原入口（隔离 Host + `apps/desktop/dist` + Playwright 路由模拟 Codex `preview`/`blocked`/HTTP 500）复验 **4/4 通过**（`pageErrors: []`，控制台仅 1 条主动注入的 500 错误）：
    - 首次 `blocked`：`calls=1`，`savedCount=0`，B 仍为「已有B输入」。
    - 首次 `500`：`calls=2`，`saved=[{ id: "in-exec", prompt: "已派发消息A" }]`，B 不变，无成功提示。
    - 重试 `500 → blocked`（复用 `existing`）：`calls=3`，`saved=[{ id: "in-exec", prompt: "已派发消息A" }]`（恰 1 份），B 不变，弹窗显示「未能确认撤销」，无成功提示。
    - 关闭弹窗并展开草稿列表：A 完好留在草稿中、B 可编辑。
  - 截图：[s4-500-then-blocked-dialog.png](../../.local/ui-verify-rewind/s4-retry/s4-500-then-blocked-dialog.png) · [s4-500-then-blocked-drafts.png](../../.local/ui-verify-rewind/s4-retry/s4-500-then-blocked-drafts.png)。

**剩余限制**

- 本次为开发自验，非独立验真或人工签字；未运行真实 Codex 多轮原生回退/续问（无真实账号授权）。
- S4 已派发确认框分支使用 Playwright 路由模拟 `preview`、`blocked`、HTTP 500 与 `files_failed`，真实 Codex 文件恢复部分失败仍待独立环境复验。
- 未执行 `pnpm test` 单元/集成套件（当前共享树仅做前端实现与 4A 自验，`pnpm flow` 因无 base 无法识别；若合入前需要全仓门禁可再补跑 `pnpm test`）。
