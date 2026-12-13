---
type: dev-plan
issue: 339
related_issues: [340]
milestone: M1.7
track: host-mcp-and-driver-mount
status: active
code_status: implemented
verify_status: passed
prs: [341]
created_at: 2026-12-13
updated_at: 2026-12-13
---

# M1.7 F2 · Host 本地 MCP 骨架与跨驱动只读挂载实施计划

## 目标边界与授权

- **对应本地工作项（已获授权）**：
  - 切片 1（先行）：[F2-A · Host 本地 MCP 骨架、实时鉴权、能力三分与前缀防漂移](../../work/m1.7-f2a-host-mcp-skeleton-and-capabilities.md)（`#339`）
  - 切片 2（依赖 F2-A）：[F2-B · 跨驱动 MCP 挂载与只读能力矩阵逐一实证](../../work/m1.7-f2b-driver-mcp-mount-and-readonly-verification.md)（`#340`）
- **明确不做（Non-Goals）**：
  - 不引入 `tool_search` / `call_tool` 通用代理，不实现 `msg_send` / `msg_read` 通用信箱，不接入 M2 知识工具；
  - 不新增 `packages/contracts` 跨进程 oRPC/SSE 控制面路由与 `OrchestrationFacade` 桌面端暴露（归 F3）；
  - 不修改 `apps/desktop` 任何 UI 代码（归 F4）；
  - 不在共享驱动抽象（`packages/provider-core` 或 `apps/server/src/providers/acp/`）中塞入单一 CLI 的私有绕过补丁；
  - 不靠自然语言提示词、审批模式或独立 Worktree 冒充强制禁写。
- **4B 定向写测授权（已获用户批准）**：
  - `F2-A`：
    - `apps/server/src/mcp/__tests__/orchestration-mcp-server.test.ts`（JSON-RPC 2.0 握手、`tools/list` 固定 4 工具与 `<500B` 合规 JSON Schema 校验、跨会话 token 隔离、`(parent_thread_id, parent_run_id)` 实时鉴权、子运行不可派生、`agent_spawn` / `agent_ps` / `agent_read_result` / `agent_kill` 异步契约与错误码映射）
    - `apps/server/src/runtime/__tests__/mcp-session-prefix.test.ts`（普通对话零挂载 INV-02、协作父会话静态前缀冻结、重连按指令指纹去重、动态内容 append-only）
  - `F2-B`：
    - `apps/server/src/providers/__tests__/delegation-driver-mount.test.ts`（三驱动能力矩阵校验、`Codex` 协作挂载不污染暖池、`Pi` 只读策略 fail-closed 与扩展工具桥接、`Antigravity` 未证禁写诚实返回 `scope_not_enforceable`）

## 设计与分析索引

