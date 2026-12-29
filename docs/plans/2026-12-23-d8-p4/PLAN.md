# D8 P4 · 线程读取范围与委派等待原因

2026-12-23 · M1.10 / foundation · 基线 1e10ba93，承接 [D8 原切片](../2026-12-23-workloom-architecture/01-slices.md)和[权限反例](../2026-12-23-workloom-architecture/04-counterexamples.md)。本批按真实耦合选两个用例，跳过 Board、Preset 和委派写，不建立插件框架。结果分别回填 [P4a](../../work/m1.10-d8-p4a.md)、[P4b](../../work/m1.10-d8-p4b.md)。

## P4a：按调用者和历史范围读取

用户在本机或 Agent 中补读历史时，读取范围不能因入口或等待异步历史返回而扩大。当前 MCP 在 orchestration-handlers.ts:216、322 判断引用和直属成员，HTTP 在 routers.ts:237 转交门面。orchestration-facade.ts:295、570 复核关系，但只检查引用仍存在。thread-reference.ts:48–123 的布尔判断本身来自截止点。

1. 先用正式入口和受控历史读取固定原行为。以同一来源的两次引用为例，在读取期间取消较新的排队引用，确认有效截止点确实回落。记录改前结果，不把静态推断当成复现。
2. 在 runtime 的线程读取用例中区分本机与可信 Agent 身份，解析自身、直属成员或带 maxEventRowId 的引用。入口只验证会话、解析参数和映射协议错误，不能从请求接收授权等级。复用原 segment、成员详情与对象授权，不改变本机调用约定。
3. 读前限定范围，异步历史与成员详情完成后重验身份、关系和截止点。关系失效或范围缩小时拒绝原页，新请求按新范围读取；范围扩大不增加本页内容。保留现有错误形状。删除无调用方的门面关系查询和布尔引用转发，不移除独立使用的底层能力。
4. A01–09：board 仅自身；root 跨读必须有合法引用，不能凭成员关系读取；parent 允许自身、授权成员和合法引用。本机保持原对象检查；跨项目、工作树及未授权目标不得越界。
5. A10–15：默认 Run 页、rounds、input 和分页均遵守引用水位，排除委派结果、私有任务与子线程信息。仅 parent 默认直属成员页附加 member 和 memberRuns。核对 HTTP 原结构。
6. A16–20：会话、对象或成员关系在等待期间失效不得返回旧内容；水位 200 降至 100 不得泄露 101–200，反向变化本页不越过 100。核对实际事件位置，不依赖固定行号。

## P4b：验证同一委派在不同筛选下的解释

orchestration-facade.ts:814 先筛选，orchestration-handlers.ts:336 再从结果推断活跃写者。单项可能漏掉同目录写者，但 permission-policy.ts:47 禁止只读父轮新建可写成员。不能用越权输入构造反例。

1. 第一轮可写父线程派发共享目录的 A、B，父轮结束后固定 A 运行、B 排队；尝试同线程只读下一轮观察。用真实队列、目录和 Run 身份确认前提。比较全量 → requestKey → 全量，另核 handle、delegationId 和 boundRunId。查询间状态发生变化则样本无效。
2. 无法形成该状态时检查合法续问或独立工作树路径，不直接改库制造状态。仍不可达记未触发；无差异保留实现。只有复现差异才修正。
3. 修复时保留精确查询路径，仅补目标目录内有权使用的活跃写者事实。业务层计算原因，MCP 保留 queueNotice 文案。不得暴露其他成员、逐项扫描全部历史或修改调度。
4. B01–05：父写轮同目录优先 parent_turn，只读成员和无关目录不等待；合法竞争下 other_writer 不因精确筛选消失。B06–10：复核其他筛选、释放后原因消失、失权拒绝、查询无消费或取消副作用。异常退出阻塞 checkoutWriterBlocked 及 queue-store.ts:20 的事务领取约束保持独立。

## 分阶段验收

每阶段由独立于实施者的验收者检查同一候选、原入口和读回证据；P4a 验收后才启动 P4b。记录首次反例、修正后结果和不可达前提。证据不足保留 verifying。仅授权在 [门面测试](../../../apps/server/src/runtime/__tests__/orchestration-facade.test.ts) 增加两阶段上述撤权、隔离及跨轮筛选回归并调整本文件夹具，不改原断言和超时。真实 Host、SQLite、回环 MCP、受控 Provider，不调用真实模型。

复用 orchestration-mcp-server、delegation-control-plane-sse、orchestration-facade 既有回归；各切片按差量检查类型与 check:fast，交付前执行 pnpm run check 和 pnpm test。独立验收不能以编译成功代替行为读回。
