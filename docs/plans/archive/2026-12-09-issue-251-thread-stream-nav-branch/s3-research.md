# Slice 3：长对话怎样读，分支从哪里开始

**决策：按轮分页，按块解析，按原生回合分叉。** SQLite 是 Workloom 的运行账本，助手回答和工具正文却在 Provider 会话里。把列表换成虚拟列表不能减少首屏传输；只复制可见消息也不能让新会话继承工具和模型上下文。两条链路要分别处理。

## 先限制正文，再考虑虚拟列表

| 本地对照 | 解决的问题 | 对本次选择的影响 |
| --- | --- | --- |
| T3 Code `66cc44d75b`：`apps/web/src/components/chat/markdownStreamBlocks.ts` | 空行不一定是块边界：围栏、松散列表、引用定义都可能跨行。 | 流式追加只从最后一个未封口块扫描。封口的字符串交给同一个 memoized Markdown 组件；引用定义、脚注等有跨块依赖的语法交回整篇解析。原来的 GFM、文件、图片、Mermaid 与 HTML 预览仍走自己的渲染器。 |
| T3 Code：同目录 `MessagesTimeline.tsx`、`ThreadFindProvider.tsx` | LegendList 管理动态测高、复用行与保持可见位置；查找状态独立于输入器。 | 不为本切片同时引入第二个滚动位置管理者。命中项与查找条归阅读区；切换命中不改草稿。 |
| Codeg `c38fc4d0e`：`src/lib/turn-window.ts`、`src/hooks/use-conversation-outline.ts` | 原生记录可以全读，返回窗口与目录分开；Codeg 用前缀指纹核对拼接。 | Workloom 用同一快照投影窗口和目录，按 Host Run ID 定位，不拼接两次快照的正文，无需维护前缀指纹。 |
| Codeg：`src/components/message/message-list-view.tsx` 及其 `virtualized-message-thread` | virtua 按高度挂载、分页时保留已有测量；折叠和异步内容会改变行高。 | 选择 **24 轮窗口**：相邻页留一轮重叠，按该轮切页前后的屏幕坐标补偿。输入器继续复用原滚区。向上滚轮、触摸或键盘先释放吸底锁，折叠触发器可作为高度变化期间的锚点。 |

`virtua` 和 `@legendapp/list` 都适合必须提供单一连续滚动条的产品；两者均未在 Workloom 上做同条件跑分。本次用独立页替换旧页，导航和查找可以直接取目标页，普通阅读无需引入虚拟列表依赖。代价是跨页需翻页，单轮很长时仍要挂载这一轮的完整回答。分块优化的是重复解析，不会使第一次 Markdown 解析变成常数成本。

## 快照、目录和折叠过程各取什么

基线 `c9bb3ea4`：Desktop 悬停预取与打开线程共用 `threads.snapshot` → HTTP `routers.ts` → `createThreadRead` → SQLite `createThreadReadStore.snapshot`。Host 在一个读事务中取输入、Run、Attempt、绑定、事件水位与时间线。请求正文时优先通过运行中的 executor 读取；没有活动会话时由 registry 临时打开实例。Codex 用 `thread/read(includeTurns: true)`，`mapThreadSnapshot` 拆出消息、推理和工具。本地没有一份可供 FTS5 索引的完整助手正文。

- 老调用不传 `runsLimit`，仍得到原来的全量响应；`includeHistory=false` 不启动 Provider 历史读取。SSE 继续使用 `throughSeq`，不拿分页索引充当事件游标。
- 阅读区与悬停预取请求最近 24 轮。`runsOffset` 是窗口首轮的全局零基位置，`totalRuns` 是本线程的 Host Run 总数。`outline` 包含 Run ID、时间、状态、提问前 50 字、回答前 90 字、推理及工具项数。正文保留本页 Run、Attempt、时间线、关联输入及未发队列。
- 已完成轮次的思考正文和工具详细输出按需读取；文件变更卡仍保留文件清单。展开或搜索命中时请求 `runsOffset=N&runsLimit=1&details=true`，核对返回的 Run ID 后使用。侧栏快照省去输入账本。输入框向上翻到窗口之外时才取完整提示词历史，避免为了回忆旧输入而把整份历史长期放在阅读区。
- `⌘F / Ctrl+F` 在有关键词时才请求完整快照，在内存里按字面值匹配，并合入正在流出的内容。查找关闭后释放这份查询缓存。它不依赖当前挂载的 DOM，也不把正文复制进 Host 数据库。搜索遇到原生历史不可用会提示部分结果；没有 FTS5 毫秒级延迟承诺。
- 这次分页减少的是 **Host → Desktop 传输、Markdown 解析与 DOM**。Codex 原生历史回读、Host 筛选仍随历史量增长；首次查找也需读全量。若瓶颈转移到原生 I/O，应测 `thread/turns/list`、`thread/items/list` 与 Host Run 对照的成本，再决定是否改驱动。

## 分支边界：必须落在一个可确认的原生终态

