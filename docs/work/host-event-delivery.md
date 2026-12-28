---
milestone: M1.10
feature: foundation
status: open
ref: https://github.com/cacayue/workloom/issues/711
---

# M1.10 修复嵌套提交事件顺序并优化同步扇出

拆自 #708，基线 58b6dd0a。仅负责 thread-events、thread-event-source、thread-event-bus；读取与 HTTP 由原项负责。

## 验收标准

- [ ] 嵌套提交同步返回前按重放顺序送达，回调新增索引订阅收到本批摘要，回滚、删除隔离。
- [ ] 隔离三成员与原基准同机对照。200/500 首帧、事务、扇出 p95 分别 ≤25/50、10/15、5/10 ms，载荷 ≤256/512 KiB；逐项核对 p50 事务 <3× COMMIT、扇出占比 <50%。
- [ ] 全检并交独验。

## 执行步骤（Tasks）

- [ ] 复现并修复顺序。
- [ ] 优化写入和事件读取，记录预算差距。

## 验收证据

#708 独验记录：第二监听者收到 201、204、202、203。
