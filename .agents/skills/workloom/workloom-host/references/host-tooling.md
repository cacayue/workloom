# Workloom Host、执行器与开发工具

## 传输与执行器

| 场景 | 要保留的行为 |
| --- | --- |
| HTTP / WebSocket 边界 | 查共享 Schema 和实际命令处理器。客户端订阅与同步只读取已有状态；用户发送命令才启动回合。接口修改检查发送、接收和订阅三端。 |
| Codex / Pi | Codex 以原生 `app-server` 为接入方向，Pi 用 `pi --mode rpc`。查驱动实际支持的会话、启动、事件、停止与恢复能力。把原生会话和回合关联到 Workloom 的 Run / Attempt。 |
| 重连、停止与恢复 | 页面重连从快照和事件游标恢复。浏览器断开不会自动发停止命令；Host 或执行器中断后能否续跑由实际能力、权限与持久记录决定。 |

先用回放夹具核对事件和错误翻译。重连用例要读回原 Thread、Run、Attempt 和输出，并核对 Provider 只收到一次启动。显式停止用例要核对命令已传到 Provider，且状态反映实际结果。

[HTTP / WebSocket RFC](../../resources/standards/http-websocket/README.md)用于核对传输语义。原生驱动查 [Codex app-server](../../resources/standards/codex-app-server/app-server.md)或 [Pi RPC](../../resources/standards/pi-rpc/rpc.md)。通用 Agent 接入查 [ACP 初始化](../../resources/standards/acp-v1/initialization.md)与[回合](../../resources/standards/acp-v1/prompt-turn.md)；工具接入另查 [MCP 生命周期](../../resources/standards/mcp-2025-11-25/lifecycle.md)、[传输](../../resources/standards/mcp-2025-11-25/transports.md)和[工具](../../resources/standards/mcp-2025-11-25/tools.md)。

[Host 首跑范例](host-first-run.md)用一条命令串起配置、权限、持久化和 Codex 回放。

[Workloom 运行契约](../../../../../docs/architecture/02-runtime-and-providers.md#执行与恢复契约)是项目维护源。比较设计时查[本地 T3 工程资料](../../resources/standards/README.md)，设计取舍见 [T3 采纳索引](../../../../../docs/architecture/08-references.md#运行前端与工作台)。不复制 T3 的构建命令。

## 构建与测试

- 清单和锁文件反映实际 workspace、pnpm 和测试版本。按目标包已有脚本执行构建、类型检查与定向测试；没有脚本就说明缺项。
- 纯逻辑查定向 Vitest 用例。驱动译码查回放测试。产品运行与真实 Provider 接入分别取证。
- 涉及 Effect 的测试先过[版本检查](../../resources/sources.md#effect)。不因参考资料引入测试包或改动版本。

更细的命令和配置已有本仓 [pnpm](../../../architecture-and-engineering/pnpm/SKILL.md) 与 [Vitest](../../../architecture-and-engineering/vitest/SKILL.md) Skill；按实际版本读取，不复制另一份手册。
