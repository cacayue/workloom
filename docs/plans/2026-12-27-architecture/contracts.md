# P0 协议清单与 P1.1 工具兼容

[工作包](PLAN.md) · [迁移接缝](migration.md) · [用户验收](acceptance.md) · [规划工作项](../../work/m1.10-architecture-plan.md)

原清单取自 `4cdfecde`，在 `998655e3` 核对了代表路径。这两次均为静态核对。后续 [P0 取证](../../work/m1.10-architecture-plan.md#p0-退出记录待冻结)已在 `90bf4c3a` 对齐 77 条路由，并实测部分入口和角色。Host 与桌面负责人须按各自的样本和差异评审，确认后才冻结协议。方法、工具、单向消息和事件流分别计数。

## P1.1 先对齐工具，再改分派

对照[工具声明](../../../apps/server/src/mcp/orchestration-tools.ts)、[发现与调用](../../../apps/server/src/mcp/orchestration-mcp-server.ts)、[实际准入](../../../apps/server/src/mcp/orchestration-handlers.ts)。以下是静态枚举，列出代表可请求，不代表当前目标有权访问。

| 会话 | tools/list 与签发挂载 | 未经发现直接 tools/call |
|---|---|---|
| root（普通线程未开启协作）、board（受管成员） | 各 4 个：`board_read`、`board_write`、`agent_read_thread`、`agent_query_run_details` | 这四项在 parent 检查前按各自规则处理；其他名称拒绝 `caller_not_authorized`。两者对象范围仍不同 |
| parent（开启协作） | 共 14 个：上述四项，另有 `agent_targets`、`agent_spawn`、`agent_ps`、`agent_read_result`、`agent_follow_up`、`agent_answer`、`agent_kill`、`agent_interrupt`、`agent_record_disposition`、`agent_presets` | 额外十项要求活跃调用者、当前会话与协作许可；通过准入后的未知名为 `invalid_arguments`。不把未知名统一改成权限错误 |

静态分支未见额外合法工具名；并未证明历史直调与发现完全等价。P0 对每个角色逐项记录「公布名称和顺序 → 实际挂载 → 不先 list 的直调 → 撤权再调」及错误，加入未知名、过期会话、旧游标。写动作使用独立数据副本，不重复执行同一外部副作用。每个差异判为需保留的旧调用、应拒绝的越权或待裁决；未裁决保留旧路径。禁止通过放宽准入换取一致。

1. **装配与签发。** P1.1 由[组合根](../../../apps/server/src/host-program.ts)在创建默认 [piDriver](../../../apps/server/src/providers/pi/driver.ts) 时注入解析器，启动时不预选角色。保留监听就绪后才发布挂载选择器的顺序。[派发](../../../apps/server/src/runtime/run-dispatch.ts)根据当前受管关系和协作许可选角，[会话入口](../../../apps/server/src/runtime/session-entry.ts)取得[注册表](../../../apps/server/src/mcp/mcp-session-registry.ts)签发的挂载，传给驱动；仅在 openSession 返回后绑定会话。解析器按有效挂载身份读取该角色的有序定义，保留说明前缀与指纹，不凭请求体或工具名推断角色。[ProviderOrchestrationMcpMount.tools](../../../packages/provider-core/src/session/session-types.ts) 仍是 `readonly string[]`。
2. **Pi 启动。** 驱动工厂把解析器交给 [Pi 会话](../../../apps/server/src/providers/pi/session.ts)，后者按 `input.orchestrationMcp` 解析定义，随挂载交给 [connect](../../../apps/server/src/providers/pi/rpc.ts) 生成[扩展](../../../apps/server/src/providers/pi/orchestration-extension.ts)。无挂载时不加载扩展；已签发但无法解析或扩展未就绪则停止该次派发。现状从 parent 集合过滤，会漏掉仅 root 可见的新工具。用隔离定义验证：原生 MCP 与 Pi 只在 root 出现该工具，parent、board 直调均拒绝，不新增生产工具。
3. 会话有效性、工具资格、对象授权分开查。审批和秘密仍归用户；成员只答获准的非秘密问题。查询读前、续页及返回前重验，游标不授予权限；线程尚未建立时只有本机经目标核权后可精确查原命令拒绝，Agent 不得探查。桌面查看成果不消费，不能与 Agent 读取记账混用。
4. 保留 `POST /mcp/orchestration` 的回环及独立 Bearer 检查。失效凭据 401、无请求 ID 的通知 202、JSON-RPC 协议错误和业务 `isError` 区分；保留首段错误码、可选诊断及运行查询的 `structuredContent`。对照[既有工具检查](../../../apps/server/src/mcp/__tests__/orchestration-mcp-server.test.ts)与两种实际挂载；旧路径零调用且权限不扩大才撤分支。

### A04、A21：一次声明的范围

把角色可用的**有序工具定义**归给 Host 的 MCP 声明模块。Pi 只消费签发结果，handler 从相同声明找工具资格，不从驱动或 UI 反向推断权限。保留入口差异、原错误码及会话／对象核验。现有 root 和 board 共享四个工具，不能据母集过滤断言当前已漏挂或越权。

先用 `agent_spawn` 试参数收敛：`isolation` 的 shared/worktree、`interactionMode` 的 default/plan 各只维护一份值域，沿用 runtimeMode 现有定义。公开 JSON Schema 与运行时 Zod 分别承担描述、校验，不强行互相生成。对照缺省、显式值、未知字段、空白文本与目标选项，保留严格对象、必填项和旧客户端的错误表现。值域能共享不代表运行时允许该目标。只有旧调用读回等价且人工同步点减少才撤原常量。

## 本机入口与错误

- **HTTP/oRPC**：[77 条方法和路径](http-routes.csv)。契约位置相对 [packages/contracts/src](../../../packages/contracts/src/)，末列指向 [routers.ts](../../../apps/server/src/transport/http/routers.ts)。操作族 W/Q 是业务分类，不能用 HTTP 动词推断副作用。P0 将实际注册的每个 handler 与契约方法、路径一一比对，复核输入位置、必选性、输出缺口、状态码与业务错误，尤其是同键冲突、越权和删除。保留回环 Host、配置会话时的本机认证、跨站写入和本地文件读取限制；MCP 凭据不能替代本机授权。
- **CLI**：[开发脚本](../../../apps/server/scripts/run-details.mts)查本机 HTTP；[含客户端的 Linux 包](../../../apps/server/scripts/run-details-deb.mts)走私有 Unix Socket（[stable 打包](../../../apps/desktop/electron/package.mts)不含该客户端），不直开主库。核对[发现与握手](../../../apps/server/src/transport/run-details/client.ts)的目录、属主、权限、构建身份与双向挑战；[服务端](../../../apps/server/src/transport/run-details/server.ts)每个连接限一页、120 秒，旧进程退出按设备、inode 和出生时间核对归属，不删新实例记录。保留 command/thread/input/run，cursor、limit 1–500、JSON/文本和[退出码](../../../apps/server/scripts/run-details-cli.mts)：2 参数错误，3 不可访问，4 服务不可用。
- **两条 SSE**：[GET /api/threads/stream 与 GET /api/threads/:threadId/stream](../../../apps/server/src/transport/http/http-server.ts)。索引按可读线程过滤；详情用 `afterSeq`，逐次核权、顺序补读。保留 `sync.resync_required`、`sync.ready`、撤权断流与背压断开，补读不重发。仅启用测量时接收 `POST /api/measurements/desktop`，单列为诊断入口。
- **文件与附件**：[附件](../../../apps/server/src/transport/http/attachments.ts) `POST /api/attachments`、`DELETE /api/attachments/{id}`、`GET /api/attachments/{id}/content`、`GET /api/threads/{threadId}/workspace-image`；[工作区](../../../apps/server/src/transport/http/workspace-files.ts) `GET /api/threads/{threadId}/workspace-file`（含 `/download`）、`GET /api/workspace-preview/{token}/{path}`。桌面展示文件位置还用带 `x-workloom-reveal: 1` 的 HEAD。保留原路径约束、检查点来源、类型和大小限制、失权错误，不能仅凭 URL 授权。
- **Electron**：[预加载](../../../apps/desktop/electron/preload.mts)仅受信任主帧；[主进程](../../../apps/desktop/electron/bridge.mts)复核来源。桌面发出 `desktop:choose-directory`、`desktop:reveal`、`desktop:open-external`、`desktop:act`、`desktop:ready`，另接收 `desktop:menu`、`desktop:state`。保留取消返回 null、外链协议限制、状态订阅与解绑。

### 入口例外由谁核对

| 主责与观察 | 取证条件及决定 |
|---|---|
| Host HTTP · A36 | 给每条实际注册入口对照主体、认证方式、对象范围、缓存策略、撤权及错误；另查非路由表入口。现有 [privateReads](../../../apps/server/src/transport/http/http-server.ts) 按路径判断，不能把未列入名单视为可公开。预览先走独立来源、令牌、当前工作区根与文件检查，不能按调用先后推断绕过。表与实际不一致先保留限制、逐条裁决 |
| Host HTTP · A37 | 对比参数错误、路径解码失败和内部异常；目前未分类的 URIError 可能进通用 500。先记录旧客户端从真实入口收到的状态与错误信封。若可达，建议只将确属输入错误的分支按参数错误处理，保留其他异常语义，改协议须另批 |
| CLI 与发行 · A45 | 将运行中占用、异常退出残留、无法证明归属分开。固定目录冲突时不接管、不自动删除；读回 Host 主功能仍可用、CLI 明示不可用及退出码。仅在证明无活跃持有者、原实例归属与文件身份且另获处置授权后，由发行负责人提供隔离旧登记、重新发现并核新实例的恢复步骤 |
| Electron · A42/A44 | 无托盘时仍能打开、退出。对照短时连续失败与每次运行超过 60 秒才失败，区分 HostBusy 和普通重启，核断连提示、重试选择和用户退出。若长周期重试无法识别或停止，再评估提示或退避；不改 Run 续跑熔断 |

## 旧数据与调用方何时可撤

旧库、备份或旧草稿仍受支持时，保留对应读法；只有完成迁移、原版本读回与回退验证且无旧消费者，才逐项退役。

| 切片与源码 | 必须保留的反例 |
|---|---|
| [P1.3 上下文](../../../apps/server/src/shared/host-context-blocks.ts) | 两代旧纯文本引用前缀及 `responsibility_authorization` 仅精确剥离，旧授权块不再注入；同步保留 Antigravity 的原静态前缀顺序 |
| [P2.1 草稿](../../../apps/desktop/src/features/thread/draft-store.ts) | 仅有 `commandId` 的旧稿可核查不可重放；没有 `pendingBinding` 不能推断原线程未绑定 |
| [P3.1 队列](../../../apps/server/src/persistence/runtime/queue-store.ts) | 旧 `delegation_requested` 标记同样阻止当成普通插话 |
| [P3.1 连续性](../../../apps/server/src/persistence/runtime/run-continuity.ts) | v0 记录保留 `legacy_continuity` 缺口 |
| [P3.2 用量](../../../apps/server/src/persistence/runtime/usage-report.ts) | `legacy_summary_only` 旧摘要不能按无观察或零费用处理 |
| [P3.1 本机查询调用](../../../apps/server/src/runtime/__tests__/run-details.test.ts) | `queryRunDetails({ by, id }, undefined, 500)` 三参数仍有现行调用。内部可改形状，但调用方未同步前不能撤，外部查询分页不变 |
