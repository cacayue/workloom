---
type: dev-plan
issue: 5
milestone: M1.1
track: foundation
code_status: merged
verify_status: verified
prs: [38, 42]
updated_at: 2026-11-30
created_at: 2026-11-24
task_type: 重构
status: archived
---

# [重构] Codex app-server 客户端

Issue: https://github.com/cacayue/workloom/issues/5

## 目标与授权

让维护者从构造函数直接读出连接从建立到关闭的顺序，统一请求删除和 JSONL 取行逻辑。本次交付人工执行计划，实施按 Issue 授权推进。

## 实现边界

- 主改文件为 `apps/server/src/providers/codex/app-server-client.ts`。优先使用文件内私有函数，每条连接各自持有可变状态。两个导出工厂及 `CodexAppServerClient` 的公开接口保持兼容。
- `apps/server/src/providers/codex/app-server-client.test.ts` 已有 13 个通过的测试，覆盖并发、错误隔离、通知、手动审批、握手、异常退出、TERM/KILL、EOF、行长和取消。测试脚本已在 `apps/server/package.json` 接好。`respond(id, result: unknown)` 和响应结算的 `Effect.flatten` 也已在当前工作树修正。
- 每步完成后运行 `pnpm --filter server run test` 和 `pnpm --filter server run typecheck`，检查该步 diff。预期所有原有与新增用例通过、类型检查退出码为 0。失败时只修正或撤回本步差量，保留已有测试、夹具及他人的未提交工作。

## 验收与 Test Selection

- AC1：并发响应按 ID 结算，单请求失败和取消互不影响。
- AC2：分帧保留 UTF-8 字节边界、EOF 尾帧及同块好帧先交付的语义。
- AC3：读写异常和关闭均结束未决请求，保留真实进程退出码、stderr 摘要和 TERM/KILL 行为。
- 编写计划时的基线覆盖 13 个场景。步骤 3–5 在内存 stdio 层补齐读写及终止交错，进程生命周期继续使用现有 Node 子进程夹具。

## 坐标与证据

- 分支 `issue-5-local-runtime`，基线 `4a571b2` 加编写计划时的未提交差量。
- [切片 2 方案](../2026-11-26-issue-5-runtime-persistence/proposal.md) · [客户端](../../../../apps/server/src/providers/codex/app-server-client.ts) · [内存回归](../../../../apps/server/src/providers/codex/__tests__/app-server-client.test.ts) · [真实 stdio 回归](../../../../apps/server/src/providers/codex/__tests__/app-server-client.stdio.test.ts)。
- 编写计划时已验证 Server 测试 13/13 通过，类型检查通过。当前 Server 测试入口已切换为 Vitest。执行步骤 1 前重新运行 Server 测试和类型检查，确认这 13 个场景均被发现并通过。

## 实施步骤

### 1. 收拢未决请求表

- [x] 从 `removePending`、`resolvePending` 提取私有 `takePending(id)`。用 `Ref.modify` 原子取出并删除一个条目，缺失时返回 `undefined` 和原 Map。有且仅有命中时才复制 Map。
- [x] 在 `handleResponse` 开头调用一次 `takePending(String(response.id))`。未命中直接返回；命中后显式执行 `Deferred.succeed` 或 `Deferred.fail`。错误沿用条目中的 method 和规范化的 ID。原 `resolvePending` 返回嵌套 Effect 的形状随之消失。
- [x] 在 `request` 的 `acquireUseRelease` 释放阶段调用 `takePending` 并丢弃结果。保留发送前检查、登记后入队及队列拒绝时的错误处理。
- [x] 把 ID 分配、登记、取出和 `failAllPending` 放进文件内的 `makePendingRequests()`；只返回这些操作，Map 和 `Ref` 保持私有。本步保留全量失败的现有时序，避免同时改变关闭协议。
- [x] 验收重点：逆序返回、单请求错误隔离、取消后的迟到响应、异常退出。运行本步验证命令。

### 2. 提取 JSONL 分帧器

