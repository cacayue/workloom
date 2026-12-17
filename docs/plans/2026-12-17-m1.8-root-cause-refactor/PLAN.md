# M1.8 → M1.9 根源重构开发计划｜选项 C + C2（消除补丁与真值分裂）

2026-12-17 · 已获用户批准并授权（选项 C + C2，归属 `milestone/m1.9` 前置地基波次）。基线 `milestone/m1.9 @ 5c14fd8b`（M1.8 PR #403 收口合入）。

**重构目标**：在不降低 M1.8 已验收语义的前提下，一次性拔除 M1.8 实现期累积的五大根源病灶（事件流借壳存状态、四重冗余输入协议、多轨复制的可用性/成员投影/目标解析、前端状态所有权倒置与高频查表风暴、Story 污染生产目录与文档漂移），同时按 **C2** 统一 `@` 行内芯片（含 `target` 裸模型与按组名分组展示）并补齐 Crew 编辑/删除 UI（走同构 Story 人工签字门禁），为 M1.9 执行者切换与跨压缩恢复提供单一真值地基。

## 切片总览与依赖 DAG

```text
R1 (止血+卫生) ──▶ R2 (SQLite v15 存储根源化) ──┬──▶ R3 (输入唯一真值 + 统一 @ 行内芯片) ──┐
                                                 ├──▶ R4 (后端单一领域内核收拢) ──────────┴──▶ R5 (前端归位+降噪) ──▶ R6-Wire (Crew CRUD 接线) ──▶ R7 (文档真值收口)
                                                 └──────────────────────────────────────────▶ R6-UI (Crew 同构 Story · 停在人工签字，可并行)
```

| 切片 | 工作项 | 依赖 | 放行门禁 |
| --- | --- | --- | --- |
| R1 | [m1.9-r1-desktop-hygiene](../../work/m1.9-r1-desktop-hygiene.md) | None | L1 + 4A 实页 |
| R2 | [m1.9-r2-sqlite-v15-truth](../../work/m1.9-r2-sqlite-v15-truth.md) | R1 | L2 + 老库 v14→v15 隔离迁移回填实测（含 4B 测） |
| R3 | [m1.9-r3-unified-mentions-protocol](../../work/m1.9-r3-unified-mentions-protocol.md) | R2 | L2 + 4A + 4B 契约/服务端测 |
| R4 | [m1.9-r4-backend-single-truth](../../work/m1.9-r4-backend-single-truth.md) | R2 | L2 全检与测试（含 4B 测） |
| R5 | [m1.9-r5-frontend-ownership-sync](../../work/m1.9-r5-frontend-ownership-sync.md) | R3, R4 | L2 + 4A 实页旅程 |
| R6-UI | [m1.9-r6a-crew-crud-ui-story](../../work/m1.9-r6a-crew-crud-ui-story.md) | R5（可提前并行设计） | Storybook 双主题/窄屏巡检 + **人工 UI 签字** |
| R6-Wire | [m1.9-r6b-crew-crud-wiring](../../work/m1.9-r6b-crew-crud-wiring.md) | R5, R6-UI（签字后） | L2 + 4A + 4B Crew DELETE/403 测 |
| R7 | [m1.9-r7-docs-truth-sync](../../work/m1.9-r7-docs-truth-sync.md) | R1–R6-Wire | `pnpm pm:check --scan` + L1 |

## 开发前四项检查

1. **归属**：新增领域内核一律单文件内聚（`apps/server/src/runtime/provider-availability.ts`、`permission-policy.ts`、`workspace-skills-refs.ts`、`apps/server/src/providers/shared/host-context-blocks.ts`、`apps/desktop/src/components/workbench/crew-modal.tsx`、`selected-crew-card.tsx`），禁止继续向 `>400` 行过载文件（`driver-target-check.ts`、`orchestration-facade.ts`、`managed-conversation.tsx`、`crew-popover.tsx`）塞入新职责。
2. **实现选择**：全部复用现有 Drizzle/SQLite、oRPC/Zod、React Query/Zustand、Tiptap，零新增外部依赖，并主动淘汰 `orchestration-handlers.ts` 中混用的第二套校验库（Effect Schema）。
3. **多阶段状态**：
   - `delegations` 采用回执区分 `adoption_snapshot_json`（准入冻结）与 `adoption_settled_json`（终态锁定，不可逆回退）；
   - Board 刷新态区分 `revoked/disconnected`（零延迟清屏卸载）与 `refreshing_authorized`（保留当前已授权投影直到新快照原子替换）；
   - Crew 删除态：`idle → confirming_delete → deleting → deleted`（联动清草稿 `crewMix.baseCrewId`），取消只回 `idle`。
