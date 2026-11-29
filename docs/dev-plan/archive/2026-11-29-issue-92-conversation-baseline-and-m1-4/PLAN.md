---
type: dev-plan
issue: 92
milestone: M1.3
track: foundation
code_status: merged
verify_status: verified
prs: [96, 99, 100, 101, 103]
updated_at: 2026-11-29
created_at: 2026-11-29
task_type: 对话底债清零（思考强度热切 / 时间线轻量投影 / 结构化问答）与 M1.4 路线蓝图
status: archived
---

# #92 P0 对话底债清零与 M1.4 对话体验跃升规划

所属 [Issue #92](https://github.com/cacayue/workloom/issues/92)。实施基线：`milestone/m1.3`（`868a92f0`）。架构依据：[ADR 0011](../../../decisions/0011-conversation-timeline-hot-switch-and-attachments.md)（修订增补 [ADR 0007](../../../decisions/0007-knowledge-and-native-session-ownership.md)、[ADR 0009](../../../decisions/0009-orpc-zod-protocol-contracts-and-boundaries.md)、[ADR 0010](../../../decisions/0010-provider-policy-live-stream-and-host-instructions.md)）、[02-runtime-and-providers.md](../../../architecture/02-runtime-and-providers.md) 与 [03-workbench-and-tools.md](../../../architecture/03-workbench-and-tools.md)。

**目标**：按「先清底债、再收口 M1.3、后单列 M1.4」两层节奏推进：
1. **本单直接实施（P0 · 3 张可独立验收垂直切片，先于 `m1.3-pi-driver` 与 `m1.3-workbench-tools` 开工）**：补齐思考强度 Turn 级热切与默认归一化、落地时间线轻量元数据投影与真实穿插顺序、升级 `user_input` 结构化问答契约与交互卡片。
2. **路线图前置锁定（M1.4 · 单列新里程碑，排在 M1.3 后、M2.1 前）**：在 [docs/roadmap.json](../../../roadmap.json) 登记 4 根能力槽（轻量 Tiptap 与原子胶囊 / 两阶段附件上传 v1 / 默认 Steer 与 Queue 队列 / 对话流现场可操作升级），并将 3 组非目标候选专题沉淀至 [TODOS.md](../../../../TODOS.md)。

### 关联子 Issue 与执行波次（P0）

| 波次 | 子 Issue | 垂直切片 | 轨道 | 阻塞依赖 |
| --- | --- | --- | --- | --- |
| Wave 1（并行） | [#93](https://github.com/cacayue/workloom/issues/93) | P0-1 · 思考强度 Turn 级热切、默认归一化、Per-Model 记忆与切换分割线 | `track:flow` | None |
| Wave 1（并行） | [#94](https://github.com/cacayue/workloom/issues/94) | P0-2 · 时间线轻量元数据投影、真实穿插顺序与统一中文耗时工作组 | `track:foundation` | None |
| Wave 1（并行） | [#95](https://github.com/cacayue/workloom/issues/95) | P0-3 · 结构化问答（`user_input`）契约升级与内联选择卡片 | `track:flow` | None |

```mermaid
flowchart LR
  subgraph S0["Step 0 · 文档与账本落盘（#92）"]
    DOC["ADR 0011 + PLAN.md + roadmap.json + TODOS.md"]
  end

  subgraph P0["M1.3 · P0 对话底债清零（Wave 1 并行）"]
    P01["#93 P0-1 · 思考强度热切 / 归一化 / 分割线"]
    P02["#94 P0-2 · 时间线轻量投影 / 真实顺序 / 统一耗时"]
    P03["#95 P0-3 · user_input 结构化问答卡片"]
  end

  subgraph M13["M1.3 · 剩余收口槽位"]
    PI["m1.3-pi-driver"]
    WB["m1.3-workbench-tools"]
  end

  subgraph M14["M1.4 · 对话体验跃升（独立里程碑）"]
    T1["m1.4-tiptap-composer"]
    T2["m1.4-attachments-v1"]
    T3["m1.4-steer-and-queue"]
    T4["m1.4-stream-ergonomics"]
  end

  DOC --> P01 & P02 & P03
  P01 & P02 & P03 --> PI
  P02 & P03 --> WB
  PI & WB --> T1 & T3 & T4
  T1 --> T2
```

## 1. 所有权与核心不变量

| 状态 / 职责 | 唯一所有者 | 不变量 |
| --- | --- | --- |
| 模型与选项归一化（含默认思考强度） | 共享纯函数 `normalizeModelSelection`（[model.ts](../../../../packages/contracts/src/provider/model.ts)）+ 服务端入站兜底 | 无论前端或直调 HTTP 省略 `options`，进入 `ProviderAdapter`、`turn/start` 与 `<runtime_info>` 前均已按目标模型 `optionDescriptors` 补齐有效默认值并剔除失效项。 |
| Codex Turn 级热切会话复用 | [codex-adapter.ts](../../../../apps/server/src/providers/codex/codex-adapter.ts) + [session-manager.ts](../../../../apps/server/src/runtime/session-manager.ts) | 同 `instanceId` 且 `policy` 不变时，`planSelectionTransition` 返回 `apply-in-place`，经 `applyModelSelection` 原地更新活跃 `selection` 并在下一轮 `turn/start` 生效，**绝不关闭/重启子进程**；仅 `policy` 变更或跨 `instanceId` 重开会话。 |
| `provider × model` 选项记忆 | [draft-store.ts](../../../../apps/desktop/src/features/thread/draft-store.ts) | 以 `${instanceId}:${model}` 持久化 `ProviderOptionSelections`；单选项变更采用增量合并，禁止覆盖同模型其他选项。 |
| 对话正文 vs 时间线元数据边界 | 原生会话持有正文；`host-state.db` 新增 `run_timeline_items` | **严守 ADR 0007 / 0010 / 0011**：SQLite 绝不保存正文/思考文本/工具输出，绝不逐 token 写库；仅在节点首次出现与终结边界低频落盘顺序与时间戳，无元数据旧历史自动回退兼容渲染。 |
| 运行中发送与阻塞优先级（M1.4 契约） | [send-eligibility.ts](../../../../apps/server/src/runtime/send-eligibility.ts) | `needsReconciliation` / `pendingRequests` 阻塞 > `Steer`（支持原生 steer 且非 `/clear`/`/compact` 时 `Enter` 默认）> `Queue`（`Cmd/Ctrl+Enter`、不支持 steer 或控制命令回落并明示）；运行中改配置不隐式 Restart。 |
| 附件二进制与命令通道分流（M1.4 契约） | 独立上传端点 + oRPC 引用契约 | 遵循 ADR 0009 异构通道：先上传获取 `attachmentId` 与内容摘要，`launch`/`send` 仅传引用并纳入幂等指纹，禁止将大文件 base64 塞入 JSON 命令体。 |

## 2. P0 分切片施工蓝图

### 切片 P0-1（[#93](https://github.com/cacayue/workloom/issues/93)）· 思考强度 Turn 级热切、默认归一化、Per-Model 记忆与切换分割线

1. **契约与共享纯函数（`packages/contracts` & `packages/provider-core`）**
   - [model.ts](../../../../packages/contracts/src/provider/model.ts)：新增 `normalizeModelSelection(selection, model)` 与 `mergeOptionSelection(current, id, value)`，按 `optionDescriptors` 补齐 `isDefault` / `currentValue`、剔除无效选项并增量合并单个 `select` / `boolean` 选项。
   - [runtime-instructions.ts](../../../../packages/provider-core/src/session/runtime-instructions.ts)：`buildRuntimeInfoBlock` 消费归一化后的 `selection`，确保默认推理档位同样准确写入 `<runtime_info>`。
2. **服务端 Codex 热切（`apps/server`）**
   - [codex-adapter.ts](../../../../apps/server/src/providers/codex/codex-adapter.ts)：
     - `CODEX_CAPABILITIES.supportsModelSelection` 置为 `true`；
     - `planSelectionTransition`：同 `instanceId` 且配置变化时返回 `{ kind: "apply-in-place" }`；
     - `makeSessionRuntime`：维护可变 `activeSelection`，实现 [ProviderSessionRuntime.applyModelSelection](../../../../packages/provider-core/src/session/session-runtime.ts)（复用 [session-manager.ts](../../../../apps/server/src/runtime/session-manager.ts) 既有 `apply-in-place` 分支），`startTurn` 从 `activeSelection` 读取 `model` 与归一化后的 `effort`（及模型声明的其余通用选项）。
   - `launch-thread.ts` / `send-message.ts` 入站对 `selection` 归一化，使 `runs.first_context_json` 与幂等指纹记录真实有效档位。
3. **桌面端组合弹层、快捷键与分割线（`apps/desktop`）**
   - [draft-store.ts](../../../../apps/desktop/src/features/thread/draft-store.ts)：新增 `optionsByModel: Record<string, ProviderOptionSelections>`，切模型自动恢复该模型上次选项（首次回退默认归一化）。
   - [Threads.tsx](../../../../apps/desktop/src/features/thread/Threads.tsx) 与 [composer.tsx](../../../../apps/desktop/src/features/thread/composer.tsx)：
     - `selectDefault` 走 `normalizeModelSelection`；
     - 保留组合弹层结构，右栏通用渲染全部 `optionDescriptors`（支持 `select` 与 `boolean`，如推理档位 + Fast 开关），点击选项走增量合并；
     - 新增 `Mod+Shift+E` 快捷循环推理档位并输出 `aria-live` 状态反馈；
     - 当所选 `instanceId` 与 `lastRun.firstContext.selection.instanceId` 不同时，在 Composer 上方展示跨 Provider `Context handoff` 预告条。
   - [conversation-stream.tsx](../../../../apps/desktop/src/features/thread/conversation-stream.tsx)：对比相邻 `Run.firstContext.selection`，在变化处渲染最小差量分割线（`Low → High` / `ModelA → ModelB` / `Context handoff`）。

### 切片 P0-2（[#94](https://github.com/cacayue/workloom/issues/94)）· 时间线轻量元数据投影、真实穿插顺序与统一中文耗时工作组

1. **SQLite 轻量表与契约（`packages/contracts` & `apps/server`）**
   - [schema.ts](../../../../apps/server/src/persistence/runtime/schema.ts)（+ Drizzle 迁移）：在 `host-state.db` 新增 `run_timeline_items` 表（`run_id`、`seq`、`item_kind`、`item_ref_id`、`started_at`、`finished_at`），联合主键 `(run_id, seq)` + 唯一索引 `(run_id, item_kind, item_ref_id)`；绝不存正文文本。
   - [thread-read.ts](../../../../packages/contracts/src/runtime/thread-read.ts) 与 [thread-live.ts](../../../../packages/contracts/src/runtime/thread-live.ts)：新增 `runTimelineEntrySchema`；`threadSnapshotSchema` 增加 `.exactOptional()` 的 `timelineByRun`；`ThreadLiveSnapshot` 同步携带实时 `timelineOrder`。
   - [run-executor.ts](../../../../apps/server/src/runtime/run-executor.ts) 与 [live-stream-hub.ts](../../../../apps/server/src/runtime/live-stream-hub.ts)：仅在节点首次出现与终结时写入/更新一次元数据（严禁随流式 delta 写库）。
2. **桌面端真实穿插顺序与统一中文耗时（`apps/desktop`）**
   - [conversation-stream.tsx](../../../../apps/desktop/src/features/thread/conversation-stream.tsx)：
     - 移除“先全部思考 → 再全部工具 → 再全部回复”的硬编码桶排，改按 `timelineByRun[run.id]` / `live.timelineOrder` 真实顺序穿插渲染，旧无元数据历史自动回退；
     - 统一运行中与完成后耗时为中文（如 `已工作 12 秒` / `工作 1 分 5 秒`），消除 `Worked for Xs` 混杂；将跳秒计时器隔离为独立 `memo` 叶子组件（`tabular-nums`），避免每秒触发整棵对话流重渲染；
     - 将单轮中间过程（思考 + 工具调用）收拢为统一可折叠工作组（运行中展示当前活跃项，完成后默认折叠显示总耗时与步数）。

### 切片 P0-3（[#95](https://github.com/cacayue/workloom/issues/95)）· 结构化问答（`user_input`）契约升级与内联选择卡片

1. **契约与协议（`packages/contracts` & `apps/server`）**
   - [provider-session.ts](../../../../packages/contracts/src/provider/provider-session.ts)、[thread-read.ts](../../../../packages/contracts/src/runtime/thread-read.ts) 与 [thread-contract.ts](../../../../packages/contracts/src/runtime/thread-contract.ts)：
     - 扩展 `user_input` 问题对象（所有新增字段使用 `.exactOptional()`，严格遵守 ADR 0009）：`header`、`options`（`{ id, label, description? }`）、`multiSelect`、`allowCustomInput`、`isSecret`；
     - 扩展 `respondRuntimeRequestBodySchema`（`user_input`）支持单值与多值数组提交，完全兼容旧纯文本提交。
   - [codex-adapter.ts](../../../../apps/server/src/providers/codex/codex-adapter.ts)：完整映射 `item/tool/requestUserInput` 的预设选项、描述、`isOther`、`isSecret`，并在响应 RPC 时规范映射为 `{ answers: { [id]: { answers: string[] } } }`。
2. **桌面端交互卡片（`apps/desktop`）**
   - [runtime-request-card.tsx](../../../../apps/desktop/src/features/thread/runtime-request-card.tsx)：渲染单选/多选选项卡片、描述说明、自定义输入开关、掩码输入（`isSecret`）及数字快捷键 `1–9`，维持待确认期间阻塞提示与上下文锁定；专用 `SecretRequestCard` 留待接入需凭据 MCP/工具时按需单补。

## 3. M1.4 里程碑与非目标蓝图（同步登记至 `docs/roadmap.json` 与 `TODOS.md`）

- **M1.4 · 对话体验跃升**（位于 M1.3 收口后、M2.1 知识库之前）：
  - `m1.4-tiptap-composer`（D2 · `track:flow`）：一步切到轻量 Tiptap 底座（纯文本 + `@文件`/`/`斜杠原子胶囊 + 大粘贴自动转文本附件）。
  - `m1.4-attachments-v1`（D1 · `track:foundation`）：两阶段资产上传端点、`attachments[]` 引用契约与图片/文本预览及 Provider 透传。
  - `m1.4-steer-and-queue`（D1 · `track:flow`）：`CodexAdapter.steerTurn`、运行中默认 Steer 与三边界规则、待发 Queue 列表（编辑/重排/取消/Promote）。
  - `m1.4-stream-ergonomics`（D2 · `track:flow`）：消息/代码块一键复制与语法高亮、超长输出折叠与滚动回底锚定/未读提示。
- **非目标候选专题**（写入 [TODOS.md](../../../../TODOS.md) 供后续里程碑按需拣选）：
  1. 安全网与时间线回溯（自动 Git Checkpoint / Turn Diff / Edit & Revert / Fork & Merge Back / Worktree Handoff）；
  2. 批注与伴生工作台双向回流（AI 回复划词引用 / Diff 行级评注回流 / 线程内 Git & PR 伴生操作 / Project Scripts / 后台阻塞卡）；
  3. 多媒体与高频阅读效率增强（语音输入 / 图片涂鸦标注 / 视频转码 / `/side` & `/goal` / `Cmd+F` & Minimap & `Cmd+K` / 独立 `SecretRequestCard`）。

## 4. 实施顺序、验证与回退边界

| 阶段 | 改动面 | 验证命令与验收标准 | 回退条件 |
| --- | --- | --- | --- |
| **Step 0 · 文档与账本落盘（`#92`）** | `ADR 0011`、`PLAN.md`、两份索引、`docs/roadmap.json`、`TODOS.md` | `pnpm run check:fast`（文档链接、JSON 与规范核对） | 纯文档变更，直接 `git revert` |
| **Step 1 · Wave 1 并行切片（`#93` ∥ `#94` ∥ `#95`）** | `#93`：`contracts`/`provider-core`/`codex-adapter`/`composer`/`draft-store`/`conversation-stream`<br>`#94`：`schema.ts`+迁移/`contracts`/`run-executor`/`live-stream-hub`/`conversation-stream`<br>`#95`：`contracts`/`codex-adapter`/`runtime-request-card` | 内环 `pnpm run check:fast`；跨包合入 `pnpm run check && pnpm test`；实机核验：① 同线程连发默认/Low/High 零重启且 `<runtime_info>` 与 `Low → High` 分割线准确；② 「思考→工具→思考→回复」刷新前后顺序一致且中文耗时无整树重渲染；③ 结构化单选/多选/自定义 `user_input` 提交闭环。 | `#93` 异常可回退 `reopen-session`；`#94` 无元数据旧回合自动回退既有顺序；`#95` 新字段全 `.exactOptional()` 兼容纯文本提问。 |

**Test Selection**：默认严格遵守 [4A 边界](../../../../.agents/skills/workloom-guide/flows/testing-and-verify.md) 与 [测试编写边界](../../../handbook/standards/engineering-and-writing.md#测试编写边界)——只运行已有验证套件并如实报告，不新增、修改或删除测试文件；如需为 `normalizeModelSelection`、`applyModelSelection`、`run_timeline_items` 或结构化 `user_input` 补单测，须在对应子切片开工前另获 **4B 写测试授权**。

## 5. 坐标与证据

- 架构决策：[ADR 0011](../../../decisions/0011-conversation-timeline-hot-switch-and-attachments.md)
- 既有约束：[ADR 0007](../../../decisions/0007-knowledge-and-native-session-ownership.md) · [ADR 0008](../../../decisions/0008-host-dual-sqlite-and-layer-boundaries.md) · [ADR 0009](../../../decisions/0009-orpc-zod-protocol-contracts-and-boundaries.md) · [ADR 0010](../../../decisions/0010-provider-policy-live-stream-and-host-instructions.md)
- 路线图与非目标账本：[docs/roadmap.json](../../../roadmap.json) · [TODOS.md](../../../../TODOS.md)
- 受影响关键入口：[model.ts](../../../../packages/contracts/src/provider/model.ts) · [provider-session.ts](../../../../packages/contracts/src/provider/provider-session.ts) · [thread-read.ts](../../../../packages/contracts/src/runtime/thread-read.ts) · [thread-live.ts](../../../../packages/contracts/src/runtime/thread-live.ts) · [thread-contract.ts](../../../../packages/contracts/src/runtime/thread-contract.ts) · [runtime-instructions.ts](../../../../packages/provider-core/src/session/runtime-instructions.ts) · [session-runtime.ts](../../../../packages/provider-core/src/session/session-runtime.ts) · [schema.ts](../../../../apps/server/src/persistence/runtime/schema.ts) · [codex-adapter.ts](../../../../apps/server/src/providers/codex/codex-adapter.ts) · [session-manager.ts](../../../../apps/server/src/runtime/session-manager.ts) · [run-executor.ts](../../../../apps/server/src/runtime/run-executor.ts) · [live-stream-hub.ts](../../../../apps/server/src/runtime/live-stream-hub.ts) · [draft-store.ts](../../../../apps/desktop/src/features/thread/draft-store.ts) · [Threads.tsx](../../../../apps/desktop/src/features/thread/Threads.tsx) · [composer.tsx](../../../../apps/desktop/src/features/thread/composer.tsx) · [conversation-stream.tsx](../../../../apps/desktop/src/features/thread/conversation-stream.tsx) · [runtime-request-card.tsx](../../../../apps/desktop/src/features/thread/runtime-request-card.tsx)
