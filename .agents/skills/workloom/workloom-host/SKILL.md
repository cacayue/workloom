---
name: workloom-host
description: Workloom Host 服务、协议、存储、执行器与协作服务的实现、审查和排障。
---

# Workloom Host 开发

新增 HTTP 路由或变更请求、响应报文时，先按[新增或变更跨端 HTTP 接口](../../../../docs/handbook/workflows/cross-end-http-api.md)确定契约、处理器和直接消费者。

动手前先读改动目录的模块说明：[runtime](../../../../apps/server/src/runtime/DOCUMENTATION.md)、[providers](../../../../apps/server/src/providers/DOCUMENTATION.md) 或 [contracts](../../../../packages/contracts/DOCUMENTATION.md)。用 `pnpm guidance search "场景"` 选卡，或直接运行 `pnpm guidance retrieve node-24-modern-apis,effect-v4-resource-scope`；替换旧路或触及热点时用 `pnpm guidance retrieve retirement-and-fallback-boundaries,refactor-quality-metrics`。设计异步投递、执行器路由或长程审批时，运行 `pnpm guidance retrieve integration-pattern-selection`。交付依次核对 A 静态基线（`pnpm run check` 的覆盖包）、B 实际入口、C 目标行为读回。

从目标包、[技术栈](../../../../docs/architecture/01-technology-stack.md)与[运行契约](../../../../docs/architecture/02-runtime-and-providers.md)确认行为和实际版本，再按职责选读。

| 改动落点 | 先读什么、从哪里着手 | 最小验证 |
| --- | --- | --- |
| **语言与编译器**：类型、公共接口、TSConfig | 遇到编译器诊断先读[TypeScript 错误排查](../../../references/workloom-toolchain/references/typescript-diagnostics.md)。跨包导入、依赖与 TSConfig 走[工程工具链](../../../references/workloom-toolchain/README.md)。区分类型收窄、运行时解码和 Node 执行 `.ts`；外部数据先解码，不用类型断言代替校验。 | 跑目标包类型检查，核对直接消费者。改边界时确认合法输入仍被接受，非法输入按契约被拒绝，且不产生契约禁止的副作用。 |
| **运行时与服务**：Node.js、Effect | 模块、流、进程读 [Node.js](references/nodejs.md)；服务、Schema、Layer、Scope 先过 [Effect 版本核对](../resources/sources.md#effect)。把资源放回拥有它的服务；用同版本本地证据确认 API。 | 按改动测启动失败、取消或退出；确认关联进程、订阅或连接确实释放。 |
| **应用传输与访问**：HTTP、WebSocket | 从共享契约追到命令、查询或订阅处理器。用 [RFC 节选](../../../references/standards/http-websocket/README.md)查传输语义，用[首跑范例](references/host-first-run.md)查解码、授权和重连。动作授权在副作用前完成。 | 非法或未授权命令不创建 Run、不派发。重连恢复既有状态，不启动第二次 Run。 |
| **持久数据与搜索**：SQLite、WAL、Drizzle ORM、Outbox、FTS5、Markdown | 先读[数据库与领域仓储](../../../../docs/architecture/01-technology-stack.md#host-数据库与领域仓储)与[发送、原生回合与中断恢复](../../../../docs/architecture/02-runtime-and-providers.md#发送原生回合与中断恢复)，再按目标驱动补读[日常 SQLite](references/sqlite-basics.md)和[事务与备份](references/sqlite.md)。搜索另读 [FTS5](../../../references/standards/sqlite-3.54.1/fts5.html)和[正文与索引边界](../../../../docs/architecture/07-knowledge-memory.md)。 | 按当前基线用隔离空库验证初始迁移（有既有生产版本时再补旧库升级）、`BEGIN IMMEDIATE` 并发竞争及失败回滚。改 schema 或迁移源码不授权执行删除；删生产表、列或业务数据须先运行 `pnpm guidance retrieve data-destruction-guard` 硬停并取得定向确认（范围一变须重确认）。副作用只在提交后派发，未知结果先对账。改搜索时验证索引重建及中文命中。 |
| **Agent 与工具协议**：Codex、Pi、ACP、MCP | 从[传输与执行器](references/host-tooling.md#传输与执行器)选对应原生协议。协议由适配器翻译；核对原生会话与 Attempt 的关联及实际能力。 | 用[协议回放范例](references/host-first-run.md#回放与读回)检查映射、错误与终态。区分页面断连、发出停止和确认停止。 |
| **Host 工具能力**：终端、浏览器、Git | 按动作查 [node-pty](../../../references/standards/node-pty/upstream-readme.md)、[Playwright/CDP](../../../references/playwright-skill/core/browser-apis.md)或 [Git worktree](../../../../docs/handbook/workflows/issue-driven-development.md)。先确认资源所有者、项目范围和实际授权。 | 确认越权请求未产生契约禁止的副作用；正常路径结束后，只有归该操作所有的资源被释放。 |
| **协作同步**：Yjs、y-websocket | 先读[协作约束](../../../../docs/architecture/04-collaboration.md)，再按目标版本查 [Yjs 13](../../../references/standards/yjs-v13/upstream-readme.md)和 [y-websocket 3](../../../references/standards/y-websocket-v3/upstream-readme.md)。明确房间权限和正文的唯一维护源。 | 在已授权且隔离的场景验证同步、断线重连和撤权；同步或在线状态不能替代身份与权限证明。 |

- 新增共享领域概念、改表或修订旧决策时，运行 `pnpm guidance retrieve truth-sync-and-adr-hygiene`，核对术语表、模块 `DOCUMENTATION.md` 与新旧 ADR 的双向反链。
- 跨层排障从传输与授权开始，沿 runtime → providers → persistence → contracts 核对受影响的层，在负责该行为的层修复。产品规则或主体授权不明确时交人拍板，不在调用方或适配层加兜底。
- 验证正常路径和相关的失败、恢复路径。接口变更沿契约检查发送、处理、订阅等直接消费者。
- 优先复用适用的证据，按当前授权运行已有检查或做隔离读回。证据不足时列出未证实的行为。需要验证不等于获准写测，按[测试编写边界](../../../../docs/handbook/standards/engineering-and-writing.md#测试编写边界)判定。
- 报告实际运行的入口、观察到的结果和未验证的层。回放通过不等于真实 Provider 或浏览器通过。[交付操作](../../../../docs/handbook/workflows/issue-driven-development.md)和[验证与交接](../../../../docs/handbook/workflows/issue-driven-development.md#验证与交接)按项目流程执行。

**例：刷新后重复启动回合。** 先走「应用传输」确认订阅没有调用启动命令；若是同一命令被重送，再走「持久数据」检查是否返回原回执。用[首跑范例](references/host-first-run.md#回放与读回)在快照与重新订阅之间加入事件，核对恢复原 Thread、Run、Attempt 和输出，且 Provider 只收到一次启动。