4. **旧入口退役**：
   - 5 类借壳 `systemMarkerRecorded` 写读、350+ 行 `reconcilePromptFragmentsForPartialEdit`、3 处重复可用性检查、2 套冗余成员投影、`DelegationTargetChip` 顶部横幅与 `\n\n@Agent {...}` prompt 拼接、`ExecutionPresetsWorkbench` 生产目录残留均在所属切片同批删除。
   - **保留的 3 条历史数据只读兼容红线**：`packages/contracts/src/runtime/delegation.ts` 的 `delegationTargetSchema`（供 `DelegationSummary` 复用，不删）；`thread-read.ts` 的历史 `delegation_requested` 只读解析与 `conversation-stream.tsx` 历史消息尾部 `\n\n@Agent {...}` 展示剥离；`draft-transfer.ts` 导入旧草稿时兼容忽略 `delegationTarget`。

## 各切片详细设计

<a id="r1"></a>

### R1 · 桌面止血与生产目录卫生
- 修复 `apps/desktop/src/features/thread/Threads.tsx:76`，增加 `node.attrs?.kind === "thread"` 过滤，杜绝失效执行芯片误报线程引用红字。
- 在 `thread-reducer.ts` 派生单调 `delegationSeq`（仅在 `delegationUpdated` 或快照替换时变化），替换 `managed-conversation.tsx:84,106` 的 `parent?.throughSeq` 依赖，止血普通事件触发 `GET /members` 风暴。
- 将 0 生产引用的 `execution-presets-workbench.tsx` 与 `PresetsConversationStream` 移入 `apps/desktop/src/stories/workbench/`，净化 `src/components/workbench/`。
- 清理死分支（`crew-popover.tsx:518-524`、`use-conversation-controller.ts:234`），修复 `execution-team-dialog.tsx:140-144` 重开弹窗时静默过滤 Crew 缺失 ID 导致与右侧卡片不一致的问题。
- **验收反例**：父线程流式产生 20 条 timeline 事件时 `GET /members` 与 `GET /members/{childId}` 请求数必须为 0；编辑器存在失效 Preset 芯片时仅弹 `BrokenMentionRepairBar`，不得出现线程引用警告。

<a id="r2"></a>

### R2 · SQLite v15 存储模型根源化
- Drizzle 增量迁移 v14 → v15（`HOST_STATE_BASELINE_USER_VERSION = 15`）：
  - `thread_inputs` 新增 `prompt_fragments_json`、`execution_mentions_json`、`main_preset_json`；
  - `delegations` 新增 `preset_source_json`、`adoption_snapshot_json`、`adoption_settled_json`；
  - 迁移脚本按 `seq ASC` 一次性从旧库 `thread_events(systemMarkerRecorded)` 回填新列（队列多次编辑以最新一条为准）。
- 同切片删除 `recordExecutionMarkers` 写入、后端 7 处 `systemMarkerRecorded` 扫描与双写同步、读路径重复 `validatePromptFragmentsConsistency`，以及 `thread-reducer.ts:15-37` 跨事件拼装补丁。
- **验收反例**：在含“多次编辑排队点名 + 已取消预设委派 + 已结算 Skill 回执”的 v14 老库隔离副本上执行 v15 迁移并重启：`agent_read_thread(view:"input")`、成员采用回执与旧回合重试字节级一致，且全程零 `systemMarkerRecorded` 扫描这 5 类状态。

<a id="r3"></a>

### R3 · 输入协议单一真值 + 统一 `@` 行内芯片（C2）
- 确立带芯片输入以 `promptFragments` 为单一输入真值（服务端统一派生 `prompt`/`references`/`executionMentions`），带芯片队列编辑整包提交 `promptFragments`，**彻底删除 `reconcilePromptFragmentsForPartialEdit`**。
- `promptFragments` 与 `executionMentions` 统一为 4 类互斥行内芯片：`preset | crew | child_thread | target`（`target` 携带 `instanceId`/`model`/`options?`）。
- 彻底撤掉 M1.7 `DelegationTargetChip` 顶部横幅、`appendOrchestrationInput` prompt 拼接、`GET /api/delegation-targets` 重复路由（裸模型复用 `providers`），统一由 `spawn-selection.ts` 按 `executionMentions` 校验全部 4 类点名。
- `@` 下拉菜单按清晰组名分区展示（**已有成员 / Crew 组合 / 执行预设 / 模型实例 / 线程与文件**），支持跨组关键词快速过滤与键盘直选，选中任意一类均插入行内芯片。
- 严格保留 3 条历史数据只读兼容红线。
- **验收反例**：打开含历史 `delegation_requested` + `\n\n@Agent {...}` 的旧线程不崩且不裸露 JSON 后缀；导入旧版 `workloom-drafts-v1.json` 不报 `strictObject` 错误；在无任何 Preset 的线程中 `@` 选中裸模型插入行内芯片并支持多选与排队编辑，同时 `@` 菜单按组名清晰分段。

<a id="r4"></a>

