---
owner: apps/server/src/providers
last_verified_at: 2026-12-02
recheck_when: provider-registry.ts、driver-registry.ts、codex/codex-adapter.ts 或 ADR 0010 变更
---

## 职责与非职责

[ProviderDriverRegistry](driver-registry.ts) 按驱动创建实例。[ProviderRegistry](provider-registry.ts) 查找启用实例、校验模型与选项并提供适配器。它不推进 Run/Attempt。

## 拥有的状态与唯一写入入口

实例注册表和首次探测任务由 [makeProviderRegistry](provider-registry.ts) 在装配时建立。Codex 的模型与可用性快照由 [refreshSnapshot](codex/codex-driver.ts) 刷新。对话正文由 Provider 原生会话持久化；此目录不另建聊天库。

## 依赖方向与外部契约

[createCodexAdapter](codex/codex-adapter.ts) 实现 provider-core 的适配器契约。[resolveModel](provider-registry.ts) 读取 getCapabilities，返回模型选择和 supportedRuntimeModes。launch 与 send 的权限裁决归 [runtime 的 prepare](../runtime/runtime-host.ts)。

## 不能破坏的约束

显式请求不可用模型或非法选项时抛 Runtime:ModelUnavailable，不用其他模型顶替。找不到启用的适配器时报 Runtime:ProviderNotFound。不能把协议不支持的操作报告为成功。
