---
owner: packages/contracts
last_verified_at: 2026-12-16
recheck_when: src/index.ts、src/provider/providers-contract.ts、src/runtime/execution-presets.ts、src/runtime/prompt-fragments.ts、src/runtime/thread-reference.ts、src/runtime/thread-read.ts、src/settings/settings-contract.ts、src/runtime/thread-contract.ts 或 ADR 0009 变更
---

## 职责与非职责

定义跨端传输的请求、响应、事件与错误信封。以 [threadsContract](src/runtime/thread-contract.ts) 为例，Host 和桌面端使用同一个 launch 请求定义。包内不实现路由处理或 UI。

## 拥有的状态与唯一写入入口

无持久状态。修改报文时在所属领域修改 Schema；例如启动请求归 [launchThreadBodySchema](src/runtime/thread-contract.ts)，错误信封归 [errorEnvelopeSchema](src/shared/error.ts)。

## 依赖方向与外部契约

消费方只从 `@workloom/contracts` 导入；公开符号在 [src/index.ts](src/index.ts) 导出。仅真实线协议使用 Zod 与 oRPC；内部类型保持纯 TypeScript。

## 按动作查报文

- [线程读取](src/runtime/thread-read.ts)保留成员通知来源。排队受理时已有输入 ID，运行 ID 仍可为空；[回执存储](../../apps/server/src/persistence/runtime/runtime-store.ts)与[桌面重放](../../apps/desktop/src/features/thread/DOCUMENTATION.md#刷新前后还能重放同一命令吗)按命令身份核对。成员目录与详情通过 [threadsContract](src/runtime/thread-contract.ts) 的 `listMembers` / `readMemberDetail` 暴露 [member-projection](src/runtime/member-projection.ts) 权威投影。
- [成员追问](src/runtime/thread-contract.ts)默认排队；只有显式 `steer` 可带 `expectedRunId`，省略时保留按当前可用 Run 插话的语义。成员更正的 `status` 描述输入状态；`deliveryUnknown: true` 表示驱动投递未确认，即使暂存已取消。
- [实例列表、全量和单实例检测](src/provider/providers-contract.ts)共用[响应](src/provider/provider-protocol.ts)，providers 必有，drivers 可以省略。认证另传 instanceId、owner 与 flow；不从模型列表推断登录结果。
- [预设与 Crew 契约](src/runtime/execution-presets.ts)区分创建与更新：`savePreset` / `saveCrew` 不传 `id` 时由 Host 分配新 ID 创建；传入 `id` 时仅更新事务内仍存在的实体，已删除或缺失的 `id` 返回 `404 NOT_FOUND`（`Preset:NotFound` / `Crew:NotFound`），不执行 upsert 复活。整组点名可带 `expectedPresetIds` 核对原成员及顺序；该列表参与命令判重，不授予成员权限。[续发接口](src/runtime/thread-contract.ts)用查询参数 `intent=retry` 区分回合重试，不改变请求正文或回执指纹。重试须从原 Crew 标记的 `presetIds` 取得非空名单；旧冻结命令缺名单时只能匹配已有回执。普通整组选用仍只需 `crewId`。
- [队列片段一致性](src/runtime/prompt-fragments.ts)规定 `send` / `launch` / `queueAction(edit)` 传入 `promptFragments` 时须与 `prompt`、`references`、`executionMentions` 一致；部分更新省略 `promptFragments` 时由 `reconcilePromptFragmentsForPartialEdit` 按合并后字段在无歧义前提下保持或重建片段，无法安全映射时拒绝冲突而不改写正文或丢 ID。
- [设置契约](src/settings/settings-contract.ts)区分取快照、重读、局部更新与确认覆盖。[Host 路由](../../apps/server/src/transport/http/routers.ts)逐次提交；[桌面的一次点击](../../apps/desktop/src/DOCUMENTATION.md#设置与连接)可能组合多次请求。

## 不能破坏的约束

保持浏览器可用。不要引入 Node 或 Effect。不要在解码时补默认值或改写报文；可选键与显式 null 分开定义，见 [ADR 0009](../../docs/decisions/0009-orpc-zod-protocol-contracts-and-boundaries.md)。
