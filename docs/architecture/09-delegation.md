# 09 委派与执行

本篇维护协作委派的 **委派工具、真实参数纠错、动态目标协商、两步权限与工作区隔离、文件可读性与模型理解边界、取消回收与生命周期通知**（M1.7 已交付核心底座），以及 **执行预设、Crew 与成员复用**（M1.8 已交付，M1.9 R1–R6 已完成 SQLite v15 结构化存储、解析拆层与 Crew CRUD 收口）。
[编排器总览](09-orchestrator.md) · [协作与成果](09-collaboration.md) · [验收矩阵](09-subagent-matrix.md) · [MCP 源码入口](../../apps/server/src/mcp/orchestration-handlers.ts)。

![成员委派完整流程：预设发现、派发与按键查账、权限与工作区隔离、异步结算通知、按原运行读取与单库 CAS 取消](diagrams/member-delegation.png)

[放大 SVG](diagrams/member-delegation.svg) · [Mermaid 源](diagrams/member-delegation.mmd) · [核心图示总览](diagrams/index.html)

## 1. 进程与资源原语：去角色白名单、可配深度与诚实错误码

根线程默认启用 Workloom 可追溯协作（`collaborationEnabled: true`），简单单人问题由主 Agent 直接答复而不自动建队；用户自然请求分工或显式点名时直接经 `agent_spawn` 委派，无需额外配置开关、审批或关键词强制派发。显式传入 `collaborationEnabled: false` 时收窄为 `root`（仅 5 项底稿/读线程/交接工具，拒绝 `agent_spawn`）；托管直属子线程保持 `board`（仅 3 项底稿/自身历史工具，遵守 `max_depth = 1`）；只读上限继续按两步强制边界约束子成员。Codex 适配器启动时显式禁用原生 `features.multi_agent` / `features.multi_agent_v2`，确保委派不旁路至不可追溯的驱动内部子代理。见[会话范围](../../apps/server/src/mcp/mcp-session-registry.ts)与[底稿授权变化](../work/m1.8-f5-c-working-board.md)。

### 11 个 Host MCP 工具契约（当前实现）

