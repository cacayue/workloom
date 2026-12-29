# Codex 原生协议超时边界、回放保真与探测降级

> **审计基线**：`milestone/m1.5`（`f388c255`） · **涉及 MECE 领域**：D4（Provider 抽象与 Codex 驱动栈）
> **状态**：工程经验与自检清单（与 [Effect v4 Stdio 重构与测试](2026-11-24-effect-v4-stdio-client-refactor-and-testing.md) 互补）

## 1. 症状与触发信号

出现以下任一信号时，应检查是否复现同类问题：
- 客户端 RPC 封装只对启动/初始化类方法设置了超时，而对中断、插话、历史读取、分叉等控制类方法无限等待；
- 原生工具调用协议包含 `error` 字段，但回放/转译函数只映射了 `arguments` 与 `result`，导致工具失败时前端看不到错误详情；
- 大型工具入参/输出未经截断直接 `JSON.stringify` 推入 SSE 热流与内存快照；
- 启动探测（status probe）捕获底层子进程错误后直接覆写为通用提示，丢失真实 `stderr` 或退出码。

## 2. 已证实原因与源码证据

### 2.1 `makeRequest` 对关键控制/读取 RPC 缺少超时上限（P1）
- **源码定位**：[rpc-requests.ts](../../../apps/server/src/providers/codex/_internal/rpc-requests.ts)（约 L89–L93）、[codex-adapter.ts](../../../apps/server/src/providers/codex/codex-adapter.ts)（约 L206–L250）。
- **机制事实**：`needsDeadline` 仅包含 `initialize`、`thread/start`、`thread/resume`、`turn/start` 四个方法；`turn/interrupt`、`turn/steer`、`thread/read`、`thread/fork` 未经过 `Effect.timeoutOrElse` 保护。若 `codex app-server` 子进程存活但卡死，请求将无限挂起并阻塞取消控制或历史读取。

### 2.2 `mcpCall` 丢弃失败错误体且无载荷截断（P1）
- **源码定位**：[transcript.ts](../../../apps/server/src/providers/codex/_internal/transcript.ts)（约 L86–L91）、生成 Schema [schema.gen.ts](../../../apps/server/src/providers/codex/_generated/schema.gen.ts)（约 L5958–L5971）。
- **机制事实**：`mcpToolCall` 含 `error` 字段，但 `mcpCall()` 仅映射 `item.arguments` 与 `item.result`，失败时 `result === null` 而 `item.error` 被彻底丢弃；同时 `JSON.stringify` 无长度截断，超大工具载荷会整块进入 SSE 与内存快照。

### 2.3 `status-probe` 吞没底层错误与进程环境变量过滤（P2）
- **源码定位**：[status-probe.ts](../../../apps/server/src/providers/codex/_internal/status-probe.ts)（约 L270–L280、L323–L328）、[launch.ts](../../../apps/server/src/providers/codex/_internal/launch.ts)（约 L63–L72）、[runtime-requests.ts](../../../apps/server/src/providers/codex/_internal/runtime-requests.ts)（约 L184、L295–L300）。
- **机制事实**：
  1. `makeDefaultCodexStatusProbe` 将 `app-server` 的真实错误（含 `stderrExcerpt`/退出码/RPC 错误）用通用 `Error` 整体替换，不利于排障；
  2. `buildCodexProcessEnv` 白名单未含 `HTTP_PROXY`/`HTTPS_PROXY`/`NO_PROXY`/`SSL_CERT_FILE` 等代理或 CA 环境变量；
  3. `runtime-requests.ts` 的 `pendingRequests` 仅在收到 `serverRequest/resolved` 或用户回复时清理，回合异常中断时可能残留。

## 3. 推荐零破坏改法

1. **全 RPC 分级超时**：为所有客户端 RPC 统一提供分级超时（如 `turn/interrupt`/`turn/steer` 10s、`thread/read`/`thread/fork` 20s、`turn/start` 30s），超时后清理 `pendingRequests` 并返回规范协议超时错误。
2. **失败保真与载荷截断**：`mcpCall()` 在 `item.result == null && item.error != null` 时序列化 `item.error` 写入 `detail.output`；对 `inputSummary` 与 `output` 设字符上限并加截断标记。
3. **保留诊断根因与异常清理**：`status-probe` 保留 `cause.message` 拼接在摘要后；明确代理/CA 环境变量透传白名单；回合终结时兜底清理挂起的 `pendingRequests`。

## 4. 验证与后续自检清单

- **验收（Server 4B）**：`pnpm run check:fast && pnpm test`；在 Mock Peer 中补充「不回包超时」「MCP 失败带 `error` 字段」「超大载荷截断」单测。
- [ ] 新增任何 Provider JSON-RPC / ACP 方法时，是否都落入了统一的超时与 `pendingRequests` 清理护栏？
- [ ] 工具调用转译是否同时覆盖了成功 `result` 与失败 `error` 字段，并对大载荷做了长度截断？
- [ ] 探测/初始化报错是否保留了底层 `stderr`/退出码等可排障根因？