T3 Code 的 `apps/server/src/orchestration-v2/Adapters/CodexAdapterV2.ts` 将历史边界变换成 inclusive 的 `lastTurnId`；Codex 上游 `codex-rs/app-server/tests/suite/v2/thread_fork.rs` 覆盖只保留终态前缀。本仓 `codex/_generated/schema.gen.ts` 的 `V2ThreadForkParams` 同样具有该字段。基线的 `supportsFork: false` 是适配器未接线，不是该版协议不支持。Host 实际只注册 Codex；Claude、Antigravity 等参考驱动不计入已支持名单。

1. `POST /api/threads/{threadId}/runs/{runId}/fork`（`threads.forkFromRun`）接受目标线程 UUID。Host 检查线程访问权、源 Run 归属、终态 Attempt、冻结的模型与工作区；目标 UUID 已记录相同来源时返回已创建的子线程。
2. 在对应实例的临时 session 中调用 `thread/fork({threadId: providerThreadId, lastTurnId: native.turnId})`。只接受不同的子会话 ID、相同的原生父 ID 和准确的最后一个回合。无能力位或无终态边界返回 blocked；不借用别的 Provider，不发一条伪造的「继续」提示词。
3. 原生返回成功后，用一个 SQLite 写事务登记子线程、原生绑定、子线程的 `branchOrigin` 和父 Run 的 `branchCreated`。只继承该实例的原生会话前缀；如果源线程切换过实例，其他实例的独立上下文不会拼进子会话。原生上下文由子会话持有；没有伪造的首轮 Run / Attempt。下一次发送走既有 binding 的 resume。子线程的来源分割线可回到父线程对应轮次，阅读区不重新挂载已继承的整段父历史。
4. 原生文件与 SQLite 不是同一个事务。原生分叉后、Host 登记前进程退出，可能留下未登记的原生 fork；不会出现一个没有绑定却声称成功的 Workloom 分支。未确认的 UI 请求重试沿用同一个目标 UUID。

## 验收样本与可复核边界

使用隔离的 Workloom SQLite 与 Codex 会话目录，向实际 Codex CLI 0.174.0 和 Host 提供 100 个终态回合。每轮最终回答 4,000 个字符，共 400,000 个字符，另有提问及含唯一定位词的推理正文。它是可控的合成历史，不是用户的生产数据。

浏览器打开尾部只挂载第 77–100 轮；翻到上一页后，两页重叠的第 77 轮顶部保持在距视口顶端 104 px。搜索「过程定位点 13」时跨页到第 13 轮、展开思考并高亮。改搜「过程定位点 1」后，上下切换得到 2/12、1/12。对第 1 轮执行原生分叉，子线程全量回读只有第 1 轮提问与回答，源线程仍有 100 轮。没有向模型发送新的付费请求。实测门禁与最终样本数见 [PLAN.md](PLAN.md)。

同一源线程、同一批标记下读取 HTTP JSON 正文字节（未压缩，不是堆内存或延迟）：

| 读取方式 | 字节 | 正文轮数 | 本页输入数 | 目录项 |
| --- | ---: | ---: | ---: | --- |
| 原接口全量 | 1,355,863 | 100 | 100 | 不附加 |
| 尾部窗口 | 367,732 | 24 | 24 | 100 |
| 第 13 轮含过程详情 | 56,365 | 1 | 1 | 100 |

同一目标 UUID 的两次并发分叉及其后一次重试均返回同一子线程，源线程只增加一个对应标记。工作区没有连接在线模型，此观察止于原生历史回读，不把下一次生成计为已验收。

## 变更文件清单

以下以仓库根为基准。

- `apps/desktop/src/components/workbench/`：`workbench-shell.tsx`。
- `apps/desktop/src/features/thread/`：`Threads.tsx`、`api.ts`、`assistant-turn-footer.tsx`、`composer-ergonomics.ts`、`composer.tsx`、`conversation-stream.tsx`、`markdown-stream-blocks.ts`、`message-markdown.tsx`、`thread-find.tsx`、`thread-index.ts`、`tiptap-composer.tsx`、`transcript-reader.tsx`、`turn-run-details.tsx`、`viewport-scroll-store.ts`。
- `apps/desktop/src/i18n/`：`thread-controls.ts`。
- `apps/desktop/src/`：`router.tsx`。
- `apps/desktop/src/styles/`：`workbench.css`。
- `apps/server/src/persistence/runtime/`：`workspace-store.ts`。
- `apps/server/src/providers/codex/_internal/`：`managed-snapshot.ts`。
- `apps/server/src/providers/codex/`：`codex-adapter.ts`。
- `apps/server/src/runtime/`：`runtime-host.ts`、`runtime-ports.ts`、`thread-history-window.ts`、`thread-read.ts`。
- `apps/server/src/transport/http/`：`routers.ts`。
- `docs/plans/active/2026-12-09-issue-251-thread-stream-nav-branch/`：`PLAN.md`、`design.md`、`options.md`、`s3-research.md`。
- `packages/contracts/src/provider/`：`server-provider.ts`。
- `packages/contracts/src/runtime/`：`thread-contract.ts`、`thread-read.ts`。
- `packages/provider-core/src/session/`：`session-runtime.ts`。
