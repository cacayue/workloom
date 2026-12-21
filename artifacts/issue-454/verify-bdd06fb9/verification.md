# M1.10 第二批｜F3A 独立联合验真

**候选 bdd06fb9，基线 4fc2c45f。** A 正常发送、B 已有线程拒绝与重送、C 委派历史与恢复通过。未建线程首发拒绝的查询授权仍为 **HUMAN_PENDING**。逐对象撤权只在查询服务的授权端口验证。生产 Host 仍只校验 local。

[脱敏读回](samples.json)保留 UTC 时间、毫秒、隔离标识前八位及关键原始行号。下文括号内为对应 JSON 字段。

## 证据范围

- 2026-12-22，735e6d5d 下用全新 Chrome 配置操作实际 Desktop，连接隔离 Host、业务库和诊断库。live、joint 均通过双上下文预检；按原始回执、观察记录及可见画面核对。用受控 Provider 发送驱动事件，无付费模型。协作使用 Host 实际挂载的 MCP 工具。
- 此后至 bdd06fb9 仅变更 Host 的测量读取与查询。保留两次桌面会话的原始输入和业务历史，按 bdd06fb9 重启 Host，在隔离副本用 host.queryRunDetails 重新查询。Host 与 Desktop 代理的健康响应、构建和实例一致；18 项迁移逐名相符。此次只验 Host 详情查询，不含 F3B 界面签字。
- 根门禁原始日志：6 项检查通过；39 个文件、344 个已有测试通过。（evidenceSources、gates）

## A｜正常发送到结算

- **PASS。** 首发命令 9f4c7eb6 → 输入 4bdf1783 → Run 988b23a4 → Attempt 218f5965。按命令、输入和 Run 取得相同的 83 条；其中 60 个测点均在原线程查到。
- 桌面单调时钟：点击 7601.4；后台渲染 28475.6，结算后仍没有 visible；切回首次可见 34542.4，耗时 26941。快照承载的可见点为 measured。驱动活动、首段正文、终态和结算各有记录；无原生首 token，返回 unknown。
- 同代 Host 的两个工具区间为 [35888.084,45441.004] 和 [39162.465,48925.997]，审批为 [42613.999,51891.584]。工具累计 19316.452，工具并集 13037.913，含审批并集 16003.500；Host 审批传输 2.621 不重复累计。换模、接续和压缩完成记录在裁剪同步流后保留。（A、missingEvents、trimmed）

## B｜预检拒绝、回执未知与重连

- **PASS。** 暂停续聊请求，在审批待决后放行。命令 a5dbc860 收到 409 Runtime:PendingRequestBlocksAction，界面保留草稿。按命令和线程均查到这次拒绝的 13 个测点，无对应输入或 Run。
- **PASS。** 截断原请求 dcf341e5 的 HTTP 200 回执。桌面显示未确认并保留草稿，Host 已有输入和 Run。再次点发送，原命令 20e384ca 的新请求 2d178b78 得到 replay。两请求只产生一个输入 e254d750、一个运行 7fb5a2db、一次派发。分页时断网，运行结算后重连；重叠续页按 key 覆盖，原桌面阶段的 127 条与当时完整快照相同。（B、pagination.liveB）
- **HUMAN_PENDING。** 另在 bdd06fb9 对未注册隔离项目发首个 launch。HTTP 409 Runtime:WorktreeUnavailable；诊断 #29 有 rejected。线程、回执、输入、Run 和 Attempt 均为零；按命令 9843e5fc、线程 d2f73b35 均返回 Run details unavailable。需产品与权限负责人决定没有线程时用什么证明请求归属；当前保持拒查。（B.newThreadDenied）

## C｜读取、消费、失效与只读性

- **PASS。** 桌面发起父运行 9deb9a1c，通过 agent_spawn 得委派 f3abf5b2 和成员运行 88403c0a。对该委派用 RPC 2、3 读取同一结果。第一次读取后取分页，断网期间第二次读取，线程序号 17 → 17，增量仅 history:3。重连重复读续页，父运行成功后序号 23，保留两次 read 和一次 consume。原始账本、父子两端的历史逐条相同。另在委派 438fe2f8 重放同一 RPC，仅记一次读取。（C、pagination.liveC）
- **PASS。** 新候选合并 A/B 线程 252 条；记录器就绪后合并 C 线程 71 条，重叠页相同，后续增量为空。C 另一次冷启动时记录器未就绪，中途返回 measurement_unavailable 和 cursor_reset；清空后 63 条，增量补回 8 个传输测点，结果仍等于完整快照。（pagination）
- **PASS。** 两份副本只清空同步流再启动，旧游标返回 replace、sync_gap 与 cursor_reset。七个查询保留范围内的事实、时长和首 token 解释与完整库一致。同号替换同步事件类型、读取身份或测量事件身份，均重取快照。另将测点保留时间推至两日前，模拟升级前无逐次历史，返回 expired_or_missing、unknown_before_upgrade；缺关联字段的 v3 诊断库迁移后未推算可见时间。（trimmed、identityChanges、old）
- **授权端口 PASS。** 在原账本用 createRunQuery 注入逐线程授权。撤销成员后，旧游标、按线程新查、按命令、输入、Run 和成员直查都拒绝。撤销父线程后从成员反查也拒绝；恢复权限后可查。55 次 Host 查询和 14 次端口查询前后，比对主库 24 张表的全部行及 data_version，无任何差异。（serviceAuthorization、businessSnapshots）

## 失败记录及原样复验

| 退回候选 | 原始差异 | bdd06fb9 读回 |
|---|---|---|
| 32777064 | 快照误标补齐，无工具与审批并集 | 5502589e 的 42133.5 为实测；954655c0 的并集 7225.731 |
| 735e6d5d | A 漏 8 个首发和 12 个审批传输或事务点；B 拒绝按命令 9 点、线程仅 1 点 | 20 点全回；拒绝两种查询均 13 点；重送及 C 首发也无缺行 |
| c31515e0 | 同号异源请求只剩校验起止及请求结束，误纳 3 点，计入 2.320077 | 两种查询均纳入 0 个异源点；只剩校验起止时也拒绝归并 |
| a87031fb | 原请求传输缺测，把早于受理约 7 秒的同号完整请求计为 2.153876 | 按运行和线程均不归并，报 transport_unresolved |

碰撞仅在副本设置，留存原始业务。跨代次、同代重复起点、异线程 Runtime 和 Desktop 合计 16 个异源点，最终未混入查询。存在歧义的请求标记缺口，仍返回可信业务和无冲突的传输。（previousCounterexamples、missingEvents、collisions）
