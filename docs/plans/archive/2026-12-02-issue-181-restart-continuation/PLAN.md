---
type: dev-plan
issue: 181
milestone: M1.3
track: flow
status: archived
code_status: merged
verify_status: verified
prs: [184]
created_at: 2026-12-02
updated_at: 2026-12-02
---

# #181 可选的 Host 重启后自动续跑（对标 T3 RestartContinuation）

## 目标边界与授权

- **父 Issue**：[#181](https://github.com/cacayue/workloom/issues/181)（垂直切片：[S1 #182](https://github.com/cacayue/workloom/issues/182) · [S2 #183](https://github.com/cacayue/workloom/issues/183)）。
- **范围**：在 [ADR 0013](../../../decisions/0013-t3-restart-recovery-and-process-cleanup.md) 物理清场与无锁收敛底座上，按 [ADR 0017](../../../decisions/0017-optional-restart-continuation.md) 新增默认关闭的 `continueThreadsAfterRestart` 全局开关、SQLite `runs.restart_continuation_of_run_id` 续跑链、启动恢复资格守卫与 5 分钟 3 次熔断，以及桌面端本地化系统提示条。
- **不包含**：不恢复 `needsReconciliation` 锁；不重放重启前仅 `queued` 的 Run；不引入 `prepareForShutdown` 停机预写双轨；本期不做桌面端 Settings 面板开关 UI；默认按 4A 走既有校验，未获明确 4B 授权不修改或新增测试文件。
- **当前授权**：已获授权建单并在独立 worktree 落盘 ADR 0017 与本计划；代码实现、提交、推送与 PR 需另行确认。

## 设计与分析索引

- [ADR 0017：可选的 Host 重启后自动续跑与连环崩溃熔断](../../../decisions/0017-optional-restart-continuation.md)
- [ADR 0013：对标 T3 重启恢复、进程清场并废除 needsReconciliation 与人工解除](../../../decisions/0013-t3-restart-recovery-and-process-cleanup.md)
- [02 运行核心、可选研发流程与 Agent Provider](../../../architecture/02-runtime-and-providers.md#发送原生回合与中断恢复)

## 开发前检查

1. **归属**：配置契约归 `packages/contracts/src/settings/server-settings.ts` 与 `apps/server/src/settings/server-settings.ts`；续跑链存储与幂等入队归 `apps/server/src/persistence/runtime/schema.ts` 与 `execution-store.ts`；启动恢复触发与资格/熔断判定归 `apps/server/src/runtime/runtime-host.ts`（或同目录独立 `restart-continuation.ts` 供 `runtime-host.ts` 唯一调用）；时间线展示归 `apps/desktop/src/features/thread/conversation-stream.tsx` 与 `apps/desktop/src/i18n/resources.ts`。
2. **实现选择**：**扩展**现有 `ServerSettings`、`execution-store.recoverPreviousProcess` 与 `runtime-host` Outbox 派发循环，不新建第二套队列或独立调度守护进程。
3. **多阶段状态**：仅复用现有 `Run.status`（`queued` → `running` → `succeeded/failed/cancelled`），不新增状态枚举；通过可空外键 `restart_continuation_of_run_id` 标识系统续跑链。非法转换守卫：仅允许原 `status = 'running'` 且已绑定 `providerThreadId`、未收尾、无 `cancel_requested_at`、无未决 `request` 项且 5 分钟内续跑链 `< 3` 的中断 Run 生成续跑 Run；重复触发由 `command_receipts`（`restart-continuation:<sourceRunId>`）幂等拦截。
4. **旧入口退役**：无旧入口替换；默认 `continueThreadsAfterRestart: false` 时与既有 ADR 0013 路径完全等价。

## 实施步骤

1. **S1（[#182](https://github.com/cacayue/workloom/issues/182) · 契约与服务端）**
   - `packages/contracts`：`ServerSettings` 新增 `continueThreadsAfterRestart: boolean`；`Run` Schema 与类型新增可选 `restartContinuationOfRunId`。
   - `apps/server/src/settings/server-settings.ts`：解析并默认 `continueThreadsAfterRestart: false`。
   - `apps/server/src/persistence/runtime/`：`schema.ts` 与 SQLite 迁移为 `runs` 表新增可空 `restart_continuation_of_run_id`；`execution-store.ts` 读写透传、`recoverPreviousProcess` 返回本次 `hostRestart` 中断的 `running` 候选，并补齐续跑链查询与幂等续跑入队。
   - `apps/server/src/runtime/`：新增纯函数守卫与 5 分钟 3 次熔断判定，在 `runtime-host.ts` 启动时于 `recoverPreviousProcess` 后按开关触发续跑并 `Queue.offerUnsafe(wake, undefined)`；内置英文防重复副作用 `CONTINUE_PROMPT`。
   - **检查与回退**：运行 L2 `pnpm run check && pnpm test`；若出现未预期重启循环，将配置改回 `false` 即可零停机退回 ADR 0013 默认行为。
2. **S2（[#183](https://github.com/cacayue/workloom/issues/183) · 桌面端时间线提示，依赖 S1）**
   - `apps/desktop/src/i18n/resources.ts`：补充简中/英语系统续跑词条（含展开查看提示词文案）。
   - `apps/desktop/src/features/thread/conversation-stream.tsx`（及对应 Story）：识别 `run.restartContinuationOfRunId`，渲染轻量中性系统提示条（可展开详情），不伪装为用户消息气泡。
   - **检查与回退**：按 ADR 0012 执行 4A（`pnpm run check:fast`、同构 Story、`ui:inspect` 离屏观测与实页简中/英语验收）。

## 验收与坐标

- **工作树基线**：分支 `feat/issue-181-restart-continuation`（起点 `origin/milestone/m1.3`）。
- **验收命令**：文档与内环 `pnpm run check:fast`；S1 跨包契约与合入前 `pnpm run check && pnpm test`；S2 桌面端 4A（静态检查 + 同构 Story + `ui:inspect` + 实页双语验收）。
- **实机验证项**：① 默认 `false` 强杀重启不自动续跑；② 开启 `true` 强杀运行中会话后自动清场、旧 Run 标 `cancelled(hostRestart)`、新 Run 带 `restartContinuationOfRunId` 自动续跑；③ 满足排除条件或连续重启 3 次后熔断；④ 桌面端时间线系统条与原中断提示展示正确。
- **未决事项**：无（4 项关键取舍已于 2026-12-02 人工拍板；桌面端 Settings 面板开关 UI 留待后续独立 UI 切片）。