### R4 · 后端单一领域内核收拢
- 拆 973 行 `driver-target-check.ts` 为内聚模块：`provider-availability.ts`（单一可用性内核替代 4 处复制）、`permission-policy.ts`、`workspace-skills-refs.ts`。
- 拆 `target-resolution.ts` 为正交两阶段：`resolveExecutionSpec`（Stage 1）与 `verifyWorkspaceContext`（Stage 2）；`shared` 路径只跑各一次，`worktree` 路径 `Stage 1 → isolate → Stage 2(newCwd)`；`runtime-host.ts` `prepare()` 直接消费 Stage 1 产物。
- 保留 SQL 成员投影为唯一权威源，删 `member-reuse.ts` fallback 投影与前端 130 行副本，统一单一 `deriveConsumptionState`；`orchestration-facade.ts` 单次 `listMembers` 复用授权上下文消除 3 轮重复查表。
- `orchestration-handlers.ts` 全量统一 Zod 撤除 Effect Schema；抽离 `providers/shared/host-context-blocks.ts` 统一生成与剥离 Host XML 块；删 `delegation-kernel` 未用透传、`fallbackResolver` 与 `routers.ts` 冗余 `presetResponse`。
- **验收反例**：`agent_spawn(isolation:"worktree")` 缺 Skill 回滚时 Stage 1 仅调 1 次 `listSnapshots`、Stage 2 确实扫新 worktree 目录；`agent_spawn`/`board_write` 非法参数返回一致 Zod 错误码且保留兼容两段 MCP 诊断。

<a id="r5"></a>

### R5 · 前端状态归位、按需懒加载与布局解耦
- `useMainPresetResolution` 下沉到 `renderExecution(ctx)` 子组件内直接消费 `useConversationController` 规范化后的 `ctx`（删 `ManagedConversation:203-231` 重复选型）；`POST /api/presets/resolve-target` 仅传 `presetId` + 显式覆盖，撤除客户端 `preset` 快照回传。
- 合并前端目录查询为单接口并按需懒加载 `getCrew`（打开弹窗、触发 `@` 或存在 `crewMix` 时加载）；删前端重复 `forbidden` 判定与 `composer.tsx` 重复 `reasoningFor`。
- `DelegationWorkbench` 纯壳化（删生产空占位 props）；拆分 702 行 `crew-popover.tsx` 为 `crew-modal.tsx` 与 `selected-crew-card.tsx`。
- Board 在线刷新区分撤权/断线零延迟清屏与普通 `boardChanged` 原子替换（消除闪烁与 DOM 强耦合）。
- **验收反例**：① 只读 worktree slot 选主线程 Preset，预检精确体现 `read-only`；② 切线程未开弹窗时 `getCrew` 请求数为 0；③ 撤权 `collaborationEnabled=false` 时 Board 零延迟清屏，普通块更新不闪 loading 且折叠态保持。

<a id="r6a"></a>

### R6-UI · Crew 编辑 / 删除同构 Story（停在人工签字）
- 列表行增 `MoreHorizontal` 次级菜单（编辑 Crew / 删除 Crew），与 Preset 列表密度一致。
- 升级 `CrewSaveAsView` 为统一 `CrewEditorView`（新建/编辑双态、名称/描述/可见范围/成员增删、一键移除失效 `missing` 成员、底部二次确认删除、统一 `formatApiFailure`）。
- 补齐 4 个同构 Story（列表更多菜单、编辑与修复失效成员及删除确认、删除后草稿失效联动、窄屏 `panel`）并修 Story fixture `onSaveCrew` 重复追加与丢失 `createdAt` 缺陷。
- 走 `workloom-ui-design` 流程，**停在人工 UI 签字**。

<a id="r6b"></a>

### R6-Wire · Crew 编辑 / 删除接线与状态联动
- R6-UI 人工签字通过后接线：`use-execution-presets.ts` 暴露 `deleteCrew`，删除成功后同步清理 `draft-store.ts` 的 `crewMix.baseCrewId` 杜绝“僵尸临时混搭”。
- `saveCrewBodySchema.presetIds` 补 `.min(1)`；补齐后端 Crew `DELETE` / `404` / `403` 集成用例（4B）。
- **验收反例**：删除当前草稿正引用的 Crew 后，输入框 `@Crew` 标红阻断发送且右侧 `SelectedCrewCard` 同步消失，历史已发回合与在途 Run 不受影响。

<a id="r7"></a>

### R7 · 文档与治理真值同步收口
- 批量修正架构正文状态、ADR 0025/0031/0032 状态头、`docs/product/glossary.md`（补 `WorkingBoard`/`AgentPreset`/`Crew`）、`09-delegation.md` 11 工具口径、`09-orchestrator.md` Mermaid 4 张新表、`Governance.md` 索引与各模块 `DOCUMENTATION.md`。

## 非目标与停止条件
- **不做**：不重写 F5 Working Board 后端账本；不提前引入 M1.9 业务能力（执行者切换、跨压缩恢复、责任接管）；不放宽自动化测试与 UI 人工签字门禁。
- **停止条件**：R1–R5 按独立 Verifier 验真合回 `milestone/m1.9`；R6-UI 完成后停等人工 UI 签字，签字后交付 R6-Wire 与 R7 即收口。
