---
type: dev-plan
issue: 102
milestone: Governance
track: foundation
code_status: merged
verify_status: verified
prs: [122, 132, 133, 134, 135, 136]
updated_at: 2026-11-29
created_at: 2026-11-29
task_type: 反 AI Slop 分阶段治理
status: archived
---

# #102 反 AI Slop 五票施工计划

[父单 #102](https://github.com/cacayue/workloom/issues/102) · 基线：`milestone/m1.3@116db858`。本 PR 只交付计划，不关闭父单。

## 已拍板：行为修复先行，静态清理后置

Wave 1：A ∥ B ∥ C ∥ D。Wave 2：E 仅等待 A、B 合入并交还相关文件，不等待 C、D。宿主指令以本机协议实测为准；无 CI 可以合入，但不能算检查通过；桌面只修可复现的行为差异，不借机统一全仓原语。

## 三条执行纪律

1. 每票独立分支、提交和回退；A 独占 ADR 0010，E 独占 Knip 账本。
2. 4A 只跑已有验证。A–D 写测试前须另获本票 4B 授权，按 human-verify 收口；E 纯 4A，auto-on-merge。
3. 未跑、跳过、无 CI 与通过分别记录。保留 #93 模型热切、#94 时间线和 #95 用户输入映射；不得重置共享工作树。

### [#117](https://github.com/cacayue/workloom/issues/117) · Codex 适配器协议解码、宿主指令收口与默认队列清理

- Blocked by: None（Wave 1 并行）
- 开工前置核验（#90 裁决 1）：先用本地 `codex-cli` 实测确认 `turn/start.additionalContext` 生效，再删旧回退代码。
- 范围：按 3 个原子提交推进——① 删 `codex-adapter.ts` 无人消费默认事件队列副本并对齐 `packages/provider-core/src/session/session-runtime.ts` 的 `subscribeEvents` 契约（不引入 PubSub，解锁 `m1.3-pi-driver`）；② 对齐 T3 删 `-32602` 降级、`supportsTurnContext` 与 `thread/resume(developerInstructions)` 兜底，统一走 `turn/start.additionalContext`（单块超 4,000 UTF-8 字节按 key 拆分），失败直报错且不启动裸回合，并修订 `ADR 0010`（含第 4 行已归档断链）；③ 在 `protocol.ts` / `app-server-client.ts` 复用已有方法表对已知方法载荷解码（坏已知通知带诊断丢弃，未知方法走独立路径，写明缺失 `result`/`error` 响应的处理决定），并在获 4B 授权后更新 `codex-adapter.v2-features.test.ts` 与补反例单测。
- 明确不做：不收窄导出、不动 `namespaces.gen.ts`、不动 `knip.jsonc`（全部留给 Ticket E，遵守 #90 裁决 3）。
- 验收：拒绝 additionalContext 时裸回合数为零；坏已知通知有诊断，未知方法不误杀；无订阅时不积压。

### [#118](https://github.com/cacayue/workloom/issues/118) · Runtime 锁表回收、测试缓存清理与 64 KiB 字节契约

- Blocked by: None（Wave 1 与 A 零源码冲突并行）
- 范围：删除 `run-executor.ts` 仅为测试保留的 1,024 条完成记录缓存（获 4B 授权同步迁移 `run-executor.test.ts` 的 6 处 `waitForAttempt`）；修复 `session-manager.ts` 锁表只增不减与读未命中建锁（保留“会话尚不存在时串行建锁”且不在仍有等待者时删锁）；明确 `live-stream-hub.ts` 的 64 KiB 限“单工具输出尾部”并改为保留完整 UTF-8 字符的字节截断，保留 `#94` 时间线投影与终态先冲刷再通知不变量；获 4B 授权补中文多字节截断与并发锁回收单测。
- 明确不做：不动 `knip.jsonc` 和 `check-knip.mjs`（全部留给 Ticket E，遵守 #90 裁决 3）。
- 验收：并发创建同一会话只执行一次，等待者离开后锁可回收；中文输出尾部 ≤ 65,536 字节且无残缺字符。

### [#119](https://github.com/cacayue/workloom/issues/119) · 进度与交付门禁去假绿、文档修复与高风险 Skill 隔离

- Blocked by: None（Wave 1 与 A/B 并行；不触碰 `ADR 0010`）
- 范围：`sync-progress.mjs` 取消在线/离线凭归档自动推 `verified`，严格复用 `pending-verify` 并阻断阶段推进（待 `#5` 等历史 `unit-only` 项补齐验证清理后再标 `verified`）；`delivery.mjs` 将 `checksStatus` 拆分为 `passed | none | skipped-only | pending | failed`，不再把空检查/`SKIPPED`/`NEUTRAL` 伪装为 `pass`，同时保持“无 CI 检查不阻断合入”；获 4B 授权更新 `flow-and-delivery.test.mjs:94-100` 并新增 `sync-progress` 反例单测；修复 `glossary.md`、`01-technology-stack.md`、`02-runtime-and-providers.md`、`03-workbench-and-tools.md`、`08-references.md`、`2026-11-23` 旧复盘（补 ADR 0009 修订头）、剩余 4 处断链及 `#5/#35/#43` 提案收敛；将 `darwin-skill`、`arming-thought` 移出默认发现范围（保留只读参考副本并同步 `sync-skills.mjs` `themes` 计数与 `sources.json`/`CATALOG.md`/`SKILLS_INDEX.md`）；在 `TODOS.md` 显式登记保留在活跃目录的 5 个上游 Skill（`to-spec`/`to-tickets`/`diagnosing-bugs`/`correct`/`research`）残余风险（当前靠 `workloom-guide` 红线兜底，护栏注入留作次选）以及 `use-thread-stream.ts` / `conversation-stream.tsx` 延后项。
- 明确不做：不新建 `scripts/_lib/cli.mjs`，不写护栏头自动注入引擎，不修改 `ADR 0010`。
- 验收：已归档 unit-only 仍阻断阶段推进；无 CI 可合入但不显示通过。skills:sync --dry-run 不复活隔离项，文档断链清零。

### [#120](https://github.com/cacayue/workloom/issues/120) · 修复跨端标题跳变与 detached HEAD 并补齐真实 SQLite / 桌面状态 4B 测试

- Blocked by: None（Wave 1 可并行，不碰 `Threads.tsx` 等 M1.4 高返工热点）
- 范围：在 `packages/contracts` 统一导出 `DEFAULT_THREAD_TITLE` 与纯函数 `deriveThreadTitle(prompt)` 并接入 `runtime-store.ts` 与 `draft-store.ts`（消除 80 字截断与首行跳变）；修复 `thread-index.ts` detached HEAD 回退（按实时 Git 信息是否存在决定回退，保留合法 `branch: null`）；获 4B 授权后用临时真实 SQLite 验证 `runtime-store.ts` 事务回执重放与 `execution-store.ts` claim 条件更新、崩溃恢复并保留 `run_timeline_items`；按具体“状态-字段组合”核对 `schema.ts` 可空列不变量与历史库迁移兼容性；为 `draft-store.ts` / `conversation-state.ts` 补“草稿与正式线程切换时不覆盖用户未发送内容”的测试，并完成 4 类桌面状态实机核验（严守 4 个既有存储键名不变）。
- 明确不做：不做 Zod 原语、`nowIso`、端口、错误码、菜单原语与存储键全仓搬家，不触碰 `Threads.tsx` / `use-thread-stream.ts`。
- 验收：重复请求不二次落库、竞争 claim 只有一方成功；重启后时间线顺序不变。实机记录首开、空草稿首发、刷新后 Provider/模型回读、收尾侧栏与标签。

### [#121](https://github.com/cacayue/workloom/issues/121) · Knip 账本统一销账、内部导出收窄与 namespaces.gen.ts 退场

- Blocked by: #117、#118（Wave 2，严格遵守 #90 裁决 3，高风险并发改动与静态清理拆单分离）
- 范围：统一收窄 `protocol.ts` 与 `_internal/stdio.ts` 内部导出（保留 `stdio.ts` 退出诊断与 stderr 尾部能力）；确认兼容退出条件后删除无消费者的私有生成产物 `namespaces.gen.ts` 及其 `generate.ts` 分支；统一销账 `knip.jsonc` 已接线豁免（`codex-adapter.ts`、`codex-driver.ts`、`session-manager.ts`、`run-executor.ts`、`namespaces.gen.ts`），为保留豁免补齐 `// Issue #N / Slice X:` 合规注释后，将 `check-knip.mjs` 缺 Issue 号由 `warn` 升为阻断；核对 `server-provider.ts` 的 `installedVersion` 发布面后再定保留或退场。
- 验收：重新生成不产生废弃文件；既有退出诊断保留；缺 Issue 号豁免导致门禁非零退出。

## 验证矩阵与回退条件

|票|执行与取证|何时停止或回退|
|---|---|---|
|A|本机 codex-cli 实测后运行 check:fast 与 pnpm test；记录拒绝与畸形帧|前置不成立不删回退；合法帧误杀只撤对应解码|
|B|pnpm run check && pnpm test；记录并发等待、锁回收与中文尾部|锁失去互斥或终态先于冲刷，撤对应提交|
|C|pnpm flow、pnpm test、pnpm skills:check、pnpm guidance validate 和 pnpm skills:sync --dry-run|误标 verified 或隔离项复活，停止推进|
|D|pnpm run check && pnpm test，加真实 SQLite 与四类实机记录|老库不兼容则撤约束；草稿丢失则撤状态改动，保留失败证据|
|E|pnpm run check:knip、pnpm run check；验证缺号非零退出|有发布消费者先保留导出或生成分支|

D 须保持既有键名：`workloom-theme`、`workloom:draft-sessions:v1`、`workloom:thread-visited:v1`、`workloom:pinned-threads:v1`。

## 4. 坐标与证据

- 提案与审计基线：[issue-90/proposal.md](../legacy-plans/archive/legacy-work-items/issue-90/proposal.md)
- 并行基线与架构决策：[#92 PLAN.md](../2026-11-29-issue-92-conversation-baseline-and-m1-4/PLAN.md) · [ADR 0009](../../../decisions/0009-orpc-zod-protocol-contracts-and-boundaries.md) · [ADR 0010](../../../decisions/0010-provider-policy-live-stream-and-host-instructions.md) · [ADR 0011](../../../decisions/0011-conversation-timeline-hot-switch-and-attachments.md)
- 延后事项账本：[TODOS.md](../../../../TODOS.md)

- [codex-adapter.ts](../../../../apps/server/src/providers/codex/codex-adapter.ts)
- [session-manager.ts](../../../../apps/server/src/runtime/session-manager.ts)
- [sync-progress.mjs](../../../../scripts/sync-progress.mjs)
- [thread-index.ts](../../../../apps/desktop/src/features/thread/thread-index.ts)
- [knip.jsonc](../../../../knip.jsonc)
