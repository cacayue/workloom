# #455 / #456 独立 4A：CLI、MCP 与跨线程成果

2026-12-22 10:43–10:53（上海）· Node 24.21.0 · 服务端候选 `8c1da551`（含 `0c36fe21`）。`086f4ec9`、`608b4044` 的 server 和 contracts 对此无差量。依据：[第三批验收](../../../docs/plans/2026-12-17-conversation-observability/06-batch-three.md)、[F3B](../../../docs/work/m1.10-f3b.md)、[F4A](../../../docs/work/m1.10-f4a.md)。

**本报告的 CLI、MCP、Host 和 F4A 场景通过；现有 Server 套件失败。** 联合验收仍缺签字后 Desktop 同次发送，不能据此关单。

## 样本与对照

- 先用 `df370221` 上实施中工作树，在隔离副本启动 Host 6130f8a6、重启至 424f77ca。采集关闭时返回 measurement_disabled、expired_or_missing。原父线程水位 39，命令、线程、输入、运行依次为 28/60/28/28 项；真实 CLI 每页 1 项，重用同游标的交叠页相同，按 key 合并均与 HTTP 快照一致。共享运行 2359d751 为 1 次尝试、18 ms、14 tokens（部分）。原摘要翻到 attempt、disposition、collaborationRun、sync 时丢本页内容；修复后同样本逐页读到派发、处置、用量、同步。
- 固定候选另建隔离工作区和测量目录。用 createHostProgram 启动回环 Host fe9a486a；仅外部执行器复用现有 makeDelegationProvider 受控样本，访问变化由 Host 授权回调控制。各实例 /healthz 为 200，构建 dev-实例号与启动记录一致，SQLite 18 条迁移名与仓库依序相同。下列记录来自固定候选；标识取前 8 位。
- 运行 `PORT=<开发端口> node apps/server/scripts/run-details.mts <command|thread|input|run> <id> [--limit 1] [--cursor <游标>] [--json]`；MCP SDK 1.32.2 用 StreamableHTTPClientTransport 连接实际执行会话，listTools、callTool；对照同实例 POST /api/run-details/query 和 SQLite 只读记录。逐份比较时剔除新生成的 cursor。

## 查询与权限

1. **PASS · 拒绝和重放。** 未注册项目首发 a44fa2c1 得 409；线程、运行、回执均 0。仅原 command 返回一条 rejection，事实仅 stage、reason=Runtime:WorktreeUnavailable、observed_at_ms，按 thread 查退出 3。改用有效绑定后复用该命令，再原样重发；两次回执同为 11ceb824，落 1 个输入、Run、Attempt、回执，观测为 accepted、replay。水位 9，CLI/HTTP 四键 45/46/44/44 项，MCP 44/46/44/44 项；唯一差异是原 command 的拒绝不对 Agent 可见。另一个未建线程的拒绝，MCP 得 not_found。
2. **PASS · 发现和分页。** parent/root/board 各发现 16/6/4 个工具，均含一次 agent_query_run_details，readOnlyHint=true，四种定位、输出结构和 1–500 限制可见。成功页 structuredContent 与 text 解析一致。MCP 水位 17，四键页长 1 合并得 49/59/49/49 项，重取重叠页一致，逐键与新快照相同，末页续查 upsert 0。首次采集用跨 JS 上下文的数组对象作严格比较，且未清空 replace，不能据此判断；改按 replace 清空、逐项比值和顺序后得上述结果。
3. **PASS · 撤权。** 父能查直接成员、不能查独立根 X；X 和成员各自可查自身，越查父或兄弟均同不存在返回 not_found。B 用父端访问 B 的旧游标得到 replace + cursor_reset，仅自身、无父/兄弟标识。撤 B 后，D 新查与撤前游标均为 CLI 3、MCP not_found；C 仍可查。B 终态后旧会话得 401；MCP 凭据用于 local 查询也得 401。受控正文标记、私有目录、凭据和原始列未在核对页出现。
4. **PASS · 参数与离线。** 限额 501：CLI 2、MCP invalid_arguments；不可访问和不存在均为 CLI 3，错误只发 stderr。停 Host 后 CLI 4，原端口仍拒绝连接。重启到 c6651f75，沿用同一数据目录和端口，旧游标 replace + cursor_reset，水位 77，D 的 51 项与新 HTTP 一致；重启前 D 页长 1 只出现首个 replace，重叠相同、增量为空，摘要可见取消、领取、两读一消、处置与部分用量。

