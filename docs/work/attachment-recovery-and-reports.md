---
milestone: M1.10
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/710
---

# P3.2b 附件恢复、会话记录与用量报表

基线 58b6dd0a，按[迁移表](../plans/2026-12-27-architecture/migration.md)执行。

## 验收标准

- [ ] 三入口认领中断、并发引用、未知提交及撤权可核对。
- [ ] 正文、导入批次与来源、删除证据和旧库按 F1–F3 读回。
- [ ] 用量与费用保留来源和未知值，可选动作失败不影响主流程。

## 执行步骤（Tasks）

- [x] 分项实施，隔离 Host 验证恢复，运行全检和已有测试。
- [ ] 独立验真。

## 验收证据

隔离 Host 使用临时 HOME、独立 SQLite、附件目录与本地合成协议端。证据在本机 Workloom/710 的 host.log、batch-final.png、storage.log、check-final.log 和 test-final.log。初次类型检查因构造参数属性触发 TS1294，改显式字段；首次界面检查发现外部来源误列受管补齐操作，已按来源移除并在中文界面复验。

- 三入口第二件校验失败返回 400，临时原件保留；编辑已派发输入返回 409。并发编辑同件一成一败，重开时已引用副本可读、存活线程无引用副本回收。丢弃首发响应正文后重启同键重送，仍为一个输入、一个 Run、一次 Attempt。清理中正文、附件和 pending 地址均 404。
- 驱动离线时恢复同源两批、空批、暂停、失败与已回退批次，按早期 ID 回退仅移除本批。BEGIN IMMEDIATE 竞争期间仍能查状态和快照。删除后恢复删前备份，快照和导入查询均 404，附件清空，报表排除；删去库外拒绝键后启动隔离，补回可重开。
- 累计 100→150、重复增量 80、线程 1000→1150 分别计 150、80、150。实报 1 USD、估算 2 USD、会话 72 CNY 分列，累计价格回退后总价未知。重复旧摘要不计，单独旧摘要标 legacy_summary_only。标题失败保留摘录，目录读回 missing、unavailable、ready。
- pnpm run check 六项通过，pnpm test 43 文件 436 项通过，含 v5 空库升级。批次和费用样本以当前库合成数据核验，非生产旧库或付费 Provider。未测原生 Electron 延迟、A63/A64 性能或跨驱动全量 F1–F3 组合；保留原读者，不据此撤旧。独验由交付负责人安排。
