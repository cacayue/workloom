---
title: 编排器质量门禁与多层验证思路
status: distilled
non_normative: true
source: Gemini Chat & Canvas (2026-12-03)
domains: [verification, testing, orchestration]
open_questions:
  - 讨论稿中的 Layer 3（Storybook + ariaSnapshot）与 Layer 1/2（vitest）在正式落地前，必须严格对齐本仓 ADR 0012（desktop 固定 4A、不设自动化断言套件）及核心包写测试授权边界
  - 砍掉 15 秒只读检索子代理后，原用例矩阵中的 TC-05（检索超时降级）已废弃，需在立项时补齐看门狗与人工接管对应验证项
adopted_by: []
---

# 05. 编排器质量门禁与多层验证思路

> 覆盖原 Canvas 内容块 `13/14`、`15/16` 及完整对话第 6、15、16、18、19 轮讨论内容。

> **与本仓现行规范对齐警告**：本篇为外部讨论构想。本仓 [AGENTS.md](../../../AGENTS.md) 与 [ADR 0012](../../decisions/0012-desktop-verification-without-test-suite.md) 明确规定：**desktop 不设自动化断言套件，固定走 4A（静态检查、同构 Story、离屏观测与实页验收）；核心包与治理脚本默认不写测试，须经任务合同或用户明确授权**。后续正式立项时，必须以本仓现行规则裁切本篇思路，不得直接套用。

---

## 一、讨论期四层验证金字塔构想

1. **静态门禁**：`pnpm tsc --noEmit` 与 Lint（如 `@shadcn/lint` / 仓库现行 `pnpm run check:fast`）。
2. **Layer 1（编排核心逻辑，`< 1s`）**：基于 `@effect/vitest` + `Effect TestLayer`（内存仓储 + Fake 子代理 + Fake 校验器 + 可控时钟），验证核心状态机、调度、熔断与竞态。
3. **Layer 2（持久化与并发锁集成，`~3s`）**：基于真实临时 SQLite，验证单一 `plan` 锁冲突、事务原子性与进程重启恢复。
4. **Layer 3（UI 状态投影验证）**：通过 Storybook 覆盖右侧抽屉进度与主对话框 `1/N` 聚焦卡片交互态（落地时对齐本仓 4A 离屏观测与实页验收流程）。

---

## 二、核心验证方向（5 大维度）

1. **调度与单一 `plan` 真源**：同功能纯串行排队、顺序自动接棒、`git diff --stat` 回写单一 `plan` 且不覆盖原始目标。
2. **状态机、熔断与看门狗**：`verifying` 失败 2 次自动回炉、第 3 次挂起保留现场推聚焦卡；三道看门狗（60s 空闲、死循环 `>= 4` 次、25 Turns）熔断挂起。
3. **人机交互与并发竞态**：聚焦卡片 `1/N` 阻塞度优先排序、逐题提交立即唤醒对应子代理、`version` 乐观锁拦截重复提交与过期响应。
4. **谱系取消与权限红线**：父线程取消级联终止非终态子任务并撤回待决卡片、保留已 `completed` 产物；三类硬红线前置拦截并转聚焦卡审批。
5. **持久化与重启恢复**：临时 SQLite 锁互斥、服务重启后恢复队列与待决聚焦卡片、断线重连 `Snapshot + SSE` 按 `eventId` 无漏追平。

*(注：早期对话中曾列有 `TC-05` 验证 15 秒只读检索超时降级，第 11 题砍掉该子代理后已同步移除。)*

---

## 三、代表性用例骨架参考：`TC-02`（Canvas 内容块 13/14）

- **场景**：`verifying` 失败 2 次自动回炉，第 3 次挂起并推送聚焦卡片。
- **测试替身**：
  - `FakeVerifierLayer`：基于 `Ref.make(0)` 计数，连续返回 `{ ok: false, outputSummary: "TS2322 error on attempt #${attempt}" }`。
  - `WorkloomOrchestratorTestLayer`：注入内存仓储、Fake 子代理与 `FakeVerifierLayer`。
- **双断言要点（持久化状态 + UI 投影队列）**：
  1. 总校验尝试次数 `totalAttempts === 3`（初次 1 次 + 自动回炉 2 次）；
  2. 任务终态停留在 `finalTask.state === "awaiting_user"`（保留现场不丢弃）；
  3. 聚焦卡片队列长度 `focusedCards.length === 1` 且 `focusedCards[0].taskId === taskId`；
  4. 卡片选项 ID 序列为 `["retry_once", "adjust_plan", "mark_failed"]`。
