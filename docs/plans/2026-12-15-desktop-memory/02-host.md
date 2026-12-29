# 二、Host：让读取量跟着用户动作走

[总计划](PLAN.md) · [基线](01-baseline.md) · [验收](04-acceptance.md)

优先**扩展**既有读取接口，不复制存储、不增加常驻服务。以下是源码确认的读取路径，是否为内存主因要靠第一阶段实测。

## 派发一个任务，只取它需要的绑定

[派发入口](../../../apps/server/src/runtime/runtime-host.ts)的 `dispatch` 为了取得一个 `providerThreadId`，当前从 `readStore.snapshot(...).bindings` 查找。[快照实现](../../../apps/server/src/persistence/runtime/thread-read-store.ts)还会取尝试、输入、时间线、运行和委派等信息。

- 在[读取端口](../../../apps/server/src/shared/ports/runtime-stores.ts)及其 SQLite 实现按线程和实例直取绑定，保持无绑定、切换实例、续跑和重试的原语义。派发仍需完成权限、工作区和引用检查。
- 只替换该调用，删除派发路径的全快照读取。完整快照继续服务确需全量的调用者，不能改变原入口含义。超过 400 行的 `runtime-host.ts` 只接线，不再放查询逻辑。
- 用同一长线程核对首次和再次派发的目标、回执、运行次数、读行数及峰值。读错绑定、重复执行或遗漏引用，直接回退这次替换。

## 看一页历史，不先组装全部正文

桌面[默认请求 24 轮](../../../apps/desktop/src/features/thread/api.ts)。原基线先读取各绑定的原生历史，再经 `windowTranscript` 裁剪。统一记录后，[ThreadRead](../../../apps/server/src/runtime/thread-read.ts) 使用 [SQLite 分页](../../../apps/server/src/persistence/runtime/thread-read-store.ts)，普通阅读不再查询原生历史。

1. SQLite 端先在一致的读事务内确定页边界、总数和游标，再按可见运行读取大字段。目录用轻量投影；保留窗口外仍需展示的排队输入、审批、委派、分叉来源和最新运行。不能只在最外层加一个 LIMIT。
2. [Codex 适配器](../../../apps/server/src/providers/codex/codex-adapter.ts) 当前通过 `thread/read` 请求 `includeTurns: true`。先量化原生响应与转换的成本，核实各驱动真实能力。没有分段能力的驱动保持原有完整性和不可用提示，优先减少重复请求与中间副本。若仍受制于上游全量读取，记录剩余开销，另审协议方案。
3. 对照同一游标下的首尾页、跨页定位、搜索、详情、附件、插话、父子历史和断线追平。保持 `throughSeq`、顺序、去重、归属及已有无窗口调用。分页结果不等价就撤回窗口查询，不能把缺失内容当作节省。

## 任务结束与视图关闭是两件事

[会话释放](../../../apps/server/src/runtime/runtime-host.ts)受活跃所有者和待处理委派约束；[进程组](../../../apps/server/src/process/agent-scope.ts)管理的是 Provider 进程。关闭视图不能触发取消，等待审批也不等同于空闲。

此前 Linux 单次观测：真实 Codex 用 setsid 启动 Vite，任务成功后约 0.10 秒服务仍响应，至 2.13 秒观察到 PID、端口和 Scope 均消失，Host 仍在线。仅覆盖正常完成。后续按[回收场景](04-acceptance.md)核对，无反例不改回收机制。

**退出规则**：每个切片单独对照，收益落在样本波动内就不扩大实施。Host 负责人在等价读回后移除被替代的内部调用；不长期维持双读，不删仍有消费者的全量接口。
