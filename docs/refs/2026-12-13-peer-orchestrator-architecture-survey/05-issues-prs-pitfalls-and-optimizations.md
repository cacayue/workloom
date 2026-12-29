---
title: 编排踩坑与优化取舍：从上游事故到 T3 Code V2
status: partially-adopted
non_normative: true
source: "2026-12-13 · GitHub Issue / PR 调研（pingdotgg/t3code、stablyai/orca、spacering-net/codeg）与 Reference/agent-runtimes/ 本地快照"
domains: [orchestration, runtime]
open_questions: ["哪些跨驱动组合已能同时证明父模型工具可达与子运行禁写？"]
adopted_by: ["docs/architecture/09-orchestrator.md", "docs/milestones/M1.7.md"]
---

# 编排踩坑与优化取舍：从上游事故到 T3 Code V2

一次委派要能回答四个问题：谁有权派发、谁实际执行、哪次结果有效、父线程有没有读到。下列优先级按这些问题对 Workloom 的影响排列。数字来自上游报告的特定版本与样本，不是 MCP 协议常量或本仓实测。正式目标见[架构 09](../../architecture/09-orchestrator.md#只读委派与结果回传)与 [M1.7](../../milestones/M1.7.md#features)。

## 六类故障及其触发条件

### P0 · MCP 串台、缓存覆盖与静默截断

- **路由串台。** 多会话复用 `acp-mcp-bridge` 或共写全局 MCP 磁盘目录，通知会跑到别的线程，工具表也会互相覆盖。见 [t3code#53299](https://github.com/pingdotgg/t3code/issues/53299)、[codeg#1357](https://github.com/spacering-net/codeg/issues/1357)、[orca#54475](https://github.com/stablyai/orca/issues/54475)。
- **配置成功却看不见工具。** `agy acp` 预加载（Eager）工具，报告中的共享预算约 53–64 KB。超限后从大到小静默裁掉工具，样本中大小 ≥570 B 的工具被裁，连 `delegate_task` 和 `tool_search` 也可能消失。见 [t3code#46244](https://github.com/pingdotgg/t3code/issues/46244)、[t3code#49992](https://github.com/pingdotgg/t3code/issues/49992)、[codeg#1363](https://github.com/spacering-net/codeg/issues/1363)、[codeg#1404](https://github.com/spacering-net/codeg/issues/1404)、[orca#60413](https://github.com/stablyai/orca/issues/60413)。缩小单个 Schema 仍不能替代对实际调用的验证。
- **切换后失效。** 切目录或驱动时丢失 MCP，指令缺前缀；非法 JSON Schema（如数组缺 `items`）甚至让整个会话启动失败。见 [t3code#30519](https://github.com/pingdotgg/t3code/issues/30519)、[t3code#51559](https://github.com/pingdotgg/t3code/issues/51559)、[t3code#50147](https://github.com/pingdotgg/t3code/issues/50147)、[codeg#1295](https://github.com/spacering-net/codeg/issues/1295)、[codeg#1443](https://github.com/spacering-net/codeg/issues/1443)。

### P0 · 审批模式不能证明只读

- 提示词和审批设置无法跨驱动封住写入口（[orca#59487](https://github.com/stablyai/orca/issues/59487)）。Claude CLI 在非 `bypassPermissions` 模式下仍可能沿用目录信任并执行 hooks 或 MCP。T3 的适配修复用 `CLAUDE_CODE_IGNORE_PERSISTED_TRUST=1` 清除这条隐式信任路径。见 [7235d1b449](https://github.com/pingdotgg/t3code/commit/7235d1b449) / [t3code#44642](https://github.com/pingdotgg/t3code/pull/44642)。
- 反过来，Antigravity 的 `Supervised` 把 `Tool.Readonly` 当成 `execute`，复核卡在审批弹窗；无关的 MCP deny 规则也可能让工具丢失 `readOnlyHint`。见 [t3code#52151](https://github.com/pingdotgg/t3code/issues/52151)、[t3code#32185](https://github.com/pingdotgg/t3code/issues/32185)。
- 消息既可能越权，也可能被误拒。代理消息带 `personsMessage: true` 绕过权限（[orca#59765](https://github.com/stablyai/orca/issues/59765)）；低权子线程通过 `t3_thread_send` 向高权父线程汇报，被 `runtime_mode_escalation_denied` 静默拦下（[t3code#26293](https://github.com/pingdotgg/t3code/issues/26293)）。让 Host 按运行绑定投递结果，可避免给子线程通用发送权。

### P0 · 取消、插话与迟到回执竞态

- **停错对象。** 打断父 Turn 曾一次误杀 7 个子任务，损失 1.2 小时。CodeG 用 `detach_parent_turn` 解除这种连带取消（[codeg#1330](https://github.com/spacering-net/codeg/pull/1330)）。
- **漏掉过渡态。** 等待重启续跑的委派报 `task_not_cancellable`，随后又恢复（[t3code#48113](https://github.com/pingdotgg/t3code/issues/48113)）；排队时取消只转为 `idle`，父端收不到通知（[t3code#39511](https://github.com/pingdotgg/t3code/issues/39511)）。并发写入的旧快照还会把已完成父 Run 改回 `waiting`，造成死锁（[t3code#29860](https://github.com/pingdotgg/t3code/issues/29860)）。
- **结果走错通道。** 用 `steer` 向活跃或待审批父 Turn 强插子结果，会吞掉结果或卡住 ACP。见 [t3code#51826](https://github.com/pingdotgg/t3code/issues/51826)、[t3code#52877](https://github.com/pingdotgg/t3code/issues/52877)、[t3code#53123](https://github.com/pingdotgg/t3code/issues/53123)、[t3code#51512](https://github.com/pingdotgg/t3code/issues/51512)。结果先落账，再由原输入队列投递；用户实时纠偏是另一条路径。

### P1 · Prompt Cache 前缀断裂与重复注入

- Orca 从第 1 轮到第 2 轮在历史中段插入 `deferred_tools_delta` 或元数据，14 个样本有 13 个缓存断裂（约 93%），每次多处理 25–40K tokens（[orca#55866](https://github.com/stablyai/orca/issues/55866)）。
- Codex Side Chat 使用普通 `thread/fork` 时，已预热的父前缀命中率为 0%；对照路径使用 `ephemeral: true`（[t3code#54349](https://github.com/pingdotgg/t3code/issues/54349)）。
- 重启或重开会话重复注入引导块。T3 记录了 9,365 个重复字符，Orca 一周重灌 860 次。见 [t3code#24465](https://github.com/pingdotgg/t3code/issues/24465)、[orca#61508](https://github.com/stablyai/orca/issues/61508)、[t3code#49726](https://github.com/pingdotgg/t3code/issues/49726)。固定工具定义、动态内容只追加、重连按指纹去重分别处理三种漂移。

### P1 · 阻塞超时、重启失联与唤醒风暴

- **长等待。** 通过 MCP 暴露的阻塞工具被 Agent 侧默认 60 秒超时中止，返回 `-32001`（[codeg#1169](https://github.com/spacering-net/codeg/issues/1169)）。调用超时不能证明后台任务已停。
- **失联与孤儿。** 重启静默杀掉后台子任务且不通知，调用方等了 8.5 小时（[codeg#1311](https://github.com/spacering-net/codeg/issues/1311)）。2 分钟空闲回收误杀仍为后台子代理保活的 ACP 桥（[t3code#47360](https://github.com/pingdotgg/t3code/issues/47360)、[t3code#50272](https://github.com/pingdotgg/t3code/issues/50272)）；删除父线程留下孤儿（[t3code#46843](https://github.com/pingdotgg/t3code/issues/46843)、[codeg#1381](https://github.com/spacering-net/codeg/issues/1381)）。
- **漏唤醒。** 投递碰上父状态切换，报 `parent_not_active`（[t3code#33272](https://github.com/pingdotgg/t3code/issues/33272)、[t3code#33330](https://github.com/pingdotgg/t3code/issues/33330)）；还有待办已存在但收件者未被唤醒的情形（[orca#42491](https://github.com/stablyai/orca/issues/42491)、[orca#53862](https://github.com/stablyai/orca/issues/53862)、[orca#58751](https://github.com/stablyai/orca/issues/58751)、[orca#38687](https://github.com/stablyai/orca/issues/38687)）。
- **多唤醒。** 同一结果重复触发父回合（[t3code#32327](https://github.com/pingdotgg/t3code/issues/32327)）；常规 `worker_done` 唤醒风暴消耗协调者 46% 的 Token（[orca#60910](https://github.com/stablyai/orca/pull/60910)、[orca#63610](https://github.com/stablyai/orca/issues/63610)）。限额自动恢复还可能与父子运行的恢复互相干扰（[t3code#41583](https://github.com/pingdotgg/t3code/issues/41583)、[t3code#30144](https://github.com/pingdotgg/t3code/issues/30144)）。

### P2 · 长标识复制错误与界面误报

模型照抄长 UUID 时编错后半段，委派链路指向不存在的对象（[t3code#53509](https://github.com/pingdotgg/t3code/issues/53509)）。唤醒 Run 沿用旧 `workStartedAt`，界面显示已运行 69 小时（[t3code#53893](https://github.com/pingdotgg/t3code/issues/53893)）。父线程尚未消费报告就提示完成（[t3code#49142](https://github.com/pingdotgg/t3code/issues/49142)），或让只读复核与实施共用标题（[codeg#1391](https://github.com/spacering-net/codeg/issues/1391)），都会让用户误判进展、重复派工。

## 哪些优化值得吸收

| 来源 | 机制与边界 | Workloom 的取舍 |
| --- | --- | --- |
| [orca#65754](https://github.com/stablyai/orca/pull/65754) | 改动 25 个文件、无迁移。派发前取 Git 快照，结算比对并标记 `readonlyVerification: clean \| violation`。 | F1 保留报告，不自动回滚。差异说明工作区变了，不能单凭差异认定写入者。 |
| [codeg#1330](https://github.com/spacering-net/codeg/pull/1330)、[codeg#1483](https://github.com/spacering-net/codeg/pull/1483) | 父 Turn 可解绑；从持久化 Run 表重读，分开 `child_exited` 与 `cancelled`。 | F1 以原运行裁决终态，父 Stop 不取消委派。 |
| [t3code#52350](https://github.com/pingdotgg/t3code/pull/52350) | 统一标识 `readOnly: true`，集中拦截对子线程的写操作。 | F2 强制禁写，F3 让列表、读取与发送网关遵循同一标识。 |
| [t3code#50365](https://github.com/pingdotgg/t3code/pull/50365)、[orca#50919](https://github.com/stablyai/orca/pull/50919) | 检查 Schema 字节预算与前缀一致性。 | F2 固定四个小工具，另验模型实际可达性。 |
| [orca#32096](https://github.com/stablyai/orca/pull/32096)、[orca#60910](https://github.com/stablyai/orca/pull/60910) | 多成员同时完成时合批通知。 | 首期只去重同一次结果；多并发合批留待后续，仍按原运行分别取回报告。 |

### 关闭的提案与设计红线

下表的 CLOSED 是调研时的 PR 状态。右栏是本仓据此作出的取舍，不把关闭状态本身当成维护者给出的理由。

| 提案 | 不采用的做法 |
| --- | --- |
| [t3code#50060](https://github.com/pingdotgg/t3code/pull/50060)（CLOSED） | 不为单一 CLI 的缺陷扩张共享驱动抽象。兼容逻辑留在对应适配器。 |
| [orca#59488](https://github.com/stablyai/orca/pull/59488)、[t3code#49868](https://github.com/pingdotgg/t3code/pull/49868)（CLOSED） | 避免一次横跨 128 个文件的大改或提前建设复杂机制。按可独立验收的结果拆分。 |
| [t3code#51091](https://github.com/pingdotgg/t3code/pull/51091)、[t3code#54305](https://github.com/pingdotgg/t3code/pull/54305)（CLOSED） | 不靠反复调提示词保证授权、取消或投递的不变量。由 Host 强制执行。 |
| [orca#60413](https://github.com/stablyai/orca/issues/60413)（权衡） | 用一个 `call_tool` 代理能压缩列表，却会折叠客户端逐工具审批的粒度。四个工具无需先套统一代理。 |

## T3 Code 为什么从 V1 演进到 V2

[t3code PR #2829](https://github.com/pingdotgg/t3code/pull/2829)（[de34391427](https://github.com/pingdotgg/t3code/commit/de34391427)）引入新编排器。以下结合[内部架构说明](https://github.com/pingdotgg/t3code/blob/66cc44d75b/docs/internals/01_architecture.md)、[源码导读](01-t3code-orchestrator.md)与后续修复归纳六项动机。后续事故说明这些边界为何重要，不表示它们都先于 #2829 发生。

1. **决定状态时不等待外部 I/O。** 编排器在内存中串行决定事件，`EventSink` 在一个事务中提交事件、投影、命令回执与 `EffectOutbox` 待办。`EffectWorker` 在提交后锁外执行，再把结果作为命令送回。受理回执只说明意图已持久化。
2. **让恢复成本有界。** 以持久化投影为真源，不再靠全量事件重放重建状态。保留窗口内的历史 Schema 仍须兼容，否则升级后启动仍会失败（[t3code#12762](https://github.com/pingdotgg/t3code/issues/12762)）。流式文本合并后写入，避免逐 token 写库（[t3code#5110](https://github.com/pingdotgg/t3code/issues/5110)）。
3. **分开模型结束和后置收尾。** Provider Turn 结束就停止模型计时；Checkpoint、Diff、PR 同步可以继续等待。慢收尾不应让界面一直显示 `Working`（[t3code#12502](https://github.com/pingdotgg/t3code/issues/12502)）。
4. **由服务端负责排队、恢复与结算。** 持久化排队请求（[t3code#5436](https://github.com/pingdotgg/t3code/issues/5436)），启停时清理遗留状态，退役依赖已失联进程的 outbox 操作而非盲目重放（[t3code#5750](https://github.com/pingdotgg/t3code/issues/5750)、[t3code#5454](https://github.com/pingdotgg/t3code/issues/5454)、[t3code#12187](https://github.com/pingdotgg/t3code/issues/12187)）。服务端决定结算结果，客户端读取投影（[t3code#5476](https://github.com/pingdotgg/t3code/issues/5476)）。
5. **独立记录子代理与委派谱系。** 父子关系、运行和结果有各自投影，不把子代理事件硬拼进父消息流。父端可以按原运行定位结果（[t3code#2477](https://github.com/pingdotgg/t3code/issues/2477)、[t3code#5953](https://github.com/pingdotgg/t3code/issues/5953)、[t3code#5518](https://github.com/pingdotgg/t3code/issues/5518)、[t3code#7281](https://github.com/pingdotgg/t3code/issues/7281)）。
6. **用能力声明隔离多驱动差异。** 重写驱动适配器与 `ProviderSessionTransitionPolicy`，由它们表达会话能否复用或需要切换。编排层和客户端读能力声明，不按 Provider 名称分支。

M1.7 借用的是事务、运行身份和权限边界。Workloom 已有 L0 输入队列与 Run 记录，无需为一次只读复核另建事件溯源引擎。
