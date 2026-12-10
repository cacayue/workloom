---
id: protocol-contract-boundaries
domain: engineering
baseline: Workloom / Node 24 / TypeScript 6
triggers: Zod oRPC HTTP WS Schema 契约 跨进程 exactOptional 双轨校验
enforced_by: C7 C8 C12 knip
---

# 只为真实解析边界定义单源契约

## 何时写 Zod vs 纯 TS：3 步判定

1. 此刻是否有真实跨进程或跨信任边界解析（HTTP/oRPC、iframe `postMessage`、外部配置文件、用户表单）？有才写 Zod；尚未接线的预留模型、内部端口、泛型与类型别名保持纯 TS。表单及单端配置留在所属端，不因此进入共享线协议包。
2. 是否为纯 JSON 线上字段？共享 Schema 只包含线上字段，剥离 `loadedCatalogDigest` 等单端本地派生字段，放入本地扩展类型。
3. 是否为正常响应、入参或错误信封？仅这些进入 Zod；非 200 的内部领域分支保持纯 TS，由传输层映射为错误信封。作为正常 200 返回的业务联合结果仍属于线上契约。

## ❌ 禁止

- 提前囤积无消费者的 Zod Schema，或手写 `interface` 与 `z.object` 双份定义。
- 在 `packages/contracts/src/` 调用 `.transform()`、`.default()`、`.readonly()`、`.optional()`；可选键必须使用 `.exactOptional()`，线协议不做值变换、默认值填充或运行期冻结。
- 在 `apps/desktop/src/features/` 复刻后端响应 Zod Schema。
- 在 `apps/server` 对同一配置或数据结构并存 `zod` 与 `effect/Schema` 双轨校验。`providers/codex/` 内部协议保持 `effect/Schema`；`settings/` 一旦开放 HTTP 接口，须在同一切片一次性切至共享 Zod。

## ✅ 现代做法

使用 `DeepReadonly<z.infer<typeof schema>>` 单源推导类型。内部子 Schema 不导出运行时值，仅通过 `export type` 暴露所需类型；对外只导出真实被消费的 `*-contract.ts` 契约与必要顶层 Schema。

边界依据见 [ADR 0009](../../../../../docs/decisions/0009-orpc-zod-protocol-contracts-and-boundaries.md)，API 用法查[离线规范目录](../../../../references/standards/README.md)。修改后从仓库根运行 `pnpm run check` 验收。
