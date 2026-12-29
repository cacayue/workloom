# 代码切片｜在调用处收窄权限，在宿主装配实现

[总计划](PLAN.md) · [文档同步](02-docs.md) · [验收](03-evidence.md) · [D7 反例](04-counterexamples.md)

以下是设计草图。源码定位相对 `36caff82`，服务端短路径相对 `apps/server/src/`。每个切片替换一条完整路径，按同一候选验收后再移动下一个边界。无需先改目录名或拆 workspace 包。

## D8｜一个切片何时结束

| 切片与主责 | 这一批交付并删除什么 | 退出条件与停止点 |
|---|---|---|
| W0a · 文档 | 先修默认协作、对象范围、CLI 构建边界、旧接管和失效引用；移除互相矛盾的当前指引 | 从首页和旧工作项进入，能答对同一组问题。未决 ADR 保留冲突说明。W0b 每次收一个主题，W0c 在同批更新引用和图，不建第二套目录。 |
| P1 · 运行详情 | 同一个投影，两个受限调用路径；撤可选 reader 和 MCP 中的运行详情对象判断 | J1–J3：一页、续页、关联收窄、主体失效、本机首发拒绝及静默查询。无须改调度、存储和布局。 |
| P2 · Host | 组合根建 Handler 与会话表，移除运行层工厂、反向导入和 HTTP 回写 | J2、J4，加 J5 首次派发观察。实例唯一，监听失败能退出，关闭后不接新请求，协议身份不能互换。 |
| P3a · Runtime / Provider | 会话资源在适配器内成对取得和释放；撤执行器对具体 Registry 和裸令牌的依赖 | J4：复用、重开、原生恢复、打开失败、变更权限和驱动失活均有对应读回。 |
| P3b · Host 启动 | 仅在 J5 证明必要能力丢失时改启动次序或领取条件 | 先区分未就绪、明确不支持和非必要能力。无反例就结束调查，不为未知风险加等待。 |
| P4 / P5 · 领域 | 有实际变化才迁移一个完整用例或工作台，连同旧接线一并删除 | 分别复用 J2–J3 或 J5–J6。第二个异质模块出现前不抽取共同生命周期。 |

**批次回退**：每批保留上一个已验收候选和同一输入的预期读回。发现越权、重发、错绑、丢历史或资源泄漏，停止推广该批，回到上一候选，复查被影响的旅程。不能用重放外部写入来验证回退。P1–P3 不改变库格式；需要持久化新事实的 P5 另评旧库、备份与恢复。

## P1｜先让运行详情的权限不可省略

### 保留已成立的共享查询

| 入口 | 当前路径 | 必须保留 |
|---|---|---|
| Desktop | `apps/desktop/src/features/thread/live-run-inspection.tsx:20,35` → `transport/http/routers.ts:59–63` | 同一原消息、同一查询目标；失权清除旧页与成员定位，返回不重发 |
| 开发 CLI | `apps/server/scripts/run-details.mts` → 已有回环 HTTP | CLI 仅解析参数、格式化结果和退出码 |
| Linux deb 候选 | `apps/desktop/electron/package.mts:15,33,90` → `apps/server/scripts/run-details-deb.mts` → `main.ts:32–35` → `transport/run-details/server.ts:48–75` | 候选条件、实例和构建绑定、每连接一页、限期只读；离线不代启动 |
| Agent MCP | `mcp/orchestration-mcp-server.ts:49–64` → `mcp/orchestration-handlers.ts:184–218` | 连接真实性、会话失效、参数和错误格式；不接受模型填写的调用者 |

四条路径涉及三类消费方。`host-program.ts:99` 组装的查询汇合到 `persistence/runtime/run-query.ts:46`。历史 `8c1da551` 共享查询，`581f788b` 修正未落盘拒绝记录的等待，只改测量和查询。这是应该保留的复用边界。

### 最小接口变化

现行 `shared/ports/run-details.ts:11` 的第四个参数可省略，缺省进入本机路径。现有 MCP 已构造受限 reader，风险是未来调用者漏传。内部查询改为必填判别联合；不要把 local 伪装成无条件 canRead。查询实例只构造一次。以下为内部草图，沿用现有 reader 的 key、threadId、canRead、recheck，不把它作为客户端契约导出：

