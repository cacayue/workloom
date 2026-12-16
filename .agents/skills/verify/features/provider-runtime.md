# Provider 运行态

从 Provider 列表触发重新检测；失败保留旧列表，重试成功清除错误。对照 Host 检测结果、连接态与可用模型，区分配置存在与驱动可用。

Story 入口：[设置页检测失败](../../../../ui-design/README.md#诊断与实例) `workbench-settings-page--providers-failed`（仅演示检测反馈与重试，旧列表保留仍查实页）。视觉状态以[设计契约](../../../../ui-design/DESIGN.md)为准。

- `BD-PR-01` · [L2](../../../../apps/server/src/runtime/__tests__/bdd-recovery.test.ts)：分别验证正常停机与未收尾数据库恢复；等待审批的回合不自动重发，可人工恢复。
- `BD-PR-02` · [L2](../../../../apps/server/src/persistence/__tests__/sqlite-persistence.test.ts)：双连接竞争只能领取一次，暂停后不领取；命令重放不能冒领冲突载荷，Stop 和晋升保持原子性。
- `BD-PR-03` · [L1](../../../../apps/server/src/providers/codex/__tests__/codex-adapter-contract.test.ts)：审批写入失败保留 pending，竞态只解决一次；同实例改选项不重开会话。Host 的只读槽位、策略上限与审批停队在工作台切片读回。
- `BD-PR-04` · [L1](../../../../apps/server/src/providers/codex/__tests__/codex-stdio-wire.test.ts)：子进程 EOF、EPIPE 和强制退出后未决请求收敛；Host 另验单轮失败后仍能发送。
