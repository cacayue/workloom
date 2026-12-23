---
milestone: M1.10
feature: delivery-trace
status: open
ref: https://github.com/cacayue/workloom/issues/480
---

# [Refactor] M1.10 协作治理完全清理

[五批计划](../plans/2026-12-17-conversation-observability/08-collaboration-simplification.md) · 单一集成候选，分批验收。范围不含 F5 录制和新增调度器。

## 验收标准

- [ ] 过期执行不复活，部分撤出不影响同批其他任务。
- [ ] 运行时无独立责任协议、专表、正式看板裁决；保留轻量处置、共享与权限。
- [ ] 新装、升级、恢复和三入口真实验证均有独立证据。

## 执行步骤（Tasks）

- [ ] R1 执行隔离
- [ ] R2 移除责任协议
- [ ] R3 精简处置与看板
- [ ] R4 迁移与物理清除
- [ ] R5 残留清点与独立验收

## 测试变更边界

2026-12-23 已授权仅清理下列现有测试文件中的退役行为，更新对应工具、字段及表断言。不得新增测试；只有全部用例失效才允许删整文件。保留权限、隔离、恢复和历史升级覆盖。

- R2：orchestration-mcp-server.test.ts、delegation-control-plane-sse.test.ts、responsibility-handoff.test.ts、contracts 的 delegation.test.ts。保留 B4 未确认写者退出时的锁定与无关队列可用性。
- R2/R3：context-continuity.test.ts、thread-reference.test.ts。上下文接续和旧引用隔离不是责任协议，不按关键词删除。MCP 与 SSE 中的看板断言随 R3 同步。
- R3/R4：delegation-store.test.ts、sqlite-persistence.test.ts。区分 v16 历史迁移与当前有效结构，保留迁移、触发器和委派约束检查。

- R2 另授权 host-harness.testkit.ts 仅同步 parent、root 两份预期清单，移除两个交接工具。

## R4 迁移授权

2026-12-23 授权编写前向迁移。仅在隔离新库和可恢复测试副本验证删除 deliverable_associations、responsibility_handoffs、deliverable_responsibilities 及专属索引。先核对历史保留、失效任务撤出及恢复能力，未确认写者退出或存在不可映射记录时必须在调度前阻断。禁止操作日常库和安装版。

## 验收证据

基线 39d739a3，计划 b69c52e2。R1 隔离候选 25b32281：Server 类型检查通过，定向测试 51/58；responsibility-handoff.test.ts 的 7 项旧责任行为失败，非联合放行。

R2 a91025cc：类型检查及定向测试 45/45 通过。隔离新库真实 MCP 发现 parent/root/board 为 14/4/4，旧工具调用拒绝，两个旧 HTTP 入口均返回 404。保留写者锁定、历史引文隔离。证据：本地 artifacts/issue-480/r2/answer.html。

**R4 启动阻断**：旧库可重新领取原责任已失效任务。调度启动前必须在隔离副本复现并核对过期输入、续跑、委派及合批通知；只撤失效项。映射或写者退出不明时拒绝切换。R2 删除旧接口测试不能关闭此反例。

R3 b4d4a2e（插话修复 826a2d9）：隔离新库回环 MCP 两读一消未自动采用，显式处置成功，旧字段拒绝。首次全量 331/332，R1 额外 running 条件误拒已领取的首次插话，恢复原条件后重放用例和全量 332/332 通过。旧文档链接修复后 gov:all 通过。o200k_base 对照 39d739a3 → R3 静态指令 Token：parent 855 → 543，root 398 → 168，board 225 → 174，不含工具定义。证据：本地 artifacts/issue-480/r3/answer.html、count.py、tokens.log。待 R5 真机和完整门禁。

R4：另获授权将 board_revisions.checked_through 的非空记录归档并清除旧列与占位写入。v17 在隔离库验证新装、升级、重开、拒绝未确认写者及事务回滚。旧库原可领取 old，升级后仅 valid 可用，混合通知仅余 good。修复终态插话共用 Attempt 被误拒，以及 v14 明确只读运行被当成写者（首次 331/332）。最终 check 六项、39 文件 332 项通过。证据：本地 artifacts/issue-480/r4/ 下 claim.log、cutover-readback.log、board-v17.log、check-v17.log、test-v17.log。待独立验收。

R5 首轮 e04d5111 未通过：责任表为空时跨线程 Attempt 错绑漏检。移除通用映射检查的责任行前提；仅重建涉及责任绑定的批次，保留 v9 历史通知指针。隔离副本四组对照：有无责任行均拒绝错绑、保留 v16，正常副本均升级 v17。最终 check 6/6、测试 332/332。证据：artifacts/issue-480/r5/empty-cross-fixed.log、check-fixed.log、test-fixed.log。已获准仅在隔离开发版复用现有 Codex 登录执行最小合成双成员协作和返修，待独立复验。
