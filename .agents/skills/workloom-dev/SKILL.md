---
name: workloom-dev
description: >-
  指引 Workloom 后端规范查阅、实现、审查与排障。按 TypeScript 类型与编译器、
  Node.js/Effect、HTTP/WebSocket、SQLite/FTS5、Agent 协议、Host 工具、
  协作同步及构建验证选择本地资料。
  不用于纯 Git、Issue 管理、发布或其他项目的技术栈。
---

# Workloom 后端开发

## 如何查阅

查 **Workloom 的规则**，先读[技术栈与构建边界](../../../docs/architecture/01-technology-stack.md)和[运行契约](../../../docs/architecture/02-runtime-and-providers.md#执行与恢复契约)。查 **语言、API 或协议原文**，从下表选主题。比如，查类型收窄和 `tsconfig` 读 TypeScript；查 Node 如何运行 `.ts`、处理模块和释放进程资源读 Node.js。

冻结来源、许可和详细章节见[离线规范目录](assets/standards/README.md)与 [SOURCE.json](assets/standards/SOURCE.json)。参考版本不等于项目依赖；查阅不触发下载、同步或安装。涉及实现、审查或排障时，再核对当前 Issue、目标 checkout 的清单和锁文件、源码及相邻测试。

| 后端职责 | 本地入口 | 重点核对 |
| --- | --- | --- |
| **语言与编译器**：TypeScript | [官方 Handbook 与 TSConfig](assets/standards/typescript/README.md) | 类型收窄、泛型、严格检查、模块解析；类型断言不替代运行时解码 |
| **运行时与服务**：Node.js、Effect | [Node.js 运行与排障](assets/nodejs.md) · [Effect 版本查证与专题](assets/sources.md#effect) | ESM、流、子进程；Schema、Layer、Scope、错误与取消 |
| **应用传输与访问**：HTTP、WebSocket | [RFC 原文节选](assets/standards/http-websocket/README.md) · [Host 首跑范例](assets/host-first-run.md) | 协议语义与动作授权分开；刷新按快照和游标读回，不再启动 Run |
| **持久数据与搜索**：SQLite、WAL、Outbox、FTS5、Markdown | [读写与迁移](assets/sqlite-basics.md) · [事务与备份](assets/sqlite.md) · [FTS5 手册](assets/standards/sqlite-3.54.1/fts5.html) · [正文与索引](../../../docs/architecture/07-knowledge-memory.md) | 参数绑定、回滚和提交后派发；未知外部结果先对账；索引可重建，中文检索用实际语料验证 |
| **Agent 与工具协议**：Codex、Pi、ACP、MCP | [传输与执行器](assets/host-tooling.md#传输与执行器) · [首跑回放范例](assets/host-first-run.md#回放与读回) | 核对协议版本和原生事件与 Attempt 的关联；区分停止、断连与恢复 |
| **Host 工具能力**：终端、浏览器、Git | [node-pty](assets/standards/node-pty/upstream-readme.md) · [Playwright/CDP](../playwright-skill/core/browser-apis.md) · [Git worktree](../delivery-operations/worktree-management/SKILL.md) | 核对执行资源的所有者、授权与释放；不以换工作副本绕过边界 |
| **协作同步**：Yjs 13、y-websocket | [Yjs 13](assets/standards/yjs-v13/upstream-readme.md) · [y-websocket 3](assets/standards/y-websocket-v3/upstream-readme.md) · [协作约束](../../../docs/architecture/04-collaboration.md) | 检查版本组合、房间授权和正文归属；同步状态不代表身份或权限 |
| **工作区、构建与验证**：pnpm、Vitest、Playwright | [构建与测试](assets/host-tooling.md#构建与测试) · [Playwright 测试](../playwright-skill/SKILL.md) | 从目标包选择脚本；分别报告类型检查、规则测试、回放和真实运行 |

没有目标产品包、锁文件或可读的同版本证据时，继续可独立完成的架构分析；标出缺失条件，不猜导入路径，不为查资料安装或升级依赖。新增实现以任务授权为准。交付操作仍走[项目交付入口](../delivery-operations/README.md)。