- 里程碑验收口径：[docs/milestones/M1.7.md](../../milestones/M1.7.md#f2-host-mcp-and-driver-mount--host-本地-mcp-骨架与跨驱动只读挂载)
- 架构规范：
  - [docs/architecture/09-orchestrator.md](../../architecture/09-orchestrator.md#1-进程与资源原语去角色白名单可配深度与诚实错误码)
  - [docs/architecture/09-orchestrator.md](../../architecture/09-orchestrator.md#3-权限两步强制边界与运行隔离)
  - [docs/architecture/02-runtime-and-providers.md](../../architecture/02-runtime-and-providers.md#能力协商)
- 避坑清单：[docs/lessons/engineering/orchestration-mcp-readonly-and-lifecycle-pitfalls.md](../../lessons/engineering/orchestration-mcp-readonly-and-lifecycle-pitfalls.md)
- 上游调研证据（非规范性）：[三仓编排器源码调研](../../refs/2026-12-13-peer-orchestrator-architecture-survey/README.md)（重点吸收 T3 Code 会话准备期本地 MCP 与按驱动原生接入、CodeG 区分协议接受与模型可达、Orca/T3 的 Schema 字节预算与前缀一致性检查）

## 开发前检查

1. **归属与模块化边界**：
   - **契约层（`packages/contracts`）**：仅扩展 `ProviderCapabilities`（`packages/contracts/src/provider/provider-session.ts`），把原本单一的 `canEnforceReadOnly` 扩充为三项独立只读/协作能力声明，并定义标准协作错误码常量（`driver_not_registered`、`mcp_unavailable`、`scope_not_enforceable`、`artifact_unreadable`、`slot_or_depth_limit`）。
   - **驱动抽象层（`packages/provider-core`）**：仅在 `ProviderOpenSessionInput`（`packages/provider-core/src/session/session-types.ts`）增加可选只读的 `orchestrationMcp?: ProviderOrchestrationMcpMount` 与 `staticInstructionBlock?` 描述，保持普通会话零字段、零挂载（INV-02）；不向 `provider-core` 泄漏任何业务账本或单一 CLI 怪癖。
   - **本地 MCP 骨架（`apps/server/src/mcp/`，新增独立目录）**：
     - `orchestration-tools.ts`：固定 4 工具定义（`agent_spawn`、`agent_ps`、`agent_read_result`、`agent_kill`）、合规 JSON Schema（所有 `array` 必带 `items`）与 UTF-8 字节长度 `<500B` 校验器；
     - `mcp-session-registry.ts`：按协作会话签发一次性高熵内存 Bearer Token，绑定 `(threadId, instanceId, isChild)`，与 `session-manager.ts` 生命周期联动清理，绝不写全局磁盘配置、绝不跨会话共享可变缓存；
     - `orchestration-mcp-server.ts`：极薄 MCP Streamable HTTP（JSON-RPC 2.0 over HTTP POST）处理器，复用 Host 现有本地 HTTP Server（`apps/server/src/transport/http/http-server.ts`）挂在专用内环路径 `/mcp/orchestration`，零额外端口管理、零重型外部 SDK 依赖；
     - `orchestration-handlers.ts`：对接 F1 已交付的 `delegation-kernel.ts`、`policy-resolver.ts`、`worktree-fingerprint.ts` 与 `provider-registry.ts`，每次调用从受信 Token + 当前活跃 Run 核验 `(parent_thread_id, parent_run_id)` 与 `max_depth = 1`。
   - **驱动适配层（`apps/server/src/providers/`）**：各驱动只改自己的适配器（`codex/`、`pi/`、`antigravity/`），把单个 CLI 的参数映射、命名防冲突与兼容边界留在对应目录。
2. **实现选择与关键权衡**：
   - **传输介质选型**：优先复用 Host 现有 loopback HTTP Server 的 `/mcp/orchestration` + 每会话 Bearer Token（Streamable HTTP MCP），而非每会话起一个 stdio 伴随进程或另开临时端口；对仅支持扩展注册工具的驱动（Pi），由 Pi 扩展内部直接用 `fetch` 调同一 loopback `/mcp/orchestration` 端点并携带该会话 Token，实现**一套鉴权、一套工具实现、零全局磁盘文件**。
   - **Codex 暖池隔离**：现有 `apps/server/src/providers/codex/_internal/client-lease.ts` 按 `policyHash` 复用 `app-server` 进程。若 Codex 经启动 `-c mcp_servers...` 注入会话级 Token，协作父会话必须绕过公共暖池独立启动（或确认 `thread/start` 原生支持按线程注入 `mcp_servers` 且不串台），避免多会话共用同一 Token 导致路由串台。
   - **前缀防漂移**：把协作静态引导块与指纹（SHA-256）挂在 `session-entry.ts` 的 `LiveEntry` / 持久化会话元数据上；同一原生会话重连或续跑时指纹未变则不再重灌；`@Agent` 动态目标、引用与子结果通知一律 append-only 置于当次输入末尾。
3. **多阶段状态与非法转换**：
   - `ProviderCapabilities` 能力判定采用**保守默认（缺省皆 `false`）**：
     - 父驱动若 `mcpProtocolAccepted !== true` 或 `mcpModelReachable !== true`，准入阶段直接返回 `mcp_unavailable`；
     - 子驱动若 `canEnforceReadOnly !== true`，准入阶段直接返回 `scope_not_enforceable`；
     - 任一目标未在 `ProviderRegistry` 装配，返回 `driver_not_registered`。
   - **鉴权状态边界**：
     - 普通单人对话（未显式启用协作）：`orchestrationMcp` 为 `undefined`，不签发 Token、不挂载工具；
     - 隐藏子线程（`read_only = 1` 或 `parent_thread_id != null`）：即使误带 Token 或调用 `agent_spawn`，服务端实时校验直接拒绝（`slot_or_depth_limit` / 权限拒绝），杜绝递归派生；
     - 消费 Run 调 `agent_read_result`：以当前活跃消费 Run 身份验权，按账本读取原 `(delegation_id, bound_run_id)`，不复用已结束发起 Run 的权限。
4. **旧入口退役**：
   - 现有 `ProviderCapabilities.canEnforceReadOnly` 保留字段名并补齐 MCP 两项能力字段，不破坏 F1 既有调用点；普通单人对话保持 100% 零挂载、零额外开销。

---

## 实施步骤

### 切片 1：F2-A（Host 本地 MCP 骨架、实时鉴权、能力三分与前缀防漂移）

1. **能力三分与标准错误码契约（`packages/contracts` + `packages/provider-core`）**
   - `packages/contracts/src/provider/provider-session.ts`：在 `ProviderCapabilities` 增补：
     - `readonly supportsMcpConfig?: boolean`（协议层接受 Host MCP 配置）
     - `readonly mcpToolsReachable?: boolean`（已实证父模型可实际发现并调用 Host MCP 工具）
     - 保留并明确 `readonly canEnforceReadOnly?: boolean`（已实证子驱动可强制禁写）
   - `packages/contracts/src/provider/provider-policy.ts`（或独立轻量常量模块）：导出标准协作前置错误码联合类型（`driver_not_registered` | `mcp_unavailable` | `scope_not_enforceable` | `artifact_unreadable` | `slot_or_depth_limit`）。
   - `packages/provider-core/src/session/session-types.ts`：在 `ProviderOpenSessionInput` 增加可选 `orchestrationMcp?: { readonly serverName: string; readonly endpointUrl: string; readonly bearerToken: string; readonly tools: readonly string[]; readonly instructionFingerprint: string; readonly staticInstructions: string }`，缺省即普通对话零挂载。

2. **固定 4 工具定义与 Schema 门禁（`apps/server/src/mcp/orchestration-tools.ts`）**
   - 定义 4 个正交小工具，命名固定且顺序不可变：
     1. `agent_spawn`：入参 `{ target: { instanceId, model, options? }, prompt, refs?, requestKey? }`，纯异步返回 `{ handle, delegationId, status, requestedTarget, actualTarget? }` 或标准错误码；
     2. `agent_ps`：无必填入参（可选 `{ includeTerminal?: boolean }`），返回轻量列表（`handle`、`requestedTarget`、`actualTarget`、`readOnly: true`、`status`、`blockedReason?`、`elapsedMs`、`resultReady`），**严禁返回报告正文**；
     3. `agent_read_result`：入参 `{ handle }`（可选 `boundRunId` 校验），按账本绑定的 `(delegation_id, bound_run_id)` 返回 `{ handle, status, readonlyVerification, body?, refs?, error? }`，未就绪与缺失分开反馈，不阻塞；
     4. `agent_kill`：入参 `{ handle, reason? }`，调用 `delegationKernel.cancel(delegation.id)` 走单库 CAS 裁决与锁外回收，返回裁决终态（区分 `cancelled` 与已结算态）。
   - 内置启动期/构建期自检函数 `assertOrchestrationToolSchemas()`：校验每个工具的 JSON Schema 合法性（`type: "object"`、所有 `array` 字段显式声明 `items`、无非法关键字）且 `Buffer.byteLength(JSON.stringify(tool), "utf8") < 500`。

3. **会话级 MCP 凭据注册表与 JSON-RPC 2.0 端点（`apps/server/src/mcp/` + `transport/http/http-server.ts`）**
   - `mcp-session-registry.ts`：为显式启用协作的父会话签发 32-byte 随机 Bearer Token，映射 `{ parentThreadId, providerSessionId, instanceId, createdAt }`；支持按 `providerSessionId` 或 `threadId` 撤销；绝不落盘、绝不跨线程复用。
   - `orchestration-mcp-server.ts`：实现最小 MCP Streamable HTTP（JSON-RPC 2.0 POST）：
     - 强制校验 `Authorization: Bearer <token>` 与来源 loopback；无效 Token 直接返回 `401`；
     - 支持 `initialize`、`notifications/initialized`、`tools/list`（固定返回上述 4 工具，顺序不变）、`tools/call`；
     - `tools/call` 实时向 Host 查询该 `parentThreadId` 当前活跃 Run（从运行态真源读取 `(parentThreadId, parentRunId)`，不信任模型入参），核验该线程非只读子线程且允许对应操作：
       - `agent_spawn`：需存在活跃父 Run、核验目标驱动/模型/能力矩阵（`driver_not_registered` / `mcp_unavailable` / `scope_not_enforceable`）、校验材料可读性（`artifact_unreadable`）、采集 `beforeFingerprint`、调用 `delegationKernel.admit`；
       - `agent_ps` / `agent_read_result` / `agent_kill`：短句柄仅在所属 `parentThreadId` 内解析，禁止跨线程越权访问。
   - `apps/server/src/transport/http/http-server.ts`：将 `/mcp/orchestration` 挂载到现有本地 HTTP Server，与 Host 同生共死。

4. **会话准备期挂载与静态前缀防漂移（`apps/server/src/runtime/`）**
   - `session-entry.ts` & `run-executor.ts`：
     - 普通单人对话不传 `orchestrationMcp`（INV-02 零挂载）；
     - 协作父会话在 `prepareEntry` 准备期申请会话级 Token 并注入固定 `orchestrationMcp` 与稳定静态引导块；会话关闭/异常退出时在 Scope Finalizer 立即吊销 Token；
     - 在会话状态中记录已注入 `instructionFingerprint`，同原生会话重连或后续回合指纹未变时不重复注入静态引导块；动态上下文（本次 `@Agent` 目标、材料引用、子结果通知指针）全部 append-only 追加在当次用户输入末尾。

5. **F2-A 验证**
   - 完成 `F2-A` 定向单测（待获 4B 写测授权）并运行 `pnpm run check && pnpm test`。

---

### 切片 2：F2-B（驱动侧挂载与跨驱动只读能力逐一实证）

按“先同驱动闭环、再逐一跨驱动实证、未证即诚实拒派”的顺序推进：

1. **驱动 1：Codex（首要闭环：`Codex → Codex` 新上下文只读复核）**
   - **MCP 挂载**（`apps/server/src/providers/codex/`）：
     - 检查本地 `codex app-server` 版本对会话级 MCP 注入的支持方式（`thread/start` `config.mcp_servers` 或子进程 `-c mcp_servers.workloom_orchestration...`），使用 Workloom 专属 server 名称防与用户全局 Codex MCP 同名去重冲突；
     - 若通过启动参数传入每会话 Token，协作会话必须绕过 `client-lease.ts` 公共暖池独立启停，确保零串台；
     - 静态引导块仅在 `thread/start` / 指纹变更时随 `developerInstructions` 稳定注入，避免每轮重复拼装破坏前缀。
   - **强制禁写核验**：
     - 核验子线程 `read-only` 映射的 `sandboxPolicy` 与 `approvalPolicy`（[turn-options.ts](file:///home/cacayue/Workspaces/MyAgent/apps/server/src/providers/codex/_internal/turn-options.ts)）在真实 `codex app-server` 子会话下能阻止文件写入与写命令执行，且不加载宿主协作 MCP 工具（子运行零派生权）；
   - **实机验证与能力开启**：
     - 跑通真实 `Codex → Codex` 新上下文只读复核（父模型实际调用 `agent_spawn` → 异步得短句柄 → 子运行只读检查并结算 → `worktree_fingerprint` 验真 `clean` → 父唤醒后调用 `agent_read_result` 读回正文；同时验证修改工作区文件触发 `violation`、以及 `agent_kill` 取消）；
     - 仅在实证通过后，将 `CODEX_CAPABILITIES` 更新为 `supportsMcpConfig: true, mcpToolsReachable: true, canEnforceReadOnly: true`。

2. **驱动 2：Pi（RPC 模式）**
   - **只读禁写加固与实证**（`apps/server/src/providers/pi/policy.ts` + `session.ts`）：
     - 加固 `pi/policy.ts`：`realpathSync` 遇不存在路径或符号链接越界时 **fail-closed 捕获并拒绝**（不得抛未捕获异常绕过）；确认只读子会话启动时禁用未受控外部扩展/工具；
     - 实测 `Codex → Pi` 只读复核，确认 Pi 子运行无法写文件且能正常只读检索并回传结果，通过后开启 `canEnforceReadOnly: true`。
   - **父侧工具挂载评估与实现**（`apps/server/src/providers/pi/`）：
     - 借鉴 T3 Code `mcpExtensionSource.ts` 路径：当 `input.orchestrationMcp` 存在时，为 Pi 会话动态加载只读内存/隔离临时扩展，通过 `pi.registerTool` 注册相同的 4 个小工具并直连 Host `/mcp/orchestration`（携带本会话 Bearer Token），不共享全局目录；
     - 实测 `Pi → Codex` / `Pi → Pi` 父模型实际可调用 4 工具后，开启 `supportsMcpConfig: true, mcpToolsReachable: true`；若本机 Pi 版本无法可靠注册或传达模型，则保持 `mcpToolsReachable: false`，诚实返回 `mcp_unavailable`。

3. **驱动 3：Antigravity（`agy` / ACP）**
   - **ACP MCP 挂载与预算实证**（`apps/server/src/providers/antigravity/` + `acp/`）：
     - 在 ACP `newSession` 按标准协议传入 `mcpServers`（仅协作父会话，普通会话传空数组），不把 `agy` 私有绕过逻辑写入共享 `acp/` 抽象；
     - 实测 `agy acp` 下 4 个 `<500B` 工具是否能躲过 Eager 共享预算截断并被模型真实调用：实证通过才置 `mcpToolsReachable: true`，否则保持 `false` 返回 `mcp_unavailable`。
   - **只读强制边界实证**：
     - 核查当前 `agy` 版本是否提供可强制禁写且不把只读工具误判为 `execute` 弹窗的原生只读模式；
     - 如无法机械证明禁写（当前 `driver.ts` 仅支持 `approval-required`），**坚持诚实原则**：保持 `canEnforceReadOnly: false`，在被选为只读子目标时明确返回 `scope_not_enforceable`，不降级为提示词假只读，也不影响 Antigravity 独立会话使用。

4. **F2-B 验证与实测记录**
   - 运行 `pnpm run check && pnpm test`；
   - 在工作项验收证据中如实记录每组“父 → 子”驱动矩阵的实测结果（`Codex→Codex`、`Codex→Pi`、`Pi→Codex`、`Antigravity` 作为父/子），区分**已实证通过**与**已实证诚实拒绝（`mcp_unavailable` / `scope_not_enforceable`）**。

---

## 验收与坐标

- **基线分支**：`milestone/m1.7`
- **必检门禁**：内环 `pnpm run check:fast`；切片交付 L2 `pnpm run check && pnpm test`
- **关键不变量核对**：
  - 普通对话零挂载（INV-02）；
  - 4 工具单 Schema 合规（array 带 `items`）且 UTF-8 `<500B`；
  - 并发双协作线程零串台、无全局可变 MCP 缓存、每次调用实时按 `(parent_thread_id, parent_run_id)` 鉴权、子运行不可派生；
  - 协作父会话静态前缀多轮零漂移，重连按指令指纹去重，动态内容只追加；
  - `ProviderCapabilities` 严格区分协议接受、模型可达、强制禁写；未证组合诚实返回 `mcp_unavailable` 或 `scope_not_enforceable`，不改派。
- **进度记录**：F2-A（`#339`）已由 [PR #341](https://github.com/cacayue/workloom/pull/341) 合入 `milestone/m1.7`。F2-B（`#340`）已由 `codex/gpt-6.3-astra` 实施并完成 6 组本机真实驱动实测（`a8025c9a`），经 `antigravity/gemini-4-neon` 独立只读 `$verify` 通过。
