# 桌面端流式状态所有权、草稿逃生舱与长对话渲染性能

> **审计基线**：`milestone/m1.5`（`f388c255`） · **涉及 MECE 领域**：D7（桌面端工作台与交互界面）
> **状态**：工程经验与自检清单（遵循 [ADR 0012](../../decisions/0012-desktop-verification-without-test-suite.md) 4A 验收边界）

## 1. 症状与触发信号

出现以下任一信号时，应检查是否复现同类问题：
- 操作完成后调用 `refresh()` 期望对齐最新权威快照，却在非 `settling` 态下静默什么也没做；
- 新 Run 启动瞬间热流 `live.snapshot` 先于数据库 `sync.event` 到达，结果热流卡片一直空白直到下次重连；
- 首发遇到 `OutcomeUnknown` 后，草稿既不能编辑也不能丢弃，永久卡死在侧栏；
- 长对话中活跃回合每推一帧增量，所有历史回合跟着全量重渲染，或贴入含 CRLF / 行首 HTML 标签的文本后流式 Markdown 明显掉帧。

## 2. 已证实原因与源码证据

### 2.1 `useThreadStream.refresh()` 空转与换 Run 首帧丢失（P1）
- **源码定位**：[use-thread-stream.ts](../../../apps/desktop/src/features/thread/use-thread-stream.ts)（约 L117–L120、L142）、[use-conversation-controller.ts](../../../apps/desktop/src/features/thread/use-conversation-controller.ts)（约 L206、L234、L305、L320、L330）。
- **机制事实**：
  1. `refresh()` 写死 `if (current()?.settling || !current()) void read()`，控制器在 `mutate`/`bind`/`send`/`stop` 结尾调用时若已有缓存且非 `settling` 态，实际上是空操作；
  2. 换 Run 瞬间若内存热流 `live.snapshot` 先于 SQLite `sync.event(runUpdated)` 到达，因本地 `activeRunId !== incomingRunId` 被直接 `return` 丢弃，且服务端 `LiveStreamHub` 不会重发。

### 2.2 多源状态撕裂与 `OutcomeUnknown` 草稿锁死（P1）
- **源码定位**：[use-conversation-controller.ts](../../../apps/desktop/src/features/thread/use-conversation-controller.ts)（约 L76–L82、L125、L298–L307）、[draft-store.ts](../../../apps/desktop/src/features/thread/draft-store.ts)（约 L93–L95、L143–L149、L183–L192）。
- **机制事实**：
  1. `initialThread.updatedAt > snapshot.thread.updatedAt` 时优先采用索引 SSE 的 `initialThread`，使 `thread.activeRun` 领先于 `snapshot.runs`/`snapshot.inputs`；
  2. `send` 异步期间若线程切换，`finally` 中的 `setPending(undefined)` 可能清除新线程发送锁；`blockedSlot` 未绑定 `threadId` 导致同工作树其他线程误判受阻；
  3. 首发遇 `OutcomeUnknown` 时 `rollbackPromotion` 保留 `draft.pending`，而 `editable(draft)` 与 `discardDraft` 均要求 `!draft.pending`，导致草稿被锁死。

### 2.3 长对话渲染与并发读三重瓶颈（P1）
- **源码定位**：
  - [conversation-stream.tsx](../../../apps/desktop/src/features/thread/conversation-stream.tsx)（约 L54、L73–L76、L81–L186）：虽对 `ConversationTurn` 用了 `memo`，却把整份 `snapshot`/`groups`/`providers` 传给每个历史回合，导致活跃回合每次更新都触发全页历史回合重渲染；
  - [markdown-stream-blocks.ts](../../../apps/desktop/src/features/thread/markdown-stream-blocks.ts)（约 L4–L10）与 [message-markdown.tsx](../../../apps/desktop/src/features/thread/message-markdown.tsx)（约 L68–L74）：`documentSyntax` 正则含 `\r` 与行首 `<[A-Za-z!?/]`，遇 CRLF 或 `<br>`/`<details>` 即退化为 `whole: true` 整篇重解析；且 `MessageBody` 在 render 体内调用 `setPrevious` 触发二次渲染；
  - [thread-index.ts](../../../apps/desktop/src/features/thread/thread-index.ts)（约 L108–L114）：`useQueries` 对每条未归档线程并发拉取 `sidebarSnapshot`，线程数多时造成首屏突发读压。
- **推断边界**：渲染传播链与正则退化由源码直接证实，具体掉帧阈值尚未在 40 万字符实页基准上实测。

### 2.4 富文本编辑器初始换行折叠与重建（P2）
- **源码定位**：[tiptap-composer.tsx](../../../apps/desktop/src/features/thread/tiptap-composer.tsx)（约 L141）与 [Threads.tsx](../../../apps/desktop/src/features/thread/Threads.tsx)（约 L66）。`initialText` 拼入单个 `<p>` 会折叠多行换行；将 `edit?.inputId` 放进组件 `key` 会在进出队列编辑时销毁重建整个 ProseMirror 实例。

## 3. 推荐零破坏改法

1. **流式强刷与热流缓冲**：`refresh(force?: boolean)` 区分强刷与结算轮询；未知新 `runId` 的 `live.snapshot` 暂存待 `sync.event` 到达后应用，不盲目丢弃。
2. **状态单源与草稿逃生舱**：`snapshot` 加载后作为详情单一真相；`pending`/`blockedSlot` 绑定 `threadId`；为 `OutcomeUnknown` 保留 `pending` 的草稿提供显式“放弃未确认首发（`forceDiscardDraft`）”二次确认入口。
3. **长对话切片与流式归一化**：`ConversationStream` 按 `run.id` 切片传递稳定 props 使历史 `ConversationTurn` 零重渲染；`splitMarkdown` 前归一化 `\r\n -> \n`，用 `useMemo` 替代渲染期 `setState`；侧栏元数据逐步收敛进索引流投影。

## 4. 验证与后续自检清单

- **验收（Desktop 4A）**：`pnpm run check:fast` + 同构 Story 覆盖「`live.snapshot` 先于 `runUpdated` 到达」「`OutcomeUnknown` 草稿放弃退出」「CRLF 长流式分块与历史回合零重渲染」+ `pnpm ui:inspect`。
- [ ] `memo` 列表项是否误传了随当前活跃态整体变化的大对象（如整份 `snapshot`）？
- [ ] 流式分块解析前是否归一化了 `\r\n`，并避免了在 React render 体内同步 `setState`？
- [ ] 异步请求 `finally` 清理或状态锁是否绑定了 `threadId` 防止快速切线程串态？
- [ ] 幂等保护锁定草稿时，是否同时提供了安全的显式放弃/解锁路径？
