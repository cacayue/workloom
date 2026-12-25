# 独立核验与历史反例

[结果](07-experiment-results.md) · [产品](../../product/README.md) · [送达工作项](../../work/m1.10-input-delivery.md)

独立只读审查使用 gpt-6.2-astra / high，另由新线程回放。证据路径相对结果页的本机证据根。

## J：行为等价，准备条件不同

j1 evidence/actions #20/26、j2 raw.jsonl 47/85：200 和数据库受理在丢响应之前，刷新换模型后原输入按钮、标题和菜单正确，冻结请求重放未增执行。两组首次点的是只读查询，排除；有效编辑器重放为 #33/37 和 133–137、158–162 行。放弃后两种新发见 #38/39、40/43 和 163–225 行。均新增一次执行。j1 经 CLI full-access 且通知有字段解码问题，j2 注入驱动 read-only；执行 Agent 权限一致，业务运行权限不一致。

## #510：同一现象不能按两套标准判

两组均从队列及原请求查未确认、原请求查拒绝；拒绝 Input 仅只读补证。目标成功前后均保持正确送达色与状态。拒绝刷新未重发、保留新稿，但原提示消失。s2 判 FAIL，s1 判缺证。合同未要求明确拒绝解除冻结后永久保留提示，故统一为**刷新后 Command 点击缺证**，不判通过、产品失败或全局不可达。s1/actions.log 9–15 另写未确认新稿，s2/steps.log 6–10 保留原稿，另写见 reject/steps.log 2–4，未确认新稿覆盖不等。

同一 dad14872.dirty dist、Host 616b2a16-abec-4cca-98c0-4135dcd6cae8，双路同实例、迁移 19 项。共享依赖未冻结：两场间 contracts 的 working-board.ts、runtime/index.ts、thread-read.ts、thread-contract.ts 修改时间变化。无法保证运行版本相同，未证明它导致入口消失。两组均尝试合批，第二终态未证，另起单线程后才成功；事件队列归因未证。

## 两个真实生产差量均被两种方法检出

history/report.md、review.png、s.actual、j.actual、index.log。隔离 HEAD 构建正对照与各自反向生产差量，使用候选 Host，不是原 Desktop。回放者知目标，跨中断超时，不计成本。

- 384865ad 仅撤 run-evidence.ts。s1/s2 的 good2 与 bad2、goodR2 与 badR2：HTTP 200 下坏版详情随目标从运行中变已完成，正版仍为琥珀未确认或红色拒绝。未补查拒绝 Input。
- 4d98f4e8 三文件三方还原，保留无关新逻辑。j1goodD2/j1bad2、j2good2/j2badD2：坏版换模型后三处误示当前模型重新发送，但仍同键同 Input、Run/Attempt/启动均 2/2/2。只数后端会漏检。未回放编辑器。

证明两套操作可暴露这两项错误，不能证明新 Agent 盲检率、整个历史集或全旅程无退化。
