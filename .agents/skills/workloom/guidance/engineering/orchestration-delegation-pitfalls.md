---
id: orchestration-delegation-pitfalls
domain: engineering
baseline: Workloom / M1.7 / Node 24 / TypeScript 6
triggers: orchestrator delegation mcp readonly steer cancel subagent M1.7 agent_spawn agent_kill agent_ps agent_read_result 编排 委派 只读 取消 唤醒 前缀
enforced_by: review ADR-0023 M1.7
---
# 多 Agent 编排与只读委派防踩坑导引

## ❌ 禁止

- **MCP 工具超预算或串台**：单工具 JSON Schema 超过 500B、array 缺 `items` 或使用非法联合类型（ACP/agy 会静默砍工具或崩会话）；多会话共享可变全局 MCP 缓存目录；仅靠隐藏 `tools/list` 而不做调用期鉴权。
- **过早套通用代理壳**：在工具数很少（M1.7 仅 4 个）时引入 `call_tool` 单一代理或 `tool_search` 搜索服务（会折叠客户端按工具粒度的审批策略）。
- **假只读与越权回传**：靠自然语言提示词、审批模式（`approval-required`）或独立 Worktree 冒充强制禁写；把子结果包装成“代发真人消息”回传父线程；不为单一 CLI 怪癖污染共享驱动抽象。
- **破坏缓存前缀**：在对话中途动态增删系统前缀中的工具列表或拼装变化元数据（实测可致 Turn 2 缓存断裂率 >90%）；重连/重启后重复灌入相同系统引导块。
- **阻塞派发与取消连坐**：让 `agent_spawn` 同步长阻塞超过 60s MCP 默认超时；用户点父线程 Stop 时级联取消在跑子委派；把子结果用 `steer` 强插正在生成或等待人工审批/提问的父 Turn；向模型暴露长 UUID 依赖手工复制。

## ✅ 现代做法

- **最小稳定四工具 + 动态追尾**：协作父会话在准备期固定挂载 `agent_spawn`（纯异步立即返短句柄）、`agent_ps`（轻量状态与读数）、`agent_read_result`（按 `delegation_id + bound_run_id` 取正文与引用）、`agent_kill`；普通对话零挂载（INV-02），子运行不可派生（`max_depth = 1`）。`@Agent` 目标、材料与通知一律 append-only 置于当次输入末尾，重连按指令指纹去重。
- **调用期强鉴权与能力准入**：每次工具调用按 `(parent_thread_id, parent_run_id)` 校验归属、槽位与深度；驱动准入明确区分“协议接受 MCP 配置”“模型实际调通”与“真正强制禁写”，未证组合直返 `mcp_unavailable` 或 `scope_not_enforceable`，绝不静默改派。
- **双层只读闭环**：Layer 1 驱动级禁写 + 只读子线程统一发送网关拦截（`readOnly: true`）；Layer 2 派发前与结算时比对 `worktree_fingerprint` 产出 `readonlyVerification: clean | violation`（保留报告、不自动回滚）。
- **单库 CAS 取消与队列核销**：停止父生成只解绑父 Turn，仅显式取消才终止子运行；取消覆盖排队至等待重启续跑等全部非终态，SQLite 条件更新落盘终态后锁外杀进程、归还槽位；区分 `child_exited` 与 `cancelled`，迟到成功仅留审计不复活；子结果进可恢复输入队列，按原 `(bound_run_id, attempt_id)` 幂等重读；空闲回收前检查活跃子运行。
- **诚实 UI 观测**：原线程与抽屉标 `[只读复核]`、区分请求与实际执行者、唤醒 Run 独立计时（不沿用旧 `workStartedAt`），等父消费 Run 正常结束后再归位完成态。

## 例外边界

- 持续通信（`msg_send` / `msg_read`）、写租约、并行写 Worktree 与 `Live Steer` 属 M1.8+（`Later-Orchestrator.md`），经 A2 收益复盘后再评估，M1.7 不预建平行队列或信箱。
- 仅修改 `docs/refs/` 预研笔记不替代正式契约更新。

## A→B→C 验证与字典指针

开工 F1–F4 前检索本卡 → 对照 [编排防踩坑自检清单](../../../../../docs/lessons/engineering/orchestration-mcp-readonly-and-lifecycle-pitfalls.md) 逐项核对边界 → 参照 [ADR 0023](../../../../../docs/decisions/0023-minimal-readonly-delegation.md) 与 [09-orchestrator.md](../../../../../docs/architecture/09-orchestrator.md) 验证。
