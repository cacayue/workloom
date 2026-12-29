---
milestone: M1.10
feature: bugfix
status: done
ref: https://github.com/cacayue/workloom/issues/523
---

# 重启保留未派发的排队任务

## 验收标准

- [x] 确认未派发且零 Attempt 的托管委派及普通首轮保留身份、权限与顺序，开关控制继续或暂停，不重放已送达任务。

## 执行步骤（Tasks）

- [x] 修复 Host 恢复与委派收敛，同步 ADR 0017，隔离升级复验。

## 验收证据

旧库隔离升级后，托管委派、Run、输入 ID 与 firstContext 均保持，按 approval-required 完成。关闭开关后，独立副本分别经 resumeThread 继续原输入、cancelRun 取消原 Run。普通首轮开启时派发一次，关闭时暂停且零 Attempt。同目录两个写任务按原顺序串行执行。已预留派发、待审批、已取消输入及已收尾线程均未派发。使用隔离 Host 和 fake Provider；桌面队列组件显示一条待发，点击继续触发回调。

全仓检查通过。快检和全量测试均在 sqlite-persistence.test.ts 的 claims a validated head once and records Stop and promotion atomically 失败（全量 433/434）：夹具依赖重启取消首轮以腾出第二条输入。经单项授权，仅在该用例准备阶段重启后显式取消首轮并恢复队列，保留原事务断言。目标文件复验 19/19。

### 托管成员独立视图

独立验收发现父线程 → Members → child 只有排队文字和中断按钮。现复用队列托盘，仅由有管理权限的父线程对当前授权成员的暂停 Run 提供继续操作，和中断互斥。

### 独立验收 · 9a307759

- 旧版 4c1b687e 在匹配的 state/scratch 自然生成样本，未修改数据库。真实 Host、Desktop 和受控 Provider，关闭自动继续后从父会话进入成员页，双击继续，原委派 b92e0c33、Run f47f9428 和输入 38afd4a2 保持，逐次审批，进入 running，仅一个 Attempt。独立副本点中断，原 Run 取消，零 Attempt。
- 原隔离样本 0c46163f 在正式 Host 下恢复失败：脚本直接注入的工作目录不是 state/scratch，返回 Runtime:WorktreeUnavailable，零派发。新旧版目录校验一致；改库映射目录的实施自测不计入验收。
- db934f13 已独立验证普通首轮继续与取消、同目录顺序、重复重启不重放及上述负例。后续仅补成员视图及文档。历史和只读入口保护为源码复核。
- 9a307759 独立快检、PM 扫描、全仓检查和 43 文件 434 项测试通过。
