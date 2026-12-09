---
type: dev-plan
issue: 199
milestone: M1.4
track: flow
status: archived
code_status: merged
verify_status: verified-l2-and-browser
prs: [205]
created_at: 2026-12-03
updated_at: 2026-12-03
---

# #199 单通道增量同步与前端归约层

以线程内 seq 恢复桌面会话；侧栏另订阅线程摘要。工作树刷新与 Host 健康检查维持现状。

## 实施顺序

1. #200：统一快照与增量输入契约；保留精简账本与触发器，SSE 单独水合；finishSteer 纳入写事务。历史部分载荷不得伪装成完整输入。存储边界见[设计](design.md)。
2. #201：写事务成功提交后按 rowid 排空事件；线程流先订阅再重放，侧栏流先订阅再读全量摘要。
3. #202：纯函数归约七类事件，最多缓存十二个线程。接入双流、草稿晋升、乐观消息与定向历史交接，并更新同构 Story。

## 验收

基线 903efed8。运行 pnpm run check 与 pnpm test；前者包含 desktop 与 Storybook 构建。已有断言冲突单列，不修改用例。浏览器体验与构建证据分开记录。

本地实现已完成。pnpm run check 通过（含 desktop 类型检查、应用构建与 Storybook 构建）；pnpm test 通过：23 个文件、188 个用例。未执行离屏观测或真实 Host 页面验收。重点确认断线后尾帧交接，以及发送失败后的草稿恢复。

## 改动文件（相对仓库根）

- `apps/desktop/src/components/workbench/workbench-shell.tsx`
- `apps/desktop/src/features/thread/DOCUMENTATION.md`
- `apps/desktop/src/features/thread/Threads.tsx`
- `apps/desktop/src/features/thread/api.ts`
- `apps/desktop/src/features/thread/conversation-state.ts`
- `apps/desktop/src/features/thread/draft-store.ts`
- `apps/desktop/src/features/thread/thread-index.ts`
- `apps/desktop/src/features/thread/thread-reducer.ts`
- `apps/desktop/src/features/thread/thread-store.ts`
- `apps/desktop/src/features/thread/use-thread-stream.ts`
- `apps/desktop/src/stories/workbench/story-transport.ts`
- `apps/server/src/persistence/runtime/queue-store.ts`
- `apps/server/src/persistence/sqlite.ts`
- `apps/server/src/runtime/thread-event-bus.ts`
- `apps/server/src/transport/http/http-server.ts`
- `docs/plans/README.md`
- `docs/plans/active/2026-12-03-issue-199-single-stream-sync/PLAN.md`
- `docs/plans/active/2026-12-03-issue-199-single-stream-sync/design.md`
- `packages/contracts/src/runtime/thread-live.ts`
- `packages/contracts/src/runtime/thread-read.ts`