```ts
type ReadLocal = (
  target: Pick<RunDetailsQuery, "by" | "id">,
  cursor?: string,
  limit?: number,
) => Promise<RunDetailsPage>;

type RunAccess =
  | { readonly kind: "local" }
  | { readonly kind: "agent"; readonly reader: RunDetailsReader };

type QueryFacts = (
  access: RunAccess,
  query: RunDetailsQuery,
) => Promise<RunDetailsPage>;

type VerifiedAgentSession = {
  readonly sessionKey: string;
  readonly threadId: string;
  readonly instanceId: string;
  readonly providerSessionId: string;
  readonly scope: "parent" | "root" | "board";
  readonly assertLive: () => void;
};

type ReadAsAgent = (
  caller: VerifiedAgentSession,
  query: RunDetailsQuery,
) => Promise<RunDetailsPage>;
```

- **只有组合根和查询模块持有 QueryFacts。** 组合根向受信本机端点只给 ReadLocal，向 MCP 只给 ReadAsAgent。上面的联合类型只防错，不是安全验证。VerifiedAgentSession 由适配器验证后构造，带实时会话复核能力；不是请求体、游标或客户端可自报的角色。
- **业务模块**在每个请求中复用 `RuntimeStores.authorizeAgent`、`rootCollaborationEnabled` 和现有 reader，按调用者、会话、Run、Attempt、成员关系计算权限。会话撤销、换 Attempt、角色变化均按原边界拒绝。真实 token 与协议错误映射留在适配器。
- **查询实现**保留对象定位与拒绝记录等待，异步核权后重查归属和成员快照，读取前与返回前分别复核；维持既有游标身份编码、`cursor_reset`、`replace/upsert`、上限和时间缺口语义。未建线程的首发拒绝仍仅允许原本机范围按原命令读取。目标不可见要拒绝；目标仍可见但关联集合收窄，要替换为新范围；即使权限未变，其他四次成功分页也能挤掉最旧游标。不要把 SQL 拆成一组无法维持快照约束的通用仓储方法。
- **不要统一不同的权限规则。** `mcp/orchestration-handlers.ts:237–265` 的 root 允许凭有效引用补读他线程片段，board 限自身；运行详情对 root/board 均限自身。对非成员引用还要守住事件截止点并去除委派结果与私有元数据（`runtime/orchestration-facade.ts:573–596`）。引用不是整本运行账的授权。这条反例足以否决全局 `canReadThread(id)`。
### 接线顺序：P1 不必等 P2

1. `host-program.ts:93–103` 目前用 `Layer.provide` 把 Stores 留在运行层内部。将同一个 `sqliteRuntimeStoresLayer` 的输出保留到组合根（沿用相邻 `provideMerge` 的方式），只取 `authorizeAgent` 和 `delegations.rootCollaborationEnabled` 等必需函数。`persistence/runtime/sqlite-runtime-stores.ts:14–20` 已提供它们。不得为查询另建一套 Store。
2. 组合根一次构造内部查询，绑定本机函数和 Agent 函数。**保留本机调用形状** `host.queryRunDetails(target, cursor, limit)`，见 `docs/work/m1.10-f3a.md:31`。本机函数显式选择 local，在进入内部投影时转换为一个查询对象；不接受第四个参数，也不根据参数缺失选择本机权限。这里保留既有调用约定，不保留旧实现。
3. P1 在组合根调用现有 `host.orchestration.createHandler(readAsAgent)`，工厂只接收受限函数，不接收原始查询。构造好的 MCP 请求处理器与本机函数分别传给 `makeHttpTransport` 和 `createHttpTransportServer`。`routers.ts:63` 和 `transport/run-details/server.ts:70` 仅持本机函数。`main.ts:27–34` 保留原构建条件。P2 再把这一次工厂调用改为直接构造并删除工厂；不另起转发层。
4. `mcp/orchestration-handlers.ts:137,184–218` 的详情依赖改成 Agent 函数。`mcp/__tests__/orchestration-mcp-server.test.ts:173`、`runtime/__tests__/delegation-readonly.test.ts:132` 存在未提供详情的独立构造。未提供能力仍拒绝调用，不推断为 local。生产装配必须实际注入并从活动会话成功查询。这里的可选能力与可省略权限是两回事。

