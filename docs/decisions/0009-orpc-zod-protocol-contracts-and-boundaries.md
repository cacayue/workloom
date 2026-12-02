# ADR 0009：采用 oRPC 与 Zod 作为跨进程协议单一事实源及传输边界

日期：2026-11-27。所属任务：[Issue #5](https://github.com/cacayue/workloom/issues/5)。
状态：已接受的目标架构（oRPC HTTP 主干及桌面客户端已落地；EventIterator 与 WebSocket Adapter 为按需扩展，见[实施计划](../plans/archive/2026-11-27-issue-5-orpc-http-transport/PLAN.md)）。

本决定不推翻 [ADR 0008](0008-host-dual-sqlite-and-layer-boundaries.md)（`host-state.db` / `knowledge-index.db` 物理双库、同步 Drizzle 仓储、纯 TS 领域用例与 Effect Layer 组合根均保持不变）。本决定修订（amends）[共享包纯 TS 化与反上游污染复盘](../lessons/engineering/2026-11-23-contracts-pure-ts-and-package-boundaries.md)、[共享包规则](../../packages/AGENTS.md)及门禁 `C7`（[check-repo-conventions.mjs](../../scripts/check-repo-conventions.mts)）中关于 `packages/contracts`“零第三方运行时依赖”的约定：允许在**浏览器安全、无副作用、不依赖 Host 运行时框架**的前提下，使用 `zod` 与 `@orpc/contract` 表达真实跨进程线协议；同时严格保留反上游污染红线——严禁 `effect`、`@types/node`、服务端实现、UI 表单元数据或上游兼容胶水进入 `packages/contracts`。

## 决定与范围

1. **跨端协议单一事实源（`@orpc/contract` + `zod@4.6.7`）**
   - 仅对**实际跨进程在线传输**的协议数据与 HTTP 端点，在 `packages/contracts` 内使用 `@orpc/contract` 与 `zod`（版本由 [pnpm-workspace.yaml](../../pnpm-workspace.yaml) `catalog:` 统一锁定为 `4.6.7`）声明契约，由 Schema 直接推导 TS 类型，不再在服务端与客户端双写手抄校验副本（消除类似 [providers/api/schema.ts](https://github.com/cacayue/workloom/blob/05433e6f29da36cc785e60ecbf336653cd7bfc17/apps/desktop/src/features/providers/api/schema.ts) 的漂移风险）。
   - 暂未上线跨进程传输的内部契约（如当前暂无 HTTP 消费者的 `workspace/`、`settings/`）保持纯 TS 定义，随真实传输消费者按需升级，不为统一风格提前 Schema 化。
   - 按领域子目录拆分为细粒度 contract/router 模块，并在包边界显式注解路由类型，既避免单文件超大推导，又天然匹配 M3 [ADR 0004](0004-optional-plugin-composition.md) 与[工作台装配规范](../architecture/03-workbench-and-tools.md#启停配置在-host-重启后生效)的启动期可选插件装配与失败隔离。

2. **服务端接入（`@orpc/openapi/node` + `node:http` `createServer`）**
   - 在 `apps/server/src/transport/http/` 下以 Effect `Layer.scoped` 封装原生 `node:http` `createServer` 与 `@orpc/openapi/node` 的 `OpenAPIHandler`，逐步退场服务端对 `@stability unstable` 的 `effect/http`（`HttpRouter`、`HttpServerRequest`、`HttpServerResponse`）的依赖。
   - 保持标准 REST 路径不变（`/healthz`、`/api/providers`、`/api/providers/refresh`、`/api/threads*`），通过 `@orpc/contract` 的 `route({ method, path })` 与路径/查询参数映射对外呈现稳定 HTTP 契约。
   - 组合根停机顺序遵循依赖逆序：先停止 HTTP 监听并等待在途读请求收尾，再停止 Outbox 消费、Run 执行器与 Provider 资源，最后关闭 SQLite 连接（承接 [ADR 0008](0008-host-dual-sqlite-and-layer-boundaries.md)）。

3. **桌面端接入（`@orpc/client` + `@orpc/openapi` + `@orpc/tanstack-query`）**
   - 在 `apps/desktop/src/api/` 内基于 `OpenAPILink`、`createORPCClient` 与 `@orpc/tanstack-query` 提供统一客户端入口，对接现有 `TanStack Query` 与 `TanStack Router`，并严格遵守 `C11` 单向依赖门禁（`src/api/` 禁止反向依赖 `features/`、`components/`、`stores/`）。
   - 桌面端继续严禁引入 `effect`。

4. **Effect 与纯 TS 边界及取消作用域**
   - 延续[技术栈 · Effect 仅用于 Host 基础设施](../architecture/01-technology-stack.md#effect-仅用于-host-基础设施)：Effect 严格限定于 Host 基础设施与资源生命周期管理（Provider 子进程/会话、PTY、Chromium/Playwright、文件监听、插件启停 Scope、Layer 组合根）。
   - 领域用例（`send-message`、`reconciliation`、`thread-read`）与同步 Drizzle 仓储保持纯 TS 边界，不向上下游传播 Effect 类型。
   - **异步桥接取消契约**：所有从纯 TS 用例或 HTTP 传输层触达 Effect 资源的异步桥接，必须显式透传 `AbortSignal` 并配置硬超时，严格区分两类取消作用域：
     - **请求取消作用域**（如带 `includeHistory=true` 的历史回读）：绑定 HTTP 请求取消信号与硬超时，客户端断连或切线程时立即中断底层 Effect Fiber 并触发 `Effect.scoped` 释放子进程/会话句柄，防止孤儿进程泄漏。
     - **Host 持久作用域**（如已受理 Run 的 Outbox 派发与执行）：隶属 Host 自身生命周期，绝不因客户端刷新、断连或 HTTP 请求终止而取消。

5. **异构通道分流**
   - M1–M3 的请求/响应命令与增量状态事件以 oRPC HTTP 为主干，后续可按需复用同一份 Zod 契约扩展 SSE `EventIterator` 或 WebSocket Adapter。
   - 高频二进制、原生双工或沙盒隔离通道保持独立原生实现，不强塞进单一 RPC 封装：
     - M1 终端 PTY：`node-pty` ↔ `xterm.js` 独立 WebSocket 字节流；
     - M4 生成 HTML 预览：`sandbox iframe` `postMessage`（见[设计编辑器边界](../architecture/03-workbench-and-tools.md#工作台评审选组件批注与交付)），直接复用共享 Zod Schema 校验选区消息载荷，但不走 HTTP/oRPC 传输；以及受控浏览器媒体/截图流；
     - M5 后续多人协作：`y-websocket` 独立同步通道。

## 前置防坑硬约束

实施前必须先满足下列 7 条工程硬约束，防止类型漂移、编译退化与协议回归：

1. **全仓拉齐 `exactOptionalPropertyTypes: true`**：将该选项上移至 [tsconfig.base.json](../../tsconfig.base.json)，消除 `apps/server` 与 `packages/contracts`、`apps/desktop` 之间的可选属性语义分裂。跨进程线协议中的可选键统一使用 Zod v4 `z.exactOptional()`（或显式可空 `nullable()`）；IPC 或内存入口进入 Schema 校验前剥离值为 `undefined` 的显式键。
2. **关闭服务端 `.d.ts` 生成**：`apps/server` 属于可执行应用而非被引用库，关闭 [apps/server/tsconfig.json](../../apps/server/tsconfig.json) 中的 `declaration: true` 与 `declarationMap: true`，避免 Zod/oRPC 复杂推导类型触发声明文件膨胀与 `TS2883` / `TS7056` 编译失败。
3. **线协议 Schema 禁止值变换与默认值**：跨进程 Zod Schema 禁止使用 `.transform()`、`.default()` 与隐式强制转换，确保 `z.input<S>` 与 `z.output<S>` 恒等并保持 `z.toJSONSchema()` / OpenAPI 双向兼容。特别禁止对 `SendCommandPayload.prompt` 使用 `.trim()`，防止破坏既有 `SHA-256(JSON.stringify([threadId, prompt]))` 幂等载荷指纹。
4. **剥离客户端本地派生字段**：仅在客户端内存存在、永不在线传输的字段（如 [server-provider.ts](../../packages/contracts/src/provider/server-provider.ts) 中的 `ServerProvider.loadedCatalogDigest`）必须从线上 Zod Schema 剥离到桌面端本地扩展类型，避免 `z.object()` 默认 `strip` 语义在解析边界静默吞掉客户端字段。
   线程首发协议经[ADR 0014](0014-lazy-thread-launch-draft-reuse-and-settle.md)修订：使用 `threads.launch` 原子受理首发，不再通过 `threads.create`（`POST /api/threads`）创建空线程。附件两阶段上传通道的异构分流边界另见[ADR 0011](0011-conversation-timeline-hot-switch-and-attachments.md)。

5. **统一错误协议与结构化业务结果**：HTTP 错误响应统一收敛为 `{ error: ErrorInfo }`（复用 [error.ts](../../packages/contracts/src/shared/error.ts) 中的 `{ code?: string; message: string }`），彻底移除 [thread-routes.ts](https://github.com/cacayue/workloom/blob/05433e6f29da36cc785e60ecbf336653cd7bfc17/apps/server/src/thread-routes.ts) 中的 `{ error: string }` 旧格式与 [http-client.ts](https://github.com/cacayue/workloom/blob/05433e6f29da36cc785e60ecbf336653cd7bfc17/apps/desktop/src/api/http-client.ts) 的双形态兼容补丁。预期业务联合结果（如 `AcceptSendResult` 的 `accepted` / `commandConflict` / `threadBusy` / `needsReconciliation`）属于正常业务契约，保持结构化 200 返回而非伪装成传输异常。 按[ADR 0013](0013-t3-restart-recovery-and-process-cleanup.md)，`needsReconciliation` 硬锁与人工解除已全链路废除；未决 `pendingRequests` 与常规并发守卫继续有效。
6. **修正跨站写防护规则**：禁止采用旧 [thread-routes.ts](https://github.com/cacayue/workloom/blob/05433e6f29da36cc785e60ecbf336653cd7bfc17/apps/server/src/thread-routes.ts) 中 `origin && !content-type.startsWith("application/json")` 的规则，该规则会误杀无请求体的 `POST /api/providers/refresh` 或未来无 body 的 `DELETE`。统一写防护中间件改用：`Sec-Fetch-Site: cross-site` 拒绝 + 本地自定义请求头校验（如 `X-Workloom-Local: 1`，由浏览器 CORS 预检拦截跨站简单请求），或仅在存在请求体时校验 `Content-Type: application/json`。
7. **禁止同结构双轨校验**：同一份数据结构严禁同时维护 `zod` 与 `effect/Schema` 两套运行时定义。当前仍在 `apps/server/src/settings/` 本地加载的 `ServerSettings` 暂不迁移；未来一旦开放 HTTP 读写接口，须一次性收口至共享 Zod 契约。

## 真实备选对比

| 维度 | 方案 A：纯 TS 零运行时 + 前端局部 Zod | 方案 B：全栈 `effect/Schema` + `effect/http-api` + `HttpApiClient` | 方案 C1：裸 Zod + 自建端点描述符 | 选定方案：oRPC（`@orpc/contract` + `zod` + `OpenAPIHandler` / `OpenAPILink`） |
| --- | --- | --- | --- | --- |
| 协议单一事实源 | 否：TS 类型与前端 Zod 双写，已出现 61 行手抄副本与漂移 | 是，但以全仓绑定 Effect 为代价 | 是，需自研路径参数、Query 编解码、错误映射与 Query 适配层 | 是：Schema 即类型，同时驱动 REST 路由、校验与客户端 |
| 桌面端边界与生态契合 | 保持无 Effect，但维护成本随端点增长线性放大 | 破坏桌面端禁引入 `effect` 红线，且 `effect/http*` 仍处 `@stability unstable` | 无 Effect 侵入，但重复造轮子且缺乏成熟 TanStack Query 绑定 | 零 Effect 侵入桌面端，原生提供 `@orpc/tanstack-query` 与标准 REST/OpenAPI |
| 插件化与渐进迁移 | 易拆文件，但无统一路由装配抽象 | 强耦合 Effect 服务上下文 | 需自行设计路由聚合与错误契约 | 天然支持按领域分拆小 contract/router，对齐 M3 可选插件启动装配 |
| 长期演进（SSE / WS） | 每类传输各自手写编解码 | 绑定 Effect 生态演进与破坏性变更风险 | 需从零自建流式与重连协议层 | 复用同一份 Zod 契约扩展 SSE `EventIterator` / WS Adapter，同时允许 PTY 等原生通道分流 |

## 原因、代价与重议条件

- **原因**：现状已有 9 个 HTTP 端点与 4 处已证实漂移/缺陷（Providers 61 行手抄 Schema、Thread 裸 `fetch` 与 `{ error: string }` 错配、历史回读缺少取消透传、`POST /api/providers/refresh` 缺少统一写防护）。继续手写双份类型只会随 Workspace、Knowledge、Workbench 端点增加而恶化；引入全栈 `effect/http-api` 又会打破前端禁 Effect 边界并踩中 `@stability unstable` API 变动。采用 oRPC + Zod 一步收敛跨端 HTTP 契约，既守住“Effect 仅用于 Host 基础设施”的架构公理，又避免自建 RPC 胶水层。
- **代价**：
  - `packages/contracts` 从零第三方依赖调整为允许受控白名单运行时依赖（`zod`、`@orpc/contract`），需同步更新 `C7` 门禁白名单与 `packages/AGENTS.md` 说明。
  - TypeScript 对深度嵌套 Zod/oRPC 路由推导存在 `TS7056`（序列化类型超限）与类型检查变慢风险，必须坚持按领域拆小 router、在边界显式标注导出类型，并关闭服务端 `.d.ts` 生成。
  - 需先投入一次前置切片清理 `exactOptionalPropertyTypes` 与客户端扩展字段拆分。
- **重议条件**：
  - 若实测 oRPC 在 TypeScript 6 / `exactOptionalPropertyTypes: true` 下持续触发不可控的类型推导退化或维护停滞，可退回“保留共享 Zod Schema + 轻量手写 REST 绑定（方案 C1）”，无需推翻 `packages/contracts` 的 Schema 资产与 REST 路径约定；
  - 若未来需要向非 TypeScript 外部生态公开稳定 SDK 且 OpenAPI 生成能力不足，再单独评估基于共享 Zod 的 `z.toJSONSchema()` 导出独立 OpenAPI 规范文件。
