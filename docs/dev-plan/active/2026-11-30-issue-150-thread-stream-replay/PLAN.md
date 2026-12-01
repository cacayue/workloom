---
type: dev-plan
created_at: 2026-11-30
updated_at: 2026-11-30
task_type: 跨层验证
status: implemented
issue: 150
milestone: Governance
track: foundation
code_status: implemented
verify_status: passed
prs: []
---
# 线程断线重连与切换隔离回放

> 历史证据：`replay.mjs` 第 85 行动态导入的 `stream-replay.browser.jsx` 已由 #161 阶段 1 清退。以下结果属于原候选，该脚本不再作为可运行入口。

所属 [Issue #150](https://github.com/cacayue/workloom/issues/150)。基线：milestone/m1.3 @ 0f7e430b。实施及浏览器验证基于切片 HEAD `3d7719d3`。本单独立于 #146，不引入 Storybook、视觉基线或全仓新门禁。

## 观察什么

用户停留在线程 A，网络恢复后应读到最新持久状态；用户已经切到 B，A 的迟到事件既不能覆盖 B，也不能让 B 的内容消失。仅断言页面没有显示 A 会漏掉后一种错误。

| 输入顺序 | 预期观察 |
| --- | --- |
| A 首次 open，送入有效 snapshot，再送入相同 notice 两次 | 首次 open 不额外刷新，通知按 ID 只显示一次 |
| error → 同一连接再次 open | 错误清除 live snapshot；重新打开触发一次刷新，读回持久状态 |
| 切到 B 并显示 B 的内容、通知 → 送达已排队的 A 帧 | B 内容与通知不变，没有来自 A 的刷新或覆盖 |
| 卸载、重新挂载、重跑同一合成轨迹 | 每个连接实例各关闭一次；独立缓存和订阅下，两次业务结果一致，不固定 StrictMode 总挂载数 |

## 实施顺序

1. **建立对照。** 回读[桌面订阅](../../../../apps/desktop/src/features/thread/use-thread-stream.ts)、[Host 分发](../../../../apps/server/src/runtime/live-stream-hub.ts)和既有验收。运行 `pnpm exec vitest run apps/server/src/runtime/__tests__/live-stream-hub.test.ts` 记录 Hub 层基线。已有失败单列，不将 Hub 去重或存储重开记作浏览器通过。
2. **控制事件抵达顺序。** 使用合成 threadId、runId、attemptId、noticeId 及现有 contracts 帧，按表中顺序触发；不录制用户会话，不用 sleep 模拟竞态。每场独立创建 QueryClient。优先复用已有传输入口，若必须抽取 EventSource 创建点，只替换事件来源，仍走生产解析、状态更新与清理逻辑。记录每次刷新、可见内容和每个连接的关闭；任一不符，先保留首个失败帧再定位。
3. **真实链路回读。** 在隔离临时目录启动真实 Host，用实际 HTTP/SSE 订阅线程；断开期间产生持久变化，恢复后对照 Host 读回与浏览器呈现。沿用 [HostStateDb](../../../../apps/server/src/persistence/host-state-db.ts) 的迁移和释放路径，不另造模拟 Host。不能控制真实断连时标记该项未验，不以模拟 open 或 SQLite 重开代替。
4. **交付证据。** 附版本、脱敏输入顺序、两次回放业务字段、预期与实测、真实回读。若受控回放与真实路径不一致，以真实路径定位差异，撤回该回放的验收结论。实施内环跑 `pnpm run check:fast`；合入前跑 `pnpm run check && pnpm test`，另附浏览器证据。

## 验证结果（2026-11-30）

Node 24.21.0、pnpm 12.21.0、Vitest 5.1.0。Hub 原有测试 4/4 通过。浏览器回放在独立的 React 根节点和 QueryClient 上运行两次，均使用生产订阅和持久读取 hook。表中字段为页面实际渲染的标题、流式正文、通知 ID；刷新次数仅统计流订阅发起的刷新。

| 检查点 | 两次回放的实测结果（与预期相同） |
| --- | --- |
| 首次 open、A snapshot、重复 notice | initial-A / content-A / [notice-A]；刷新 0 次 |
| error，随后持久标题变更，再次 open | error 后正文为空；重开后读到 restored-A，保留 notice-A；刷新 A 一次 |
| B 已呈现，补送旧 A 的 snapshot、notice、terminal、error、open | initial-B / content-B / [notice-B]；未追加刷新 |
| 卸载 | 每个已创建的订阅各 close 一次 |

修复前，同一批迟到事件使 B 的正文为空、通知变为 []。现在 effect 清理先标记订阅已失效，再关闭连接；迟到帧、error 和 open 均不再触发操作。

**真实链路**：隔离目录启动生产 Host，启动时运行数据库迁移，仅初始 A/B 行由夹具写入。Chrome 打开真实线程页；代理切断已建立的 SSE 套接字并拒绝离线期间的浏览器请求。原生 EventSource 报错后，通过 Host PATCH 将 A 改名为 reconnected-A，Host GET 读回相同标题。恢复转发后原生事件顺序为 open → live.snapshot → error → open → live.snapshot；线程页标题读回 reconnected-A。真实页面同时使用轮询，此项证明最终一致；单次刷新归因由上表受控回放验证。

**原候选的重跑方式**：在 worktree 根目录，将 PLAYWRIGHT_MODULE 指向本机已安装的 playwright-core/index.mjs，执行 `node docs/dev-plan/active/2026-11-30-issue-150-thread-stream-replay/replay.mjs`（默认 /usr/bin/google-chrome，可用 CHROME_PATH 替换）。脚本自行启动和释放 Host、Vite、Chrome 与临时数据库，不需要 Provider 凭据。浏览器回放独立于 Vitest。内环 check:fast 通过；全仓 check 通过，pnpm test 为 20 个文件、150 个用例全部通过。
