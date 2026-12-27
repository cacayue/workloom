---
name: workloom-host
description: Host 服务、协议、持久化、执行器与协作的实现审查排障。桌面状态归前端。
---

# Workloom Host 开发

按改动查本模块 DOCUMENTATION.md、实际包版本与[运行契约](../../../../docs/architecture/02-runtime-and-providers.md)。pnpm guidance search 按场景取卡。先验传输与授权，再追 runtime、providers、persistence、contracts；主体不明请人裁决，不在调用端或适配层兜底。静态后从真实入口读回正常、拒绝和恢复。

新增机制前核对已有实现与运行时能力；替换时明确状态归属、迁移、恢复和撤旧条件。消息投递、重试与异步等待查[集成模式选型](../guidance/engineering/integration-pattern-selection.md)。

- [跨端接口](../../../../docs/handbook/workflows/cross-end-http-api.md)：外部先解码，副作用前验主体和对象。非法请求不建 Run 不派发。断线重订阅只恢复；重送核原回执及驱动实际启动次数，见[回放](references/host-first-run.md#回放与读回)。
- [持久化](references/sqlite.md)：隔离空库初迁，有生产版再验升级；BEGIN IMMEDIATE 竞争与失败回滚，提交后派发，结果未知先对账。改迁移不授权删除，先取 data-destruction-guard 硬停，精确对象或环境变化须重新确认。搜索验索引重建与中文命中。
- [协议](references/host-tooling.md)：适配器核原生会话、Attempt 与能力，回放错误和终态不代真驱动。区分断连、请求停止和确认停止。
- [Effect](../resources/sources.md#effect) 与 [Node](references/nodejs.md)：验启动失败、中断、退出；终端、浏览器与 Git 限授权项目，只释放自有进程、订阅和连接。
- [协作](../../../../docs/architecture/04-collaboration.md)：明确正文所有者和房间权限，隔离验同步、重连和撤权，在线不证明授权。
- 跨包按[工具链](../../../references/workloom-toolchain/README.md)查解析和消费者；热点与撤旧取 refactor-quality-metrics、retirement-and-fallback-boundaries，共享概念、表或决定变化取 truth-sync-and-adr-hygiene。

仅运行已有检查；需要验证不授权写测，按[测试边界](../../../../docs/handbook/standards/engineering-and-writing.md#测试编写边界)交接缺口。
