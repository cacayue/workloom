---
title: CodeG：在 ACP 连接之上管理异步委派
status: distilled
non_normative: true
source: "Reference/agent-runtimes/ · codeg@c38fc4d0e (2026-12-13)"
domains: [orchestration, runtime]
open_questions: ["完成缓存淘汰后，哪些驱动仍能完整重读原报告？"]
adopted_by: []
---

# CodeG：在 ACP 连接之上管理异步委派

路径相对 `Reference/agent-runtimes/codeg/`。`A = src-tauri/src/acp`，`B = A/delegation/broker.rs`。本文跟踪 `delegate_to_agent`，不把普通子代理弹窗或个人 Agent 团队等同于这套协议。

## 启动时决定能否委派

`src/components/settings/delegation-settings.tsx` 的 `DelegationSettingsSection` 对应 `src-tauri/src/commands/delegation.rs` 的 `set_delegation_settings_core`、`apply_persisted_config`。`B` 的 `DelegationConfig::default` 关闭委派、深度为 1；实际值受持久设置覆盖。修改 Broker 配置与让已连接的模型获得新工具是两件事。

`A/connection.rs` 的 `inject_codeg_mcp_with_binary_locator` 在会话装配时计算 `companion_features_arg`。委派需配置启用、`host_tools.hosts_channels()` 允许且非 personal agent；禁止宿主代执行时也封堵经另一个 Agent 绕行的路径。缺少伴随程序则跳过注入。提问、反馈等功能可单独引入同一个 `codeg-mcp`，所以进程存在不能证明委派可用。`prepare_agent_bound_prompt` 按连接记录的 `delegation_enabled` 添加路由说明；不是按每条自然语言动态搜索 schema。此处未见跨启动冻结提示前缀的保证。

**驱动差异就在同一文件。** `agent_takes_codeg_mcp` 同时要求协议支持和 `agent_delivers_wire_mcp`；快照明确排除 Pi 和 Cline，因为接受字段不代表传到模型。`build_new_session_request` 携带 MCP 列表及 Claude 特有元数据；`apply_codex_env_policy` 针对 Codex 同名去重导致服务器消失的问题调整启动环境。该门槛判断谁能作为调用者，不能反推谁能被选作执行者。

## 从工具到子会话

`A/connection.rs` 的 `DelegationInjection` 为本次启动注册 token。模型面对 stdio MCP，伴随程序再经 `A/delegation/transport.rs` 的 `write_frame`、`read_frame` 和 `client_round_trip` 与本地监听端通信。`A/delegation/listener.rs` 的 `TokenRegistry`、`serve_one`、`process` 校验 token 对应的父连接并要求存在当前 conversation；`process_status` 按父身份查询；无效凭据查状态只返回 unknown，取消和续跑也各自查 token。

`B` 的 `DelegationBroker::start_delegation` 复查开关和深度，通过 `A/manager.rs` 的 `ConnectionManagerSpawner::spawn`、`send_prompt_linked_for_delegation` 使用现有连接管理器启动子会话。父侧 `tool_use_id` 用于 UI 关联，`call_id` 即对外 `task_id`；`A/lifecycle.rs` 的 `forward_turn_complete_to_broker` 将完成事件送回 Broker。`B` 的 `take_matching_tool_call` 处理并行工具调用的匹配；默认深度 1 不是只允许一个兄弟任务，`completed_cache_cap_bytes` 限的是已完成文本量。

`ConnectionManagerSpawner` 使用 `working_dir.or(parent_working_dir)`，传递 `preferred_mode_id` 和 `preferred_config_values`。这是目录选择和驱动配置偏好，没有自动创建独立 Git 检出的保证，也没有统一禁写保证。

## 结果与恢复

| 时点 | Broker 的决定 |
| --- | --- |
| 启动完成 | `B:1–25`：通常返回 running 句柄；设置期间已完成、被取消或失败也可直接返回终态。 |
| 等待 | `A/delegation/listener.rs` 的 `process_status`：省略 `wait_ms` 即时读，0 无期限等待，正数有上限。`B` 的 `get_tasks_status` 由 `result_notify` 唤醒等待者，不等于给空闲父线程新建回合。 |
| 取消竞态 | `B` 的 `cancel_task_by_id`、`cancel_by_parent` 与 `complete_call` 操作任务状态。完成在同一把锁内从 running 移到 completed；找不到运行项时，`buffer_early_complete` 只接纳仍在预留期的回执，不能复活已移除的任务。`detach_parent_turn` 与销毁父连接分开。 |
| 重启后 | `A/delegation/meta_writer.rs` 的 `DelegationMetaWriter` 写关联元数据，`B` 的 `resume_delegation` 依赖子会话行、`external_id` 和 `delegation_call_id`。可续被取消或已无活连接的陈旧 in_progress；完成、失败或仍在运行则拒绝。续跑沿用任务号和原工具卡，重新绑定调用连接，不接受新任务正文。 |

因此数据库中的关联、内存完成缓存、继续执行不是同一种恢复。尤其不能把续跑后的同一个 task_id 当成某次执行结果的不可变版本号。

## 用户看到什么

`A/connection.rs` 的 `prepare_agent_bound_prompt` 处理任务路由，模型调用后，`src/components/message/activity/rows/delegation-rows.tsx` 的 `DelegationRow`、`DelegationPollsRow`、`DelegationResumeRow`、`DelegationCancelRow` 分别展示派发、查询、续跑、取消。`src/hooks/use-delegation-card-model.ts` 的 `useDelegationCardModel` 将子会话、实时状态、权限、提问和计划审批关联到卡片，用户可进入子对话检查输出、处理阻塞。`src/contexts/acp-connections-context.tsx` 的 `cancel` 使用 `acpCancel` 停当前连接；按任务号取消走 `process_cancel_task`。取消记录行本身不能证明卡片有独立的一键取消按钮。
