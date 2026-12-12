---
owner: apps/server/src/providers
last_verified_at: 2026-12-12
recheck_when: provider-registry.ts、driver-registry.ts、codex/codex-adapter.ts、pi/driver.ts 或 ADR 0010 变更
---

## 职责与非职责

[ProviderDriverRegistry](driver-registry.ts) 按驱动创建实例。[ProviderRegistry](provider-registry.ts) 查找启用实例、校验模型与选项并提供适配器。它不推进 Run/Attempt。

## 拥有的状态与唯一写入入口

实例注册表和首次探测任务由 [makeProviderRegistry](provider-registry.ts) 在装配时建立。Codex 的模型与可用性快照由 [refreshSnapshot](codex/codex-driver.ts) 刷新。对话正文由 Provider 原生会话持久化；此目录不另建聊天库。

## 依赖方向与外部契约

[createCodexAdapter](codex/codex-adapter.ts) 实现 provider-core 的适配器契约。[resolveModel](provider-registry.ts) 读取 getCapabilities，返回模型选择和 supportedRuntimeModes。launch 与 send 的权限裁决归 [runtime 的 prepare](../runtime/runtime-host.ts)。

## 不能破坏的约束

显式请求不可用模型或非法选项时抛 Runtime:ModelUnavailable，不用其他模型顶替。找不到启用的适配器时报 Runtime:ProviderNotFound。不能把协议不支持的操作报告为成功。

## Pi RPC

在设置中添加 Pi 实例，选择 CLI 和可选的 Pi 用户目录；在对应的 Pi 环境运行 `/login` 后重新检测。模型来自各后端的配置快照，不能据此断言整个实例已认证。探测失败时保留上次目录，但禁止向失效实例发送。项目 Skill 只展示 Pi 已信任并经原生协议返回的条目；单轮可调用一个原生 Skill。

[驱动](pi/driver.ts)为每个活动线程启动独立的 [RPC 进程](pi/rpc.ts)，关闭扩展自动发现并显式加载[审批扩展](pi/policy.ts)。只读工具白名单和单次审批是客户端策略，不是系统沙箱。审批超过五分钟默认拒绝。完整访问仍受 Host 上限约束。

[会话](pi/session.ts)按实例与线程隔离，在 Host 状态目录的 pi-sessions 下保存原生文件。读取历史不变更模型；恢复前检查文件头、工作目录和原生 ID，失败时不自动新建。[执行事件](pi/turn.ts)在 agent_settled 后结算同会话用量差值。
