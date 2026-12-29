# CodeGraph MCP 接入

面向编码 Agent 的本地只读代码知识图谱 MCP 服务，基于 Rust tree-sitter 内核与本地 SQLite FTS5，提供符号定位、跨文件调用链与改动影响半径查询（0 模型 Token，100% 本地）。

## 权限与边界

- **只读查询**：仅读取本仓 `.codegraph/codegraph.db` 与受控源码，不修改业务源码、不联网、不发送遥测（强制 `--no-telemetry`）。
- **排除范围**：由仓库根目录 [codegraph.json](../../codegraph.json) 排除 `Reference/`、`SourceProject/`、`.worktrees/`、`.local/`、`.agents/`、`artifacts/`、`ui-design/`，并对 `scripts/` 降权。
- **不替代检查**：图谱结果仅作代码结构与影响线索，不豁免必要静态检查与验证。

## 启动前提

1. 本机已安装 `codegraph` CLI（默认路径 `~/.local/bin/codegraph`，安装见 [上游参考](../../Reference/catalog/protocols-tools/codegraph/README.md)）。
2. 在目标工作区根目录已执行 `codegraph init --yes` 生成本地 `.codegraph/` 索引（已被 [.gitignore](../../.gitignore) 忽略，不入库）。

## 配置模板（无密钥）

- **T3 Code 宿主**：通过 `t3_mcp_server_update` 注册，勿手改宿主私有配置。
- **通用 stdio MCP 模板**：

```json
{
  "mcpServers": {
    "codegraph": {
      "command": "codegraph",
      "args": ["serve", "--mcp", "--no-telemetry"]
    }
  }
}
```

## 健康检查与实际调用验证

```bash
# 1. 检查索引状态与 WAL 模式
codegraph status

# 2. 验证结构化探索输出（与 MCP codegraph_explore 同源）
codegraph explore "flow-context"

# 3. 验证 MCP stdio 协议握手（initialize）
printf '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"healthcheck","version":"1.0"}}}\n' \
  | codegraph serve --mcp --no-telemetry
```
