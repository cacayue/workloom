# Workloom 后端上游规范资料

按职责查阅。以 Workloom 的[目标技术栈](../../../docs/architecture/01-technology-stack.md)和[运行契约](../../../docs/architecture/02-runtime-and-providers.md)为项目正文；本页标明哪些资料已补、可复用、或尚未选型。

| 后端职责 | 本地资料 | 范围与状态 |
| --- | --- | --- |
| **语言与编译器** | [TypeScript Handbook 与 TSConfig](typescript/README.md) | **已补。** 类型收窄、泛型、模块解析和编译选项。Node 的 TypeScript 文档只解释运行行为。 |
| **运行时与服务模型** | Node.js v24.22.3：[类型剥离](node-24.22.3/typescript.md) · [ESM](node-24.22.3/esm.md) · [子进程](node-24.22.3/child_process.md) · [流](node-24.22.3/stream.md) · [进程信号](node-24.22.3/process.md)；[Effect 4.1.3 随包指南](effect-4.1.3/package-guide.md) | **已覆盖。** 查 Node 运行语义、Effect Layer、Schema、Scope、错误与并发。精确 API 以目标包为准。 |
| **应用传输与访问边界** | [HTTP / WebSocket RFC 节选](http-websocket/README.md) · [Host 首跑范例](../../skills/workloom/workloom-host/references/host-first-run.md) | **已补。** RFC 定义传输语义；授权、命令幂等、断线恢复属于 Workloom 应用契约。未指定额外 HTTP 或 WebSocket 框架。 |
| **持久数据、文件与搜索** | SQLite 3.54.1：[事务](sqlite-3.54.1/lang_transaction.html) · [WAL](sqlite-3.54.1/wal.html) · [备份](sqlite-3.54.1/backup.html) · [外键](sqlite-3.54.1/foreignkeys.html) · [迁移](sqlite-3.54.1/lang_altertable.html) · [FTS5](sqlite-3.54.1/fts5.html)；[Markdown 与 Git 的正文、派生索引边界](../../../docs/architecture/07-knowledge-memory.md) | **已补 FTS5。** 核对实际 SQLite 驱动、版本和扩展；单独验证中文检索。项目未选 Markdown 解析器，不提前固化方言。 |
| **Agent 与工具协议** | [Codex app-server](codex-app-server/app-server.md) · [Pi RPC](pi-rpc/rpc.md) · [ACP v1](acp-v1/overview.md) · [MCP 生命周期](mcp-2025-11-25/lifecycle.md) | **已补。** Codex、Pi 查原生协议；ACP 用于 Host 与 Agent，MCP 用于工具接入。协议样例版本不代表 Workloom 协议锁定或所有能力均已选用。 |
| **Host 工具能力** | [node-pty](node-pty/upstream-readme.md) · [Playwright 浏览器和 CDP](../playwright-skill/core/browser-apis.md) · [Git worktree](../../skills/delivery-operations/worktree-management/SKILL.md) · [工具结果契约](../../../docs/architecture/03-workbench-and-tools.md#工具结果契约) | **已补 PTY，复用浏览器与 Git 资料。** 执行资源由 Host 管理；不在这里复制前端 xterm.js 或发布规则。 |
| **协作同步** | [Yjs 13](yjs-v13/upstream-readme.md) · [y-websocket 3](y-websocket-v3/upstream-readme.md) · [Workloom 协作约束](../../../docs/architecture/04-collaboration.md) | **已补独立专题。** 参考与 Yjs 13 对应的资料；不混用 Yjs 14，也不把同步或在线状态当身份认证。 |
| **工作区、构建与验证** | [pnpm](../../skills/architecture-and-engineering/pnpm/SKILL.md) · [Vitest](../../skills/architecture-and-engineering/vitest/SKILL.md) · [Playwright 浏览器观测](../../skills/quality-and-rigor/playwright-skill/SKILL.md) · [T3 协议回放](t3code/orchestration-v2/testing-strategy.md) | **复用已有。** 分开判断类型检查、规则测试、协议回放和真实运行。T3 构建链不代表 Workloom 选型。 |

## T3 Code 工程参考

跨职责比较时选读[服务](t3code/internals/effect-services.md)、[事务与架构](t3code/internals/overview.md)、[连接](t3code/internals/connection-runtime.md)、[授权](t3code/internals/environment-auth.md)、[Provider 接入](t3code/internals/adding-a-provider.md)、[身份关联](t3code/orchestration-v2/entity-ids-and-correlation.md)和[回放](t3code/orchestration-v2/testing-strategy.md)。它们是工程做法，不替代协议原文或 Workloom 项目规则。

## 查阅和维护

- [SOURCE.json](SOURCE.json)记录固定来源、原件映射与每组许可。日常选读本地资料，不下载或注册额外 Skill；未选中的延伸链接只供溯源。[项目用法与社区专题](../../skills/workloom/resources/sources.md)分开维护。
- 文档快照适配链接、锚点及排版。TypeScript、ACP 和 MCP 的网站标记转为本地 Markdown。Codex 只收录与会话、回合和审批相关的原文段落。SQLite 保留手册正文及本地图片，去掉站点脚本；RFC 保留所选段落原文及版权声明。
- 新技术选型、依赖兼容性和产品实现不由快照决定。未入目标后端栈的 Web 框架、ORM、分布式缓存/队列和独立搜索服务，不在本包预建主题。

一级：协议和高变化规范，先核对双方版本再采用。二级：离线 API 字典，仅在需要精确签名或边界时查询；日常纠偏先用 `pnpm guidance search`。

[集成模式对照](integration-patterns-map.md)：按现代工程问题反查经典 EIP 术语与适用边界。
