# Workloom 后端资料与适配

任务：[#18](https://github.com/cacayue/workloom/issues/18)。[技术栈](../../../../docs/architecture/01-technology-stack.md)与[运行契约](../../../../docs/architecture/02-runtime-and-providers.md)定义 Workloom 的目标；版本和可执行命令取自任务 checkout。下列外部资料只解释技术，不覆盖项目约定。

## Effect

1. 从目标 workspace 的清单和锁文件识别实际解析的 `effect` 和相关 `@effect/*` 版本。核对该包的导出与兼容要求。
2. 优先读该版本包内的 `AGENTS.md`（如随包提供），再查任务涉及的源码、类型声明和测试。包内没有指南时，使用同版本源码或官方发行标签，不用主分支替代。
3. 只有目标为兼容的 Effect 4 版本时，才用社区专题补充 Service/Layer、Schema、Scope 和测试用法；出现差异时以目标包为准。没有目标版本时不选定 API 或安装依赖。

| 上游 | 采用 | 不迁入 |
| --- | --- | --- |
| [Effect-TS/skills](../../../../Reference/catalog/agent-skills/effect-ts-skills/README.md) · [原许可](../../../../Reference/catalog/agent-skills/effect-ts-skills/upstream-LICENSE) | 官方 `effect-ts` 的包内文档与源码查证顺序 | `effect@latest`、修改宿主指令、v3→v4 升级流程 |
| [PaulRBerg Effect 专题](../../../../Reference/catalog/agent-skills/paulrberg-agent-skills/README.md) · [原许可](../../../../Reference/catalog/agent-skills/paulrberg-agent-skills/upstream-LICENSE) | 读取同版本证据；按需查看 [服务与 Layer](https://github.com/PaulRBerg/agent-skills/blob/bdffbd3403b335864c820ba2264491f004ce5314/skills/effect-ts/references/services-layers.md)、[运行与资源](https://github.com/PaulRBerg/agent-skills/blob/bdffbd3403b335864c820ba2264491f004ce5314/skills/effect-ts/references/runtime.md)和[测试](https://github.com/PaulRBerg/agent-skills/blob/bdffbd3403b335864c820ba2264491f004ce5314/skills/effect-ts/references/testing.md) | 自动拉取的源码缓存脚本、宿主配置、Next.js 专题、上游输出格式 |

## Node.js

- 查与目标 Node.js 相符的[官方 TypeScript 指南](https://nodejs.org/docs/latest-v24.x/api/typescript.html)。原生类型剥离移除可擦除的 TypeScript 语法，不做类型检查，也不替代项目构建。
- [Matteo Collina 的 Node 资料](../../../../Reference/catalog/agent-skills/mcollina-skills/README.md) · [原许可](../../../../Reference/catalog/agent-skills/mcollina-skills/upstream-LICENSE)：按需参考[信号与退出](https://github.com/mcollina/skills/blob/c75d70dbfbe991d8cec42aeda0b64ff14fbb9ac7/skills/node/rules/graceful-shutdown.md)，不采用上游默认构建或测试工具。

## SQLite

查官方 [WAL](https://www.sqlite.org/wal.html) 与[在线备份](https://www.sqlite.org/backup.html)。WAL 不用网络文件系统跨主机共享，也不保证不会遇到 `SQLITE_BUSY`。SQLite 驱动和迁移方式由实施任务决定；不因示例引入 `better-sqlite3` 或其他依赖。

以上项目 Skill 内容为本仓适配；上游原件保留在参考区，原许可和固定来源随 catalog 交付。活动 Skill 不读取被 Git 忽略的参考源码，也不执行上游脚本。
