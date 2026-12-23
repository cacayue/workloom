---
milestone: M1.10
feature: delivery-trace
status: done
ref: https://github.com/cacayue/workloom/issues/480
---

# [Refactor] M1.10 协作治理完全清理

[五批计划](../plans/2026-12-17-conversation-observability/08-collaboration-simplification.md) · 单一集成候选，分批验收。范围不含 F5 录制和新增调度器。

## 验收标准

- [x] 过期执行不复活，部分撤出不影响同批其他任务。
- [x] 运行时无独立责任协议、专表、正式看板裁决；保留轻量处置、共享与权限。
- [x] 新装、升级、恢复和三入口真实验证均有独立证据。

## 执行步骤（Tasks）

- [x] R1 执行隔离
- [x] R2 移除责任协议
- [x] R3 精简处置与看板
- [x] R4 迁移与物理清除
- [x] R5 残留清点与独立验收

## 测试变更边界

2026-12-23 已授权仅清理下列现有测试文件中的退役行为，更新对应工具、字段及表断言。不得新增测试；只有全部用例失效才允许删整文件。保留权限、隔离、恢复和历史升级覆盖。

- R2：orchestration-mcp-server.test.ts、delegation-control-plane-sse.test.ts、responsibility-handoff.test.ts、contracts 的 delegation.test.ts。保留 B4 未确认写者退出时的锁定与无关队列可用性。
- R2/R3：context-continuity.test.ts、thread-reference.test.ts。上下文接续和旧引用隔离不是责任协议，不按关键词删除。MCP 与 SSE 中的看板断言随 R3 同步。
- R3/R4：delegation-store.test.ts、sqlite-persistence.test.ts。区分 v16 历史迁移与当前有效结构，保留迁移、触发器和委派约束检查。

- R2 另授权 host-harness.testkit.ts 仅同步 parent、root 两份预期清单，移除两个交接工具。

## R4 迁移授权

2026-12-23 授权编写前向迁移。仅在隔离新库和可恢复测试副本验证删除 deliverable_associations、responsibility_handoffs、deliverable_responsibilities 及专属索引。先核对历史保留、失效任务撤出及恢复能力，未确认写者退出或存在不可映射记录时必须在调度前阻断。禁止操作日常库和安装版。

## 验收证据

**R5 终验通过 · 生产候选 9b2769e6，基线 39d739a3。** 下文按时间保留首轮失败与返修记录。旧客户端须升级；未确认写者退出或任务映射失败时，保留旧库并停止切换。

- 真实 Codex 在隔离 Desktop 完成双成员与追问。四端静默窗口另用受控 Provider：新库与 v16 升级库均从排队消息打开详情，B、C 完成后以不同请求 ID 两次读取 B，父轮结算。按同一 input 对照 Desktop、CLI JSON、MCP SDK 和 Host，水位 69 各 27 个唯一键；除传输模式和随机游标外全部字段一致。B 两读一消，C 零读零消，共享运行只计一次，全表无变化。
- 另用 agent_follow_up 追问 B，再用 agent_spawn 派 E。B 迟到不覆盖 E，C 独立完成；重开无新增派发。证据位于本地 artifacts/issue-480/r5-final/ 的 answer.html、fresh-joint.json、upgrade-joint.json、swap.json。A2 人工终审独立安排。


基线 39d739a3，计划 b69c52e2。R1 隔离候选 25b32281：Server 类型检查通过，定向测试 51/58；responsibility-handoff.test.ts 的 7 项旧责任行为失败，非联合放行。

R2 a91025cc：类型检查及定向测试 45/45 通过。隔离新库真实 MCP 发现 parent/root/board 为 14/4/4，旧工具调用拒绝，两个旧 HTTP 入口均返回 404。保留写者锁定、历史引文隔离。证据：本地 artifacts/issue-480/r2/answer.html。

**R4 启动阻断**：旧库可重新领取原责任已失效任务。调度启动前必须在隔离副本复现并核对过期输入、续跑、委派及合批通知；只撤失效项。映射或写者退出不明时拒绝切换。R2 删除旧接口测试不能关闭此反例。

R3 b4d4a2e（插话修复 826a2d9）：隔离新库回环 MCP 两读一消未自动采用，显式处置成功，旧字段拒绝。首次全量 331/332，R1 额外 running 条件误拒已领取的首次插话，恢复原条件后重放用例和全量 332/332 通过。旧文档链接修复后 gov:all 通过。o200k_base 对照 39d739a3 → R3 静态指令 Token：parent 855 → 543，root 398 → 168，board 225 → 174，不含工具定义。证据：本地 artifacts/issue-480/r3/answer.html、count.py、tokens.log。后续复验见下。

R4：另获授权将 board_revisions.checked_through 的非空记录归档并清除旧列与占位写入。v17 在隔离库验证新装、升级、重开、拒绝未确认写者及事务回滚。旧库原可领取 old，升级后仅 valid 可用，混合通知仅余 good。修复终态插话共用 Attempt 被误拒，以及 v14 明确只读运行被当成写者（首次 331/332）。最终 check 六项、39 文件 332 项通过。证据：本地 artifacts/issue-480/r4/ 下 claim.log、cutover-readback.log、board-v17.log、check-v17.log、test-v17.log。独立验收见下。

R5 首轮 e04d5111 未通过：责任表为空时跨线程 Attempt 错绑漏检。移除通用映射检查的责任行前提；仅重建涉及责任绑定的批次，保留 v9 历史通知指针。隔离副本四组对照：有无责任行均拒绝错绑、保留 v16，正常副本均升级 v17。最终 check 6/6、测试 332/332。证据：artifacts/issue-480/r5/empty-cross-fixed.log、check-fixed.log、test-fixed.log。已获准仅在隔离开发版复用现有 Codex 登录执行最小合成双成员协作和返修，待独立复验。

R5 复验 9b2769e6：迁移错绑、v9 指针与混合批次通过。隔离开发版真实 Codex 双成员协作中，B 两读一消、C 未读，共享运行去重，追问 B 后刷新可恢复。水位 60，MCP 43 条与 Desktop 32 条中有 10 条共同协作事实一致；水位 88，Desktop、CLI、Host 46 条一致，静默查询 data_version 2 → 2。两组不能拼成四端同水位结论。受控函数撤权不替代 MCP 会话复验。证据：artifacts/issue-480/r5-recheck/answer.html、comparison.json、desktop60.json、mcp.json。待同定位联合查询、升级库实页、实际会话撤权与换成员、迟到重连补验。

R5 联合补验（受控 Provider，真实开发页面、CLI、MCP SDK、Host）：新库和 v16 升级库均按同一 input 在水位 67 读完 24 条。逐键核对除传输模式、随机游标外的全部字段一致，静默窗口全表无变化，data_version 3 → 3。断网恢复 50 → 54；父轮结束后旧 SDK 被拒，隔离副本权限替换只见 C，重启游标重置。证据：artifacts/issue-480/r5-joint/。两库样本中 B、C 均零读零消，权限替换不等于换人返修；两项另行补验。
