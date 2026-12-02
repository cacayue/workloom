# 首次执行的策略已统一，项目访问仍依赖本地 Host 边界

源码快照：`9b99cd94`（切片 3A）。本次沿 HTTP 路由追到 Host、Provider 与 SQLite，再反查调用方。建议先确认 projects 是否需要区分主体；其余两项可等到有新的公开错误或第二种驱动时再决定。

## 三个需要产品判断的边界

**谁能操作项目？** [main.ts:39–41](../../../../apps/server/src/main.ts#L39-L41) 注入的 authorizeThreadAccess 只拒绝 `scope !== "local"`，不按 threadId 区分主体。[routers.ts:33–48](../../../../apps/server/src/transport/http/routers.ts#L33-L48) 给 launch/send 填入 local；[projects 四个处理器](../../../../apps/server/src/transport/http/routers.ts#L20-L26) 直接调用 Host，没有项目级授权。同一个 Host 只监听[回环地址](../../../../apps/server/src/transport/http/http-server.ts#L59)，并在 HTTP 入口执行[跨站写保护](../../../../apps/server/src/transport/http/write-guard.ts#L4-L16)。这些措施不能回答“这个主体能否修改这个项目”。

操作主体、执行权限和单次审批是三个问题。[prepare](../../../../apps/server/src/runtime/runtime-host.ts#L41-L54) 用槽位只读标志和 Provider 支持的模式裁决执行权限，未传 hostCeiling；不支持的请求在准备目录和受理命令前被拒绝。[respondToRuntimeRequest](../../../../apps/server/src/runtime/run-executor.ts#L683-L698) 按待处理请求及 allowedDecisions 校验本次答复。这两处都不能代替 projects 的主体授权。

**哪种错误能到达界面？** [两种错误类](../../../../apps/server/src/shared/runtime-errors.ts#L22-L45) 保持独立：RuntimeError 从固定表取业务码、文案和 HTTP 状态；RunExecutorError 保留执行阶段的 code、message 和可选 cause。[实例不可用](../../../../apps/server/src/providers/provider-registry.ts#L63-L68) 走后者，显式请求[不可用模型或选项](../../../../apps/server/src/providers/provider-registry.ts#L70-L88) 走前者。[runtimeResponse](../../../../apps/server/src/transport/http/error-mapper.ts#L16-L27) 仅映射 RuntimeError；5xx 信封统一为 Server:InternalError。后台 [dispatchClaimed](../../../../apps/server/src/runtime/runtime-host.ts#L85-L88) 的失败并非一次同步 HTTP 响应。不能把所有执行错误直接加入[前端码表](../../../../apps/desktop/src/features/thread/thread-failure.ts#L23-L44)。

**没有指定模型时选谁？** [resolveModel](../../../../apps/server/src/providers/provider-registry.ts#L89-L97) 先找配置指定的启用实例，再找首个启用的 `driverKind === "codex"`，最后找任意启用实例。明确指定模型时不走这个回退。根装配[登记 Codex 驱动并提供缺省实例](../../../../apps/server/src/main.ts#L17-L36)。Git 记录显示回退顺序已存在于 `b3de4528`；它不是本次策略迁移新增的要求。现有记录不能证明该优先级应适用于下一种驱动。

## 哪些相似代码值得合并

| 源码比较 | 删除候选边界后会发生什么 | 判断 |
| --- | --- | --- |
| [prepare 及其两个调用方](../../../../apps/server/src/runtime/runtime-host.ts#L41-L65) | launch 解析传入绑定，send 读既有绑定；去掉共用准备步骤，两边都得重新处理能力、槽位上限、checkout 与 scratch。 | 同一执行规则，保留一个入口。旧 resolveFirstExecutionContext 只有 prepare 一个直接调用方，已迁至 resolveModel + resolveExecutionPolicy；无暂留调用方，旧符号已删除。 |
| [生成器:582–595](../../../../apps/server/src/providers/codex/script/generate.ts#L582-L595) | Schema 名为 undefined 时输出字面量，否则输出 CodexSchema 成员引用。删掉现有 renderSchemaTypeReference 会把这条规则散回多处；renderSchemaMap 已重复写了一遍。 | 真重复，后续可让 Map 渲染器调用现有函数，不必新建模板层。 |
| [生成器:551–573](../../../../apps/server/src/providers/codex/script/generate.ts#L551-L573)，相似度 0.81 | 一个生成运行时常量，一个生成只读 TS 接口。合并后仍须分别传入成员格式、值类型与结束符。 | 表面相似，分开保留。 |
| [Codex 错误:41–62](../../../../apps/server/src/providers/codex/errors.ts#L41-L62)，相似度 0.76 | 进程退出显示退出码和 stderr；协议错误显示操作与方法名。删除假想公共格式器不会重复任何分类规则。 | 变化原因不同，不抽取公共错误类。 |
| [取消投递](../../../../apps/server/src/persistence/runtime/cancellation-store.ts#L39-L53)、[执行事实](../../../../apps/server/src/persistence/runtime/execution-store.ts#L91-L116) | 前者只更新投递结果；原生事实才结算对应执行。把二者合并会混淆“已收到请求”和“执行已停止”。 | 保留分界：[ACK 写 acknowledged、活跃态返回 requested](../../../../apps/server/src/runtime/run-executor.ts#L562-L613)；[重启清场另记 hostRestart](../../../../apps/server/src/persistence/runtime/execution-store.ts#L26-L39)。 |

## 扫描实测

以下命令在隔离 worktree 根执行，五条均退出 0。度量脚本从主仓只读定位工具，输入是本 worktree 源码。

| 命令 | 输出摘录与范围 |
| --- | --- |
| `pnpm metrics:dry apps/server/src/runtime --threshold 0.75 --min-lines 4` | `No duplicate candidates found.` 仅限 runtime。 |
| `pnpm metrics:dry apps --threshold 0.75 --min-lines 4` | `DUPLICATE score=0.81`（generate.ts）和 `DUPLICATE score=0.76`（errors.ts），仅此两对。上表另列逐行核实的 Schema 引用规则。 |
| `pnpm metrics:crap apps/server/src/runtime --no-coverage` | Cov% 和 CRAP 均为 N/A。按 CC 排名前四：[handleSessionEvent](../../../../apps/server/src/runtime/run-executor.ts#L232) 46、[LiveStreamHub.onSessionEvent](../../../../apps/server/src/runtime/live-stream-hub.ts#L80) 44、makeRunExecutor 26、dispatchRun 24。CC 不能说明失败概率。 |
| `pnpm check:knip` | `node scripts/check-knip.mts`，无诊断。按全仓配置检查，未截断 main、路由及持久层的跨目录引用。 |
| `pnpm guidance scan apps/server/src` | 输出 `node scripts/check-repo-conventions.mts`、`node scripts/check-knip.mts`；目标目录的 oxlint 无诊断。 |

切片 3A 同范围对照：makeProviderRegistry 的 CC 从 44 降至 42，startRuntimeHost 从 17 升至 19；权限裁决换了调用位置，不能据此宣称整体复杂度降低。针对改动文件的 dryer 前后均未报重复。策略解析器变异检查退出 3：7 个变异中杀死 5 个，存活 2 个。两处都是 `??` 换为 `||`；[两种模式的合法输入](../../../../packages/contracts/src/runtime/send-command.ts#L7-L10) 只有非空枚举值或缺省，两种表达式在该输入域等价。

全量回归通过 20 个文件、174 个用例。其中 policy-resolver 4 个、run-executor 7 个、runtime-store 2 个、execution-store 4 个。[执行器用例](../../../../apps/server/src/runtime/__tests__/run-executor.test.ts) 调 interrupt 而非生产 host.cancelRun；不能据此声称取消入口已端到端验证。

## 待人工拍板的独立事项

- [ ] **项目授权（建议优先）**：确认“同一台机器上的请求是否共享所有项目”。若需要区分主体，再立授权设计单，分别定义项目列表、登记与槽位操作的访问条件。
- [ ] **错误码**：只有明确需要向客户端公开某类执行失败时，再定 HTTP、异步 Run 读回和 UI 的对应关系。
- [ ] **默认驱动**：引入第二种驱动前决定由配置还是注册顺序选择默认实例；保留显式模型选择的拒绝语义。
- [ ] **生成器小修**：决定是否让 renderSchemaMap 复用 renderSchemaTypeReference；验收时比较生成的协议文件，不改变输出。