## 跨线程去向与只读性

**PASS · 三项入队，两项唤醒。** 父 A 通过 SDK 调 agent_spawn 三次。B/C/E 结算时，通知输入 fc6ceff8 的成员数为 3；领取前对 E 调 agent_kill，保留原输入，成员数为 2。结束 A 后，D（12ed72cb）只读取 B 两次，另记 rejected，再成功结算。后续父运行 F 用 MCP 查 A/B/C/D/E，分别为 68/41/37/51/36 项，与实际 CLI、HTTP 逐页一致。

| 成员运行 | delegation_history 的事实 | 查询结果 |
| --- | --- | --- |
| B c1c9a9d3 | #1 由 D 领取；#4、#5 读取；#6 消费 | 唤醒 D；入队至消费 23990 ms；技术消费与 rejected 同时保留 |
| C 6539feee | #2 与 B 同时领取，无 read/consume | 唤醒 D；0 读 0 消费，未闭合等待为 null |
| E ae65ddd4 | #3 等待 7230 ms 后 cancelled，无领取 | 未唤醒 D；0 读 0 消费；从 E 查不到 D 用量 |

由 B、C 单独查到相同 collaborationRun:12ed72cb；从 A 或 D 查只出现一行：9469 ms、1 Attempt、23 tokens（17 输入已含 4 缓存，6 输出，partial）。查询和撤权期间同一只读连接 data_version 11→11；运行/尝试/输入均 7，待审批 0，回执 3、历史 6、审计 2、同步事件 106、诊断点 641，前后一致。

**PASS · 追问另建绑定。** F 用 agent_follow_up 追问 B，同线程新建 d4（Run f2789e01，Attempt bf3bace5）；旧 d1 的 c1c9a9d3/c18e6089 仍 2 读 1 消费。新 d4 从 0/0 起；G 读一次时成员水位仍 25，旧游标 upsert d4 和 history:8，G 结算后 history:9 标记消费。最终 d4 为 1/1，d1 仍 2/1。追问的 MCP 传输段在各入口一致标为 transport_unresolved，未推算该段耗时。

## 门禁与联合验收缺口

- **FAIL · Server 现有测试。** 复核 10:47:22 启动的 Vitest 5.1.0 日志（提交前工作树）与候选差量：39 文件中 5 个失败，337/344 通过。6 个首个断点是旧清单或数量，仅多出 agent_query_run_details：orchestration-mcp-server.test.ts:30、delegation-control-plane-sse.test.ts:549、orchestration-facade.test.ts:422/454/1437、responsibility-handoff.test.ts:1440。第 7 个 delegation-driver-mount.test.ts:173 将 Pi 注册工具缩为三列，却与含 annotations 和 outputSchema 的完整 MCP 描述符比较；生产扩展已转发两字段。中止后的断言尚未验证。
- 待用户授权上述五个测试文件的 4B 修改，保留顺序、精确权限与固定指纹，更新三种工具清单、数量、查找条件及 Pi 描述符字段后重跑。未新增/修改测试（未授权）。
- **UNVERIFIED · 联合旅程。** Desktop 签字、接线及真实前台首次可见、审批和工具重叠等待、丢回执后重发、测量过期与裁剪后重查仍须单独取证。此处重放有实际回执，撤出由取消触发，未代验移交。
