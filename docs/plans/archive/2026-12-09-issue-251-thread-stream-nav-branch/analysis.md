# 源码分析：Workloom 对话展示缺陷与三方参考链路

## 分析范围与基线

- 基线：`milestone/m1.5` @ `0184f01e0044047d89a917491a39e20212f0b517`
- 核对目标：
  - Workloom：`apps/desktop/src/features/thread/`
  - T3 Code：`Reference/agent-runtimes/t3code/apps/web/src/components/chat/`
  - Codeg：`Reference/agent-runtimes/codeg/src/`
  - Orca：`Reference/agent-runtimes/orca/`

## 核心结论

- **事实 1（误折叠与纯文本降级）**：Workloom 对超过 2400 字符或 24 行的助手回复默认折叠，并用 `<p className="whitespace-pre-wrap">` 渲染原始 Markdown 源码前 6 行，导致正常回答露出裸 `**` / `###` 且必须手动展开。
- **事实 2（轮次内外无分界）**：`ConversationStream` 内外同用 `space-y-5`，`RunRow` 位于回复上方而非收尾，中间进度播报作为独立助手消息散落在过程折叠之外。
- **事实 3（底栏透底重叠）**：`DraftHeroLayout` 在对话态将输入区设为 `absolute inset-x-0 bottom-0`，而下方紧贴一行无背景遮罩的 `ComposerContextStrip`（项目 / 工作树 / 权限），滚动时正文表格直接与底栏文字重叠。
- **事实 4（40 万字性能瓶颈）**：无虚拟列表、无 Markdown 块级缓存，且 `useReadingViewport` 每次渲染对整份 `snapshot.history` 执行 `JSON.stringify`。
- **未知 / 待后续实测**：不同 Provider（Codex / Claude / Antigravity）对历史指定 Run 分叉（`forkFromRun`）的原生支持范围需在 P2 后端子单逐一核验并映射 `supportsFork` 能力位。

## 源码调用链与证据锚点

### 1. Workloom 现状调用链
- `apps/desktop/src/features/thread/message-markdown.tsx:54-63`（`renderMessage`）→ 超过 `2400` 字或 `24` 行构造纯文本 `preview` 并传入 `MessageOutput`（`code-block.tsx:42-50`），默认 `expanded = false`。
- `apps/desktop/src/features/thread/conversation-stream.tsx:266-324` → 每个 Run 渲染为 `<section className="space-y-5">`，仅把连续 `reasoning` / `tool_call` 归为 `查看 N 步过程`，未归并最终回答之前的中间助手播报。
- `apps/desktop/src/features/thread/draft-hero-layout.tsx:80-86` → 对话态 `pointer-events-none absolute inset-x-0 bottom-0 z-20`，承载包含 `ComposerContextStrip` 的 `UnifiedComposer`。
- `apps/desktop/src/features/thread/viewport-scroll-store.ts:55` → `useMemo(() => JSON.stringify(snapshot?.history), [snapshot?.history])`，长会话随流式更新反复序列化全量历史。

### 2. 参考项目关键锚点
- **T3 Code**：
  - `TimelineAssistantRows.tsx:28-91`：最终助手回复永不折叠，完整渲染 `ChatMarkdown`。
  - `MessagesTimeline.logic.ts:1064-1260`（`deriveTurnFolds`）：完成后将最终回复之前的思考、工具、中间播报统一收口为 `Worked for {duration} >`。
  - `TimelineMinimap.tsx:176-281`：单感应区 `onMouseMove` + GPU `origin-left` `scale-x` 鱼眼波形动画（`1.0 / 0.667 / 0.417 / 0.333`）+ 毛玻璃双层预览卡。
  - `index.css:391-469`（`surface-glass` / `dialog-glass`）：`color-mix` + `backdrop-filter: blur(...) saturate(...)` 毛玻璃浮层。
  - `markdownStreamBlocks.ts:24-98`：按空行/围栏切分 Markdown Block，冻结历史块仅重算末尾块。
- **Codeg**：
  - `collapsible-user-message.tsx:13-64`：仅折叠超长用户消息，助手消息显式不折叠。
  - `turn-window.ts:1-98` + `use-conversation-outline.ts:69-120`：尾部窗口分页（`turns_offset / turns_total / prefix_hash`）+ 独立轻量 `outline` 支撑跨未加载页跳转。
  - `message-list-view.tsx:1584-1625`：助手底栏 `TurnStats` 作为轮次收尾与 Fork 入口。
- **Orca**：
  - `bot-chat-search-host.ts` / `rpc-compaction.ts`：长会话应用内全文检索与上下文压缩事件渲染。

## 根因与约束

- Workloom 桌面端遵守 ADR 0012（不设自动化断言套件，固定走 4A 静态检查 + Story + `ui:inspect` + 实页验收）。
- 视觉规范遵守 `ui-design/DESIGN.md` 与 C14/C16/C18（禁止 `bg-gradient-*`、`transition-all`，单文件不超过 400 行，所有交互控件保留 `focus-visible` 焦点环）。
