---
name: workloom-dev
description: >-
  指引 Workloom 本仓后端的实现、审查与排障。用于 Node.js 24 / TypeScript、
  Effect Host 服务与资源生命周期、HTTP/WebSocket 协议、SQLite/WAL/Outbox、
  Thread/Run/Attempt 恢复、Codex/Pi 驱动及后端 pnpm/Vitest。
  不用于纯 Git、Issue 管理、发布或其他项目的技术栈。
---

# Workloom 后端开发

先读[技术栈与构建边界](../../../docs/architecture/01-technology-stack.md)和当前任务的 Issue、目标源码及相邻测试。架构文档描述首版目标；当前包、脚本和实际行为以目标 checkout 为准。按下表只读与任务相关的材料。

| 开发任务 | 从哪里开始 | 重点验证 |
| --- | --- | --- |
| Node.js / TypeScript | 查目标包的 Node 约束、模块配置与构建脚本；按需查[运行时资料](references/sources.md#nodejs) | 外部输入要运行时校验；能直接执行 TypeScript 不等于已通过类型检查 |
| Effect Host 服务与资源 | 读[版本查证顺序](references/sources.md#effect)，沿用相邻服务、Layer、错误与 Scope；把资源获取和释放放在同一所有权边界 | 显式取消或退出会释放对应资源；用测试依赖验证错误与取消路径 |
| HTTP / WebSocket | 读[执行与恢复契约](../../../docs/architecture/02-runtime-and-providers.md#执行与恢复契约)；变更共享 Schema 时检查发送端、接收端和订阅者 | 非法输入在边界拒绝；刷新恢复原 Thread、Run、Attempt 与输出，不再次启动回合 |
| SQLite / WAL / Outbox | 读[事务与副作用约束](../../../docs/architecture/04-collaboration.md#三类数据使用三种机制)和[SQLite 资料](references/sources.md#sqlite)；跟踪事务、待处理记录和消费方 | 用隔离数据库验证失败回滚、提交后执行，以及恢复时不会对结果未知的外部写入盲目重试 |
| Codex / Pi 驱动 | 读[Provider 接入](../../../docs/architecture/02-runtime-and-providers.md#agent-接入采用-t3-code-的多驱动路线)；参考已登记的 [T3 源码](../../../Reference/catalog/agent-runtimes/t3code/README.md)，沿用实际驱动的原生协议 | 用回放夹具核对事件翻译与 Attempt 关联；验证显式停止、断连与恢复是不同动作 |
| 工作区、构建与测试 | 按实际版本查 [pnpm](../antfu-ecosystem/pnpm/SKILL.md) 或 [Vitest](../antfu-ecosystem/vitest/SKILL.md)，从拥有目标包的工作区选择现有脚本 | 跑覆盖变更的定向检查；回放、产品运行和真实 Provider 结果分别报告 |

没有目标产品包、锁文件或可读的同版本证据时，继续可独立完成的架构分析；标出缺失条件，不猜导入路径，不为查资料安装或升级依赖。新增实现以任务授权为准。交付操作仍走[项目交付入口](../delivery-operations/README.md)。
