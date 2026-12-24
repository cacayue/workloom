# ADR 0017：可选的 Host 重启后自动续跑与连环崩溃熔断

日期：2026-12-02。所属任务：[Issue #181](https://github.com/cacayue/workloom/issues/181)（垂直切片：[S1 #182](https://github.com/cacayue/workloom/issues/182) · [S2 #183](https://github.com/cacayue/workloom/issues/183)）。
状态：已实现（[PR #184](https://github.com/cacayue/workloom/pull/184)，详见[归档计划](../plans/archive/2026-12-02-issue-181-restart-continuation/PLAN.md)）。

本决定响应 [ADR 0013](0013-t3-restart-recovery-and-process-cleanup.md) 的重议条件，**增补（Amends）** ADR 0013 与 [运行核心与可选研发流程](../architecture/02-runtime-and-providers.md#发送原生回合与中断恢复) 中关于“首跑不实现 T3 可选重启续接策略”的条款。ADR 0013 确立的进程登记、启动屏障清场与无锁收敛底座保持不变，不恢复 `needsReconciliation` 人工解除锁。

## 决定与范围

1. **全局可选开关（默认关闭）**
   - 在 [server-settings.ts](../../packages/contracts/src/settings/server-settings.ts) 与 [server-settings.ts](../../apps/server/src/settings/server-settings.ts) 新增 `continueThreadsAfterRestart: boolean`，默认 `false`。
   - 首版通过 Host 配置文件启用，不在本期新增桌面端设置面板开关 UI（后续按独立 UI 切片接入并走签字闸门）。

2. **续跑链留痕与幂等派发**
   - SQLite `runs` 表（[schema.ts](../../apps/server/src/persistence/runtime/schema.ts)）新增可空外键列 `restart_continuation_of_run_id TEXT REFERENCES runs(id)`，`@workloom/contracts` 的 `Run` 类型同步暴露可选字段 `restartContinuationOfRunId`（后续经 [ADR 0018](0018-inbox-continuation-and-causal-timeline-kernel.md) 升格并迁入输入驱动的 `thread_inputs` 统一续跑原语，保留默认关闭与 5 分钟 3 次熔断底线）。
   - 续跑命令复用 `command_receipts`，固定 `commandId = "restart-continuation:" + sourceRunId`，确保同一中断 Run 最多只派发一次续跑回合。

3. **统一启动恢复链（不设停机前预写双轨）**
   - 优雅停机（如 `Ctrl+C`/热重启）与强杀崩溃统一走 [runtime-host.ts](../../apps/server/src/runtime/runtime-host.ts) 的启动恢复路径，不引入 T3 `prepareForShutdown` 停机前预写状态机：
     1. 启动屏障物理清场（不变）；
     2. [execution-store.ts](../../apps/server/src/persistence/runtime/execution-store.ts) `recoverPreviousProcess` 先保留可证明未派发的排队任务（[#523](https://github.com/cacayue/workloom/issues/523)）：原 Run 和输入均排队、无 Attempt、无派发预留或待审批，托管委派仍有效且权限一致。保留原 ID、上下文和顺序；开关开启时沿原队列派发，关闭时暂停，可继续或取消。已暂停的队列不自动解锁。其余遗留活动 Run 收敛为 `cancelled`（未决 Attempt 记 `lossReason: "hostRestart"`，旧 Outbox 作废），并仅返回**原为 `running` 且已绑定原生 `providerThreadId`** 的中断候选；
     3. 仅当 `continueThreadsAfterRestart === true` 时，对候选逐项执行资格守卫与熔断检查，通过者沿用原 `firstContext` 写入新 `queued` Run + Outbox 并唤醒派发循环；
     4. Outbox 消费循环照常执行 `workspace.recheck`，若工作区或权限失效直接 `failPreparation`，不强行续跑。

4. **资格守卫与 5 分钟 3 次连环崩溃熔断**
   - 命中以下任一条件跳过自动续跑，退回 ADR 0013 轻量中断提示且输入框立即可用：
     - 原 Run 重启前仅处于 `queued`（不生成续跑输入；符合第 3 条的任务保留原 Run）；
     - 线程已收尾（`settled_at IS NOT NULL`）或无已绑定 `providerThreadId`；
     - 崩溃前用户已发起取消（`attempts.cancel_requested_at IS NOT NULL`）；
     - 崩溃前停在未决审批/交互请求（`run_timeline_items` 存在 `kind = 'request'` 且 `finished_at IS NULL`）；
     - 线程已存在更新的 Run。
   - **连环崩溃熔断**：沿 `restart_continuation_of_run_id` 向上回溯，若 **5 分钟窗口内** 连续自动续跑次数达到 `3` 次（对标 T3 `MAX_CONTINUATION_CHAIN = 3`），直接熔断停止续跑并记录 warning 日志。

5. **防重复副作用提示词与桌面端系统条呈现**
   - 发给 Provider 的内置 `CONTINUE_PROMPT` 采用中立英文稳健措辞，明确要求先确认上一轮已发起的命令或文件变更是否已生效或仍在运行，确认未生效后再继续，无法确认时如实说明而不重复执行。
   - 桌面端时间线保留原中断 Run 的「Host 重启，本次运行已中断」提示；对带 `restartContinuationOfRunId` 的新 Run 渲染本地化轻量系统提示条（简中/英语，可展开查看实际系统提示词），不伪装为用户发送的消息气泡。

## 真实备选对比

| 维度 | 备选 A：连同 `queued` 一并重放原 prompt | 备选 B：引入优雅停机预写（对标 T3 `prepareForShutdown`） | 选定方案（ADR 0017） |
| --- | --- | --- | --- |
| 语义与公理一致性 | 违反“重启作废旧 Outbox”公理，增加竞态面 | 需区分正常升级与崩溃两套配额计数，状态机翻倍 | 仅为已绑定会话的 `running` Run 创建续跑输入；未派发任务原位保留 |
| 强杀崩溃覆盖度 | 覆盖但可能重放已过期的排队指令 | 仅优化正常升级，崩溃仍须走启动扫描 | 优雅停机与强杀统一走启动扫描 + 5 分钟 3 次熔断 |
| 重复副作用风险 | 中等 | 低 | 低（物理清场前置 + 提示词约束先核对再执行） |

## 原因、代价与重议条件

- **原因**：在开发期热重启或宿主升级场景中，用户希望已运行的复杂任务能自动接续；而 ADR 0013 的启动屏障物理清场已确保旧子进程不会并存，因此在默认关闭 + 严格资格守卫 + 3 次熔断的护栏下提供可选自动续跑，风险可控且与现有 Outbox/Run 模型天然契合。
- **代价**：
  - `runs` 表新增外键列与索引/迁移维护成本；
  - 依赖 LLM 遵守 `CONTINUE_PROMPT` 的幂等核对要求，对非幂等外部命令仍存在理论重复风险（故默认关闭）。
- **重议条件**：
  - 若后续需要按项目粒度开启/关闭或通过桌面端 Settings 面板切换，在 `ProjectSettings` 与桌面 UI 切片中扩展，不推翻本 ADR 的默认关闭与熔断底线；
  - 若未来引入远程/跨机 Provider，须在远程租约隔离 ADR 落地后再决定是否允许远程线程参与自动续跑。
