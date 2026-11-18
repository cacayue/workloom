---
name: workloom-dev
description: >-
  指引 Workloom 本仓后端的实现、审查与排障。用于 Node.js 24 / TypeScript、
  Effect Host 服务与资源生命周期、HTTP/WebSocket 协议、SQLite/WAL/Outbox、
  Thread/Run/Attempt 恢复、Codex/Pi 驱动及后端 pnpm/Vitest。
  不用于纯 Git、Issue 管理、发布或其他项目的技术栈。
---

# Workloom 后端开发

先读[技术栈与构建边界](../../../docs/architecture/01-technology-stack.md)和当前任务的 Issue、目标源码及相邻测试。架构文档描述首版目标；当前包、脚本和实际行为以目标 checkout 为准。

按下表读取 `assets/` 中的本地资料。核对 API 或比较工程做法时，按主题打开[上游规范资料包](assets/standards/README.md)。日常使用不下载、同步或安装资料。

| 开发任务 | 从哪里开始 | 重点验证 |
| --- | --- | --- |
| TypeScript 类型和编译器 | [官方 Handbook 与 TSConfig](assets/standards/typescript/README.md) | 核对目标 TS 版本、模块解析和实际类型检查入口；类型断言不替代运行时解码 |
| Node.js 运行与排障 | [Workloom Node.js 做法](assets/nodejs.md)；流、异步、模块、配置和测试排障按[上游离线专题](assets/nodejs.md#上游离线专题)查阅 | 核对目标 Node 版本；按场景验证资源释放、进程退出或流行为 |
| Effect Host 服务与资源 | [版本查证和专题入口](assets/sources.md#effect)；沿用相邻服务、Layer、错误与 Scope | 显式取消或退出会释放对应资源；用测试依赖验证错误与取消路径 |
| HTTP / WebSocket、Host 配置与权限 | [Host 首跑范例](assets/host-first-run.md) · [RFC 节选](assets/standards/http-websocket/README.md)；涉及 Effect Schema 时先过[版本检查](assets/sources.md#effect) | 非法或未授权命令不启动；刷新恢复原 Thread、Run、Attempt 与输出，不再次启动回合 |
| SQLite 建表、读写与迁移 | [SQLite 日常开发](assets/sqlite-basics.md)；沿用目标包的驱动、连接和迁移入口 | 参数绑定；回滚后无残留；从空库和旧库验证迁移 |
| SQLite / WAL / Outbox | [SQLite、事务和备份](assets/sqlite.md)；跟踪事务、待处理记录和消费方 | 用隔离数据库验证失败回滚、提交后执行，以及恢复时不会对结果未知的外部写入盲目重试 |
| Codex / Pi 驱动、ACP / MCP | [传输与执行器](assets/host-tooling.md#传输与执行器)；需要 Codex 回放用例时读[首跑范例](assets/host-first-run.md#回放与读回) | 核对协议版本、事件与 Attempt 关联；区分显式停止、断连与恢复 |
| 全文检索、终端、浏览器或协作 | [按职责查阅栈资料](assets/standards/README.md) | 分别检查可重建索引、Host 资源所有权和协作认证边界 |
| 工作区、构建与测试 | [构建与测试](assets/host-tooling.md#构建与测试)；从拥有目标包的工作区选择现有脚本 | 跑覆盖变更的定向检查；回放、产品运行和真实 Provider 结果分别报告 |

没有目标产品包、锁文件或可读的同版本证据时，继续可独立完成的架构分析；标出缺失条件，不猜导入路径，不为查资料安装或升级依赖。新增实现以任务授权为准。交付操作仍走[项目交付入口](../delivery-operations/README.md)。
