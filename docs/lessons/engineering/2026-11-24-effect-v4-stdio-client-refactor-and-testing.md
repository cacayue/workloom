# Effect v4 子进程协议客户端模块化重构与测试夹具复盘

- 日期：2026-11-24
- 适用范围：Workloom `apps/server`（Node 24 / TypeScript 6 / Effect 4.1.5 / Vitest 5 / `@effect/vitest`）
- 关联上下文：Issue #5、[重构计划](../../dev-plan/archive/2026-11-24-issue-5-codex-client-refactor/PLAN.md)、[app-server-client.ts](../../../apps/server/src/providers/codex/app-server-client.ts)、[内存回归](../../../apps/server/src/providers/codex/__tests__/app-server-client.test.ts) / [真实 stdio 回归](../../../apps/server/src/providers/codex/__tests__/app-server-client.stdio.test.ts)

## 症状

1. **单文件闭包膨胀与重复逻辑**：`makeCodexAppServerClientFromHandle` 将请求表、JSONL 分帧状态、4 个终止原语、消息路由和读写循环全部平铺在同一闭包内，导致 Map 删除与结算重复、`Stream.runForEach` 与 EOF 尾帧各自拼接去 `\r`，还夹杂与 [_internal/stdio.ts](../../../apps/server/src/providers/codex/_internal/stdio.ts) 重复的 `EXIT_STATUS_GRACE` 常量。
2. **提取高阶 Effect 模块时类型推导收窄报错**：步骤 2 提取 `makeJsonlReader(maxBytes, handleLine)` 时，初版接口将 `handleLine` 的环境类型固定为 `never`，在 `tsc --noEmit`（开启 `exactOptionalPropertyTypes: true`）下报 `TS2345`：`Type 'Scope' is not assignable to type 'never'`。
3. **内存测试夹具写死限制故障注入**：`makeInMemoryClient` 将 `stdin` 写死为推入 `outgoing` 队列、`stderr` 写死为 `Stream.empty`、`exitDeferred` 藏在闭包内，无法在内存中模拟“stdin 写失败但 stdout 保持打开”或“双请求并发挂起后精确触发非零退出”。

## 证据支持的原因

1. **回调链携带 `Scope` 环境**：`handleLine → routeMessage → handleServerRequest → Effect.forkScoped` 要求 `Scope.Scope`。纯分帧器本身不消费 `Scope`，若回调签名写死 `R = never`，调用方就无法直接传入 `handleLine`。
2. **作用域释放与流终结存在硬时序依赖**：
   - Effect `Scope` 的 finalizer 按 LIFO 执行，必须先初始化 `makeStderrTail`，再注册 `termination.terminate` finalizer，最后 `forkScoped` 启动 `runStdoutReader` 与 `runStdinWriter`。
   - `runStdoutReader` 正常到达 EOF 后，若 `jsonlReader.finish()` 因损坏尾帧失败，必须直接以解码错误终止，不能经过 `exitStatusOr`（否则会被 `input-stream-ended` 或进程退出码覆盖）。
   - `runStdoutReader` 挂载了 `Stream.onEnd(stderrTail.awaitDrained)`。如果内存夹具把默认 `stderr` 改成永不结束的队列流，所有 EOF 用例都会被迫等待 250ms 排空超时。
3. **测试夹具耦合场景逻辑**：把测试夹具内部通道与退出时机完全封闭，会导致每增加一种边界时序或写入失败场景，都要修改夹具内部实现或新增特例分支。

## 有效方案与失败尝试

- **高耦合/易错路径**：
  - 将 `Scope.Scope` 直接硬编码进 `makeJsonlReader` / `JsonlReader` 会让纯分帧模块反向耦合生命周期；
  - 往 `makeInMemoryClient` 添加 `failOnWrite?: boolean` 等单测开关会让夹具随测试用例膨胀；
  - 将默认内存 `stderr` 改为开放队列会拖慢或破坏既有 EOF `TestClock` 测试。
- **有效方案**：
  1. **按职责拆分为四个独立私有构建器**：`makePendingRequests()`（`Ref.modify` 原子 `take` 仅在命中时复制 Map）、`makeJsonlReader<R>(maxBytes, handleLine)`（`takeLine()` 统一拆行与 EOF flush）、`makeTermination(...)`（单次清理状态机与队列关闭顺序）、`runStdoutReader<R>` / `runStdinWriter` + `makeRequest`。`makeCodexAppServerClientFromHandle` 只保留按序装配与 `forkScoped` 启动主线。
  2. **高阶 Effect 工具泛型透传环境 `R`**：`JsonlReader<R = never>` 与 `makeJsonlReader<R = never>`、`runStdoutReader<R>` 原样透传回调的 `R`，保持模块正交性。
  3. **测试夹具改成“默认直通 + 通道可覆写 + 控制原语外露”**：为 `makeInMemoryClient` 增加可选 `InMemoryHandleOptions`（`stdin` / `stdout` / `stderr` / `exitCode` / `kill` 与 `onOutgoing` 钩子），暴露 `exitWith` / `failExit`，同时保持默认 `stderr: Stream.empty`。
  4. **确定性异步验证**：`it.effect` 用例遇到 `EXIT_STATUS_GRACE`（250ms）时显式调用 `Effect.yieldNow` + `TestClock.adjust("300 millis")`，跨 fiber 等待统一包一层 `TestClock.withLive` 超时保护（`withLiveTimeout`）。

## 验证

- `pnpm --filter server run test`：[内存回归](../../../apps/server/src/providers/codex/__tests__/app-server-client.test.ts) / [真实 stdio 回归](../../../apps/server/src/providers/codex/__tests__/app-server-client.stdio.test.ts) **18/18 通过**（含原有 13 个基线用例 + `stdin` 写失败、双请求退出交错、`onServerRequest` 表驱动自动回复 5 个新增用例）。
- `pnpm --filter server run typecheck`：退出码 0。
- `pnpm run check`：`check:conventions`、`oxlint`（0 errors；工作区既有未完成占位文件存在 4 条无关 warning）、`check:knip`、`pnpm -r run typecheck`、`pnpm -r run build` 与 `pnpm guidance validate` 全部通过。

## 预防与恢复

- **预防（已同步更新指引与参考）**：
  - 已补充 [Vitest 定向测试参考](https://github.com/cacayue/workloom/blob/c894acf4e6dd3bb11a1dd86e4e0dc70d12b843ab/.agents/skills/workloom/workloom-toolchain/references/vitest.md) 与 [deterministic-tests 指引卡](../../../.agents/skills/workloom/guidance/engineering/deterministic-tests.md)，约定测试夹具按通道覆写/控制柄外露，以及 `it.effect` 虚拟时钟推进与超时防挂死规则。
  - 若后续在 `apps/server` 新增第二家子进程协议客户端（如 Pi / ACP），再按复用情况决定是否抽象共享传输原语或补充框架指引卡。
- **恢复**：若后续重构破坏 `Scope` finalizer 顺序、尾帧错误优先级或虚拟时钟推进，18 个内存与真实子进程回归测试会在 `pnpm --filter server run test` 中直接报错或超时失败，可按对应模块边界逐段定位。