| 工具名 | 挂载范围 | 必填与核心参数 | 职责与权限边界 |
| --- | --- | --- | --- |
| `agent_targets` | 协作父线程 | `{ instanceId?, model?, offset? }` | 按父 Run 权限上限实时发现可用实例、分页模型列表（空参返回各实例与前 3 模型；传 `instanceId` 每页 20 个并返回 `nextOffset`）与单模型选项（`{ instanceId, model }`） |
| `agent_presets` | 协作父线程 | `{ view?, crewId?, presetId? }`（`view`: `"catalog"`\|`"crew"`\|`"preset"`） | 只读发现当前项目可见范围内的执行预设与 Crew 目录（空参或 `"catalog"`）、按 `crewId` 展开 Crew 引用（`"crew"`）及按 `presetId` 读取单项预设详情（`"preset"`）；仅用户可写配置，越界预设不泄露名称或归属 |
| `agent_spawn` | 协作父线程 | `prompt`；可选 `presetId`、嵌套 `target: { instanceId, model, options? }`、`isolation`（`shared`\|`worktree`）、`runtimeMode`、`interactionMode`（`default`\|`plan`）、`refs`、`requestKey`、`role`、`title` | 异步派发托管子线程（支持 `presetId` 并按 `explicit > preset > inherited` 解析，先按原请求身份查重，冻结请求/预设版本快照与实际 Run/Attempt 及逐项 Skill 回执，省略 `target` 与 `presetId` 时继承调用方配置）；立即返回短句柄及 `readResult` 调用示例，不阻塞等待 |
| `agent_ps` | 协作父线程 | `{ requestKey?, handle?, delegationId?, boundRunId?, includeTerminal? }` | 丢回执后用原 `requestKey` 在当前父线程精确[查账](../../apps/server/src/runtime/DOCUMENTATION.md#mcp-目标发现与结果读取)，跨 Run 有效，默认含终态，其他条件取交集。按键未命中时只复核父级权限，命中时仅检查该成员的归属和续问资格。无键仍查询任务列表与状态：短句柄、请求/实际目标、有效 `runtimeMode`、`canFollowUp`/`readOnly`、`checkout`、过滤后的非敏感 `pendingRequests`、`consumptionState`、`resultReady`、`elapsedMs`（不返回正文） |
| `agent_read_result` | 协作父线程 | `handle`；可选 `boundRunId` | 按短句柄（可选限定原运行）读取该次委派正文、引用或失败原因；MCP 读取写入 `readAt`/`readByRunId`，不阻塞等待 |
| `agent_follow_up` | 协作父线程 | `childThreadId`、`commandId`、`prompt`；可选 `deliveryMode`，插话可用 `expectedRunId` 指定目标运行 | 向托管子线程追加指令或返工，排队可暂时无 Run，插话投给活跃 Run，不覆盖旧成果；复用 L0 排队/插话与 `commandId` 幂等 |
| `agent_read_thread` | 协作父线程 | `threadId`；默认按 `offset`、`limit` 查 Run；`view: rounds` 用 `beforeInputId`、`limit`；`view: input` 指定 `inputId` | 只读当前线程或授权直属子线程。按轮列出未投递输入和送达顺序，按需展开本地指令与对应原生消息；返回前重验权限，缺失标明缺口 |
| `agent_answer` | 协作父线程 | `handle`、`boundRunId`、`attemptId`、`requestId`、`answers: [{ id, values }]` | 仅回答 `agent_ps` 中暴露的非敏感 `user_input` 普通提问；拒绝原生审批与 `isSecret` 敏感问题，拒绝重复问题 `id` |
| `agent_kill` | 协作父线程 | `handle`；可选 `reason` | 显式取消指定托管委派，与桌面用户取消走同一 Host CAS 路径；停止父生成不触发此操作 |
| `agent_record_disposition` | 协作父线程 | `handle`、`disposition`，可选 `note` | 直属委派待评审、采用或拒绝；读取与技术消费不代表采用 |
| `board_read` | 普通线程、直属子线程、协作父线程 | `{ blockId?, after? }`（互斥） | 只读当前线程（或所属父线程）共享工作底稿：空参取授权目录与输入定位，`blockId` 读单块正文，整数 `after` 按游标取增量与 `removedBlockIds`；不触发唤醒，撤权后拒绝读取受限来源 |
| `board_write` | 普通线程、直属子线程、协作父线程 | 必填 `requestKey`、`title`、`markdown`、`kind`；可选 `blockId`、`baseRevision`、`visibility`、`memberThreadIds`、`sources` | 按 `blockId`+`baseRevision` 条件更新或新建共享工作底稿（支持多块并发合并、同块冲突返回最新修订重读、`requestKey` 去重）；子线程不可改写他人贡献，历史决定只读，写入不触发父唤醒 |

### 真实参数纠错、静态前缀与鉴权（当前实现）

- **统一纯 Zod 校验与严格纠错提示**：全部 11 个 Host MCP 工具均由 [orchestration-tools.ts](../../apps/server/src/mcp/orchestration-tools.ts) 声明 JSON Schema 描述符，并在 [orchestration-handlers.ts](../../apps/server/src/mcp/orchestration-handlers.ts) 与 `@workloom/contracts` 中统一使用纯 **Zod** 校验（已退役 Effect Schema）。其中 `agent_targets`、`agent_spawn`、`agent_ps`、`agent_read_result`、`agent_presets`、`board_read`、`board_write` 及 `agent_read_thread` 的 `view: "rounds"`/`"input"` 分支使用 `z.strictObject` 拒绝多余字段，`agent_answer`、`agent_kill`、`agent_follow_up` 与 `agent_read_thread` 默认分支使用 `z.object` 校验；`agent_spawn`、`agent_ps`、`agent_read_result`、`agent_targets` 与 `agent_presets` 遇非法参数（如传入已废弃 `writeScope`、把 `instanceId`/`model` 平铺到顶层、用 `delegationId` 替代 `handle`、或 `agent_targets` 混传 `model` 与 `offset`）直接返回 `invalid_arguments`、首错字段路径 `field` 及调用提示 `hint`，绝不静默转换或按默认权限执行。
- **静态前缀与 Schema 校验**：工具顺序与定义在会话内保持稳定。[assertOrchestrationToolSchemas](../../apps/server/src/mcp/orchestration-tools.ts) 在启动时校验输入根节点为对象、数组显式声明 `items` 等结构要求，不按单工具或总表的字节数拒绝启动。工具变更后，在目标驱动上验证工具可见且可调用。会话间不共享可变全局工具表或通知路由。
- **动态调用鉴权**：每次委派调用经会话令牌在服务端核验当前活跃 `(parentThreadId, parentRunId, providerSessionId, instanceId)` 及根会话协作开关，不信任模型自报身份；短句柄仅在所属父线程内有效；后续消费 Run 以自身身份验权。

### 动态目标协商与诚实错误码

`agent_targets` 与 `agent_spawn` 均基于实时实例快照与适配器 `getCapabilities()` 动态裁决（[orchestration-facade.ts](../../apps/server/src/runtime/orchestration-facade.ts)）：
- 停用、未安装、未就绪、无模型、能力不可读或无满足父权限上限的运行模式时，列表如实返回 `available: false` 与 `unavailableReason`；
- `agent_spawn` 显式校验目标适配器存在、父适配器 `supportsMcpConfig && mcpToolsReachable`、模型与全部显式 `options` 精确匹配（绝不静默换模或丢弃选项）。遇到能力缺口返回明确错误码：
  - `driver_not_registered`：目标驱动未装配；
  - `mcp_unavailable`：父模型无法调用 Host MCP；
  - `model_unavailable`：目标模型或显式选项不可用；
  - `invalid_arguments`：参数不符合 Schema 或包含禁止字段；
  - `scope_not_enforceable`：请求模式超出父级上限，或目标适配器无法强制执行（如不支持只读禁写）；
  - `artifact_unreadable`：移交的 `refs` 文件不存在、越界、符号链接逃逸或进程无读权，或已完成任务结果正文缺失；
  - `slot_or_depth_limit`：超出根会话活跃并发槽位或 `max_depth = 1` 限制；
  - `skill_missing` / `skill_unreadable` / `preset_missing` / `preset_forbidden`：请求的 Skill 或预设在真实目标目录或当前项目可见范围内缺失、不可读或越界（越界预设不泄露名称或所属项目）；
  - `caller_not_authorized` / `not_found` / `request_key_conflict`：调用者失权、句柄/运行不匹配或同 `requestKey` 异载荷冲突。
- **多段 MCP 错误兼容响应（[orchestration-mcp-server.ts](../../apps/server/src/mcp/orchestration-mcp-server.ts)）**：工具错误保持 `isError: true`；`content[0].text` 始终保留与严格旧消费者兼容的原始 JSON（派发错误为精确 `{ code }`，`invalid_arguments` 保留 `field` 与 `hint` 语义）；当目标复核附带 `diagnostics` 时，额外追加第二段可读 JSON 文本 `content[1].text`，承载 `code`、目标复核新增的 `hint` 与完整 `diagnostics`（含 `cwd`、各条问题 `code`/`sourceCode` 原码/`item`/`message`/`repairAction`/`repairPath`、有效选择 `resolvedSelection`/`resolvedPolicy` 与 `canAgentReselect`，并保留脱敏边界）。

## 2. 交接材料与条件更新取消

### 跨模型通用介质：文件可读性与模型理解严格分开

- **通用介质**：跨成员、跨厂商交接一律以**纯文本 `prompt` + 工作区相对路径 `refs`**（代码、Diff、文档、截图路径）传递，严禁把某驱动私有 `sessionId` 当跨厂商接力依据。
- **文件可读性 ≠ 模型理解（重要边界）**：`agent_spawn`（[orchestration-facade.ts](../../apps/server/src/runtime/orchestration-facade.ts)、[delegation-kernel.ts](../../apps/server/src/runtime/delegation-kernel.ts)）先经 **Stage 1 `resolveExecutionSpec`**（[target-resolution.ts](../../apps/server/src/runtime/target-resolution.ts)、[provider-availability.ts](../../apps/server/src/runtime/provider-availability.ts)、[permission-policy.ts](../../apps/server/src/runtime/permission-policy.ts)）校验参数、可用实例/模型与两步权限边界，若请求 `isolation: "worktree"` 会**先在数据库事务外准备锁定态隔离工作树**（[workspace-git.ts](../../apps/server/src/runtime/workspace-git.ts)），再按**真实目标工作目录**调用 **Stage 2 `verifyWorkspaceContext`**（`verifyDriverSkills` 与 `verifyWorkspaceRefs`，见 [target-resolution.ts](../../apps/server/src/runtime/target-resolution.ts)、[workspace-skills-refs.ts](../../apps/server/src/runtime/workspace-skills-refs.ts)）重验所请求 Skill 与 `refs`（核验 `refs` 为相对路径、经 `realpath` 后仍在目标根内、`stat.isFile()` 且本机 `R_OK` 可读；前置校验或受理失败时在事务外尝试回滚隔离检出并返回对应错误码与诊断）。随后调用 `recheck` 重验调用者并经 `kernel.admit` 执行**数据库单事务受理**（核验深度/槽位上限、登记工作树槽位/子线程与 `queued` Run），**事务提交后立即 `wake()` 唤醒后台调度**；Git 工作树解锁或回滚均在**数据库事务外**执行（[orchestration-facade.ts](../../apps/server/src/runtime/orchestration-facade.ts)、[workspace-git.ts](../../apps/server/src/runtime/workspace-git.ts)）——受理成功后的 `unlock` 失败仅记警告、不回滚数据库受理，失败或幂等重放触发回滚时若工作树 `HEAD`/分支已变或存在脏改动则仅解锁并**保留现场**（不保证无条件删除回滚）。因提交后即唤醒调度，MCP 短句柄回执与后台异步认领并发推进，不承诺回执必然先于异步认领。**文件系统可读只证明文件能被读取，不自动证明目标驱动或模型能理解图片、PDF 或其他二进制多模态内容**——多模态理解能力须对照目标模型能力单独确认，不可混为一谈。

### 单库条件更新取消与锁外清理（M1.7 已实现）

1. **停止父生成（Stop）≠ 取消子委派**：停止父级当前回合仅中断父 Turn，活跃子任务继续运行并把结果排回原父线程；仅显式 `agent_kill` 或用户在界面取消指定委派才终止该任务。
2. **单库 CAS 唯一裁决**：在 `host-state.db` 内按委派、绑定 Run、有效 Attempt 与当前非终态做条件更新（覆盖排队、启动、运行、阻塞、恢复中与等待重启续跑；不跨线程比较 `seq`）。取消胜出后立即写 `cancelled`、作废未派发的启动/续跑/唤醒并撤回未决待办。子进程异常退出按失败/中断记录，不冒充显式取消。
3. **迟到回执不复活终态**：成功结算仅在原 `(bound_run_id, attempt_id)` 仍可完成时生效；取消后迟到成功仅写入 `delegation_audit_events`，不唤醒父线程，重启不复活；成功先落账则后到取消返回已结算状态，不抹去原报告。
4. **锁外回收与线程删除清理**：SQLite 事务提交释锁后，Host 再中止托管子进程树并回收本次登记的临时资源，保留已完成文件与兄弟任务；无挂起工作的独占会话可释放；删除线程时同步取消关联委派、关闭会话并清理未交付通知；Host 重启扫描未完成回收记录做幂等补清理。

## 3. 权限两步强制边界与运行隔离

- **两步强制执行（[ADR 0027](../decisions/0027-delegation-readonly-enforcement.md) · [ADR 0028](../decisions/0028-delegation-runtime-mode.md)）**：
  1. 先计算有效权限上界：**父 Run 权限 ∩ 项目/环境约束 ∩ 本次委派请求**（预设、角色与 Skill 均不扩权；省略 `runtimeMode` 时在父上限内取目标支持的最高档，显式指定则不得静默降档）；
  2. 再映射到目标适配器能**真实强制执行**的模式与工具集。若目标适配器无法强制落实（例如无法强制禁写却请求 `read-only`，或尝试传递当前接口不支持的窄目录写授权），直接返回 `scope_not_enforceable` 拒绝，绝不靠自然语言提示或“不弹窗”假装隔离。
- **结算与目录变化解耦**：共享目录可能同时存在父线程或用户的合法修改；Host 只按绑定 Run 与 Attempt 结算结果，不以目录指纹归因只读审查成员越权。
- **工作区写入隔离与异步写互斥时机**：
  - **受理与写互斥分离**：`agent_spawn` 受理阶段仅做参数/权限/Stage 1 `resolveExecutionSpec`/隔离检出/Stage 2 `verifyWorkspaceContext`（`verifyDriverSkills` 与 `verifyWorkspaceRefs`）/槽位与深度校验并在数据库单事务内写入 `queued` 子 Run；提交后 `kernel.admit`（[delegation-kernel.ts](../../apps/server/src/runtime/delegation-kernel.ts)）立即 `wake()` 唤醒后台调度，与返回 MCP 短句柄并发推进（不承诺回执必然先于异步认领），而**单活跃写 Run 互斥**在后台调度器异步认领（`claimNext` / `canClaimCheckout`，见 [execution-store.ts](../../apps/server/src/persistence/runtime/execution-store.ts)）时执行，不在受理期同步阻塞。
  - **共享检出（默认）**：子成员可见父目录当前未提交修改；同一规范化目录内由异步认领时的**单活跃写 Run 互斥**保证至多 1 个活跃写 Run，竞争失败保持 `queued`，不报权限错、不暂停队列；只读任务与其他目录并行。不对外部 CLI 承诺物理代次拒写（见 [04 协作与并发](04-collaboration.md)）。
  - **独立工作树（`isolation: "worktree"`）**：在 `agent_spawn` 校验 `refs` 前即在事务外从父目录当前 `HEAD` 创建锁定态独立检出（忽略普通新工作树的远端起点偏好，不夹带父未提交/未跟踪编辑），再于数据库受理事务内同批登记工作树槽位、子线程与首次执行上下文。数据库事务外的 Git 解锁与回滚独立于受理事务（[orchestration-facade.ts](../../apps/server/src/runtime/orchestration-facade.ts)、[workspace-git.ts:105–116](../../apps/server/src/runtime/workspace-git.ts)）：受理成功时 `unlock` 失败可仅记录警告而不撤销数据库受理；前置失败或幂等重放触发回滚时，仅在工作树仍处于原 `HEAD`/分支且干净时删除检出与分支，若工作树已被修改则仅解锁并**保留现场**，不保证无条件回滚。经 `agent_ps` 的 `checkout` 字段定位 `root`/`branch`/`head`。差异审阅、合并与冲突裁决归交付责任人，Host 不自动合并或删除。
- **受托资源归属**：结束、失败或取消仅释放本次登记的托管资源，不关闭用户自有服务。

## 4. 生命周期信号与父级通知

- **确定性物理信号**：子成员进入 `completed`、`failed`、`interrupted`、`cancelled` 或 `blocked`（等待提问或审批）时，Host 立即向桌面发布状态事件，并按规则向父线程排队通知（普通提问与终态结果走父线程 `thread_inputs` 队列；严禁用 `steer` 强插活跃或待审批父 Turn）。
- **过时唤醒自动撤回**：若 `blocked` 对应的提问/审批已被用户答完或撤回，Host 自动撤销尚未派发的父唤醒通知。
- **只报事实、不擅替重试**：Host 不暗中替父级换模型或重试业务任务，由父级或用户决定续问、重派或取消；动态用量与状态观测不写入静态前缀，不为刷新额外唤醒模型。

## 托管任务与原生成员

- **M1.7 已交付核心**：全部委派统一走 Host 托管子线程（单 Host、`max_depth = 1`，账本保留 `depth` 接缝），默认纯异步返回短句柄、不设 45 秒阻塞等待，支持自主分工与主输入区 `@` 点名、多轮追问、共享/隔离工作区、合并唤醒与重启回收。
- **后续按需延后项（不属 M1.7–M1.9 必做）**：驱动原生成员投影与强引用停止（`A2`/`A3`/`B4`）、外部工作流分组（`A4`）、跨环境远端派发（`C13`）与多层嵌套收敛（`D4`/`D5`）。

## 只读委派与结果回传

M1.7 只读复核路径作为上述通用委派的特例完整保留：主输入区统一通过 4 类内联 `@` 胶囊（`preset` / `crew` / `child_thread` / `target`，以 `promptFragments` 为单真值，不再保留早期顶部 `@Agent` 独立横幅或 `GET /api/delegation-targets` 端点）指定裸模型目标或预设（裸模型 `target` 仅指定实例与模型，档位由主 Agent 经 `agent_spawn` 的 `target.options` 或预设指定），主 Agent 显式传 `runtimeMode: "read-only"`，Host 核验驱动可强制禁写后预留槽位并异步启动独立上下文子线程；结束后经条件结算向父线程队列写入结果短指针，主 Agent 调 `agent_read_result({ handle, boundRunId? })` 按原绑定读回正文与引用。详细消费核销与采纳边界见 [09 协作与成果 · 消费与采纳](09-collaboration.md#消费与采纳)。

## 执行预设与计划派发

*（M1.8 已交付 `shipped` · [预设与重试](../work/m1.8-f2-c-execution-presets.md)、[点名与重验](../work/m1.8-f3-c-target-resolution.md)和[请求键查账](../work/m1.8-f6-b-request-key.md)已落地；[自主交付长路径实机项](../work/m1.8-f6-plan-dispatch.md)承接至 [A2](../milestones/A2.md)；M1.9 R1–R6 已收口 SQLite v15 结构化存储、解析拆层与 Crew CRUD）*

| 对象 | 维护与生效边界 |
| --- | --- |
| **Agent Preset（执行预设）** | Host 按稳定 ID 保存名称、职责描述、实例、模型、档位及选项，可附 Skill 引用、补充提示词与资料引用。描述供选人，提示词供执行。既可开主线程，也可用于一次委派；不保存会话、授权、租约或凭据 |
| **Crew（常用组合）** | 稳定 ID、名称、用途描述和预设 ID 列表。不复制职责、不关联子线程、不规定执行顺序、调度或权限。可选子集或临时混搭，引用失效时提示修复，不按同名补绑 |
| **执行事实** | Host 按任务绑定 Run/Attempt，保留发起选择、实际目标与[方法采用记录](02-runtime-and-providers.md#本次任务采用记录)；修改或删除预设不影响在途与历史任务 |

**管理与发现。** 只有用户能创建、修改或删除配置。父 Agent 按需通过只读工具先列出可见项的 ID、名称和描述，再展开 Crew 引用，最后读取所需预设。缺失或失效时给出可跳转的配置入口和操作说明，不代用户保存。Host 按当前访问范围过滤，引用不扩大私有资料的可见性。

**调用。** 不逐轮注入目录，不为每个预设注册工具。沿用 M1.7 直接委派，由 `agent_spawn` 可选传入 `presetId`，Host 先按原请求 `requestKey` 判重，再按真实项目可见范围与真实目录解析并冻结本次选择、版本快照和实际 Run/Attempt 采用回执；发现能力单列 `agent_presets` 只读工具，不改变 `agent_targets` 的分页语义。内部沿用 MCP 或驱动原生工具；面向脚本的 Host CLI 可另行提供，不要求适配器改走 CLI。

当前父 Run 的输入限定新派发和续问。队列采用最后一次编辑的点名，手动或重启续跑沿来源 Run 延续同一请求，普通新消息独立选择。整组 Crew 使用消息受理时冻结的成员 ID，临时子集只使用本条选中的预设。回合重试要求原整组成员和顺序不变；旧标记没有成员列表时须重新选择，不能用当前 Crew 补齐历史。预设与独立模型目标可以分别派发，不能把后者用作前者的覆盖参数。

点名已有成员时，父 Agent 只能按列出的 `childThreadId` 续问；混合点名其他预设或模型不扩大续问范围。只点名新建目标时，允许继续追问为该请求新建的子线程。用户直接更正其他成员不改变父 Agent 的点名范围。没有点名时仍允许自主分工与续问。未受理的自主请求在同一父 Run 内沿用 `requestKey` 重选，采用记录保留被拒目标与原因；已受理请求不能换人。

在授权范围内，本次显式覆盖优先于预设，其次才是能力继承或项目默认。受理前按目标环境与真实工作树[重验目标与 Skill](02-runtime-and-providers.md#委派目标与方法重验)。按计划与直接委派使用同一路径，见[交付验收](05-project-management.md#从计划派发开发)。

## 成员索引与复用

*（M1.8 · [成员目录](../../apps/server/src/persistence/runtime/member-projection.ts)与[实页接线](../../apps/desktop/src/components/workbench/managed-conversation.tsx)已实现；[换回合与投递证据](../work/m1.8-f4-b-member-reuse.md)）*

子 Agent 为本次任务启动，不建跨父线程成员池。任务结束后可在原子线程发起新任务和新 Run，不复用旧任务身份。仅在当前父线程有权访问的委派账本上按 `childThreadId` 归并目录，再按任务、绑定 Run 与 Attempt 展开历史，回答“找谁”与“哪次查了什么”（不按预设名、模型或角色猜身份，不建第二套成员状态）。同一问题延伸或返工优先续问原成员（受理前重验权限、目录与目标，不可续用说明原因）；独立复核另开干净上下文；用户直接进入子线程纠正只影响该线程，父线程按权查看更新，全局取舍回主线程决定。
