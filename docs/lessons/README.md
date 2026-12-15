# 产品与工程经验

收录产品、开发、测试与发布的可复用经验。文章写症状、适用版本、证据支持的原因、有效与失败方案、验证、预防和恢复。Agent 工具经验进入 [.agents/notes](../../.agents/notes/README.md)。

## 工程经验主题索引（开发与评审自检）

遇到以下场景时，先对照对应主题判断是否出现同类反模式或重复造轮子：

| 主题 | 适用场景 / 排查信号 | 正文入口 |
| --- | --- | --- |
| **跨包契约与纯 TS 边界** | 修改 `@workloom/contracts` 或跨包依赖方向、避免泄漏 Node/Effect | [contracts 纯 TS 与包边界](engineering/2026-11-23-contracts-pure-ts-and-package-boundaries.md) |
| **Effect v4 与 Stdio 客户端** | 改造 Provider 子进程 stdio 通信、Effect 资源管理与测试 | [Effect v4 Stdio 重构与测试](engineering/2026-11-24-effect-v4-stdio-client-refactor-and-testing.md) |
| **SSE 解码、恢复与双流边界** | 新增/修改 SSE 订阅、坏帧恢复、判断多条 SSE 流该共享什么 | [SSE 实时流解码、坏帧恢复与双流职责边界](engineering/sse-stream-decoding-and-recovery.md) |
| **SQLite 批量读与响应 I/O** | 列表接口/首帧出现 `1+kN` 查询放大，或响应投影耦合目录扫描 | [SQLite 列表读放大与设置响应 I/O 耦合](engineering/sqlite-batch-projections-and-settings-io.md) |
| **Git 基线、Worktree 与防过度设计** | 多个模块重复拼装 Git 环境/解析 worktree，或犹豫是否合并相似状态枚举 | [Git 环境基线、Worktree 解析与反过度设计状态边界](engineering/git-env-worktree-parsing-and-state-boundaries.md) |
| **运行时并发插话、取消与进程清理** | `auto` 插话转瞬失效被误取消、`queued` 不可取消、损坏进程登记阻断启动 | [运行时并发插话退回、取消状态机与进程清理容错](engineering/runtime-concurrency-cancellation-and-steer-fallback.md) |
| **多驱动能力单源与注册表热更新** | 接入 Pi/ACP 前排查 `driverKind` 硬编码、工作区模型解析与全量重建中断会话 | [多驱动能力单源、工作区模型解析与注册表差量更新](engineering/multi-driver-capability-and-registry-boundaries.md) |
| **桌面流式状态所有权与长对话性能** | `refresh()` 空转、换 Run 首帧丢失、`OutcomeUnknown` 锁死草稿或长对话掉帧 | [桌面端流式状态所有权、草稿逃生舱与长对话渲染性能](engineering/desktop-stream-ownership-and-long-transcript-perf.md) |
| **回环 CSRF、渲染外泄与 SQLite 演进** | 空体 `POST` 跨端口 CSRF、Markdown 外链图片防外泄、路径守卫与 SQLite 回滚/索引 | [本机回环 CSRF、渲染外泄、路径守卫与 SQLite 事务演进](engineering/loopback-csrf-workspace-guard-and-sqlite-evolution.md) |
| **Codex 协议超时、回放与探测降级** | RPC 缺少超时上限、MCP 失败 `error` 丢弃或无截断、探测吞没底层 `stderr` | [Codex 原生协议超时边界、回放保真与探测降级](engineering/codex-protocol-timeout-transcript-and-probe.md) |
| **检查器、查找与设置生命周期隔离** | `DiffReview` 时间戳 key 重挂载、失败补丁重放、查找劫持滚动、设置跨项目错配 | [桌面端检查器、页内查找与设置面板的生命周期隔离](engineering/desktop-inspector-find-and-settings-lifecycle.md) |
| **多 Agent 编排 MCP、只读与取消避坑** | M1.7 委派工具超预算截断/串台、假只读、前缀缓存断裂、父 Stop 连坐子任务或 `steer` 吞结果 | [多 Agent 编排的 MCP 挂载、驱动禁写与取消/唤醒生命周期避坑清单](engineering/orchestration-mcp-readonly-and-lifecycle-pitfalls.md) |

## 维护边界

区分已证实原因与推断。日志只链接脱敏证据。经验升级为强制要求时更新所属规范，不在经验中隐式增加授权或门禁。

遵循 [父级 AGENTS](../AGENTS.md) 和 [文档生命周期](../handbook/standards/document-lifecycle.md)。具体主题、功能或服务随真实内容建立。
