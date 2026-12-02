---
owner: packages/contracts
last_verified_at: 2026-12-02
recheck_when: src/index.ts、src/runtime/thread-contract.ts 或 ADR 0009 变更
---

## 职责与非职责

定义跨端传输的请求、响应、事件与错误信封。以 [threadsContract](src/runtime/thread-contract.ts) 为例，Host 和桌面端使用同一个 launch 请求定义。包内不实现路由处理或 UI。

## 拥有的状态与唯一写入入口

无持久状态。修改报文时在所属领域修改 Schema；例如启动请求归 [launchThreadBodySchema](src/runtime/thread-contract.ts)，错误信封归 [errorEnvelopeSchema](src/shared/error.ts)。

## 依赖方向与外部契约

消费方只从 `@workloom/contracts` 导入；公开符号在 [src/index.ts](src/index.ts) 导出。仅真实线协议使用 Zod 与 oRPC；内部类型保持纯 TypeScript。

## 不能破坏的约束

保持浏览器可用。不要引入 Node 或 Effect。不要在解码时补默认值或改写报文；可选键与显式 null 分开定义，见 [ADR 0009](../../docs/decisions/0009-orpc-zod-protocol-contracts-and-boundaries.md)。