### 走完一次真实用例：父 Agent 查成员 C 的 Run

1. `agent_query_run_details` 传目标 Run 和分页参数。MCP 核对会话、校验请求、排除查询自身的测量，不允许请求指定主体。
2. 适配器确认已绑定 ProviderSession，交出可实时复核的调用身份。业务侧按当前父线程、协作状态、Run、Attempt 与成员关系建立本次 reader。未认证、主体已失效、目标不可见沿用各自错误语义。
3. 查询由 Run 定位 C，逐对象核权；等异步授权完成后再查归属和关联集合。读取同一份运行、输入、尝试与允许的协作事实，按身份与目标形成分页结果。返回前复核当前执行。
4. MCP 输出 text 与 structuredContent。下一页再次执行授权。若 C 被撤出可读范围，拒绝返回 C；若查询的是仍可见的父账而 C 不再可见，替换成缩小后的快照。Desktop 对自己的查询同样清掉不可读的旧定位。查询不创建输入、Attempt、读取历史或消费记录。
5. 若父 Agent 接着要**领取结果正文**，另走 `agent_read_result`；该操作有读取去重和父 Run 成功结算后的消费语义。不能以查账替代。详见 D7 J3。

**边界成本**：一个内部联合、两个入口函数和实时身份绑定换掉隐式提权路径。拒绝通用 RBAC、字符串命令总线和新公共包。验收见 J1–J3。

## P2｜让 Runtime 无需创建协议对象

**迁移前的调用链。** `runtime/runtime-host.ts:282,878–884` 创建 Registry 又暴露 Handler 工厂；`transport/http/http-server.ts:49,212` 调它并回写地址。`runtime/run-dispatch.ts:2,102` 从 Handler 导入 `reachable`，后者在 `mcp/orchestration-handlers.ts:146` 原样转出运行层函数。

1. 把纯可达性判断放到同一无环依赖点，派发、`runtime/orchestration-facade.ts:106` 与 `runtime/provider-availability.ts:174` 共用。保留“能力未知/不可达”的各自处理：普通运行与明确要求 MCP 的委派有不同后果。删除转发别名。
2. 外层在一个 Effect 图中构造同一份 `HostStateDb`、`sqliteRuntimeStoresLayer`、Provider、MCP Registry。由现有 `host-program.ts:88–103` 维护生命周期。沿用 P1 保留的 Stores。把唯一的 Registry 作为构造参数交给 makeRuntimeHostLayer 和 MCP 适配器，删除 Runtime 内部 new；不额外 build 第二份，不把原始 Stores 整包交给入口。
3. 组合根将 P1 的受限函数、现有 Board/委派的必要成员和 Presets 接入 Handler，HTTP 只负责已有路径分发、回环守卫、认证分流和监听。MCP 与 Desktop 凭据不能互换；保留 `excludeQuery` 的测量语义。监听成功后由组装方把真实地址交给同一注册表。
4. 删除 P1 暂用的 `RuntimeHost.orchestration.createHandler` 与 `.sessions` 暴露。HTTP 将监听结果返回组合根，不再经 Host 回写 Registry。`routers.ts:235` 等仍使用编排门面；先保留其真实用例，后续逐个收窄。P2 不宣称已清除 P3 的具体会话依赖。

**移交条件**：需要的依赖从组合根显式传入。`ready?.()` 是测量结束点，不负责放行队列。装配变化保留可观察的首轮时序，不能以已调用 ready 证明此前无派发。

**成本与验收**：仅函数组合，不增加服务定位器。关停时先停止接入和新派发、释放会话与执行器、最后关库；任一步失败释放本次创建的资源。J2、J4，重点验证 HTTP 与 MCP 共享端口但不混用主体。

## P3｜把挂载资源从会话复用策略中分离

`runtime/session-entry.ts:163–205,282–296` 的真实顺序是准备挂载、打开 Provider、绑定会话、创建或恢复原生线程、记住指令指纹、复用或释放。只提供 bind/close 会丢失恢复与复用条件。

