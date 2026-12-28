---
milestone: M1.10
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/711
---

# M1.10 修复嵌套提交事件顺序并优化同步扇出

拆自 #708，基线 58b6dd0a。仅负责 thread-events、thread-event-source、thread-event-bus；读取与 HTTP 由原项负责。

## 验收标准

- [x] 嵌套提交同步返回前按重放顺序送达，回调新增索引订阅收到本批摘要，回滚、删除隔离。
- [ ] 隔离三成员与原基准同机对照。200/500 首帧、事务、扇出 p95 分别 ≤25/50、10/15、5/10 ms，载荷 ≤256/512 KiB；逐项核对 p50 事务 <3× COMMIT、扇出占比 <50%。
- [ ] 全检并交独验。

## 执行步骤（Tasks）

- [x] 复现并修复顺序。
- [x] 优化写入和事件读取，记录预算差距。

## 验收证据

#708 独验记录：第二监听者收到 201、204、202、203。

58b6dd0a → fa0036fb → 本项优化。Node 24.21.0，Ryzen 9 7845HX，同机独立临时库。原始日志在 ~/.local/share/agent/artifacts/Workloom/708/event-delivery/。分别运行 node apps/server/scripts/bench-thread-index-fanout.mts（base、candidate）与 bash 上级 ind-660d9518/observe.sh（*-observe）。5 预热、30 样本，随机 ID，非配对数据。

|线程·订阅|首帧 B / p95 ms|事务 p95 ms 前→后|扇出 p95 ms 前→后|事务倍数 p50 前→后|扇出占比 p50 前→后|
|---|---|---|---|---|---|
|200·1+1|126291 / 4.16|1.49→0.55|1.14→0.48|21.59→15.60|70.80→87.33%|
|200·4+4|126291 / 3.63|1.38→0.49|0.97→0.43|19.34→13.92|71.17→86.62%|
|500·1+1|315346 / 9.86|1.77→0.92|0.87→0.40|20.26→17.53|66.87→86.52%|
|500·4+4|315346 / 9.60|1.21→0.48|0.81→0.43|23.35→21.63|69.00→87.89%|

绝对预算通过，四组两项相对预算全部失败。写入缩短后同步扇出占比反升。独立归因 summary.log：500 线程、无详情、一个空索引回调，同样两次 append，包裹 source.summary 计时，5+30 样本逐对占比中位 83.69%（摘要 0.411 ms、事务 0.484 ms）。这是实测，不是下界。需 #708 读取方优化 thread-read-store 的 threadSummary 单行投影，再在组合候选复跑；不能直接复用 threadUpdated 载荷，因为同批后续 runUpdated 可改变摘要。

order.log 与 candidate-observe.log：两路及重放均 201–204，晚订阅 1，回滚 0，删除后无推送。three.log：原基准 1 父 3 run，插入三子及 running 委派，逐子交替追加父、子更新，首个父回调订阅摘要并嵌套追加父更新。嵌套及外层返回时两路均 4–7，与重放相同，子各 1，摘要仅父每批 1。仅 SQLite + 总线，不含真实 Provider 同时启动。pnpm run check 六项通过，pnpm test 43 文件 436 项通过，待主线程独验。
