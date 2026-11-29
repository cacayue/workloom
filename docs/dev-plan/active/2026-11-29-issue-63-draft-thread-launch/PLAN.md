---
type: dev-plan
issue: 63
milestone: M1.3
track: flow
code_status: implemented
verify_status: verified
prs: []
updated_at: 2026-11-29
created_at: 2026-11-29
task_type: 跨端契约、Host 持久化与桌面交互重构
status: active
---

# #63 新建对话延迟持久化、草稿复用与通用对话目录隔离

所属 [Issue #63](https://github.com/cacayue/workloom/issues/63)。实施基线：`milestone/m1.3`（`feac0a3d`，已包含 [#62](https://github.com/cacayue/workloom/issues/62)）。在独立分支 `t3/draft-thread-launch` 实施，保留 `settledAt`、收尾分区和续发唤醒。

**目标**：点「新建对话」立即可输入，不写 SQLite；发送首条消息才原子创建线程并受理首个 Run。通用对话从 Host 启动目录迁到独立非 Git `<stateDir>/scratch`。借鉴 [T3 Code](../../../../Reference/catalog/agent-runtimes/t3code/README.md) 的草稿复用与首条发射，不引入虚拟「无项目」记录、附件上传、上下文芯片或旧客户端／测试库兼容层。

## 1. 所有权：本地草稿、标签和 Host 线程分开

| 状态 | 唯一所有者 | 不变量 |
| --- | --- | --- |
| 未发送输入、草稿作用域、发射中的命令 | 桌面端 `draft-store.ts` | 草稿不跨 HTTP；`scopeKey = projectId ? "project:" + projectId : "__general__"` 仅指向本作用域一个可复用空草稿；有内容草稿保留。 |
| 打开、激活、历史和晋升位置 | [use-thread-tabs.ts](../../../../apps/desktop/src/components/workbench/use-thread-tabs.ts) | 同 ID 不重复开标签；晋升替换原位及历史，不抢焦点。 |
| Thread、Run、回执、Outbox 和同步事件 | [Host Runtime 仓储](../../../../apps/server/src/persistence/runtime/runtime-store.ts) | 仅在首发受理时创建持久化 Thread；`settledAt: IsoDateTime \| null` 由 #62 定义，新线程为 `null`，不恢复 `threads.status`，续发保持 #62 的自动唤醒。 |
| 通用对话执行目录 | [Provider Host](../../../../apps/server/src/providers/provider-host.ts) | `projectId: null, worktreeId: null` 就是通用对话；临时占位项目会污染项目登记、列表和后续 CRUD。目录部署和准入在 Host，桌面端不能指定绝对路径。 |

## 2. 线协议：新建和发送合成一次受理

- 在 [thread-contract.ts](../../../../packages/contracts/src/runtime/thread-contract.ts) 提取 `threadBindingBodySchema`：`{ projectId: 非空 ID, worktreeId: 非空 ID | null }` 或 `{ projectId: null, worktreeId: null }`。由 `setBinding` 和 `launch` 共用。移除 `threadsContract.create`（`POST /api/threads`），保留同路径的 GET 和已持久化对话的 `threads.send`。
- `threadsContract.launch` → `POST /api/threads/launch`，body 为 `{ commandId, threadId, binding, prompt, selection? }`。桌面端预分配 UUID；`commandId`、`threadId` 和 `prompt` 拒绝全空白，不改变输入。路由从已授权的本地入口注入 `scope: "local"`，不从客户端取主体。
- 200 返回 `{ kind: "accepted", receipt: CommandReceipt, thread: ThreadSummary } | { kind: "commandConflict" }`。复用 [回执 Schema](../../../../packages/contracts/src/runtime/send-command.ts)和 [ThreadSummary](../../../../packages/contracts/src/runtime/thread-read.ts)，将发射结果定义在线程契约侧，避免 `send-command.ts` 反向依赖线程投影。共享类型由 Schema 推导并经 [包入口](../../../../packages/contracts/src/index.ts)暴露。结构错误走 `400 Http:InvalidInput`；已占用线程 ID 和无效绑定分别走 `409 Thread:AlreadyExists` / `409 Runtime:WorktreeUnavailable`，保留既有模型错误和写防护。
- [thread.ts](../../../../packages/contracts/src/runtime/thread.ts) 的共享 `title` 改为 `z.string().min(1)`（不把原生 Provider 的可空历史标题改成必填）。遵守 [ADR 0009](../../../decisions/0009-orpc-zod-protocol-contracts-and-boundaries.md)：线上可选键用 `.exactOptional()`；不做 `.default()`、`.transform()`、隐式转换或对原始 `prompt` 施加 `.trim()`；不双轨校验，不引入 `effect`、Node 依赖、UI 元数据或服务端实现。

## 3. Host：短事务发射，执行目录由 Host 核验

1. **Schema**：[schema.ts](../../../../apps/server/src/persistence/runtime/schema.ts) 收紧 `threads.title NOT NULL`。从 #62 合入后的快照追加 [Drizzle 迁移](../../../../apps/server/drizzle)，保留 `settled_at`、索引与引用，不改历史迁移。先在空库走完整链；不回填或自动清除旧空壳测试行。若受管数据库出现不符合新约束的旧行或事件，留存原库和证据，停止迁移，按环境确认处理方式；不兜底抹库。
2. **准入**：按 [ADR 0008](../../../decisions/0008-host-dual-sqlite-and-layer-boundaries.md) 新建纯 TS `apps/server/src/runtime/launch-thread.ts`，在 [runtime-ports.ts](../../../../apps/server/src/runtime/runtime-ports.ts) 增加 `WorkspaceStore.resolveBinding(binding)` 和 `SendCommandStore.acceptLaunch(...)`。先授权，再按 `(scope, commandId)` 查回执。首发指纹以稳定序列化包含操作种类、`threadId`、两个绑定 ID、原始 `prompt`、可选模型选择及选项；沿用既有回执摘要做法，不改续发指纹。回执命中先返回原回执与同 ID 的当前线程摘要，或 `commandConflict`，不重做当前工作区／Provider 准入；准备期间若有并发受理，返回前重新查回执。
3. **解析与提交**：[workspace-store.ts](../../../../apps/server/src/persistence/runtime/workspace-store.ts) 按待发射的 binding 解析当前登记，复用 [workspace.ts](../../../../apps/server/src/runtime/workspace.ts) 的目录、Git 和槽位校验，冻结实际 checkout 和执行策略。Git、文件系统、模型 I/O 在事务外。具体仓储在一次 `withWriteTx` 内依次复查回执、检查 `threads.id`、复核登记快照（项目已归档、槽位已改或无效均拒绝），再写入 `threads`、首个 queued `runs`、`commandReceipts`、`outboxDispatches`，顺序追加 `threadUpdated`、`runUpdated`，任一步失败全部回滚。复用首行自动标题（最多 80 个 Unicode 码点，兜底「新对话」），原 prompt 原样入 Outbox。续发不再负责补首条标题，保留其忙态、待核对和 #62 行为。
4. **通用目录**：[provider-host.ts](../../../../apps/server/src/providers/provider-host.ts) 准备并提供规范化的 `<stateDir>/scratch`，由 [main.ts](../../../../apps/server/src/main.ts) 注入现有 Provider 组合根。独立、非 Git（含祖先目录），不接受越出预定目录的链接路径；目录不满足安全条件就拒绝通用发射，不回退到 `process.cwd()` 或仓库目录。无项目时 `checkout: null`，把已核验的 scratch 冻结进 `firstContext.policy.cwd`；派发前复核，实际启动路径取该快照。项目发射仍以已核验的项目根或 Worktree 为准，不改变权限策略。此目录隔离不等于新增沙箱策略。
5. **接线**：移除 [sqlite-runtime-stores.ts](../../../../apps/server/src/persistence/runtime/sqlite-runtime-stores.ts)、RuntimeStores 和 [runtime-host.ts](../../../../apps/server/src/runtime/runtime-host.ts) 的 `createThread`；后者接线 `launchThread`，提交后走既有 Outbox 唤醒，拒绝请求不唤醒。由 [routers.ts](../../../../apps/server/src/transport/http/routers.ts) 与 [runtime-errors.ts](../../../../apps/server/src/runtime/runtime-errors.ts) 映射结构化错误；删除 [http-server.ts](../../../../apps/server/src/transport/http/http-server.ts) 只给旧 POST 补空 body 的拦截器，不调整写防护。

## 4. 桌面端：六条入口、两种会话、一次晋升

- **草稿仓储**：新增 `apps/desktop/src/features/thread/draft-store.ts`（Zustand + `localStorage` 键 `workloom:draft-sessions:v1`），取代 [conversation-state.ts](../../../../apps/desktop/src/features/thread/conversation-state.ts) 的旧 `sessionStorage` 键 `workloom-composer`，不迁移旧键。区分未发送会话草稿与已持久化线程的后续输入；迁走后者仍在用的选模型、后续发送恢复和记忆 Worktree 状态，不因删旧键丢掉续发能力。统一 `draftHasUserContent(draft)`：首版仅判断 prompt 含非空白字符，判空不修改原文；模型／绑定不是已输入内容。
- **`openOrReuseDraft`**：优先聚焦作用域已有、仍在 `editing` 且无在途命令的空草稿，已打开时 0 新 Tab；否则预分配 `draftId` 与 `reservedThreadId`，保留被替换的有内容草稿，被替换的无内容草稿立即 GC 并清理其标签引用。项目／Worktree 切换只改本地，同一次 store 更新重新索引作用域，不覆盖其他有内容草稿。
- **`beginPromotion` → `rollbackPromotion` / `finalizePromotion`**：受理前持久化稳定 `pendingCommandId` 和冻结载荷，按草稿加锁，阻止连点重复发射。传输中断或未知 5xx 时回到可恢复的 `editing`，保留原文、ID 与冻结载荷，可从侧栏重开并重试原请求；未确认结果前不得以同一命令换载荷。刷新后在途请求也按结果未知恢复，复用原身份。明确拒绝后保留输入并可修改；收到 `commandConflict` 或 `Thread:AlreadyExists` 时不凭同名或孤立 ID 强行认领，先核对身份，再决定是否更换冲突 ID。
- **`reconcilePromotedDrafts`**：从 [thread-index.ts](../../../../apps/desktop/src/features/thread/thread-index.ts) 的既有成功列表轮询发现本地待确认命令的 `reservedThreadId` 后，自动用原载荷重放一次、按匹配回执认领；不把碰巧撞 ID 的其它线程当作本草稿。列表缺席不代表失败，仍可同命令重试。与 HTTP 成功共用幂等完成路径；清除草稿槽之前把首轮待显示内容交给正式会话的既有读回机制，并以服务端快照／Run 状态去重，不把已受理当成已执行。后台草稿未打开时不抢焦点；有在途/待确认命令时不可直接丢弃。
- **`promoteTab`**：标签类型 `WorkbenchTabId` 区分 `draft:<id>` 与 `thread:<id>`。一次状态更新原位替换 ID、所有历史引用和激活值，合并已经打开的目标标签。保持 `handoffKey` 与共享会话壳、滚动容器和 Composer 的 React 类型／位置稳定；只换 `Tabs.Panel` 的 key 不足以保护条件分支中的不同组件。签收至首个快照之间不要闪回欢迎页。[router.tsx](../../../../apps/desktop/src/router.tsx) 的 `?threadId=` 只映射 `thread:*` 的原始 ID；草稿激活清除该参数，不破坏已有线程深链接。
- **两种会话**：[Threads.tsx](../../../../apps/desktop/src/features/thread/Threads.tsx) 分成 `DraftConversation` 和 `ServerConversation` 两条数据路径；草稿欢迎态与 Composer 同步可编辑，不等待 Provider/项目列表或线程快照，发送才走 [api.ts](../../../../apps/desktop/src/features/thread/api.ts) 的 `threads.launch`。服务端快照、游标轮询、续发等只对 `thread:*` 启用；移除草稿用的乐观服务器绑定补丁，保留正式线程的真实绑定操作。
- **六条入口**：[workbench-shell.tsx](../../../../apps/desktop/src/components/workbench/workbench-shell.tsx) 删 `isBlankThread`、空库自动 `create()` 及旧 mutation／错误态；侧栏普通点击、侧栏 Shift+Click、[顶栏「+」](../../../../apps/desktop/src/components/workbench/workbench-top-bar.tsx)、`⌘N`、空库启动、关闭末标签都走 `openNewDraft(scope)`。侧栏普通点击、顶栏、快捷键和空库默认通用；Shift+Click 用当前项目（无项目仍是通用）；闭末标签按其作用域取草稿，末标签本来就是该空草稿时原位保留，有内容则保留原草稿并切换。正常线程列表查询照旧；新建动作不发 HTTP，空库初次只建立一个本地标签。
- **侧栏**：[thread-sidebar.tsx](../../../../apps/desktop/src/components/workbench/thread-sidebar.tsx) 顶部草稿区仅显示 `draftHasUserContent && editing`，显示首行预览和项目归属；点击恢复，hover/focus 的「×」丢弃并同步关闭对应标签。空草稿永不入侧栏，正式线程沿用 #62 的 Working / Settled 去重分区。按 [桌面设计规范](../../../../ui-design/DESIGN.md) 复用现有视觉和可访问交互。

## 5. 实施顺序与验证

| 顺序 | 操作和验证入口 | 通过条件／停点 |
| --- | --- | --- |
| 0 · 重新定基线 | 回读 #62 与其合入提交；在获准的实施现场核对 `git status --short`、`git rev-parse --short HEAD`、实际迁移、调用和测试。 | #62 合入 `milestone/m1.3` 且当前合同与基线一致才实施；不改前置工作树。 |
| 1 · 契约与迁移 | `pnpm guidance retrieve protocol-contract-boundaries`；`pnpm --filter @workloom/contracts run typecheck`；在 `apps/server` 以既有配置生成下一条 Drizzle 迁移。 | **AC1**：契约生成和类型检查通过；空库启动后 `PRAGMA table_info(threads)` 确认 `title` NOT NULL、有 `settled_at`、无 `status`；`PRAGMA foreign_key_check` 无行。迁移链或关联记录异常即停，恢复使用一致备份；不用破坏性 down 迁移。 |
| 2 · Host 原子受理与目录 | `pnpm --filter server run typecheck`；用独立 `WORKLOOM_HOME`、`WORKLOOM_STATE_DIR`、`WORKLOOM_SETTINGS_PATH` 和空闲 `PORT` 执行 `pnpm --filter server run dev`；`GET /healthz` 就绪后在隔离 Host 用 JSON 请求比对旧 POST、发射／重放／冲突／无效绑定，读回 SQLite、快照与实际 Provider cwd。 | **AC1**：旧 POST 无路由。**AC2**：同命令同载荷同回执、同线程，载荷变化无写入；不同命令撞 ID 为 409；绑定失效为 409 且线程、Run、回执、Outbox、事件均无增量；有效发射只有一组提交和按序事件。**AC3**：通用 cwd 是非 Git scratch，项目 cwd 是 checkout。出现空壳、重复派发或错误 cwd 即停，不接 UI 或启用真实库。 |
| 3 · 桌面完整链路 | `pnpm --filter desktop run typecheck`；在正常桌面入口以 Orca Dark / T3 Light 跑六入口、内容草稿、浏览器刷新、丢回执与恢复；看请求、Tab 数量／位置、输入焦点／挂载、侧栏及轮询读回。 | **AC4–AC5**：已有空草稿 0 新增 Tab、0 新建请求；侧栏仅保留有内容草稿、可恢复/丢弃；首发原位晋升且不卸载 Composer；断连重试不重单，丢回执可按 `reservedThreadId` 认领，刷新保留未发送输入。仅 HTTP 测试不能替代此层；若失败保留草稿及命令，不启用旧建线程接口。 |
| 4 · 回归与证据 | `pnpm run check`、既有 `pnpm test`；按协议、运行、浏览器、人验分别把证据回写 #63。 | **AC6**：两组检查均通过；缺失证据、失败和未验收项保持原状态。契约、Host 和桌面成组交付，不部署半套或单边回退到已移除的接口。 |

**Test Selection**：默认 [4A](../../../../.agents/skills/workloom-guide/flows/testing-and-verify.md)，只运行既有验证。若仍有测试使用旧入口或为空标题造数据，原样保留并报告准确落点，先确认 4B 再改；不以跳过、放宽断言换绿。获得 **4B** 后，优先补三组可独立断言：原子受理、改载荷／撞 ID／失效绑定；scratch 与项目 checkout 实际派发对照；草稿分作用域复用／GC、晋升锁、断连／刷新恢复。现有套件不覆盖的新行为用上表隔离 Host 和浏览器验收取证。


## 6. 4A 验证记录

环境：独立的 Host 状态库、设置、端口和浏览器会话；Codex 协议替身用于实际子进程派发和消息读回，不使用真实账号或模型服务。临时 Host、桌面 dev server 及替身均已停止。

| 验收 | 结果 | 证据 |
| --- | --- | --- |
| AC1 · 契约、迁移、旧路由 | 通过 | 空库完成四条迁移；`PRAGMA table_info(threads)` 确认 `title NOT NULL`、有 `settled_at`、无 `status`，外键检查无违规。有效历史数据保留收尾值和引用；空标题行或无标题事件使升级回滚。旧 POST 返回 404，非法请求返回 400。 |
| AC2 · 原子发射、幂等与拒绝 | 通过 | 三次并发同载荷与顺序重放返回同一回执，仅新增一组 Thread／Run／回执／Outbox。前两条事件依次为 `threadUpdated`、`runUpdated`。改 prompt 或绑定返回 `commandConflict`；撞 ID 返回 409；失效项目或槽位返回 409。向最后一步事件注入失败后，五张表均无增量。 |
| AC3 · 执行目录 | 通过 | API 快照、Provider 进程 cwd、RPC cwd 三者一致：通用对话使用非 Git `<stateDir>/scratch`，项目对话使用登记的 Git Worktree。拒绝 Git 祖先及越界 scratch 符号链接，未写入线程或 Run。原始 prompt 原样送到 Provider。 |
| AC4 · 六入口、本地草稿 | 通过 | T3 浏览器：空库启动、侧栏点击、Shift+点击、顶栏加号、⌘N、关闭末标签。复用空草稿不加标签、不发写请求；切项目和 Worktree 只改本地。侧栏只列有内容草稿，可点开或丢弃，刷新后仍可编辑。 |
| AC5 · 原位晋升和恢复 | 通过 | 首发连点只发一条请求；Tab、面板、滚动容器和 Composer DOM 实例相同，输入焦点仍在。提交前断连后手动重试、提交后丢响应自动对账、在途刷新均使用冻结身份；各只建一个 Run。碰巧占用相同线程 ID 的别的命令未被认领，后台对账不抢焦点。验证了 #62 收尾分区和同线程续发唤醒；目视检查 Orca Dark 与 T3 Light。 |
| AC6 · 全仓 4A | 通过 | `pnpm run check` 退出 0（Vite 有非阻断的大块警告）；`pnpm test` 退出 0，9 文件、65 测试全过。工作树未改任何测试文件或历史迁移。 |

本轮未提交、推送、开 PR 或更改 Issue 状态；真实 Codex 账号与模型服务没有参与冒烟。若目标环境有旧空壳行或无标题旧事件，迁移会停止并保留原库，由环境负责人确认处理方式后再部署。