- 用一个局部资源值封装**启动参数、绑定、记忆指纹、实时复用判断和撤销**。当会话无需工具时无需创建它。跨越异步打开、失败回滚和多次复用，单个“是否支持工具”的布尔值表达不了，成本是需要核验每个退出分支。
- `mcp/mcp-session-registry.ts:65` 保留令牌、范围映射及前缀缓存；`runtime/run-executor.ts:40`、`run-dispatch.ts:99`、`session-entry.ts` 不再查询具体 Registry 或保存裸 token。协作提供业务约束，运行系统执行它们。先沿用 `packages/provider-core/src/session/session-types.ts:38` 的挂载字段；只有第二种真实承载方式出现才重新抽象。
- 把角色选择留给协作，用注入函数把确定的挂载交给执行器。每次 Attempt 重核当前调用身份，不要求每次都换会话。同指纹免重注只适用于当前 Registry 的已记忆原生线程。保留单次会话、原生线程匹配、策略、驱动存活、模型切换和权限差异的复用条件。旧进程失效或二进制更换按 `9580ad59` 重开；不能只比较角色。Provider 打开失败时正常 finalizer 可能尚未注册，必须一并撤销。
- **先证实时序再加同步。** 恢复旧状态 `runtime-host.ts:235,332`、唤醒领取 `:687–698` 都在构造期；地址由 HTTP 监听后发布。用真实待恢复任务对照慢监听、明确无工具、必须挂载三种情况；观察首个 claim、首次 openSession 参数与实际可用工具。尚未证实丢挂载。若复现，先考虑由组合根在监听成功后启动消费。若必须做任务级判断，`execution-store.ts:326–371` 和 `queue-store.ts:164–180` 都能领取，两处在写入前都要受同一条件约束。可选模块故障不能让所有普通任务无限等待。

**退出条件**：J4–J5；保留驱动协议字段不等于保留旧执行路径。移除旧 Registry 输入、裸凭据比较和旧挂载分支，逐驱动列明未覆盖组合。

## P4–P5｜由真实变化推动后续扩展

- **P4**：线程片段读 → Board → 预设 → 委派读 → 委派写。每次只选一个有真实跨入口重复或反向依赖的用例。移动完整业务判断与直接调用方，原子受理、工作树清理、写者退出证据、审批和迟到结果一起回归。Desktop 的 readonly_view 和 Agent 的审计读取保留独立语义，不能把读取、技术消费、显式处置合并。无耦合证据的 Workspace 或其他目录不搬。
- **P5**：按 ADR 0004 用第一个真实可选工作台验证启停。启动期显式清单与受限构造参数足够；第二个不同模块出现重复依赖检查或失败释放逻辑时，再提取小型启动契约。由实际消费方定义 UI、工具、Crew 贡献，不新增可获取所有服务的全局上下文。首次出现不同角色专有工具时，MCP、指纹和驱动消费按角色选定的定义；Pi 不能再假设 parent 是全集。单纯 CLI 无需接线。
- **删除实验**：撤掉某个工作台的装配与贡献后，普通对话和内置协作仍运行；检查发现列表、直接调用拒绝和重启历史，而不只看菜单消失。历史证据不能因撤掉入口而丢失。按 D6 分开验证“重新启用模块”和“继续原任务”。
- **重新启用**：模块被用户主动停用并生效后，区分必要依赖与可选增强。若任务因缺失必要依赖而停下，保留原因与原任务关联；即使重新启用后再重启，也不能丢掉需要单独确认的事实。优先用业务动作记录关联原输入、必要能力、目标版本、停用原因和本次确认。不能依赖临时 restart_auto、线程暂停位或当前开关。普通 ▶ 不是逐项确认。若只是回写受阻，限制回写；若整个输入都依赖它，覆盖两条领取路径与重试。继续前重新核权、对账、去重，见 J6。
- **恢复策略**：每批切换同一条生产路径。失败时停在上一已验收候选，撤回该批接线后复验；不以永久双跑或旧协议兜底。本轮设计不要求新库迁移；若后续修改存储，另立升级、备份、不可逆操作和恢复验证条件，禁止未经核对降级已升级的数据。
