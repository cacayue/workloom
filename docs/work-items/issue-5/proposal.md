# Run 构建讨论

首跑任务材料 · [Issue #5](https://github.com/cacayue/workloom/issues/5)

首跑以真实 Codex 回合为验收对象。用户发送一次，Host 持久化一个 Run。执行期间刷新页面后，用户继续看到同一个 Run 的状态和可读取的输出，Codex 启动次数仍为一次。

## 模型与所有权

| 对象 | 所有者 | 记录内容 |
| --- | --- | --- |
| Thread | Host | 对话标识、当前项目和 WorktreeSlot 引用，关联多个 Run。项目和槽位均可为空。 |
| [Project](../../../packages/contracts/src/workspace/project.ts) | Host | 稳定 ID、名称、规范化根目录、可空的仓库身份和状态。新建后为 `active`，归档后为 `archived`。 |
| [WorktreeSlot](../../../packages/contracts/src/workspace/worktree-slot.ts) | Host | 稳定 ID、所属项目 ID、checkout 路径及只读属性。 |
| `WorktreeSlotView` | Host | 查询时附加 Git 返回的分支、HEAD、`locked` 和 `prunable`。Git 元数据不可解析时，`git` 为 `null`。发送前复核 checkout 和写入权限。 |
| 命令回执 | Host | 在授权作用域内保存 `commandId`、载荷指纹和 `runId`。 |
| Run | Host | 一次受理的执行意图。保存 `runId`、`threadId`、受理时间、执行状态与结果。 |
| Attempt | Host | Run 下的一次实际派发尝试。保存 `attemptId`、`runId`、实际 Provider、派发时间、尝试状态，以及可空的原生回合引用与最后观察（不镜像正文；首跑不建独立 `1:N ProviderTurn` 表）。 |
| 原生会话与回合 | Provider | 保存原生对话历史并报告回合结果。Host 根据 Attempt 关联读取可用历史。 |

一个 Project 可登记多个 WorktreeSlot。Thread 同时最多绑定一个 WorktreeSlot，Host 校验槽位归属所选项目。一个 Thread 可以有零个或多个 Run，由 `Run.threadId` 关联。Host 受理发送时通过 Thread 读取并校验当前绑定。历史执行环境需要从派发记录追溯，不能用 Thread 当前绑定推断。

一个 Run 可以有零个或多个 Attempt，由 `Attempt.runId` 关联。准备失败时可以没有 `startedAt` 和 Attempt。首跑每个 Run 最多派发一次。后续同一执行意图下的显式重试可追加 Attempt。用户新发送的消息使用新命令并创建新 Run。[Run 契约](../../../packages/contracts/src/runtime/run.ts) · [Attempt 契约](../../../packages/contracts/src/runtime/attempt.ts)

Run 与 Attempt 共用 [ErrorInfo](../../../packages/contracts/src/shared/error.ts)。参考 [ABP 的异常处理](https://abp.io/docs/latest/framework/fundamentals/exception-handling)，Host 在边界将已知失败映射为稳定的命名空间错误码，例如 `Runtime:WorktreeUnavailable`，并提供可安全展示的 `message`。客户端按错误码识别失败，原始异常与堆栈由 Host 日志记录。统一转换随 Host 运行入口实施。

## 项目、分支与 worktree 准备

1. **新建或打开项目。** 用户可以登记本地目录、克隆已有仓库，或从空目录新建项目。空目录可以先登记为非 Git 项目。需要创建隔离分支和 worktree 时，先经用户确认初始化 Git 并建立初始提交，供后续选择基线。
2. **选择 checkout。** 新建 Thread 时默认复用所选项目的当前 checkout。需要隔离写入时，用户选择基线和任务分支名。Host 解析基线提交，核对分支名和目标路径，从该提交创建分支及关联 worktree。Host 回读实际路径、分支和 HEAD 后，将其登记为该项目的 `WorktreeSlot`。分支或路径冲突时提示用户选择，保留已有资源。
3. **确认后绑定。** Thread 保存 `projectId` 和 `worktreeId`。无项目时可以直接对话。中途绑定项目或更换槽位时保留同一 Thread 和历史，新绑定从下一次发送生效。创建中途失败时保留草稿，显示失败步骤及已创建的资源。重试前核对资源归属和实际状态，只补做未完成的步骤。

Composer 展示项目、worktree、Host 从 checkout 读取的当前分支，以及所选权限模式和 Host 核定的有效范围。每次发送时，Host 复核绑定、checkout 和权限。槽位失效或不可访问时拦截发送并提示重选。Run 记录本次采用的项目、checkout、可取得的分支和 HEAD，以及有效授权范围。`Full access` 仅表示本回合授权上限，实际执行仍按动作复核权限。刷新读取原绑定与 Run，保留历史回合采用的上下文。

首跑复用已登记的 checkout，以真实只读 Codex 回合验证绑定和刷新恢复。项目登记、克隆、Git 初始化及隔离分支和 worktree 创建作为后续实施切片，单独验收创建、冲突提示与部分失败后的重试。

[项目与 WorktreeSlot](../../architecture/02-runtime-and-providers.md#项目选择与执行绑定) · [权限与恢复](../../architecture/02-runtime-and-providers.md#执行与恢复契约)

## 从受理到完成

1. **受理。** Host 校验 Thread、执行环境与权限。在同一事务保存命令回执、`queued` Run 和待派发记录，再返回 `runId`。同一授权作用域内，标识与载荷均相同的重发返回原回执。同一标识对应不同载荷时返回冲突。
2. **派发。** Worker 在事务提交后认领待派发记录，先保存 Attempt 和派发意图，再调用 Codex。收到启动确认后写入可取得的原生标识，并将 Run 推进为 `running`。准备阶段的确定失败可直接写入 `failed`。
3. **结束。** Attempt 记录派发尝试及可归属的原生回合观察，未确认结束不写原生结束时间。必要的 Host 后处理完成后，Run 才进入 `succeeded`。首跑若没有必要后处理，同一条可归属的完成通知可同时推进原生观察与本地编排。停止命令先记录请求，收到中断确认后才写 `cancelled`。如果派发回执丢失或重启中断且实际结果无法确认，按派发与结果通道证据显示“待核对”，原 Thread 暂停普通新发送（不写入 `unknown` Run 状态，也不自动重派），待取得可归属证据或经用户显式确认后再继续。
4. **重连。** 客户端按 Thread 读取 Host 快照，再从快照对应的游标接续更新。用游标补齐快照和订阅之间产生的事件。原生历史无法读取时显示缺口。刷新走只读恢复路径。

T3 将发送、持久化、Provider 启动和 Thread 订阅分开。其 Provider 回合完成后，Run 仍可进入 `waiting`。Workloom 借鉴回合结束与 Run 结束的时间边界，等待状态由本次所需动作决定。[T3 回合导读](../../../Reference/catalog/agent-runtimes/t3code/startup-to-codex-turn-completion.md) · [执行与恢复契约](../../architecture/02-runtime-and-providers.md#执行与恢复契约) · [事务与外部副作用](../../architecture/04-collaboration.md)

## 会话管理决策（切片 2）

**租约只控制派发权，不代表拥有原生对话。** 同一 Thread 同时最多有一个 Attempt 持有租约。释放租约保留活动连接，供下一次派发复用；重复释放旧租约不得影响后来持有者。审批与中断只查找该 Thread 上属于目标 Attempt 的活动连接；找不到或归属不符就失败，不新开连接。已受理命令的重放不受租约影响；忙碌时拒绝新命令，不排队。

**事件按原生回合关联，而非按到达时间归属。** 如果上一个回合的事件迟到，Host 不能仅凭当前租约把它记到新 Attempt 上。连接关闭也不改变既有历史的归属；历史与执行记录的事实源沿用 [ADR 0007](../../decisions/0007-knowledge-and-native-session-ownership.md)。

**模块按职责组织，不按 TypeScript 声明类别拆分。** 本切片保留 `session-manager.ts`：调用方从租约接口了解自己能做什么，管理器在同一模块内维护连接、锁与当前持有者。私有状态不导出。后续如果调用方因依赖实现产生循环，或某项策略能独立变化且不需共享可变状态，再沿该边界拆分；文件行数和消费者数量不是拆分条件。

### 实施验收（待验证）

| 场景 | 可观察结果 |
| --- | --- |
| 暂停首次创建连接，发起 Host 正常停机，再放行创建 | 停机完成时没有遗留连接；此前未完成的创建不能在停机返回后交出可用租约。用可控暂停点触发交错，不靠延时碰运气。 |
| A 占用时 B 尝试获取；A 释放、B 取得后，A 再次释放并请求控制 | 首次获取返回 `SESSION_BUSY`。旧租约不能解除 B 的占用；A 的控制请求失败，B 仍能控制，无额外连接被创建。 |
| B 接手后才消费 A 的末尾事件 | B 的输出和状态不受影响；有原生回合标识时，能核对事件属于 A。 |
| 同一 Thread 顺序发起两个真实只读 Codex 回合 | 两个 Run 各有关联的 Attempt，复用同一原生对话，原生回合标识不同；独立客户端能分别读回对应正文。 |

## 代码落点建议

沿用现有 `apps/server` 和 `apps/desktop`。共享契约位于仓库根 `packages/contracts`，现有 Run 类型仍是草稿。共享包导出版本化的命令、回执、快照和事件 Schema。SQLite 行结构和 Codex 原生报文分别由各自的实现持有。[目标代码边界](../../architecture/01-technology-stack.md#目标代码边界)

| 位置（建议） | 职责 |
| --- | --- |
| `packages/contracts/src/` | `thread.ts`、`run.ts`、`thread-protocol.ts` 定义公开标识、状态、历史可用性及传输契约。 |
| `apps/server/src/runtime/` | `thread-runtime.ts` 提供 `sendMessage`、`getThread`、`subscribeThread`。派发器认领待派发记录，调用 RunExecutor；执行器经已装配的 Adapter 启动回合并记录观察。 |
| `apps/server/src/persistence/` | SQLite 迁移和事务实现，持有 Thread、原生会话绑定、Run、Attempt、命令回执及 outbox。发送文本随待派发记录作为执行输入。 |
| `apps/server/src/providers/codex/` | `app-server-client.ts` 持有进程和协议通信。`codex-adapter.ts` 管理原生会话与回合、读取历史并转换事件。Pi 接入后用两个真实驱动验证共享接口，再评估是否独立成包。 |
| `apps/server/src/main.ts`、`transport/thread-rpc.ts` | 入口装配运行模块，传输模块校验 WebSocket 消息并调用运行入口。 |
| `apps/desktop/src/features/thread/` | 对话页提供时间线、输入和运行状态。客户端维护快照与游标，重连时建立订阅。 |

## 参考源码与实施顺序

| 切片 | 参考链路 | 交付结果 |
| --- | --- | --- |
| 1. 幂等受理 | T3 Code 的命令 Schema → RPC → `Orchestrator` → `EventSink` 事务 | 先落共享契约、SQLite 迁移和受理测试。相同命令返回同一 Run，事务只产生一条待派发记录。 |
| 2. 真实回合与读回 | `EffectWorker` → `CodexAdapterV2` 的 `turn/start` → `ProviderSessionManager` 接入输出 | 发起真实只读回合并关联原生标识。独立客户端读回同一 Run 和 Attempt，从原生历史获取可用正文。 |
| 3. 普通对话页 | `useComposerSend` → 客户端命令层。读回经 `subscribeThread` → 时间线 | 连续发送产生两个 Run，复用同一 Codex 会话。回复中刷新后恢复同一轮。 |

脚手架的浏览器及构建产物连通由 [#22](https://github.com/cacayue/workloom/issues/22) 验收。首跑完成后，按 #5 的里程碑分别验证 Host 中断后的对账、Pi 和工具入口。普通对话由 Host 注册 Codex 驱动即可使用，研发流程及 UI/UX 工作台可独立排期。

## 首跑验收与待议点

| 场景 | 可观察结果 |
| --- | --- |
| 在已有 worktree 上发起真实只读 Codex 回合，运行中刷新，快照与订阅之间产生事件 | 找回相同的 Thread、Run 和 Attempt。可核对项目、worktree、分支和本次有效授权。事件补齐一次，Codex 启动一次。 |
| 已绑定槽位失效后再次发送 | Host 拦截发送并提示重选。原绑定与历史 Run 仍可查看，Codex 不启动新回合。 |
| Host 已提交但客户端未收到回执 | 用原命令重发得到原 `runId`，Codex 启动一次。重用标识但更改载荷时收到冲突。 |
| 启动前准备失败 | Run 有明确失败原因，`startedAt` 缺省，Codex 启动次数为零。 |

发送准入、待核对投影与原生回合所有权已确定，见[运行架构](../../architecture/02-runtime-and-providers.md#发送原生回合与待核对)及[持久化与发送实施计划](../../dev-plan/archive/2026-11-26-issue-5-runtime-persistence/PLAN.md)。Host 进程中断后的接管与续跑由后续恢复验收覆盖，本轮讨论以页面刷新与命令重发为首跑边界。

切片 2 的传输层重构按 [Codex app-server 客户端执行计划](../../dev-plan/archive/2026-11-24-issue-5-codex-client-refactor/PLAN.md)实施。
