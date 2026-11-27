# T3 Code 服务从进程入口到 RPC 就绪

从 `apps/server` 的可执行入口跟到 `awaitCommandReady` 放行、`GET /ws` 可进入鉴权与 RPC 处理。本文沿用 [核心链路导读](startup-to-codex-turn-completion.md) 的启动范围，并展开配置、函数契约和就绪条件。

- 源码核对提交：`2d558c4dad93f59cd03b5c3c9b3372555a503c84`（用户指定的本地检出）。
- catalog 与原导读的参考提交：`90a098bb4b5f22bb9178f1e4d129a0e09bedccbb`。本文的源码锚点均指向 `2d558c4da`。
- 核对日期：2026-11-18。源码路径均相对于 T3 Code 仓库根。

## 1. 和原导读的对应关系

原导读第 3 节从 `bin.ts` 找到 CLI 命令，再经 `runServer` 找到服务装配。随后跟踪旧线程壳导入、Provider 恢复、委派恢复、outbox worker 以及 `/ws`。对照两个提交，这条链路一致。`server.ts` 与 `ws.ts` 增加了 Issue 服务和 RPC 接线等内容，两处的锚点随之偏移。

| 位置 | 原导读提交 | 本文核对提交 |
| --- | --- | --- |
| 服务总装 | `894` | `apps/server/src/server.ts:910`（`layerMakeServer`） |
| 服务入口 | `1362` | `apps/server/src/server.ts:1379`（`runServer`） |
| WebSocket 路由 | `3583` | `apps/server/src/ws.ts:3609`（`HttpRouter.add`） |

恢复由 startup fiber 推进，HTTP 监听和路由由 Layer 装配。两条链在命令放行前汇合。worker 启动阶段先创建等待 activation 的 fiber，放行前解锁 activation，worker 随后可以认领 outbox。

```mermaid
flowchart TD
  A[bin 入口] --> B[runCliCommand → runCli]
  B --> C[runServerCommand → resolveServerConfig]
  C --> D[Layer.launch → layerMakeServer → 状态目录独占锁]
  D --> E[Node HTTP 监听并挂载路由]
  D --> F[SQLite 与编排服务装配]
  F --> G[导入旧线程壳 → Provider 对账 → 恢复委派]
  G --> H[安排 worker 与 relay → 可选 cwd 引导]
  E --> I[监听、路由和辅助任务就位]
  H --> I
  I --> J[prepareTrial → welcome → activation]
  J --> K[放行命令]
  J --> L[后台 worker 可以认领 outbox]
  K --> N[发布生命周期 ready]
  K --> M[GET /ws → 协议校验 → 鉴权 → 挂载 RPC]
```

## 2. 入口与 CLI

| 入口 | 调用去向 |
| --- | --- |
| 仓库开发脚本 | 根脚本运行 dev runner。`dev:server` 选择服务器包的 `dev`，由 Node watch 执行 `src/bin.ts`。见 `package.json:10`（`dev:server`）、`scripts/dev-runner.ts:83`（`dev:server`）、`apps/server/package.json:18`（`dev`）。 |
| 打包 CLI | `t3` 和服务器包的 `start` 脚本均指向构建后的 `dist/bin.mjs`。见 `apps/server/package.json:10`（`bin`）、`apps/server/package.json:22`（`start`）。 |
| 后台服务 | `bin.ts` 的内部 launcher 分支启动受管理运行时。运行时子进程以 `serve` 为参数。见 `apps/server/src/bin.ts:51`（`launcher`）、`apps/server/src/serviceLauncher.ts:86`（`runtimeSpawnArguments`）。 |
| Electron 主后端 | Electron 以 Node 模式执行打包入口，通过 FD 3 写入 `DesktopBackendBootstrap`。其中包括 `mode: desktop`、`noBrowser: true`、监听地址、端口、T3 home 及桌面通信所需字段。见 `apps/desktop/src/backend/DesktopBackendConfiguration.ts:517`（`resolvePrimaryStartConfig`）、`apps/desktop/src/backend/DesktopBackendManager.ts:432`（`runBackendProcess`）。 |

