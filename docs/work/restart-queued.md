---
milestone: M1.10
feature: bugfix
status: verifying
ref: https://github.com/cacayue/workloom/issues/523
---

# 重启保留未派发的排队任务

## 验收标准

- [ ] 零 Attempt 的托管委派及普通首轮保留身份、权限与顺序，开关控制继续或暂停，不重放已送达任务。

## 执行步骤（Tasks）

- [x] 修复 Host 恢复与委派收敛，同步 ADR 0017，隔离升级复验。

## 验收证据

旧库隔离升级后，托管委派、Run、输入 ID 与 firstContext 均保持，按 approval-required 完成。关闭开关后，独立副本分别经 resumeThread 继续原输入、cancelRun 取消原 Run。普通首轮开启时派发一次，关闭时暂停且零 Attempt。同目录两个写任务按原顺序串行执行。已预留派发、待审批、已取消输入及已收尾线程均未派发。使用隔离 Host 和 fake Provider；桌面队列组件显示一条待发，点击继续触发回调。

全仓检查通过。快检和全量测试均在 sqlite-persistence.test.ts 的 claims a validated head once and records Stop and promotion atomically 失败（全量 433/434）：夹具依赖重启取消首轮以腾出第二条输入。经单项授权，仅在该用例准备阶段重启后显式取消首轮并恢复队列，保留原事务断言。目标文件复验 19/19。待独立验收。
