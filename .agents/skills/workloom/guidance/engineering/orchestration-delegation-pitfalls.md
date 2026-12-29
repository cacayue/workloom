---
id: orchestration-delegation-pitfalls
domain: engineering
baseline: Workloom / M1.8 / Node 24 / TypeScript 6
triggers: orchestrator delegation mcp readonly steer cancel subagent M1.7 agent_spawn agent_kill agent_ps requestKey expectedRunId agent_read_result 编排 委派 只读 取消 唤醒 前缀
enforced_by: review ADR-0024 M1.7
---
# 多 Agent 编排与只读委派防踩坑导引

MCP 可达时普通与子线程仅底稿读写，协作父级另有委派和预设查询，深度 1。核数组 items、联合类型与工具预算，在目标驱动实调；隔离会话缓存，别用统一代理折叠审批。动态材料只追加末尾，重连按指纹去重。
每次验父线程与 Run、槽位和深度。接受配置≠调通≠强制禁写；未证拒绝，不改派。只读靠 Host 收窄与驱动执行，提示、审批模式、独立目录均不保证；共享目录变化不证明越权，通信另判。
派发丢回执在原父线程用 agent_ps 按原 requestKey 查账，空结果不排除在途。按句柄和原 Run 读结果。成员插话锁 expectedRunId，失效不改投，未知先核对；父 Stop 不连坐。显式取消覆盖全部非终态，事务条件更新后锁外终止并还槽，迟到成功仅审计。回收前查活跃成员。结果按绑定运行和尝试幂等入队/重读，不冒充用户或强插父轮；区分请求和实际执行者，唤醒独立计时，消费运行成功再归位。
[运行边界](../../../../../apps/server/src/runtime/DOCUMENTATION.md) · [编排目标](../../../../../docs/architecture/09-orchestrator.md) · [反例](../../../../../docs/lessons/engineering/orchestration-mcp-readonly-and-lifecycle-pitfalls.md)
