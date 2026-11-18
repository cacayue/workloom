# Workloom 后端上游规范资料

从任务选一组阅读。先读 Workloom 的[技术栈](../../../../../docs/architecture/01-technology-stack.md)和[运行契约](../../../../../docs/architecture/02-runtime-and-providers.md)，再查对应上游的 API 或工程约定。

| 主题 | 随附资料 | 适用边界 |
| --- | --- | --- |
| **Node.js 24：语言与宿主** | [TypeScript](node-24.22.3/typescript.md) · [ES Modules](node-24.22.3/esm.md) · [子进程](node-24.22.3/child_process.md) · [流](node-24.22.3/stream.md) · [进程与信号](node-24.22.3/process.md) | Node.js **v24.22.3** 官方 API 文档。查类型剥离、模块解析、进程退出和流的实际语义；其他小版本按其 API 历史和目标环境核对。 |
| **Effect 4：服务、Schema 与资源** | [Effect 包随附指南](effect-4.1.3/package-guide.md) | 官方发行包 **4.1.3** 的 `AGENTS.md`，以参考文件名保存。看服务与 Layer、结构化错误、Scope 和测试；实际 API 优先查目标版本包。版本未知时只参考概念。 |
| **SQLite：本地数据与迁移** | [事务](sqlite-3.54.1/lang_transaction.html) · [WAL](sqlite-3.54.1/wal.html) · [在线备份](sqlite-3.54.1/backup.html) · [外键](sqlite-3.54.1/foreignkeys.html) · [ALTER TABLE](sqlite-3.54.1/lang_altertable.html) | SQLite **3.54.1** 官方手册，查 SQL、并发、备份和迁移边界。实际支持以驱动所带的 SQLite 版本和编译配置为准。 |
| **T3 Code：运行架构参考** | [服务约定](t3code/internals/effect-services.md) · [事务与架构](t3code/internals/overview.md) · [连接](t3code/internals/connection-runtime.md) · [授权](t3code/internals/environment-auth.md) · [Provider 接入](t3code/internals/adding-a-provider.md) · [身份关联](t3code/orchestration-v2/entity-ids-and-correlation.md) · [回放测试](t3code/orchestration-v2/testing-strategy.md) | T3 Code 固定提交的工程文档。用来比较设计边界；不沿用 T3 的运行时版本、配对配置、命令或权限模型。 |

## 查阅和维护

- 上表所列正文及[Node.js 许可](node-24.22.3/LICENSE)、[Effect 许可](effect-4.1.3/LICENSE)、[T3 Code 许可](t3code/LICENSE)和 [SQLite 公有领域声明](sqlite-3.54.1/copyright.html)均随资料包保存。[SOURCE.json](SOURCE.json)记录每组的身份、版本、出处、文件映射和许可。
- 同包内链接优先离线。未选入的延伸链接指向上游，仅在明确维护时查阅。Markdown 保持上游正文，调整链接与行末空白；SQLite 保留手册正文和图示，移除站点导航及脚本，改为静态阅读。
- 本包用于查资料，不注册 Skill 或插件，不执行文档命令，不在加载时更新。版本用于识别参考资料，不代表产品依赖或兼容性结论。[项目用法与社区专题](../sources.md)继续分开维护。
