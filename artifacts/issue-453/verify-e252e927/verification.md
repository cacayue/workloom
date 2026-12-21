# F2B 独立验真 · e252e927

**PASS：第二批 F2B 约定的发送旅程与四组 Host 开销。** 2026-12-22（上海），Node 24.21.0，Chrome 159，独立 Vite Desktop 和源码 Host，受控 Provider 提供标准事件，没有调用真实计费模型。预检 HEAD 为 3e418d4d，相对 e252e927 只有文档与归档；相对 1867710f 的运行代码仅 Desktop 有变化。

[同次脱敏样本](samples.json)收录四个隔离实例的 identity、browser、business、snapshots、points 和四组开销复算。下文用标识前八位索引。Host 与代理均为 200、同实例同构建，18 个迁移名与候选一致。页面操作、实际请求、Provider 派发及原页 SSE 单独记录；SQLite 只读。时间均为同进程同代单调毫秒，跨端只按请求和业务标识关联。

## 真实 Desktop 操作与同次读回

| 操作 | 预期与实际 | 证据索引 |
|---|---|---|
| 首发 | 点击 14235.9、发出 14271.5、返回 14306.2。请求 5a68ce6b 经校验、受理、写等待、提交，命令 23a4a1f4 对应输入 a300f775、Run 60a7ed8b、Attempt 09ed8681。首段收到 18351.3、提交 18372.7、可见 18419.1。 | enabled |
| 运行中加入队列 | 输入 0cf099bc 的初始回执 Run 为空；前轮结束后预检通过，领取为 391c836b，复用会话，独立派发。 | enabled / firstQueued → queuedDispatched |
| 续聊受理后丢回执 | 拦截原请求的 200 响应并断开，桌面提示未确认且保留草稿。两请求 a1ceec77、206a7a9b 共用命令 36086eb2；原样重送前后均为 3 输入、3 Run、3 Attempt。先到的正文随原请求归档，仅一条首次可见。 | enabled / beforeReplay → receiptGap → replayed |
| 显式重试、换模、恢复 | 第三轮受控失败后选 Other，点“以当前模型重新发送此轮输入”。命令 07d449fa 新输入 9e401a77，retryOfInputId 指向 ed5765bd。再切回 Test，前轮与覆盖位置可从账本核对，压缩后接续为 rebuild 且记录缺口。 | enabled / retryBase → retried → completedSwitch、ledger.handoff |
| 压缩 | 同一 Attempt aa8e097d 收到开始、两次相同完成、另一压缩仅失败。业务事实和测量均只记开始、完成、失败各一次，独立失败通知无推算起点。 | enabled / business.facts 51、53、54 |
| 审批时拒绝发送 | 真实页面已发出的请求 951db51f 在浏览器暂挂，审批生效后放行，409 Runtime:PendingRequestBlocksAction。原命令 649405c0 可查 rejected、操作、原因及线程，没有输入和 Run；前后业务记录都是 4 条输入、4 个 Run。 | enabled / pending → rejected |
| 并行工具与审批 | 两个工具运行中出现审批；页面允许一次，原请求清空，运行成功。按 spanId 配成两个工具区间和一个审批区间；独立复算工具工时 13716.79、审批 6117.83、三者时间并集 7225.73。未把三个区间相加作用户耗时。 | enabled / ledger.timeline 52–59、parallelMs |
| 折叠回复 | 开启长回复默认折叠，流式收到并提交后至展开前无 visible；展开动作 141025.7，首次可见 141102.6。 | enabled / foldedExtended → opened |
| 成功插话 | 插话输入 c2ba05d1 实际转交原运行 d85511fd，2 输入仅 1 Run、1 Attempt；原回答仅归 28d88ca0。 | native / steer、business |
| 插话投递未知 | 受控转交失败后，页面提示队列暂停。按原命令 b7580977 重送，两次 409 OutcomeUnknown，实际转交一次。同一输入 ee5a6fb7 保留排队待核，首请求为 accepted + steer_failed，次请求为 replay，均非预检拒绝。 | native / unknown → retriedSteer |

## 后台到达与首次可见

常规浏览器控制在切换后仍报告获焦，不用于前后台判定。另启空白配置的有窗 Chrome，关闭自动化焦点模拟；先在无业务时确认切换确实改变可见性和焦点。native 为该浏览器组，执行器仍为受控 Provider。

| 操作 | 后台隐藏、失焦 | 收到 / 提交 | 前台获焦 | 首次可见及来源 |
|---|---:|---:|---:|---|
| 首发，未结算前切回 | 16665.9 | 16718.7 / 16732.3 | 26922.6 | 26941.5，stream |
| 续聊，后台已结算再切回 | 34486.6 | 34539.2 / 34557.2 | 42108.9 | 42133.5，snapshot |

两次在后台都已收到正文并提交，目标 Run 的 visible 均为零；切回后画面有对应文字，各出现一次 visible。原页更新、结算及历史接替未重复计。核对 native.browser、snapshots.beforeFocus / foreground、hiddenTerminal / surfaced。驱动仅发标准活动和消息，两组正常采集的 9 个 Attempt 都有 activity 和 first_text，未伪造原生 first_token。

## 故障与开销

- off：关闭两端采集。failed：启用两端但诊断目录不存在，写入器 unavailable。均在真实页面首发，接收两个并行工具和审批，允许一次、结算后刷新；各一条回执、一条输入、一次派发，审批从 1 到 0，原回复可见且 Run 成功。off 没有测量 POST；failed 写入 0，单次结算读回 desktop:writer_unavailable 为 10。
- fourGroups：核对原始 fresh / restart 320 份样本、160 份主库与 80 份诊断库。审批、父子派发、读取、消费、重同步及重启前后结果一致。慢写实际持锁 80 次，锁内均有待写且落库数不变。正常和慢写各写入 13600 点，额外关停计损各 480；不可用含关停计损 14080。
- 复算最近秩 p95，业务增量上限 max(5 ms, 5%)，事件循环 2 ms，主库写等待 1 ms。36 项均达标。三类最大增量分别为慢写启动 +4.7050、正常事件循环 +0.1720、不可用写等待 +0.0043 ms。该对照测量 Host，不涵盖浏览器帧开销。
- 同代码根检查 6 项、已有套件 344 项均通过（交付方执行，独立读取日志）。未做 F3A 查询与聚合验收、真实付费模型连通或产品人工签字。适用范围为隔离实验。