| 函数 | 入参 | 返回与执行时机 |
| --- | --- | --- |
| `apps/server/src/entrypoint.ts:6`（`isEntrypoint`） | `{ moduleUrl: string, entryPath: string \| undefined, runtimeMain: boolean \| undefined }`，调用方对应模块 URL、`argv[1]` 和 `import.meta.main`。 | 同步返回 `boolean`。优先用 `runtimeMain`。缺少该值时比较入口路径，必要时解析软链接。导入模块时由此避免启动 CLI。 |
| `apps/server/src/bin.ts:9`（`loadCliMain`） | 无显式参数。读取 Node 的 SEA 状态和当前可执行文件路径。 | `Promise<typeof import("./binMain.ts")>`。普通 Node 动态导入模块。SEA（单可执行文件）从嵌入资源加载同一入口，并在加载后注销临时加载钩子。 |
| `apps/server/src/binMain.ts:6`（`runCliCommand`） | 无显式参数，读 `process.argv[2]` 选择命令，子命令参数从 `argv[3]` 开始。 | `Promise<void>`。内部子命令可走直接处理分支。正常分支导入后调用 `runCli()`，这个 Promise 没有承担服务就绪通知。 |
| `apps/server/src/binCli.ts:122`（`runCli`） | 无显式参数。读取进程参数、终端及 IPC 状态。 | 返回 `void`。把 `Command.run`、CLI 依赖 Layer 和作用域交给 `NodeRuntime.runMain`。根命令和 `start` 走交互启动，`serve` 走 headless。 |
| `apps/server/src/cli/server.ts:19`（`runServerCommand`） | `flags: CliServerFlags`。可选 `options` 包含 `startupPresentation`、`forceAutoBootstrapProjectFromCwd` 和 `rejectRunningServer`。根命令和 `start` 设置 `rejectRunningServer: true`。`serve` 传入 `headless` 并强制关闭 cwd 引导。 | 返回长生命周期 Effect。执行时动态导入 `runServer`，取得 CLI 日志级别和自动选端口函数，再解析并注入 `ServerConfig`。服务 launcher 的停止信号可中断 Effect。携带 bootstrap token 的 desktop 模式还会监视父进程状态。退出后可执行待处理的数据库维护。 |

## 3. 配置解析与持久化路径

`apps/server/src/cli/config.ts:264`（`resolveServerConfig`）接收 `CliServerFlags`、`Option<LogLevel>` 和上节的命令选项。还可传入 `selectAutomaticPort(preferred)`，该函数返回解析选中端口的 Effect。配置解析从 Effect 环境取得文件系统、路径、环境变量及网络端口服务，成功值为 `ServerConfig['Service']`。解析会创建所需目录，并读取已有观测设置。无效配置、bootstrap 解码、端口或目录准备问题可导致启动失败。

| 配置字段 | 解析与用途 |
| --- | --- |
| `mode`、`port`、`host` | 各字段优先取 CLI，再取环境变量，再取桌面 bootstrap。默认 `mode` 为 `web`。未指定端口时，desktop 使用 `3773`，web 从 `3773` 开始自动选端口。显式地址缺省时 desktop 默认 loopback，web 的地址取决于私网模式与监听策略。最终绑定见 `apps/server/src/server.ts:360`（`layerHttpServer`）。 |
| `bootstrapFd` | CLI 优先于 `T3CODE_BOOTSTRAP_FD`。`readBootstrapEnvelope(schema, fd, { timeoutMs? })` 读取一行 JSON 并按 schema 解码，返回 `Effect<Option<A>, BootstrapError>`。无可用载荷时可返回 `None`，无效载荷走错误通道。见 `apps/server/src/bootstrap.ts:74`（`readBootstrapEnvelope`）。 |
| `cwd`、`baseDir` | `cwd` 从位置参数或 `process.cwd()` 解析，是可选项目引导的起点。`baseDir` 是 T3 home，优先取 `--base-dir`、`T3CODE_HOME`、bootstrap 的 `t3Home`，最后由默认解析器确定。 |
| `stateDir`、`dbPath` | `deriveServerPaths(baseDir, devUrl, { baseDirIsExplicit? })` 返回 `Effect<ServerDerivedPaths, never, Path>`。有 `devUrl` 且 CLI 与环境均未显式指定 base dir 时用 `baseDir/dev`，其余用 `baseDir/userdata`。数据库名为 `statev2.sqlite`。见 `apps/server/src/config.ts:141`（`deriveServerPaths`）。 |
| `devUrl`、`staticDir` | 有 `devUrl` 时使用开发客户端地址。否则查找构建包内的 `client/index.html`，再查找仓库级 Web 产物。均不存在时 `staticDir` 为 `undefined`。见 `apps/server/src/config.ts:278`（`resolveStaticDir`）。 |
| `startupPresentation`、`noBrowser`、`autoBootstrapProjectFromCwd` | `startupPresentation` 默认 `browser`。`serve` 使用 `headless`，强制 `noBrowser` 且关闭 cwd 引导。单独使用 `--no-browser` 只影响自动打开浏览器。cwd 引导的默认值由 `mode` 决定，web 默认为开启。 |