- [x] 定义文件内私有 `makeJsonlReader(maxBytes, handleLine)`，每条连接创建一次。将 `remainder`、`remainderBytes` 移入闭包。返回 `push(chunk)` 与 `finish()`，二者返回可顺序执行的 Effect。
- [x] 将 `Stream.runForEach` 的扫描循环移入 `push`。保留 `Stream.decodeText()` 在上游；按 UTF-8 字节计数。遇换行立即交付整行，再扫描同一 chunk 后续内容。
- [x] 用私有 `takeLine()` 统一拼接、清空缓冲和剥离末尾 CR。`finish()` 仅交付剩余行。超限时清空并保留原错误类型与 operation。空白行及 JSON 解码继续由 `handleLine` 处理。
- [x] 验收重点：分片 UTF-8、粘包、无换行尾帧、损坏尾帧、刚好上限、好帧先于超限帧交付。运行本步验证命令。

### 3. 提取 stdout 与 stdin 两个执行循环

- [x] 提取文件内 `runStdoutReader`。传入 stdout、stderr 排空等待、停止信号、分帧器和终止处理操作。按原顺序保留等待 stderr、监听中断、解码、分帧、EOF flush 和错误分类。损坏尾帧沿用解码错误；正常 EOF 再查询退出状态。
- [x] 提取 `runStdinWriter`。传入 stdin、outgoing 队列及写失败处理操作。保留 JSONL 字符串到 UTF-8 字节的转换，以及写失败时查询进程退出状态的策略。
- [x] 两个函数返回运行循环的 Effect；在 `makeCodexAppServerClientFromHandle` 中分别 `forkScoped`。保持原有 finalizer 注册顺序和两个 fiber 的启动顺序。
- [x] 验收重点：增加一个内存句柄用例令 stdin 写失败且 stdout 保持打开，断言等待中的请求结束并带写入错误；再运行握手、异常退出、EOF 和全部基线测试。

### 4. 收拢一次性终止流程

- [x] 提取每连接私有的 `makeTermination`，集中管理 `terminationHandled`、`terminationError`、`terminationSignal`、`terminationDeferred`。向调用点提供读取关闭原因、停止读取、等待终止和 `terminate(classify)` 四种操作。
- [x] 保留第一个终止来源取得清理权的顺序。分类得到错误后先发布原因，再失败所有未决请求，结束三个队列，完成终止等待和停止信号。保持 stderr 排空与退出状态查询各自的超时语义。
- [x] 将 scope finalizer、读端和写端接到同一个 `terminate`。用现有内存夹具新增双请求关闭用例：等 peer 读到两个请求再触发退出，验证两个等待方都结束，关闭后新请求也返回已发布的错误。
- [x] 验收重点：上述交错、退出码与 stderr 摘要、正常 TERM、忽略 TERM 后默认 2 秒强杀。运行本步验证命令。

### 5. 整理消息处理与两个工厂

- [x] 将 `handleServerRequest` 改成顺序式流程：发布到 serverRequests 队列，若有配置回调则在 scoped fiber 内执行并回复。保持成功结果、JSON-RPC 错误映射及当前失败处理语义。若改写回调路径，补一个表驱动用例覆盖自动回复成功和失败；已有审批用例验证手动回复。
- [x] 保留 `routeMessage` 的三种报文分支及默认协议错误。`handleLine` 负责跳过空行、解码并路由。`offerOutgoing` 继续统一处理编码、关闭检查和队列拒绝；`notify`、`respond`、`respondError` 继续表达各自报文格式。
- [x] 整理 `makeCodexAppServerClientFromHandle`：建立每连接状态与队列，绑定消息处理，注册清理，启动读写循环，返回客户端。若 `request` 仍占据大段构造逻辑，提成私有 `makeRequest`，显式传入请求表操作、关闭状态读取和发送函数。避免为多个函数传递包含所有 Ref 与队列的大对象。
- [x] 在生产工厂 `makeCodexAppServerClient` 中直接传 `handle, options` 给 handle 工厂。保留默认命令行、环境合并、spawn 错误映射、2 秒强杀默认值。检查测试与调用方仍使用原导出入口。
- [x] 验收：运行每步两条命令，再运行 `pnpm run check`。根检查与 Server 测试分别报告结果。人工看一遍最终构造函数：能顺序指出请求表归属、分帧状态归属、两个 fiber 的启动点和唯一终止入口，即可结束本轮。
