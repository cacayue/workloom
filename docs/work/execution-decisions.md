---
milestone: M1.10
feature: foundation
status: done
ref: https://github.com/cacayue/workloom/issues/707
---

# P3.1b 执行判断收敛

基线 a54a40b2。按[迁移表](../plans/2026-12-27-architecture/migration.md)收敛 Host 重复判断，数据治理留给 P3.2b。

## 验收标准

- [x] 受理、认领、派发与结算保留写锁、未知结果和错误语义，A22 逐次授权。
- [x] A35 删除及恢复按可见性读取，A41 双向切换区分三类对象。

## 执行步骤（Tasks）

- [x] 实施并隔离验证 Host，交主线程独验。
- [x] 主线程独立验真。

## 验收证据

a54a40b2 已含 686dbcaf，正常退出读取最新保存值。原计划按启动快照推断会误判开关双向切换，已同步 A41、C05 和恢复说明。六项全检通过，既有测试 43 文件 436 项通过。A22 共享交互模式缺省与支持判断；委派拒绝及权限上限由既有测试覆盖。

隔离 Host 39b1c6aa-3e9e-4d07-9587-50f06d8772e8，使用本机协议回放。证据私存 Workloom/707：

- receipt.log：丢弃首发响应，驱动收请求未确认即退出。同键重送命中原输入和 Run，重启后仍仅一次 Attempt，保留 possiblyDelivered、ackLost 和空原生结果。
- clean.log、visible.log：注入 cleaning 后快照与 SSE 均 404；另一路归档再恢复可读，删除和恢复删前备份后均 404。游标超前要求重同步。
- normal、crash 两组 on/off：正常退出关转开保留运行、开转关结算；异常中断两向都未在退出时结算。重开后仅开启组各产生一次带来源的系统续跑。
- paired.log：同目录写者阻止第二个 Run 派发。关闭续跑重启后，后者原 ID、零 Attempt、user_stop，手动继续后一次派发；另一线程尚无 Run 的原输入首次执行成功。取证脚本首轮与 Python queue 模块重名，在启动前失败，改名后完成。

P3.2b 接手 runtime-host.ts 的队列编辑与 conversation-store.ts 的正文、导入和删除路径。保留同库游标过滤和事务内删除检查。

### 独立验真 · 38e7a977

独立构建的隔离 Host 在撤下原模型后接受恢复请求，但派发前重新检查并拒绝，零 Attempt。清理中、删除后及恢复删前备份时，快照和 SSE 均返回 404。双向切换下的正常退出、异常中断及三类对象恢复符合预期。同键重送再重启仍仅一次 Attempt；同目录第二写者等待，解除暂停后仅派发一次。

委派权限上限与拒绝语义通过源码和既有测试核对，未动态改变委派上限。复用同版全检与 436 项测试。本机证据：Workloom/707/independent/answer.html。