## 4. 装配 HTTP 与编排服务

| 核心位置 | 输入 | 产出与副作用 |
| --- | --- | --- |
| `apps/server/src/server.ts:1379`（`runServer`） | 已构造的 Effect，无直接参数。调用方注入 `ServerConfig`。 | `Layer.launch` 构建 Layer 并维持其作用域，成功类型为 `never`。启动错误、中断或退出走 Effect 生命周期，由作用域释放资源。 |
| `apps/server/src/server.ts:910`（`layerMakeServer`） | 从环境取 `ServerConfig`。以 `serverRuntimeStatePath` 调用 `acquireServerOwnership`。 | 返回展开后的服务 Layer。先取得状态目录独占锁，再装配 HTTP、路由、持久化和后台服务。独占锁以作用域释放，返回的 `publish(state)` 供运行态记录写入使用。见 `apps/server/src/serverOwnership.ts:220`（`acquireServerOwnership`）。 |
| `apps/server/src/server.ts:360`（`layerHttpServer`） | `ServerConfig` 的地址、端口和可达性设置，以及 `ManagedPolicy`。 | 管理策略通过后，`NodeHttpServer.layer` 负责监听并提供 `HttpServer`。路由未接管请求或升级之前，临时处理器返回 HTTP 503。见 `apps/server/src/httpResponseErrorGuard.ts:54`（`rejectRequestsUntilServing`）。 |
| `apps/server/src/persistence/Sqlite.ts:153`（`layerConfig`） | `ServerConfig.dbPath`。 | 初始化 V2 数据库、打开 SQLite 客户端并执行迁移。编排恢复阶段通过注入的存储服务访问 SQLite。 |
| `apps/server/src/orchestration-v2/runtimeLayer.ts:389`（`layerProduction`） | 编排所需的存储、Provider 注册、Git 和相关运行时依赖。类型由 Layer 组合推断。 | 提供 Orchestrator、EffectWorker、ProviderSessionManager、恢复服务、线程入口等。`server.ts` 负责供给、合并和启动协调。 |
| `apps/server/src/server.ts:1338`（`layerRoutes`） | `layerMakeRoutes`、RPC/HTTP 所需服务、路由配置和 `logWebSocketEvents`。 | `HttpRouter.serve` 挂载路由。Layer 完成时解除 `routesReady`。`layerHttpListening` 取得 `HttpServer` 后另行调用 `markHttpListening`。 |

## 5. 对账、激活与命令放行

