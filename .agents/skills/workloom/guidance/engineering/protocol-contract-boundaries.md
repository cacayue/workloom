---
id: protocol-contract-boundaries
domain: engineering
baseline: Workloom / Node 24 / TypeScript 6
triggers: Zod oRPC HTTP WS Schema 契约 跨进程 exactOptional 双轨校验
enforced_by: C7 C8 C12 knip
---

# 只为真实解析边界定义单源契约

真实跨界才解码。共享 Zod 只含 JSON 入参、正常响应（含 200 业务联合）、错误信封。领域错误由传输层映射；内部纯 TS，表单、配置、派生字段留本端。Codex 内部用 effect/Schema，settings 开 HTTP 同批切共享 Zod，禁止双轨。
用 .exactOptional()；禁 optional、transform、default、readonly。由 DeepReadonly<z.infer<typeof schema>> 推导，仅暴露消费的契约和顶层 Schema，子项只导类型。核对两端与 [ADR 0009](../../../../../docs/decisions/0009-orpc-zod-protocol-contracts-and-boundaries.md)。
