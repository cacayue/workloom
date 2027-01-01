---
owner: packages/contracts
last_verified_at: 2026-12-17
recheck_when: src/index.ts、src/provider/providers-contract.ts、src/runtime/delegation.ts、src/runtime/execution-presets.ts、src/runtime/prompt-fragments.ts、src/runtime/thread-reference.ts、src/runtime/thread-read.ts、src/settings/settings-contract.ts、src/runtime/thread-contract.ts 或 ADR 0009 变更
---

## 职责与非职责

定义跨端传输的请求、响应、事件与错误信封。以 [threadsContract](src/runtime/thread-contract.ts) 为例，Host 和桌面端使用同一个 launch 请求定义。包内不实现路由处理或 UI。

## 拥有的状态与唯一写入入口

无持久状态。修改报文时在所属领域修改 Schema；例如启动请求归 [launchThreadBodySchema](src/runtime/thread-contract.ts)，错误信封归 [errorEnvelopeSchema](src/shared/error.ts)。

## 依赖方向与外部契约

消费方只从 `@workloom/contracts` 导入；公开符号在 [src/index.ts](src/index.ts) 导出。仅真实线协议使用 Zod 与 oRPC；内部类型保持纯 TypeScript。

## 按动作查报文

- [线程读取](src/runtime/thread-read.ts)保留成员通知来源。排队受理时已有输入 ID，运行 ID 仍可为空；[回执存储](../../apps/server/src/persistence/runtime/runtime-store.ts)与[桌面重放](../../apps/desktop/src/features/thread/DOCUMENTATION.md#刷新前后还能重放同一命令吗)按命令身份核对。
- [成员读取](src/runtime/thread-contract.ts)：`readMemberAccess` 返回成员摘要和 `readable`；传 `delegationId` 时必须匹配该成员的任务，不匹配返回 404，`member.latest*` 仍指最新任务。`listMembers` 加 `accessOnly: "true"` 可只查阅读权限，沿用目录的终态筛选和子成员拒绝标记。两项都不验证续发资格，未知时 `reuse.canFollowUp` 为 `false` 且不带原因码。续发资格用 `checkMemberReuse`，执行明细用 `readMemberDetail`；需要目录里的续发资格时省略 `accessOnly`。
- [执行结果](src/runtime/execution-outcomes.ts)区分调用历史、运行状态和目标判定。线程快照的 `executionOutcomes` 可选；存在时覆盖所有可见本地运行，不受明细页限制。`executionOutcomes.throughSeq` 与快照水位一致。单轮刷新使用 `threads.executionOutcomes`。用户通过 `previewGitRefVerification` 查看固定目标，通过 `verifyGitRef` 提交确认。
- [成员追问](src/runtime/thread-contract.ts)默认排队；只有显式 `steer` 可带 `expectedRunId`，省略时保留按当前可用 Run 插话的语义。成员更正的 `status` 描述输入状态；`deliveryUnknown: true` 表示驱动投递未确认，即使暂存已取消。
- [实例列表、全量和单实例检测](src/provider/providers-contract.ts)共用[响应](src/provider/provider-protocol.ts)，providers 必有，drivers 可以省略。认证另传 instanceId、owner 与 flow；不从模型列表推断登录结果。
- [预设与 Crew 契约](src/runtime/execution-presets.ts)提供单一目录快照 `getCatalog`（`GET /api/presets/catalog` → `presetCatalogSnapshotSchema`）、按需 `getCrew`、`deleteCrew` 与区分创建/更新的保存契约：`savePreset` / `saveCrew`（`saveCrewBodySchema.presetIds` 要求 `.min(1)`）不传 `id` 时由 Host 分配新 ID 创建；传入 `id` 时仅更新事务内仍存在的实体并保留 `createdAt`，已删除或缺失的 `id` 返回 `404 NOT_FOUND`（`Preset:NotFound` / `Crew:NotFound`），不执行 upsert 复活。目标解析入口 `resolveTarget`（`POST /api/presets/resolve-target`）与 `resolveTargetBodySchema` 定义于 [threadsContract](src/runtime/thread-contract.ts)，请求体省略客户端 `preset` 快照（`.omit({ preset: true })`），统一由 Host 按当前可见配置解析。统一 4 类执行点名 `executionMentionRefSchema`（`preset|crew|child_thread|target`，旧写路径独立 `delegationTarget` 与 `GET /api/delegation-targets` 已退役，`delegationTargetSchema` 仅留只读历史兼容）；整组点名可带 `expectedPresetIds` 核对原成员及顺序，参与命令判重但不授予成员权限。[续发接口](src/runtime/thread-contract.ts)用查询参数 `intent=retry` 区分回合重试，不改变请求正文或回执指纹。重试须从原 Crew 记录的 `presetIds` 取得非空名单；旧冻结命令缺名单时只能匹配已有回执。普通整组选用仍只需 `crewId`。
- [结构化片段单真值](src/runtime/prompt-fragments.ts)定义 8 类 `promptFragmentSchema`（`text|preset|crew|child_thread|target|thread|file|skill`），规定 `send` / `launch` / `queueAction(edit)` 传入 `promptFragments` 时须经 `validatePromptFragmentsConsistency` 与 `prompt`、`references`、`executionMentions` 严格一致；已移除猜测式 `reconcilePromptFragmentsForPartialEdit`，仅保留 `findMentionTokenMatches` 供旧无片段排队记录在前端安全降级重开编辑。
- [设置契约](src/settings/settings-contract.ts)区分取快照、重读、局部更新与确认覆盖。[Host 路由](../../apps/server/src/transport/http/routers.ts)逐次提交；[桌面的一次点击](../../apps/desktop/src/DOCUMENTATION.md#设置与连接)可能组合多次请求。

## 不能破坏的约束

保持浏览器可用。不要引入 Node 或 Effect。不要在解码时补默认值或改写报文；可选键与显式 null 分开定义，见 [ADR 0009](../../docs/decisions/0009-orpc-zod-protocol-contracts-and-boundaries.md)。

- [会话诊断事件](src/shared/session-diagnostics.ts)与旧性能测量协议独立；版本、连接键与严格解码同时供浏览器、Node 记录器和 CLI 使用。参见[采集与读回](../../apps/server/src/diagnostics/DOCUMENTATION.md)。