| 核心函数 | 入参 | 返回、错误与副作用 |
| --- | --- | --- |
| `apps/server/src/serverRuntimeStartup.ts:727`（`layerWithOptions`）及 `apps/server/src/serverRuntimeStartup.ts:451`（`make`） | 可选 `StartupOptions`。`awaitAuxiliaryParked` 等路由等辅助根就位。`activate` 解锁后台任务。`abort(error)` 令 activation 失败。其余依赖从 Effect 环境取得。 | Layer 提供 `ServerRuntimeStartup`。`make` 注册退出清理并派生 startup fiber，随后返回 `markHttpListening`、`awaitCommandReady` 和 `enqueueCommand`。取得服务对象时异步启动仍可在进行。startup 失败时记录原因并令闸门以 `ServerRuntimeStartupError` 失败。 |
| `apps/server/src/serverRuntimeStartup.ts:420`（`runOrderedV2StartupPhases`） | 五个 Effect 值。依次为 `importLegacyShells`、`recover`、`recoverDelegatedTasks`、`startEffectWorker`、`autoBootstrap`。 | 串行执行并返回 `{ recovery, bootstrap }`，导入结果不包含在返回值中。生产调用中 `recovery` 是 Provider 对账计数，`bootstrap` 可含 `bootstrapProjectId` 和 `bootstrapThreadId`，关闭 cwd 引导时为 `{}`。某阶段传播失败时，后续阶段不执行。 |
| `apps/server/src/orchestration-v2/ProviderRuntimeRecoveryService.ts:1252`（`recover`）及 `apps/server/src/orchestration-v2/ProviderRuntimeRecoveryService.ts:1102`（`reconcile`） | `recover` 是 Effect 值，直接执行 `reconcile("startup")`。`reconcile` 收到 `"startup" \| "shutdown"`，从投影、设置及 outbox 读取待处理状态。 | 成功值含 `terminalizedRuns`、`stoppedSessions`、`closedRequests`、`retiredEffects`、`requeuedEffects` 五项计数，错误类型为 `ProviderRuntimeRecoveryError`。`requeuedEffects` 来自 outbox 对账返回的计数，恢复还可另外写入新的效应。 |
| `apps/server/src/serverRuntimeStartup.ts:395`（`startEffectWorkerWithRelay`） | `runWorker`、`startRelay` 两个成功值为 `void` 的 Effect，以及存放可空 worker fiber 的 `workerFiberRef`。 | 返回 `Effect<void, …>`。先通过 `forkParkedFiber` 创建并保存 worker，再执行 relay 的启动步骤。relay 启动退出失败时清空并中断已记录的 worker。见 `apps/server/src/serverActivation.ts:12`（`forkParkedFiber`）。 |
| `apps/server/src/orchestration-v2/EffectWorker.ts:1049`（`runDaemonWithOptions`） | `{ concurrency?: number, livenessPollIntervalMs?: number }`，从环境注入 `OrchestrationEffectWorkerV2`。生产 `runDaemon` 省略选项。 | 返回作用域内的常驻 Effect。默认 4 个循环，空闲时等 outbox 通知或下次可认领时间，最长 30 秒轮询一次。单次执行占槽 30 秒后可腾出槽，原执行仍可继续并稍后结案。 |
| `apps/server/src/serverRuntimeStartup.ts:69`（`ServerRuntimeStartup`） | `markHttpListening` 和 `awaitCommandReady` 均为无显式入参的 Effect 值。 | `markHttpListening` 完成 HTTP 监听的 `Deferred`，成功值为 `void`。`awaitCommandReady` 等待另一个 `Deferred`，闸门放行时成功为 `void`，startup 失败时产生 `ServerRuntimeStartupError`。 |
| `apps/server/src/serverRuntimeStartup.ts:110`（`enqueueCommand`） | 已提供依赖的 `Effect<A, E>`。 | 返回 `Effect<A, E \| ServerRuntimeStartupError>`。ready 时直接执行。pending 时经内存队列等待 readiness，再把该命令的退出结果交给调用方。失败状态直接返回启动错误。正常 HTTP/WS 请求还先经过全局 middleware 的 readiness 等待。 |

启动协调器先运行 keybindings 和 settings 的初始化，再执行五个 V2 阶段。随后等待 HTTP 监听、路由安装和辅助任务就位，执行服务 launcher 的 `prepareTrial`，发布 `welcome`，解除 `activation`，标记 command ready，最后发布生命周期 `ready`。activation 放开 worker、自动拉取和旧线程正文回填等任务，它们各自运行。桌面控制通道还有一个等待 `awaitCommandReady` 后发送的 `serverReady` 信号。见 `apps/server/src/serverRuntimeStartup.ts:498`（`startup`）与 `apps/server/src/server.ts:935`（`layerDesktopReadySignal`）。

