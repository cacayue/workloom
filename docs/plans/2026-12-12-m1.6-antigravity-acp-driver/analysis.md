# F4 P0 · T3 文件与符号迁移清单

[返回计划](PLAN.md) · [官方 ACP v1](https://github.com/agentclientprotocol/agent-client-protocol/blob/927e31867b31b1e3c961c7edee7e3680b90be718/docs/protocol/v1/overview.mdx) 用于校核协议语义，具体实现仅取 T3 内建驱动。

F4 的最小迁移方案：保留上游 ACP 协议内核，按符号抽取 Antigravity 行为，接到 Workloom 现有的线程、进程和审批契约。不要整搬 12,438 行的 `adapter.ts`，也不要用关闭 feature flag 代替裁剪：被关闭的分支仍会通过静态 import 拉入 T3 的 MCP、委派和宿主编排。

证据基线：参考仓库 HEAD 为 `66cc44d75b95b76933443b6864054a5354d52c27`，工作区干净，与 Reference catalog 一致。以下上游路径均相对 `Reference/agent-runtimes/t3code/`。这是源码闭包候选，未运行 `agy`、登录或真实回合。

## 一、整文件迁移：11 个 ACP 协议文件，加 2 个小型运行时叶子

`packages/effect-acp/src/` 下逐文件：

- `client.ts`：`make:770`、`layerChildProcess:1429`。客户端入口，依赖 `protocol`、`rpc`、`compat`、两套生成 schema、方法表、`_internal/shared`、`_internal/stdio`。
- `protocol.ts`：`makeAcpPatchedProtocol:336`。NDJSON/JSON-RPC 双向路由、请求与通知处理。依赖 `schema`、v1 schema、方法表、`errors`、`_internal/shared`。`compat` 在这里是类型引用，但在 `client.ts` 和 `rpc.ts` 是运行时依赖。
- `rpc.ts`：`AgentRpcs:127`、`CompatAgentRpcs:281`、`ClientRpcs:350`、`CompatClientRpcs:400`。请求/通知定义及解码，依赖 `compat`、两套 schema 和生成方法表。
- `compat.ts`：依赖 Effect Schema；对 `_generated/schema.gen.ts` 的导入是类型，但本文件自身含运行时 schema。
- `schema.ts`：运行时重导出 `schema.gen.ts` 和 `meta.gen.ts`。
- `errors.ts`：运行时错误类型及 schema；依赖生成 schema、Effect Schema/SchemaAST；`SchemaIssue` 仅类型。
- `_internal/shared.ts`：错误转换、通知 handler 隔离；依赖生成 schema 和 `errors`。
- `_internal/stdio.ts`：子进程 stdio、退出错误；依赖 Effect 进程/流和 `errors`。
- `_generated/schema.gen.ts`、`_generated/schema-v1.gen.ts`、`_generated/meta.gen.ts` 中，前两者是运行时 schema，后者是运行时方法表。三者都必须保留；因此这一组实际是 **11 个协议源码文件**，不是只数手写文件的 8 个。`agent.ts` 是对端实现，不在客户端导入链；`scripts/generate.ts` 和测试 fixture 不计运行时闭包。

运行时叶子：

- `packages/provider-acp/src/server/stderr.ts`：`appendAcpStderrTail:11`、`sanitizeAcpStderrExcerpt:16`。随运行时保留。
- `apps/server/src/provider/acp/AntigravityClientFiles.ts`：`resolveClientFilePath:18`、`readAntigravityClientTextFile`。运行时依赖 Effect 和 `effect-acp/errors`；FileSystem、Path 和 ACP 请求形状是类型。保留 realpath 后的根目录校验和 8 MiB 上限；允许根由 Workloom 提供。若仍宣告 `fs.readTextFile`，不能去掉该 handler，也不能换成裸 `readFile`。

## 二、按符号抽取：启动、profile、认证、模型和 Skill

**Workloom 采用方案 A。** 下列 T3 源码中的私有 profile、文件凭据、模拟 SSH、浏览器助手和配置链接不移植。官方 `agy acp --help` 的默认目录为 `~/.gemini/antigravity-cli`，实测该目录下的 conversations 和 brain 分别保存本轮步骤与转录。只按本工作台实例登记的 ID 定位，先核对线程和 checkout，不对共享目录枚举。Skill 直接从官方用户目录和 checkout 发现。仅清理本次分配的临时目录。登录依据 `agy login --status` 退出码，不输出账号或复制凭据。

- `apps/server/src/provider/AntigravityInstallation.ts`：取 `isAntigravityCli:167`、`executableFile:267`、`fromExternal:562` 的外部部分、`commandCandidates:616`、`resolveUnlocked:638` 的 override/PATH 两支。显式配置失败就报错；默认逐 PATH 项找 `agy`，跳过不合格候选；保留调用路径，不能把 shim 换成 realpath 执行。依赖 `packages/provider-core/src/server/pathExpansion.ts`、`packages/shared/src/shell.ts` 的 `resolveCommandPath`、HostPlatform/FS/Path。`isAntigravityCli` 是文件名检查，不是 Google 签名验证；不要把它写成官方来源证明。切掉 managed active record、下载/更新、版本目录锁，以及 `antigravityCliRelease.ts`。
- `apps/server/src/provider/antigravityAuthSupport.ts`：取 `resolveAntigravityInstanceDirectories:186`、`antigravityEnvironment:201`、用户配置链接/Windows 复制 `:264/:341`、`prepareAntigravityProfile:394`、`buildAntigravityAcpSpawnInput:547`、URL 校验 `:579`、登录回填校验 `:624`、stdout/stderr 捕获 `:647/:713`。依赖 `node:fs/promises`、Effect FS/Path/Digest/Spawner，`packages/shared/src/nodeRuntime.ts` 的 Node 解析、`packages/provider-core/src/server/collectStreamText.ts` 的有界流读取，以及 `AntigravitySkills.ts` 的用户目录函数。T3 按实例 ID 派生 profile、私有目录、`--gemini-dir`、相对 `--app-data-dir antigravity-acp`、清理继承的认证环境、禁用 CLI 自更新、浏览器 helper 与预检。个人 OAuth 的 `SSH_CONNECTION` 和 `AGY_ACP_FORCE_FILE_STORAGE` 不能只留后者：源码明确记录 1.5 CLI 可能仍使用共享 OS keyring。规则/Skill 链接与凭据隔离是两件事，不能复制整个用户目录。
- `apps/server/src/provider/Drivers/AntigravityDriver.ts`：抽 `prepareSpawn:229`、`makeRuntime:368`、隔离探测用的 `makeDisposableRuntime:429`、`codeLogin:475`、`publishCatalog:547`、`authFlow:578`、`probe:590` 和实际 adapter 装配 `:685`。将 `installation.acquire/resolve` 换成外部 CLI 解析结果；不带 SOCKS 特判、Usage 服务、T3 模型目录服务、ContinuationRequests、辅助文本生成和 Registry。区分两类 cwd：登录或能力探测可用临时目录，正式回合必须用选中的 checkout。
- `apps/server/src/provider/AntigravityAuth.ts`：抽 `makeAntigravityAuth:181` 的个人认证状态机、流所有权、取消、超时和登录后验证。个人 OAuth 先调用 `Driver.codeLogin:475`，同一实例的 `agy acp ... --login` 打印 Google 链接，从 stdin 接收授权码或完整回调网址，退出后再通过 ACP 复核。仅当 codeLogin 未提供登录进程时，上游才走 ACP loopback。Workloom 仅在未登录时提供一个 Google 入口，使用原生链接，校验 origin、路径、redirect、state 和单次消费。
- `apps/server/src/provider/AntigravityProvider.ts`：取 `buildAntigravityModelsFromSession:94` 与 `makeAntigravityProvider:231` 的握手、模型探测和可用性投影。直接依赖 `runtimeModel.ts:461` 解析会话模式、`sessionConfig.ts:26/:30/:60` 识别选项与打平选择项、`AntigravityAcpSupport.ts:258/:267/:305` 的 model/thinking 协商和应用；`packages/shared/src/model.ts` 的能力对象换成 Workloom 投影。不能把静态选项或默认模型当成真实握手结果。
- `apps/server/src/provider/acp/AntigravityAcpSupport.ts`：抽 `makeAntigravityAcpRuntime:113`、模式 `:155/:173/:243`、模型 `:258/:267/:305`；`permissionDisposition:224` 保留普通审批路径，删 T3 自家工具识别。工厂保留个人认证、强制 `resumeMethod: "resume"`、`cancelBehavior: "wait-for-prompt"`、stdout/stderr 捕获和 session update 归一。T3 自报客户端名称、版本、工具注入和 PR 提示映射或删除，不能作为协议依赖。附件如进入 F4 验收，再带 `buildAntigravityPrompt:426` 及 `packages/shared/src/image.ts`；它不是文本回合的前置依赖。
- `apps/server/src/provider/Drivers/AntigravitySkills.ts`：抽 `resolveAntigravityUserHome:11`、`antigravityUserSkillDirectories:27`、`readSkillFrontmatter:178` 和 `discoverAntigravitySkills:248` 的扫描预算、排序、去重、根目录和 `scanDirectory:297`、`scanSkillsConfig:357`。用户 `.gemini/config/skills`、`.gemini/skills` 和项目 `.gemini/skills`、`.agents/skills`、`.agent/skills` 按源码顺序投影；自动 `.agents/skills`、`.agent/skills` 是子目录集合，不能把根级 `SKILL.md` 当可用。项目 `.agents/skills.json`、`.agent/skills.json` 以 checkout 为基址；用户 manifest 以 `.gemini/config` 为基址。manifest 的 `entries` 可以显式引用文件或目录，`inherits` 是受循环检测和深度上限约束的配置引用，不是递归扫描目录。依赖 `yaml`、Effect FS/Path；`ServerProviderSkill` 仅类型。`readPluginSkillPaths` 和后续 profile 插件枚举是独立分支；最小范围只投影普通 Skill 与 manifest，不应承诺插件 Skill 可见。

## 三、`adapter.ts` 的裁剪线与传递依赖

- `packages/provider-acp/src/server/AcpSessionRuntime.ts`：以 `make:1280` 为入口保留真实进程生命周期、握手 `:2329`、认证与会话握手 `:2413–2540`、prompt/cancel `:2599–2662`。`session/new` 和 `session/resume` 都带 checkout cwd；恢复必须使用先前返回的 native session ID 且 agent 广告 resume。上游还有 `session/load`、重放门和迟到结果收编；专用 agy flavor 明确选 `resume`，不能默默回退到 `load`。进程依赖经 `packages/shared/src/shell.ts`、`HostProcess.ts`、`AgentScope.ts`、`windowsSystem.ts` 和 `packages/provider-core/src/server/processGroup.ts`。若映射 Workloom 进程登记，必须确认退出、自然完成与强制结束的归属不变；只留 `spawn` 会漏掉子进程清理和终止错误传播。
- `packages/provider-acp/src/server/runtimeModel.ts`：取模式解析 `:461`、工具状态合并 `:977`、审批解码 `:1456`、流更新解析 `:1609`、`usage_update:1822`。按保留的工具展示选择 `packages/shared/src/toolActivity.ts` 等纯展示 helper；剪去 T3 MCP identity 和工具标签耦合。`sessionConfig.ts` 的 `AcpSessionModeState` 与展示契约仅类型，但选项转换函数是运行时。
- `packages/provider-acp/src/server/clientPolicy.ts`：抽 `unknownRecord:17`、`acpPermissionDisposition:309` 及所用的 path/授权规则和 `makeAcpClientPolicyGrants:354`；不要把 MCP 专用 disposition `:319` 当普通 ACP 批准入口。`elicitationForm.ts:227` 直接依赖 `unknownRecord`，问答表单可按 Workloom 现有能力映射，不必搬 T3 表单契约。
- `apps/server/src/provider/acp/AntigravityProtocol.ts`：抽 `antigravityApprovalOptions:111`、问答识别/回填 `:152/:196/:250`、工具负载裁界 `:393`、读取完成修复 `:423`、session update 归一 `:580`、计划 `:650`、普通工具归一 `:744`。`effect-acp/schema-v1` 是实际运行时解码器；`AcpAdapterV2Flavor` 和 ACP compat 在此仅类型。抽 `:744` 时移除 proxy 标题识别；`:814` 以后的 swarm/子代理分支不随迁移。若保留 `toolOutlivesPrompt:70` 和 `commandOutlivesPrompt:76`，只保留原生命令语义，不带 schedule/swarm。
- `apps/server/src/orchestration-v2/Adapters/AntigravityAdapterV2.ts`：`makeAntigravityAcpAdapterFlavor:154` 是 agy 特化清单。保留每 runtime 单一 handler、读取修复与 update 串行、能力/模型/审批、后台命令等待；剥掉 PR 指令、MCP HTTP/proxy、原生 goals、子代理投影。`AntigravityEditLocation.ts` 只在需要上游文件编辑位置投影时随对应工具函数抽取。
- `packages/provider-acp/src/server/adapter.ts`：从同一个 `makeAcpAdapterV2:2551` 闭包抽行为，不是复制若干不相邻代码段。核心锚点为文本 `:4071`、工具 `:5884`、update `:7000`、审批 `:7588/:8566`、runtime start/activate `:9012–9335`、结算 `:9900`、prompt 结果 `:10566`、回合入口 `:10805/:11203`、interrupt `:11701–12104`。必须保留 handler 先于启动、按 session/运行代隔离迟到事件、审批待决与收尾、prompt/cancel 的有界等待、终态只发一次。保留普通后台命令等待时，也要保留“关闭该回合”和“停止原生命令”的区别，不能把等 `session/prompt` 返回等同于命令已终止。
- 切掉 `packages/provider-acp/src/server/mcpOverAcpBridge.ts` 和 adapter 对 `McpProviderSessions`、`mcpSession`、`mcpToolPresentation` 的可执行引用；不保留 T3 `tool_call/tool_search` proxy、MCP 反代、T3 原生工具登记。`clientTerminals.ts:180` 的客户端终端进程不必迁移，因为 agy flavor 宣告 `terminal: false`；`resolveEmbeddedTerminalContent:454` 若用于已收到的原生工具输出，应单独抽取，不意味着启用客户端终端。`nativeLogging.ts` 走 Workloom 日志，不拖入 T3 `ProviderEventLoggers`。
- 排除子线程投影、委派、原生会话删除和跨会话扫描。当前回合查询见第五节。临时目录清理参考 AntigravitySessionFiles.ts 的 retireAntigravityRuntimeTempDirs:178，只处理受管范围。

## 四、映射 Workloom 契约，不迁 T3 宿主

- 线程/checkout：参考 `packages/client-runtime/src/operations/commands.ts:506` 的独立 `createThread`，以及 `apps/server/src/orchestration-v2/ProviderTurnStartService.ts:1053/:1421` 的 checkout policy→cwd。映射 Workloom `apps/server/src/runtime/{launch-thread,workspace,policy-resolver,session-entry,session-manager,run-executor}.ts` 和 `packages/provider-core/src/session/{session-runtime,provider-adapter}.ts`。线程 ID、provider instance、checkout/cwd、native session ID 是不同身份；不要按 cwd 复用一个 agy 会话。这里排除的是迁移 **T3 Registry 实现**，不是跳过 Workloom 的现有驱动注册入口。
- 登录 UI：`ProviderSetupSection.tsx:117/:335` 取得状态并渲染 `ProviderAuthenticationSection.tsx:52/:112/:142/:165/:298/:415` 的开始/订阅、打开 URL、回填、取消。后者经 T3 `ws.ts:2813–2828` 到 `ProviderAuthService.ts:234–293` 再到认证 controller。只映射状态、动作、owner、实例及 flow 约束，不迁整个 Settings、原 `ws.ts` 或 Registry。安装面板与个人认证面板在同一个上游文件里，不构成运行时必要共迁项。
- 两种 usage 分开：`runtimeModel.ts:1822` 的 `usage_update` → `adapter.ts:7052`，是会话实时上下文 `usedTokens/maxTokens`；`session/prompt` 响应的 `usage` → `adapter.ts:10566` 累加同回合多段 prompt → `:404/:9767` 投影本回合 usage。Gemini 输入包含 cached-read 的补加，cache/reasoning 子集有上限，缺样本为 unavailable，非完成终态可为 partial。不能用实时上下文差值推算回合 token，也不能接 `Drivers/AntigravityUsage.ts`、`antigravityUsageReader.ts` 的历史聚合或额度读数替代。
- 上游 `@t3tools/contracts` 里的 `type` 可映射，`ProviderDriverKind.make`、错误类、Settings/事件 Schema 等值导入不能当类型删除。按 Workloom `packages/AGENTS.md`，Effect、Node 和上游 ACP schema 留在服务端；不把上游 contracts barrel 搬进 Workloom 跨端契约。

## 五、当前回合读回与待验证边界

1. 保留 `apps/server/src/provider/acp/AntigravityTurnOutcome.ts:295` 对当前 prompt 的只读观察。由 AntigravityAdapterV2.ts:324–354 追踪到 AntigravityChildWork.ts，只取 hasPendingReply、executedModel 所需的查询和解码。按实例、原生 ID 和本轮起始 step 限定读取，封装在 antigravity/outcome 内。核对路径、表结构、只读打开和资源释放。缺库或格式不兼容须区分“无法观察”和“无失败”。若将来 ACP 足以覆盖隐藏失败、延迟结束和实际模型，由驱动维护者凭同场景对照移除探测。
2. 进程所有权、审批等待和后台命令结算是耦合状态机。Workloom 侧需核对原生 ID 落盘/取回、代理退出时未决审批如何终止、cancel 后何时释放线程，以及能否隔离前一进程的迟到消息。源码有能力与调用证据，没有 Workloom 集成或真实 agy 行为证据。
3. 路径解析只证明候选可运行、名称符合预期；在单实例和两个 checkout 中核对当前账号的模型、恢复、审批及 usage，不能把实例名当作账号隔离证据。

版本与统计：整迁候选实际为 **13 个生产源码文件**（11 个协议文件 + 2 个叶子），不含 `package.json`、上游测试、fixture 和生成脚本；按符号抽取和 Workloom 映射另计，不能把上述所有参考文件相加称为迁移量。`effect-acp` 是 T3 私有工作区包，不是外部 SDK；上游 Effect 为 `4.1.6`，Node 宿主平台 `@effect/platform-node`/`@effect/platform-node-shared` 为 `4.1.6`，上游 Node `26.13.1`，Effect 和 platform-node-shared 均有补丁，不能假设 Workloom 未打补丁版本行为等同。Skill 使用 lockfile 的 `yaml 2.9.0`；只带 `structuredPatch`/`formatPatch` 工具差异展示时才需要 `diff 8.0.3`。`proper-lockfile` 属 managed installation，`node:sqlite` 属当前会话只读观察，均不属于纯 ACP 主链。

## 六、迁移坐标与升级

| Workloom 目标（相对 apps/server/src/providers） | T3 来源 | 升级时的核对点 |
| --- | --- | --- |
| acp/protocol | 第一节协议内核 | 保留生成来源和许可证，按上游版本对照解码、错误与关闭行为 |
| acp/session、acp/turn | 第三节 SessionRuntime、adapter 与事件转换 | 比较取消中的审批、进程退出、后台命令与迟到消息 |
| antigravity/ | 第二节驱动、第三节专属协议、第五节结果探测 | 会话归属、模型选择、清单优先级和隐藏失败 |
| 既有 Host、Desktop 与 provider-core | 第四节只映射语义 | 现有入口与绑定含义不变，不引入 T3 宿主依赖 |

本机曾读到 agy 1.5.28；实施时以选中二进制的版本和协商为准。Workloom Effect 4.1.5 与上游有差异，先对照受影响 API 和补丁。13 是整文件候选数，文件读取能力关闭时不接入对应处理器；不代表完整改动规模。

[Google 条款 §6](https://antigravity.google/terms/) 与 [官方 ACP 指引](https://antigravity.google/docs/ide/extensions/acp/) 是运行方式的依据。[T3 #40713](https://github.com/pingdotgg/t3code/issues/40713) 未证明 ACP 导致停用；参考版本含 [#43026](https://github.com/pingdotgg/t3code/pull/43026) 的移除内部额度查询修复。不得从旧版本恢复该路径。
