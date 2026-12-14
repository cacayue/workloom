---
id: orchestration-delegation-pitfalls
domain: engineering
baseline: Workloom / M1.7 / Node 24 / TypeScript 6
triggers: orchestrator delegation mcp readonly steer cancel subagent M1.7 agent_spawn agent_kill agent_ps agent_read_result 编排 委派 只读 取消 唤醒 前缀
enforced_by: review ADR-0024 M1.7
---
# 多 Agent 编排与只读委派防踩坑导引

## ❌ 禁止

- **MCP 工具超预算或串台**：单工具或总工具表 JSON Schema 膨胀超目标驱动预算、array 缺 `items` 或使用非法联合类型（ACP/agy 会静默砍工具或崩会话，须在目标驱动实调验证可达）；多会话共享可变全局 MCP 缓存目录；仅靠隐藏 `tools/list` 而不做调用期鉴权。
- **过早套通用代理壳**：在工具数很少（原 F2 仅 4 个）时引入 `call_tool` 单一代理或 `tool_search` 搜索服务（会折叠客户端按工具粒度的审批策略）。
- **假只读与越权回传**：靠自然语言提示词、审批模式（`approval-required`）或独立 Worktree 冒充强制禁写；把子结果包装成“代发真人消息”回传父线程；不为单一 CLI 怪癖污染共享驱动抽象。
- **破坏缓存前缀**：在对话中途动态增删系统前缀中的工具列表或拼装变化元数据（实测可致 Turn 2 缓存断裂率 >90%）；重连/重启后重复灌入相同系统引导块。
- **阻塞派发与取消连坐**：让 `agent_spawn` 同步长阻塞超过 60s MCP 默认超时；用户点父线程 Stop 时级联取消在跑子委派；把子结果用 `steer` 强插正在生成或等待人工审批/提问的父 Turn；向模型暴露长 UUID 依赖手工复制。

## ✅ 现代做法

- **沿用基础工具与动态追尾**：协作父会话在准备期固定挂载精简正交小工具（`agent_spawn` 纯异步立即返短句柄、`agent_ps` 轻量状态与读数、`agent_read_result` 按 `delegation_id + bound_run_id` 取正文与引用、`agent_kill`，以及按需补齐的目标发现、追问与分段读线程，实测目标驱动可达）；普通对话零挂载（INV-02），M1.7 运行期锁定 `max_depth = 1`（账本保留 `depth` 接缝）。`@Agent` 目标、材料与通知一律 append-only 置于当次输入末尾，重连按指令指纹去重。
- **调用期强鉴权与能力准入**：每次工具调用按 `(parent_thread_id, parent_run_id)` 校验归属、槽位与深度；驱动准入明确区分“协议接受 MCP 配置”“模型实际调通”与“真正强制禁写”，未证组合直返 `mcp_unavailable` 或 `scope_not_enforceable`，绝不静默改派。
- **双层只读闭环**：Layer 1 驱动级禁写 + 发送网关按通信能力独立裁决（不以文件禁写阻断托管成员追问）；Layer 2 派发前与结算时比对 `worktree_fingerprint` 产出 `readonlyVerification: clean | violation`（保留报告、不自动回滚）。
- **单库 CAS 取消与队列核销**：停止父生成只解绑父 Turn，仅显式取消才终止子运行；取消覆盖排队至等待重启续跑等全部非终态，SQLite 条件更新落盘终态后锁外杀进程、归还槽位；区分 `child_exited` 与 `cancelled`，迟到成功仅留审计不复活；子结果进可恢复输入队列，按原 `(bound_run_id, attempt_id)` 幂等重读；空闲回收前检查活跃子运行。
- **诚实 UI 观测**：主对话按任务展示、区分请求与实际执行者、唤醒 Run 独立计时（不沿用旧 `workStartedAt`），等父消费 Run 正常结束后再归位完成态。

## 例外边界

- M1.7 聚焦单 Host、单层纯异步星型托管委派：覆盖授权两档开发、同 checkout 单活跃写 Run 互斥、独立 Worktree 并行开发、托管追问与复用 L0 `PendingRequest` / `steer`。M1.8 预设与计划派发不授予权限；M1.9 切换与接管不重派在途任务，满足编排器完成条件后进入 A2 人工终审。审查按项目规则和 Skill 执行，复用普通委派；本仓仍要求独立验证。远端派发（C13）、多层嵌套（D4/D5）、原生工作流与网状信箱归后续按需评估；45s 阻塞等待、外部 CLI 代次写租约与 `gate` 409 已淘汰。
- 仅修改 `docs/refs/` 预研笔记不替代正式契约更新。

## A→B→C 验证与字典指针

开工 F1–F5 前检索本卡 → 对照 [编排防踩坑自检清单](../../../../../docs/lessons/engineering/orchestration-mcp-readonly-and-lifecycle-pitfalls.md) 逐项核对边界 → 参照 [ADR 0024](../../../../../docs/decisions/0024-general-subagent-delegation.md) 与 [09-orchestrator.md](../../../../../docs/architecture/09-orchestrator.md) 验证。
