# 线程工作台

提交回合后区分受理回执、流式消息与终态。重载线程，从消息列表及对应 run 的最终记录确认不重发、不断序。

Story 入口：`features-conversation--retry-launch`。视觉状态以[设计契约](../../../../ui-design/DESIGN.md)为准。

- `BD-TW-01` · [L2](../../../../apps/server/src/runtime/__tests__/bdd-thread-workbench.test.ts)：注册项目后不创建槽位；首发创建隔离工作树，重放回执不新增运行，重载读回绑定与消息顺序。
- `BD-TW-02` · [L2](../../../../apps/server/src/runtime/__tests__/bdd-thread-workbench.test.ts)：缺省与 auto 在相同策略下等价：支持 Steer 则投递给当前回合，否则入队；审批期间拒绝新发送（Runtime:PendingRequestBlocksAction），保留已排队输入。
- `BD-TW-03` · [L2](../../../../apps/server/src/runtime/__tests__/bdd-thread-workbench.test.ts)：流式取消后可继续发送；三次请求交接时最多一个所有者，中断等待者不会阻塞后续请求。
- `BD-TW-04` · [L2](../../../../apps/server/src/runtime/__tests__/bdd-thread-workbench.test.ts)：从已结束回合分叉，在子线程发送后父线程账本保持不变。
- `BD-UI-01` · [L3 Desktop 4A](../RUNBOOK.md)：在真实页面读回主题、双语、窄屏和草稿回执；切换线程后旧 EventSource 不再更新页面（#286）。
