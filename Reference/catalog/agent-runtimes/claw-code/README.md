# claw-code

Rust 实现的 `claw` CLI 编码 Agent harness，含运行时与对齐测试台。

- 上游：https://github.com/instructkr/claw-code（README 中同时注明主线源码归属 `ultraworkers/claw-code`）
- 参考提交：`0492eb3aa54312eab5ca338b5e7a5d554f86a648`
- 检出版本：`v0.1.16`
- 采集日期：2026-12-03
- 本地源码：`Reference/agent-runtimes/claw-code/`
- README 来源：`README.md`；本地修改：无。
- 快照：[上游 README](upstream-README.md)。
- 原文：[README.md](https://github.com/instructkr/claw-code/blob/0492eb3aa54312eab5ca338b5e7a5d554f86a648/README.md)。
- 许可：[LICENSE](upstream-LICENSE)（MIT License）

## 使用方式

1. 阅读快照，确认能力边界与免责声明。
2. 按研究目标阅读本地源码（只读），不自动执行其脚本；切勿使用 `cargo install claw-code`（crates.io 同名包为已废弃占位包）。
3. 进入源码前先阅读项目自身规则 `Reference/agent-runtimes/claw-code/AGENTS.md`。

## 架构与核心模块

主实现位于 `rust/` Cargo 工作区（`edition = "2021"`，工作区级 `unsafe_code = "forbid"`，当前提交下 `rust/crates/` 包含 12 个 crate）；根目录 `src/` 与 `tests/` 为配套 Python 移植审计与参考数据工作区，非主运行时表面。

| 模块 / 路径 | 职责摘要 |
| --- | --- |
| `rust/crates/rusty-claude-cli` | 主 CLI 二进制 `claw`，提供交互式 REPL、单次 `prompt`、子命令分发及文本/JSON 双路径输出 |
| `rust/crates/runtime` | 会话持久化（`Session`）、配置层级加载（`ConfigLoader`）、对话循环（`ConversationRuntime`）、权限执行器（`PermissionEnforcer`）、文件/沙箱安全边界及任务/团队/定时/MCP/LSP 注册表与钩子运行器 |
| `rust/crates/tools` | 内置工具规格表与执行分发（文件读写编辑、检索、Bash、Web、Task/Team/Cron、MCP/LSP、Skill/Agent 等） |
| `rust/crates/api` | Anthropic 与 OpenAI-compatible（如 Ollama/xAI/DashScope）提供方客户端、SSE 流式解析与请求预检 |
| `rust/crates/commands` | Slash 命令注册表与帮助/JSON 渲染 |
| `rust/crates/plugins` | `.claude-plugin/plugin.json` 插件清单、安装/启用/禁用生命周期与钩子集成 |
| `rust/crates/telemetry` | 会话追踪事件与用量遥测数据结构 |
| `rust/crates/sdk` | 独立版本的 WebSocket/JSON SDK crate（`0.1.4`） |
| `rust/crates/claw-analog` | 精简版 Agent harness（带显式权限与工作区隔离） |
| `rust/crates/claw-rag-service` | 基于 `axum` + `rusqlite` 的工作区 RAG HTTP 服务 |
| `rust/crates/mock-anthropic-service` & `compat-harness` | 确定性 `/v1/messages` Mock 服务与清洁环境 CLI 对齐测试框架，配合 `PARITY.md`、`rust/mock_parity_scenarios.json` 与 `rust/scripts/run_mock_parity_diff.py` 跟踪行为一致性 |
| `src/` & `tests/` | Python 移植参考、子系统快照（`src/reference_data/subsystems/`）与 `unittest` 审计测试 |

## 对 Workloom 的参考边界

1. **可参考的工程模式**：
   - 确定性 Mock API 服务 + 清洁环境变量（`CLAW_CONFIG_HOME`）子进程 CLI 对齐测试（`mock-anthropic-service` + `mock_parity_harness.rs`）。
   - 工具执行前的权限围栏与文件边界校验（`PermissionEnforcer`、`file_ops.rs` 中的符号链接逃逸/二进制检测/读写大小限制）以及双通道输出契约（JSON 结构化输出与文本输出分离）。
   - 配置合并优先级（user > project > local）及对部分损坏的 MCP/Hook 配置做降级校验而非整体崩溃。
2. **明确边界与已知限制**：
   - 上游 README 将其定位为 agent-managed exhibit（由多套 harness 驱动演进），而非传统手工维护的生产产品；仓库内保留 `.claude/`、`.omx/`、`.claw.json` 等运行与治理产物。
   - **ACP 状态**：`claw acp` / `claw acp serve` 当前仅返回 `supported: false` 的可发现性状态 JSON（见 `docs/g011-acp-json-rpc-status-contract.md`），尚未提供真正的 ACP/Zed 守护进程或 JSON-RPC 服务。
   - **浅层实现注意**：据 `PARITY.md` 记录，部分工具（如 `Task*`、`Team*`、`Cron*`、`LSP` 与 `MCP` 工具桥接）落地为内存注册表或状态桩，而非完整外部守护进程/调度集群；`AskUserQuestion` 与 `RemoteTrigger` 仍处于待定/桩响应阶段。
   - 本地源码仅作只读架构借鉴，不直接引入其二进制、脚本或认证假设（`claw` 仅支持 API Key / Bearer Token，不支持 Claude 订阅登录）。

## 恢复本地源码

```bash
git clone -- https://github.com/instructkr/claw-code.git "Reference/agent-runtimes/claw-code"
git -C "Reference/agent-runtimes/claw-code" checkout --detach 0492eb3aa54312eab5ca338b5e7a5d554f86a648
```

恢复命令需要网络和目录不存在。本文未执行恢复，也未验证远端可达。
本地修改不由提交号恢复；如需复现改动，另行保全原工作区。
阅读入口不证明项目已安装、可运行或已被本项目采用。
