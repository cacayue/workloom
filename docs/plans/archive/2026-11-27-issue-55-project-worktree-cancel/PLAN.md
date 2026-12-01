---
type: dev-plan
issue: 55
milestone: M1.2
track: foundation
code_status: merged
verify_status: verified
prs: [59]
updated_at: 2026-11-29
created_at: 2026-11-27
task_type: 跨端契约与持久化
status: archived
---

# #55 项目与槽位、运行取消和线程标题

所属 [Issue #55](https://github.com/cacayue/workloom/issues/55)（Open）。基线：`feat/issue-55-project-worktree-cancel`，HEAD `e5f3a0bd0170225e126c69996e9035e8e07c3864`，与回读的远端 `dev` 一致。依据：[首跑提案](../2026-11-26-issue-5-runtime-persistence/proposal.md) · [运行架构](../../../architecture/02-runtime-and-providers.md) · [跨端 HTTP 规则](../../../handbook/workflows/cross-end-http-api.md)。

**已按监督授权实施，验证结果单列。** 不改桌面 UI，不创建 Git 分支或 checkout，不克隆、不初始化 Git、不加协作权限、不接 Pi 或工具明细。沿用 Host 仅本地访问、现有写防护和只读执行策略。

## 1. 持久化与登记

[现有 Schema](../../../../apps/server/src/persistence/runtime/schema.ts)已有线程绑定、标题、Run 执行快照和原生观察；缺项目、槽位与取消意图。[现有迁移](../../../../apps/server/drizzle)不改写，新增一次 SQLite / Drizzle 迁移及快照。

| 表 | 新增或保留的结构 |
| --- | --- |
| `projects`（新增） | `id TEXT PK`、`name TEXT NOT NULL`、`workspace_root TEXT NOT NULL UNIQUE`、`repository_identity TEXT NULL`、`status TEXT NOT NULL CHECK IN ('active','archived')`。登记时状态为 `active`。 |
| `worktree_slots`（新增） | `id TEXT PK`、`project_id TEXT NOT NULL FK → projects.id`、`checkout_path TEXT NOT NULL`、`readonly INTEGER NOT NULL CHECK IN (0,1)`；`UNIQUE(project_id, checkout_path)`。 |
| `threads` / `runs`（沿用） | `threads.project_id / worktree_id / title` 可空；槽位非空必须有项目。仓储在绑定事务校验项目和槽位归属，不重建旧表或回填未知绑定；历史 Run 沿用 `first_context_json`。 |
| `attempts`（追加可空字段） | `cancel_requested_at TEXT NULL`、`cancel_delivery TEXT NULL`（`pending / acknowledged / rejected / unconfirmed`）；两列同空或同非空。意图以现有 Attempt 主键绑定，原生终态仍只写 `native_*`。 |

- Host 解析绝对目录、`realpath` 与访问权限。Git 项目登记 checkout 根；仓库标识取规范化的 Git common dir，不取远端 URL。槽位须是同仓库的真实 checkout，可在项目根之外；非 Git 项目可登记，其槽位仅支持项目根。重复登记同根或同项目同路径返回 409；不创建或删除磁盘目录。
- 列表保留失效槽位。Host 以参数数组执行只读 Git 命令，匹配规范路径与 worktree 记录，实时投影 `branch / head / locked / prunable`。分离 HEAD 的 `branch` 为 null，未产生提交的 `head` 为 null；非 Git 或无法解析时 `git: null`。Git 项目不能把无法核实的 checkout 当非 Git 目录放行。锁定本身不等于不可用；已可清理（`prunable`）不放行。
- 用 [SQLite 启动迁移](../../../../apps/server/src/persistence/sqlite.ts)原地升级，保留旧 Thread、Run、回执、事件和原生历史引用。不停服务修改真实库；先用升级前基线副本验收。迁移失败阻止 Host 开放入口，恢复时用停机前的一致备份（含 WAL 所需内容），不清库、不做破坏性 down migration。

## 2. 发送准入、绑定和标题

1. 保持 `authorize → 回执判重 → 新命令准入`。同一作用域与载荷命中直接返回原回执；指纹仍用原始 `threadId + prompt`。新命令在 Provider 模型解析和会话启动前核对项目状态、槽位归属、规范路径、Git 身份、读与遍历权限。只有有效策略允许写时才要求写权限；`readonly` 槽位不授予写权限，本单继续使用既有 `read-only`。项目与槽位均空时沿用 Host 默认 cwd；仅绑定项目时使用项目根并同样复核。无效绑定不回退默认目录。
2. `BEGIN IMMEDIATE` 内再次判重、判忙／待核对，并比对刚核验的 Thread 绑定与登记记录。并发切换时返回冲突，不提交旧上下文；Git／文件系统探测不放进事务。原子保存 Run、回执、Outbox 和事件；只在首条新命令受理且标题为空时写默认标题。
3. 使用现有 `FirstExecutionContext` 冻结项目、槽位、checkout 根、分支、HEAD 和有效 policy。派发按该快照复核目录、权限和身份，再进入 Adapter / SessionManager；不重读当前 Thread 绑定来决定本轮 cwd。若受理后、派发前才失效，保留原回执，记录准备失败，不建 Attempt、不启动 Codex。会话 cwd 变化用既有 policy 变更重开连接、恢复同一原生对话；不按槽位拆 Thread 或重写既有 binding / 历史。
4. 改名去首尾空白，非空，最多 80 个 Unicode 码点；旧建线程入口不加新限制。默认取 prompt 首个非空行，收敛空白并限至 80 个码点，无法提取时使用「新对话」；不改原 prompt。旧未命名且已有 Run 的线程仍可显式改名，不从后来消息回填。绑定、改名或自动命名同事务写 `updated_at` 和 `threadUpdated`，列表、详情和游标从现有 Thread 投影读回。

## 3. 取消：收到了请求，不等于停下来了

复用 [RunExecutor](../../../../apps/server/src/runtime/run-executor.ts) 与 [SessionManager](../../../../apps/server/src/runtime/session-manager.ts)。SessionManager 是活动租约的唯一所有者；SQLite 保存意图及观察，原生回合事实由 Codex 给出。不开新会话、不关闭整条会话来假装停止，不建设新的取消队列。

| 条件 | 动作与结果 |
| --- | --- |
| 目标为该 Thread 的 `running` Run，有匹配租约和已识别原生回合 | 识别回合后若只收到 `turn/start` ACK，则在锁外等同一回合的活动事件；5 秒内未确认可控时不投递。再在 Attempt 锁下核对 `threadId/runId/attemptId/providerSessionId/providerThreadId/providerTurnId`，条件写入取消意图 `pending`。提交后经 SessionManager 再确认活动租约，再发送一次原生 `turn/interrupt`。首版 HTTP 不取消尚未进入 `running` 的 Run，保留现有内部派发中中断入口。 |
| RPC ACK，或同一请求已在处理中 | ACK 只记 `acknowledged`，若尚无终态，返回 `requested`，Run 保持 `running`。重复请求读已记状态，不重复中断；HTTP 客户端断开不撤销已提交意图。 |
| 同一 Attempt 收到匹配的 `interrupted` / `cancelled` 终态 | 在现有结算事务写入 Attempt 原生观察和事件，Run 变为 `cancelled`。重复取消返回已确认结果。若终态先到或与中断竞争，`completed / failed` 保留实际 `succeeded / failed`，不被取消覆盖。仅记录 Provider 实际提供的原生结束时间。 |
| 目标未运行、已结束（非 cancelled）、没有匹配租约或回合 | 拒绝中断；不开连接，不转发给下一 Attempt。若在落意图后才丢失租约，仍须记录实际投递结果。 |
| 原生明确拒绝，或 RPC 超时／失联 | 分别记 `rejected` / `unconfirmed`，给出结构化错误；再次查询同一取消结果不重发。仅 RPC 失败不能结束 Run。事件通道真的丢失时沿用现有 loss／待核对路径；Host 重启把未判明投递的 `pending` 标为 `unconfirmed`，不补发。保留原生结果未知的事实。 |

取消字段作为 `Attempt.cancellation?: { requestedAt: IsoDateTime; delivery: 'pending' | 'acknowledged' | 'rejected' | 'unconfirmed' }` 追加到快照及 `attemptUpdated`。状态与游标同事务写入。旧终态或 RPC 回执最多更新原 Attempt 的对应证据，不可结算新 Run；沿用原租约对象的释放校验。使用原生标识限定 RPC 目标；SQLite 事务和 Attempt 锁不等待 RPC 回执。断连回调先释放 SessionManager 的 Thread 锁再进入 Attempt 结算，避免与结算后的租约释放反向等锁。

## 4. HTTP / oRPC 签名

使用 [contracts](../../../../packages/contracts/src/index.ts) 的单源 Zod/oRPC 契约；Host [路由](../../../../apps/server/src/transport/http/routers.ts)映射领域错误为 `{ error: { code, message } }`。不返回 Git stderr、绝对路径或堆栈作为错误文案。列表无记录返回 `[]`；声明中的空值须显式传入。

| Procedure | HTTP | JSON 入参 → 成功响应（200） |
| --- | --- | --- |
| `projects.list` | `GET /api/projects` | 无 → `Project[]`（空库为 `[]`） |
| `projects.register` | `POST /api/projects` | `{ name: string, workspaceRoot: string }` → `Project` |
| `projects.listWorktreeSlots` | `GET /api/projects/{projectId}/worktree-slots` | 路径 `projectId` → `WorktreeSlotView[]` |
| `projects.registerWorktreeSlot` | `POST /api/projects/{projectId}/worktree-slots` | `{ checkoutPath: string, readonly: boolean }` → `WorktreeSlotView` |
| `threads.setBinding` | `PATCH /api/threads/{threadId}/binding` | `{ projectId: ProjectId, worktreeId: WorktreeId \| null }` 或 `{ projectId: null, worktreeId: null }` → `ThreadSummary` |
| `threads.rename` | `PATCH /api/threads/{threadId}/title` | `{ title: string }` → `ThreadSummary` |
| `threads.cancelRun` | `POST /api/threads/{threadId}/runs/{runId}/cancel` | 无 body；目标按路径指定 → `{ runId, status: 'requested' \| 'cancelled' }` |

| HTTP | 稳定错误码与含义 |
| --- | --- |
| 400 | `Http:InvalidInput`：结构错误、空名称／空标题或超限标题。 |
| 404 | `Project:NotFound`、`Thread:NotFound`、`Run:NotFound`（Run 不属于路径 Thread 亦同）。 |
| 409 | `Project:AlreadyRegistered`、`WorktreeSlot:AlreadyRegistered`；`Runtime:WorktreeUnavailable`（登记路径不可用、绑定错误或当前 checkout 失效，文案「项目或槽位已不可用，请重新选择。」）；`Runtime:ThreadBindingChanged`（发送准入期间绑定变化，客户端保留草稿）；`Runtime:RunNotCancellable`（没有可中断的运行回合）；`Runtime:CancelRejected`（明确拒绝）；`Runtime:CancelUnconfirmed`（尚不能确认中断请求是否送达）。后两者不宣称本轮已经结束。 |

既有 `threads.send` 的 200 联合结果不变，只加结构化 409；既有写防护 403 和通用 5xx 维持原映射。列表与快照复用原 `title` 字段。核对[桌面通用客户端](../../../../apps/desktop/src/api/orpc-client.ts)实际识别的共享路由、错误信封和可选字段，不改 UI。

例如：`PATCH /api/threads/t1/binding` 传 `{"projectId":null,"worktreeId":null}` 解除绑定。取消返回 `{"runId":"r1","status":"requested"}` 时，客户端继续读 Thread 快照或变化页，不显示为已取消。

## 5. 实施顺序与验收

| 顺序与落点 | 验证与放行条件 |
| --- | --- |
| 1. SQLite Schema／仓储与共享 workspace 契约 | 空库启动；旧库副本升级、重启和 `foreign_key_check`。确认旧 Thread／Run／回执／游标可读；登记后重启仍可列出同一 ID，分支／HEAD 等由 Git 现算。迁移或旧记录读回失败，不继续动真实库。 |
| 2. RuntimeHost、send store 与派发之前的准入；Thread 绑定、标题与路由 | 隔离 Host HTTP 冒烟：登记 → 列表 → 绑定 → 移走或拒绝访问 checkout → 新命令 409。通过 Provider 启动观察点核对该命令新增 session 打开／`turn/start` 均为 0；同时核对无新 Run、原历史不变，背景探测不计作本次发送。再核对已受理命令重放、重新绑定影响下一次 cwd、标题默认与显式更新可从列表／快照／事件读回。不能归属的 Provider 启动计数不算通过。 |
| 3. RunExecutor、取消仓储及路由 | 隔离 Host 先观察 `running`，再发取消。核对意图先落库、同租约调用一次、ACK 时仍未确认、匹配终态后读回 `cancelled`。用可控入口核对拒绝／失联、自然结束竞态、重复调用与旧事件隔离；缺少可观测入口的场景明确标为未验证。 |
| 4. 根目录回归 | 分别运行 `pnpm run check` 和既有 `pnpm test`，报告实际结果、失败和未覆盖项。HTTP 冒烟与真实 Codex 中断证据分列；完整桌面链路由 M1.2 flow 单验收。 |

**Test Selection**：现有套件原样回归。若另获测试写入授权，仅补三组：① 旧库升级和线程字段保留；② 已失效槽位的新命令零 dispatch、同命令回执重放；③ 可控中断 ACK／终态、拒绝／失联、重复取消及旧租约／旧事件。未获授权不新增、修改或删除测试文件，不能复现的竞态报告证据缺口，不把既有套件通过当作这些新增路径的证据。

## 6. 本机验证结果

候选：`feat/issue-55-project-worktree-cancel` 的未提交实现，基线 `e5f3a0bd`。证据在本机 `artifacts/issue-55/run-gmAITT/`。

| 顺序 | 结果 | 本机证据 |
| --- | --- | --- |
| 1. `pnpm run check` | 通过：conventions、lint、knip、typecheck、build、11 张 guidance 卡；桌面构建有大分块提示。 | `check.log` |
| 2. `pnpm test` | 9 个既有测试文件，65 个用例全部通过；测试文件未变更。 | `test.log` |
| 3. 隔离 Host HTTP | 空库启动、旧库备份副本升级并重启，`foreign_key_check` 无违规。无效槽位返回 409：0 新 Run、0 会话启动、0 `turn/start`。已受理命令仍可重放；派发前失效保留回执且不建 Attempt。绑定切换保持旧快照，标题可从列表、快照、事件读回。 | `http-smoke.log` |
| 4. 真实 Codex 0.172.0 | Run `f44cb0ba-499f-4429-9231-e77cfe2b8d64` 先为 `running`。取消返回 200 `requested`；游标 9 落意图，10 记 ACK，11 观察同一回合 `interrupted`，12 更新 Run 为 `cancelled`；重复取消读回 `cancelled`。 | `codex-cancel.log` |

可控 Provider 另证实：启动 ACK 与原生活动事件之间不提前投递；重复取消不中断第二次；RPC 超时或 HTTP 断开不撤销意图；原生拒绝、事件 EOF 和自然完成保留各自结果；旧回合事件不污染新 Run。真实 Codex 首次检查捕获了提前中断的 `no active turn to interrupt`，修复后按表中顺序复验通过。

待监督评审。本轮不提交、不推送、不建 PR；桌面完整用户闭环由 M1.2 flow 单验收。