**事务与外部执行。** 对账按线程或批次落库，然后处理旧 outbox。进程绑定的遗留效应被作废，可重放的 `running` 效应恢复为 `pending`，符合续跑条件时可另写新效应。运行中收到新命令后，`commitCommand` 将事件、投影、回执和 outbox 放进同一事务，外部副作用由 worker 在提交后执行。见 `apps/server/src/orchestration-v2/EffectOutbox.ts:523`（`reconcileAfterProcessLoss`）与 `apps/server/src/orchestration-v2/EventSink.ts:763`（`commitCommandEffect`）。

## 6. 从就绪到 WebSocket RPC

| 环节 | 输入 | 输出 |
| --- | --- | --- |
| `apps/server/src/server.ts:829`（`layerCommandReadiness`） | 路由原本的 HTTP Effect，外加 `ServerRuntimeStartup`。 | 等待 `awaitCommandReady`，然后运行原 handler。TCP 已监听、临时 503 被移除、命令已放行分别由不同条件决定。 |
| `apps/server/src/ws.ts:3609`（`HttpRouter.add`） | `GET /ws` 的 HTTP 请求。 | 先核对编排协议版本，失败返回 426。随后鉴权，取得 session，并为连接装配 JSON RPC。连接作用域内启动 `RpcServer.make`，把 `httpEffect` 交还 HTTP 层。 |
| `apps/server/src/ws.ts:1430`（`layerWsRpc`） | `currentSession`（鉴权后的会话）、`clientAnalyticsProps`（客户端分析维度）、`serverBrowser`、`reportProfiles`、`settingsClient.secretReferences`（客户端设置能力）。 | 返回每条连接的 RPC handler Layer。方法授权使用会话 scopes。`dispatchCommand` 经过命令闸门，成功响应映射为 `{ sequence }`。`launchThread` 也经过同一闸门。 |

## 7. 建议阅读顺序与易错点

1. 读 `bin.ts`、`binMain.ts` 和 `binCli.ts`，沿 handler 找到 `cli/server.ts` 与 `cli/config.ts`。
2. 读 `server.ts` 的 `runServer`、`layerMakeServer` 和 `layerRuntimeServices`，区分装配时依赖与实际的启动先后。
3. 读 `serverRuntimeStartup.ts` 的 `startup` 和 `makeCommandGate`，再看 `serverActivation.ts` 及 `/ws` 入口。
4. 要继续追用户消息怎样触发 Codex，从 [核心链路导读第 5 节](startup-to-codex-turn-completion.md#5-对话启动发送--落库--起转) 接着读。

| 常见混淆 | 判断依据 |
| --- | --- |
| 用端口可连接判断启动成功 | 按阶段检查路由是否接管、`awaitCommandReady` 是否成功、连接是否通过协议检查和鉴权。见 `apps/server/src/server.ts:829`（`layerCommandReadiness`）。 |
| 用 `startEffectWorkerWithRelay` 返回判断 worker 已消费 | 该阶段获得的是挂起的 fiber。生产环境下任务等待 activation，随后才可认领。见 `apps/server/src/serverActivation.ts:12`（`forkParkedFiber`）。 |
| 认为启动会普遍恢复旧 Provider 进程 | 恢复依据持久化投影与 effect 类型对账。具体 Codex 回合由业务效应驱动。见 `apps/server/src/orchestration-v2/EffectOutbox.ts:155`（`PROCESS_BOUND_EFFECT_TYPES`）。 |

## 8. 范围与核验

- 本文采用源码静态阅读。启动耗时、实际监听、发行版一致性和许可证适用性未验证。
- Electron 段覆盖主后端如何传入启动配置。其余路径可从 `DesktopBackendManager` 的就绪探测分支继续跟读。
