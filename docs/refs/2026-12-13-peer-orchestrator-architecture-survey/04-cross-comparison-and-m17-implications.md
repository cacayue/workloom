---
title: M1.7 重规划：派发、结算与读取分开负责
status: partially-adopted
non_normative: true
source: "Reference/agent-runtimes/ · t3code@66cc44d75b · orca@e6006fc074e · codeg@c38fc4d0e (2026-12-13)"
domains: [orchestration, runtime]
open_questions: ["首批哪些驱动组合能同时证明工具可达和子运行禁写？"]
adopted_by: ["docs/architecture/09-orchestrator.md", "docs/milestones/M1.7.md"]
---

# M1.7 重规划：派发、结算与读取分开负责

基线是 [ADR 0023](../../decisions/0023-minimal-readonly-delegation.md)、[架构 09 的只读委派与结果回传](../../architecture/09-orchestrator.md#只读委派与结果回传) 和 [M1.7 草案](../../milestones/M1.7.md)。下文保留原调研建议；采纳范围见[专题映射](README.md#结论与采纳范围)。矩阵列标题链接到逐项源码路径，单元格给出定位符号。

## 三种系统把责任放在哪里

| 决策点 | [T3 Code](01-t3code-orchestrator.md) | [Orca](02-orca-orchestrator.md) | [CodeG](03-codeg-orchestrator.md) |
| --- | --- | --- | --- |
| 谁启动 | `delegateTask` → `delegated_task.request`，父 Run、节点和子线程 | `orchestration.workerStart` → `createLocalWorkerStartDispatch`，Run / Task / Dispatch | `start_delegation` → `ConnectionManagerSpawner`，连接和会话 |
| 何时可见 | `prepareMcpSession` 配置，`layerDeferredListing` 按客户端过滤 | `ORCHESTRATION_SKILL_COMMAND_ARGS` 获取说明，执行走 CLI | `inject_codeg_mcp` 按启动特性装配，`agent_takes_codeg_mcp` 判实际传递 |
| 谁可调用 | `loadThreadCaller` 与活跃父运行、实例校验 | `resolveWorkerStartRun`、`assertHelperStartScope` | `TokenRegistry` 和 `process` 校验父连接、当前会话 |
| 父端如何获知 | `offerDelegatedCompletionDelivery` 主动投递或有界等待 | `RuntimeMailWakeAdmission` 唤醒、收件者取信；`settleWorkerReport` 另结算 | `get_tasks_status` 即时查询或长轮询，`result_notify` 唤醒等待者 |
| 迟到与恢复 | `cancelCoversRun` 覆盖迟到成功；`childAwaitsRestartContinuation` 等续跑 | `stale_dispatch` 拒绝旧分派；`reconcileMissingWorkerTerminal` 处理失联 | `complete_call` 区分启动竞态与失效回执；`resume_delegation` 可复用任务号 |
| 权限和目录 | `resolveRuntimeMode` 限权，另选 worktree | `snapshotCoordinatorChatPermission` 与 `resolveExistingWorkerWorkspace` 分离 | `hosts_channels` 限制代执行入口，`ConnectionManagerSpawner` 可沿用父目录 |

## 建议一：按 Unix 职责拆开，复用一条执行车道

以“复核当前改动”为例。用户点名只产生目标约束；模型仍须提交任务、判定条件及必要引用。建议让 [架构 09](../../architecture/09-orchestrator.md) 的 `OrchestrationFacade` 成为桌面 oRPC 与 Agent 工具的共同入口。下列是职责，不是四个新进程或四张新表。

| 责任 | 最小输入 → 输出 | 不能替谁作决定 |
| --- | --- | --- |
| 派发 | 调用身份、请求键、目标、body + refs → 已绑定子 Run 或拒绝原因 | UI 不凭 @ 文本宣告已派发；同键异参拒绝 |
| 执行 | 绑定与只读策略 → 原 Thread / Run / Attempt 事件 | 适配器不静默换驱动，不复制父审批或历史 |
| 结算与取消 | 原绑定、终态、取消条件 → 结果引用或原因及唯一通知 | blocked 不释放为成功；取消胜出时迟到结果只留审计 |
| 读取 | 原 Run / Attempt 引用、当前读权限 → 报告与产物引用或明确缺失 | 不读最新一轮兜底，不把投递当成采纳 |

T3 的 `delegatedTaskReportRuns` 说明按运行定位的重要性，Orca 的 `settleWorkerReportInTransaction` 展示为何旧派发不能覆盖重试。M1.7 可直接把结果引用与父 `thread_inputs` 短指针同事务提交。父忙则排队，重启按子运行去重；父输入只追加结果指针，父回合按绑定调用 `agent_read_result`，异常后仍可重读。CodeG 同号续跑是反例：只存 task_id 不足以区分两次执行。首期不需要通用信箱、后台轮询器或另一套任务调度器。

## 建议二：最小工具面稳定，授权随运行变化

- **会话准备时**只为能承载协作的父会话准备最小 Host 工具面。M1.6 独立线程不挂协作工具；M1.7 首层子运行不授予递归派发权。先保留派发、查看状态、取消和按绑定重读的能力，不为少量工具先建搜索服务。
- **用户点名时**把目标、候选与授权放在本次输入，避免把每次变化的任务、成员和结果写入固定系统前缀。借鉴 T3 的 `t3AcpPromptWithInstructions`；工具过多且客户端支持刷新后再考虑动态列表。是否改善缓存要实测。
- **每次调用时**由 Host 核对当前父线程、运行、实例、目标权限、深度与槽位。按 CodeG 的 `agent_delivers_wire_mcp` 分开记录“协议接受配置”和“模型实际调用成功”。Pi 可参考 T3 原生扩展桥接，ACP 必须逐适配器验证。不可达就明示未派发，不自动改用其他 Agent。

## 建议三：先证明同驱动闭环，再增加一个跨驱动组合

依照 [架构 09 的实施验收场景](../../architecture/09-orchestrator.md#实施验收场景目标)，建议按下列结果切片，分别决定能否开放：

1. **同驱动新上下文。** 原线程可见请求与实际执行者、阻塞、取消及结果；用户指定但模型未调用时显示未派发。主 Agent 读到原报告，说明候选是否变化和采纳理由。
2. **中断仍可取回。** 分别在子完成父忙、通知入队后重启、父消费失败、取消后成功迟到时核对原绑定。前三者不重复派工；最后一种不唤醒。若子线程又有新回合，旧引用仍读旧报告或明确缺失。
3. **跨驱动只读。** 对每个“父驱动 → 子驱动”分别确认父能调用、子能执行且不能写。核对文件编辑、命令、宿主代理工具和再次派生等写通路；只读要由适配器或受控执行环境落实。不能证明时拒绝该组合，并说清缺口。独立检出只减少工作区冲突，审批模式只改变谁作决定，二者都不能代替这一步。

三个项目提供的是不同环节的实现证据，不构成 Workloom 驱动已经通过上述场景的证据。
