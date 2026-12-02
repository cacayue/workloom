---
type: dev-plan
issue: 5
milestone: M1.1
track: foundation
code_status: merged
verify_status: verified
prs: [45]
updated_at: 2026-11-30
created_at: 2026-11-27
task_type: 架构重构
status: archived
---

# oRPC HTTP 接口层与跨端协议契约重构

所属 [Issue #5](https://github.com/cacayue/workloom/issues/5)。架构依据：[ADR 0009](../../../decisions/0009-orpc-zod-protocol-contracts-and-boundaries.md) 与 [ADR 0008](../../../decisions/0008-host-dual-sqlite-and-layer-boundaries.md)；与同 Issue 下持久化计划[Host 持久化、消息受理与原生回合回读](../2026-11-26-issue-5-runtime-persistence/PLAN.md)正交衔接，承接并收敛其切片 `08` 暴露的 HTTP 路由与桌面消费层。编制基线：分支 `issue-5-local-runtime`，`HEAD: 05433e6f`。

## 目标、授权与边界

本计划覆盖当前已上线的全部 **9 个 HTTP 接口**，完成以 `@orpc/contract` + `zod` 为单一事实源的契约化迁移、前置编译/门禁治理，以及 4 处已证实缺陷的修复：

- `GET /healthz`
- `GET /api/providers`、`POST /api/providers/refresh`
- `GET /api/threads`、`POST /api/threads`、`GET /api/threads/:threadId`（可选 `?includeHistory=true|false`）、`GET /api/threads/:threadId/changes`（可选 `?afterSeq=&limit=`）、`POST /api/threads/:threadId/send`、`POST /api/threads/:threadId/attempts/:attemptId/release`

**授权边界**：当前阶段仅落盘架构决策与实施计划，**不触碰任何代码与配置**；后续每个切片进入编码前须取得对应实施授权。

**Non-Goals（明确不做）**：

- 不修改 SQLite 7 张物理表结构、Drizzle 迁移链及 `host-state.db` 持久化适配器；
- 不提前接入 WebSocket Adapter、SSE 事件流或独立 OpenAPI 文档站；
- 不提前迁移当前暂无 HTTP 消费者的 `packages/contracts/src/workspace/` 与 `packages/contracts/src/settings/` 契约；
- 不改写 `send-message`、`reconciliation` 业务规则，也不修改 [ProviderDriverRegistry](../../../../apps/server/src/providers/driver-registry.ts) 既有构造与方法签名（保持既有测试零破坏）；
- 未获用户明确授权，不新增、修改或删除任何测试文件。

## 起点与现存 4 处实证缺陷

对照当前基线（`05433e6f`），现存以下 4 处明确缺陷与边界漂移：

1. **Providers 响应 Schema 双写且混入客户端本地字段**：[apps/desktop/src/features/providers/api/schema.ts](https://github.com/cacayue/workloom/blob/05433e6f29da36cc785e60ecbf336653cd7bfc17/apps/desktop/src/features/providers/api/schema.ts#L1-L61) 用 61 行手抄复刻 `ServerProvider`，并在第 58 行把仅属于客户端内存的 `loadedCatalogDigest`（[server-provider.ts](../../../../packages/contracts/src/provider/server-provider.ts#L199-L200) 明确注明 `Set by the client, never sent`）混入线上解析 Schema；同时 [apps/desktop/src/features/host/api.ts](../../../../apps/desktop/src/features/host/api.ts#L6) 也在局部手写 `healthStatusResponseSchema`。
2. **Thread 错误协议错配且桌面端绕过统一客户端**：[apps/server/src/thread-routes.ts](https://github.com/cacayue/workloom/blob/05433e6f29da36cc785e60ecbf336653cd7bfc17/apps/server/src/thread-routes.ts#L19)（跨站 403）、[L42](https://github.com/cacayue/workloom/blob/05433e6f29da36cc785e60ecbf336653cd7bfc17/apps/server/src/thread-routes.ts#L42)（404）与 [L53](https://github.com/cacayue/workloom/blob/05433e6f29da36cc785e60ecbf336653cd7bfc17/apps/server/src/thread-routes.ts#L53)（400/500）均返回 `{ error: string }`，与 [apps/desktop/src/api/http-client.ts](https://github.com/cacayue/workloom/blob/05433e6f29da36cc785e60ecbf336653cd7bfc17/apps/desktop/src/api/http-client.ts#L16-L17) / [L40-L43](https://github.com/cacayue/workloom/blob/05433e6f29da36cc785e60ecbf336653cd7bfc17/apps/desktop/src/api/http-client.ts#L40-L43) 期望的 [ErrorInfo](../../../../packages/contracts/src/shared/error.ts#L1-L5)（`{ code?: string; message: string }`）不兼容；且 [apps/desktop/src/features/thread/api.ts](../../../../apps/desktop/src/features/thread/api.ts#L3-L17) 绕过 `http-client.ts` 直接调用裸 `fetch`，并在第 3 行局部手写 `History` 类型、未做运行时响应校验。
3. **历史回读缺少取消透传与超时，存在子进程泄漏风险**：从 [thread-routes.ts](https://github.com/cacayue/workloom/blob/05433e6f29da36cc785e60ecbf336653cd7bfc17/apps/server/src/thread-routes.ts#L41) → [thread-read.ts](../../../../apps/server/src/runtime/thread-read.ts#L4-L25) → [main.ts](../../../../apps/server/src/main.ts#L64-L72)（尤其是第 68 行 `Effect.runPromise(Effect.scoped(...))`）整条链路均未透传 `AbortSignal` 也未设硬超时；当桌面端切线程触发 `controller.abort()`（[Threads.tsx](../../../../apps/desktop/src/features/thread/Threads.tsx#L34)）时，服务端仍在后台打开会话并可能泄漏孤儿 `codex app-server` 子进程。
4. **跨站写防护缺失且旧规则会误杀无请求体写接口**：[main.ts](../../../../apps/server/src/main.ts#L123-L134) 的 `POST /api/providers/refresh` 无任何跨站写防护；而 [thread-routes.ts](https://github.com/cacayue/workloom/blob/05433e6f29da36cc785e60ecbf336653cd7bfc17/apps/server/src/thread-routes.ts#L17-L20) 现行的 `req.headers.origin && !req.headers["content-type"]?.startsWith("application/json")` 规则若直接复用到全局，会误杀无 body 的 `POST /api/providers/refresh`（见 [requests.ts](../../../../apps/desktop/src/features/providers/api/requests.ts#L8-L10)）或未来无 body 的 `DELETE`。

## 可验收垂直切片与执行顺序

主干按 `S01 → S02 → S03 → S04 → S05` 推进；其中 `S03` 中的服务端 `ProviderRegistry` 桥接与 `AbortSignal` 改造只依赖 `S01` 编译基线，可与 `S02` 并行准备，但在进入 `S04` 前与 Thread 契约汇合。

```mermaid
flowchart LR
  S01["S01 门禁、依赖与 TS 基线前置"] --> S02["S02 Providers 纵向契约验证"]
  S01 --> S03B["S03a ProviderRegistry 与取消桥接"]
  S02 --> S03A["S03b Thread 协议契约补齐"]
  S03A --> S04["S04 服务端 oRPC 传输层与 main.ts 收瘦"]
  S03B --> S04
  S04 --> S05["S05 桌面端 oRPC 收口与端到端回归"]
```

### 切片执行表

| 切片 | 改动对象 | 核心动作与硬约束 | 验证命令 | 预期结果 | 回退条件 |
| --- | --- | --- | --- | --- | --- |
| `S01` 门禁、依赖与 TS 基线前置 | [scripts/check-repo-conventions.mjs](../../../../scripts/check-repo-conventions.mjs)<br>[tsconfig.base.json](../../../../tsconfig.base.json)<br>[apps/server/tsconfig.json](../../../../apps/server/tsconfig.json)<br>[packages/contracts/package.json](../../../../packages/contracts/package.json)<br>[packages/AGENTS.md](../../../../packages/AGENTS.md)<br>[01-technology-stack.md](../../../architecture/01-technology-stack.md) | 1. 核实并确定 `@orpc/contract`、`@orpc/server`、`@orpc/openapi`、`@orpc/client`、`@orpc/tanstack-query` 统一目标版本为 `1.16.6`（兼容 `zod: 4.6.7`）；为满足 Knip 零未使用 `catalog` 门禁，各包条目随首个真实消费者切片写入 `pnpm-workspace.yaml`（`S02` 写入 `@orpc/contract`、`S04` 写入 `@orpc/server` / `@orpc/openapi`、`S05` 写入 `@orpc/client` / `@orpc/tanstack-query`）；<br>2. 更新 `C3` 目录锁包校验（纳入 `zod` 与 5 个 `@orpc/*` 包），修订 `C7` 为 `packages/contracts` 受控运行时白名单（允许 `zod`、`@orpc/contract`，仍严禁 `effect`、`@types/node`）并禁止 `apps/desktop` 依赖或导入 `effect`；<br>3. `tsconfig.base.json` 开启 `exactOptionalPropertyTypes: true` 并收敛全仓既有可选属性类型误差；<br>4. 关闭 `apps/server/tsconfig.json` 的 `declaration` 与 `declarationMap`，`packages/contracts/package.json` 补 `"sideEffects": false`；<br>5. 同步 `packages/AGENTS.md`、`01-technology-stack.md` 与 `package-dag-and-ssot.md` 边界描述。 | `rm -rf apps/server/dist && pnpm run check && pnpm test && find apps/server/dist -name "*.d.ts*"` | 全仓 `check:conventions`、`lint`、`check:knip`、`typecheck`、`build`、`guidance validate` 全部通过；既有 9 文件 65 用例回归通过；`apps/server/dist` 不再生成 `.d.ts`。 | 若 `exactOptionalPropertyTypes: true` 在上游依赖或既有业务中引发大面积非预期报错，先止损并定位问题模块清单，不绕过 `strict` 或回退开关强行进入 `S02`。 |
| `S02` Providers 纵向契约切片验证 | [pnpm-workspace.yaml](../../../../pnpm-workspace.yaml)<br>[packages/contracts/package.json](../../../../packages/contracts/package.json)<br>[packages/contracts/src/index.ts](../../../../packages/contracts/src/index.ts)<br>[packages/contracts/src/shared/error.ts](../../../../packages/contracts/src/shared/error.ts)<br>[packages/contracts/src/shared/health.ts](../../../../packages/contracts/src/shared/health.ts)<br>[packages/contracts/src/provider/server-provider.ts](../../../../packages/contracts/src/provider/server-provider.ts)<br>[packages/contracts/src/provider/provider-protocol.ts](../../../../packages/contracts/src/provider/provider-protocol.ts)<br>新增 `packages/contracts/src/{shared,provider}/*-contract.ts`<br>删除 [apps/desktop/src/features/providers/api/schema.ts](https://github.com/cacayue/workloom/blob/05433e6f29da36cc785e60ecbf336653cd7bfc17/apps/desktop/src/features/providers/api/schema.ts)<br>更新 [apps/desktop/src/features/providers/api/requests.ts](../../../../apps/desktop/src/features/providers/api/requests.ts) 与 [apps/desktop/src/features/host/api.ts](../../../../apps/desktop/src/features/host/api.ts) | 1. 在 `pnpm-workspace.yaml` 登记 `'@orpc/contract': 1.16.6`，为 `packages/contracts/package.json` 添加 `zod` 与 `@orpc/contract`（`catalog:`），建立最小 Zod + `@orpc/contract` 骨架，覆盖 `GET /healthz`、`GET /api/providers`、`POST /api/providers/refresh` 及共享 `errorInfoSchema` / `errorEnvelopeSchema`；<br>2. 全部可选键统一使用 Zod v4 `z.exactOptional()`，禁止 `.transform()` 与 `.default()`；<br>3. 将客户端本地字段 `loadedCatalogDigest` 从线上 `ServerProvider` Schema 剥离，在桌面端按需组合本地扩展类型；<br>4. 删除 61 行手抄 `providers/api/schema.ts` 与 `host/api.ts` 局部 Schema，改由 `@workloom/contracts` 单一事实源导入。 | `pnpm --filter @workloom/contracts typecheck && pnpm --filter desktop typecheck && pnpm run check && pnpm test` | `@workloom/contracts` 与 `desktop` 零 `TS7056`/`TS2883` 报错；`providers/api/schema.ts` 已删除；`C2`/`C7`/`C8`/`C11` 与 `knip` 均无违规；既有 65 用例零回归。 | 若 Zod v4 `exactOptional()` 与 `@orpc/contract` 出现类型不兼容或序列化超限，立即在本小切片内定位并触发 [ADR 0009](../../../decisions/0009-orpc-zod-protocol-contracts-and-boundaries.md#原因代价与重议条件) 重议条件，不扩散到 Thread 契约。 |
| `S03` Thread 协议契约补齐与 Host 资源桥接修复 | [packages/contracts/src/runtime/thread-read.ts](../../../../packages/contracts/src/runtime/thread-read.ts)<br>[packages/contracts/src/runtime/send-command.ts](../../../../packages/contracts/src/runtime/send-command.ts)<br>[packages/contracts/src/runtime/reconciliation.ts](../../../../packages/contracts/src/runtime/reconciliation.ts) 及关联 `attempt.ts` / `run.ts` / `thread.ts` / `first-execution-context.ts`<br>新增 `packages/contracts/src/runtime/thread-contract.ts` 与根 contract 聚合导出<br>新建 `apps/server/src/providers/provider-registry.ts`<br>更新 [apps/server/src/runtime/thread-read.ts](../../../../apps/server/src/runtime/thread-read.ts) 与 [apps/server/src/runtime/runtime-host.ts](../../../../apps/server/src/runtime/runtime-host.ts) | 1. 在 `contracts/src/runtime/` 补齐 `ThreadSnapshotWithHistory`、`{ error: ErrorInfo }` 统一错误契约与 6 个 Thread endpoint contract（`list`、`create`、`snapshot`、`changes`、`send`、`release`）；严格禁止对 `prompt` `.trim()`（保护 `SHA-256` 指纹），保持 `AcceptSendResult` 与 `ConfirmReleaseResult` 结构化返回；<br>2. 从 `main.ts` 抽离 `ProviderRegistry` 桥接服务（托管已装配 `ProviderInstance` 列表、快照查询/刷新、默认模型解析与历史读取），**保持 `ProviderDriverRegistry` 原签名不动**；<br>3. `thread-read.ts` 的 `snapshot(threadId, includeHistory, signal?)` 与 `readHistory(binding, threadId, signal?)` 透传 `AbortSignal`；`ProviderRegistry.readHistory` 以 `Effect.runPromise(..., { signal })` + `Effect.timeout` 硬超时约束请求取消作用域，确保断连立即释放 `Effect.scoped` 会话，绝不影响 Host 持久 Run 作用域。 | `pnpm --filter @workloom/contracts typecheck && pnpm --filter server typecheck && pnpm run check && pnpm test` | 9 个 HTTP 端点契约在 `contracts` 内全部具备显式类型注解与校验 Schema；`ProviderDriverRegistry` 既有测试零改动通过；`thread-read` 取消信号已贯通到 `Effect.runPromise` 边界。 | 若某个复杂嵌套类型（如 `FirstExecutionContext`）触发深度类型推导性能退化，拆分为独立命名导出 Schema 并显式注解子路由类型后再继续。 |
| `S04` 服务端 `transport/http/` oRPC 接入与 `main.ts` 收瘦 | [pnpm-workspace.yaml](../../../../pnpm-workspace.yaml)<br>新建 `apps/server/src/transport/http/`（如 `http-server.ts`、`write-guard.ts`、`error-mapper.ts`、`health-router.ts`、`providers-router.ts`、`threads-router.ts`、`index.ts`）<br>更新 [apps/server/src/main.ts](../../../../apps/server/src/main.ts) 与 [apps/server/package.json](../../../../apps/server/package.json)<br>删除 [apps/server/src/thread-routes.ts](https://github.com/cacayue/workloom/blob/05433e6f29da36cc785e60ecbf336653cd7bfc17/apps/server/src/thread-routes.ts) | 1. 在 `pnpm-workspace.yaml` 登记 `'@orpc/server': 1.16.6` 与 `'@orpc/openapi': 1.16.6` 并接入 `apps/server/package.json`（`catalog:`），使用 `@orpc/openapi/node` `OpenAPIHandler` + 原生 `node:http` `createServer`，以 Effect `Layer.scoped` 封装启动与优雅关闭；保持全部 9 条 REST 路径与状态码语义；<br>2. 将写防护抽离为统一中间件：拒绝 `Sec-Fetch-Site: cross-site`，校验自定义本地头（如 `X-Workloom-Local: 1`）或仅在存在请求体时校验 `Content-Type: application/json`，不误杀无 body `POST /api/providers/refresh`；<br>3. 统一所有 4xx/5xx 响应体为 `{ error: ErrorInfo }`，消除旧 `{ error: string }`；<br>4. 将请求 `req` 关闭事件绑定 `AbortController` 传给只读快照历史回读；<br>5. 收瘦 `main.ts` 为纯组合根（逆序停机：HTTP → RuntimeHost/Executor → Provider → SQLite），删除 `thread-routes.ts` 及全部 `effect/http` 路由导入。 | `pnpm --filter server typecheck && pnpm --filter server build && pnpm run check && pnpm test`；并在隔离临时 `STATE_DIR` 启动构建产物逐项 `curl` 冒烟 9 个端点及异常/跨站响应 | 服务端零 `effect/http` 导入；`apps/server` `typecheck` / `build` 通过；9 个接口响应结构、写防护与 `{ error: ErrorInfo }` 符合契约；`SIGINT` 按逆序干净退出无残留监听或孤儿进程。 | 若 `OpenAPIHandler` 与现有 REST 路径/空 body 解析存在边界差异（如空 JSON body 或查询布尔参数），在 `transport/http/` 适配层显式处理并实测复核，不得静默放宽契约或回退混用 `effect/http`。 |
| `S05` 桌面端 `orpc-client.ts` 收口与端到端回归验收 | [pnpm-workspace.yaml](../../../../pnpm-workspace.yaml)<br>新建 `apps/desktop/src/api/orpc-client.ts`<br>更新 [apps/desktop/src/api/http-client.ts](https://github.com/cacayue/workloom/blob/05433e6f29da36cc785e60ecbf336653cd7bfc17/apps/desktop/src/api/http-client.ts)（或退休并保留 `ApiClientError` 至独立错误模块）与 [apps/desktop/src/api/error-message.ts](../../../../apps/desktop/src/api/error-message.ts)<br>更新 [apps/desktop/src/features/host/api.ts](../../../../apps/desktop/src/features/host/api.ts)、[apps/desktop/src/features/providers/api/requests.ts](../../../../apps/desktop/src/features/providers/api/requests.ts)、[apps/desktop/src/features/providers/api/queries.ts](../../../../apps/desktop/src/features/providers/api/queries.ts)、[apps/desktop/src/features/thread/api.ts](../../../../apps/desktop/src/features/thread/api.ts)、[apps/desktop/src/features/thread/Threads.tsx](../../../../apps/desktop/src/features/thread/Threads.tsx)<br>更新 [apps/desktop/package.json](../../../../apps/desktop/package.json) | 1. 在 `pnpm-workspace.yaml` 登记 `'@orpc/client': 1.16.6` 与 `'@orpc/tanstack-query': 1.16.6` 并接入 `apps/desktop/package.json`（`catalog:`），在 `apps/desktop/src/api/orpc-client.ts` 基于 `OpenAPILink`、`createORPCClient` 与 `@orpc/tanstack-query` 建立唯一跨进程客户端，自动附带本地写防护头、透传 `AbortSignal` 并统一将 `{ error: ErrorInfo }` 转为 `ApiClientError`；<br>2. 严格遵守 `C11` 门禁（`src/api/` 零反向导入 `features/`、`components/`、`stores/`），桌面端零 `effect` 依赖；<br>3. 收敛 `features/host`、`features/providers` 与 `features/thread` 的请求与查询入口，移除 `features/thread/api.ts` 裸 `fetch` 与局部 `History` 定义，补齐未用代码清理通过 `knip`。 | `pnpm run check && pnpm test`；随后用隔离临时库启动构建后的 `apps/server` 与 `apps/desktop` 执行真实浏览器端到端冒烟 | `pnpm run check`（`conventions` / `lint` / `knip` / `typecheck` / `build` / `guidance`）全绿；既有 9 文件 65 用例全绿；浏览器内健康检查、Providers 列表/刷新、Thread 列表/新建/快照与历史回读、快速切线程取消、发送与人工解除全链路实测通过且无控制台错误。 | 若 `knip` 报残留未引用导出或 `C11` 报跨层导入，须在本切片清零后再结单，不新增 `knip.jsonc` 豁免。 |

## 验收与 Test Selection

1. **测试编写边界（硬红线）**：严格遵循[测试编写边界](../../../handbook/standards/engineering-and-writing.md#测试编写边界)——**默认不新增、修改或删除任何测试文件**。在未获得用户明确写测试授权前，仅运行仓库既有静态检查与回归测试套件：
   - 静态与构建门禁：`pnpm run check`（覆盖 `check:conventions`、`lint`、`check:knip`、`typecheck`、`build`、`guidance validate`）；
   - 既有自动化测试回归：`pnpm test`（当前基线 9 个测试文件、65 个用例，全部原样回归）。
2. **新增自动化测试的授权前置**：以下增强测试仅在对应切片实施前获得用户明确写测试授权后才允许落盘，不在默认授权范围内：
   - `scripts/check-repo-conventions.mjs` 的 `C7` 白名单门禁单测；
   - `apps/server/src/transport/http/` 的 oRPC 路由、写防护与 `{ error: ErrorInfo }` 单元测试；
   - `ProviderRegistry.readHistory` 的 `AbortSignal` 取消与硬超时清理测试。
3. **运行时与浏览器冒烟证据清单**（实施 `S04` / `S05` 时逐项采集并回填证据）：
   - **隔离临时库 HTTP 验证**：使用临时 `STATE_DIR` 启动构建后服务端，分别验证 9 个接口的正常响应、非法入参 400 `{ error: ErrorInfo }`、不存在 Thread 404 `{ error: ErrorInfo }`、跨站请求 `Sec-Fetch-Site: cross-site` 403 拦截、无 body `POST /api/providers/refresh` 正常放行，以及 `SIGINT` 停机退出码；
   - **取消作用域验证**：在带 `includeHistory=true` 请求中途断开连接，核对服务端记录取消并释放底层会话，无残留子进程；同时验证已受理 Run 在客户端断连/刷新后继续完成、不被取消；
   - **真实桌面浏览器验证**：在桌面端依次走通 Host 健康状态、Providers 列表与刷新、Thread 新建/切换/发送/刷新恢复与待核对人工解除，确认零未捕获异常与网络契约错误。

## 验收补录

- **历史实机端到端验收（`dev@9e49fa4d`，含 PR #45 合入提交 `78ce529c`）**：已在真实 Codex 环境下通过只读首轮、运行中刷新恢复同一 Run（启动次数 = 1）与强杀 Host 后待核对人工解除闭环，证据见 [Issue #5 验收评论](https://github.com/cacayue/workloom/issues/5#issuecomment-4430037760) 与 `artifacts/issue-5/run/2026-11-27-m1-1-verify/`。
- **隔离临时库 HTTP 契约补测（2026-11-30）**：在隔离 `WORKLOOM_STATE_DIR` 启动构建产物 `apps/server/dist/main.js`，实测 `GET /healthz`（200）、`GET /api/providers`（200）、无请求体 `POST /api/providers/refresh`（200）、跨站请求 `Sec-Fetch-Site: cross-site`（403 `{ error: { code: "Http:ForbiddenCrossSite" } }`）、不存在线程（404 `{ error: { code: "Thread:NotFound" } }`）、`GET /api/threads`（200 `[]`）及 `SIGINT` 优雅退出（退出码 `0`）均符合契约。
