# Workloom 工程与后端资料索引

日常使用只读本地文件。上游链接供溯源和维护；不从 Skill 入口同步资料。

## 上游规范

[上游规范资料包](../../../references/standards/README.md)按后端职责汇总 TypeScript、Node.js、Effect、传输标准、SQLite、Agent 协议及工具与协作资料。各组来源、版本和许可见 [SOURCE.json](../../../references/standards/SOURCE.json)。Workloom 规则仍由项目正文维护；本页下列专题是补充资料。

## 工程工具链

工程约定以[Workloom 工程规范](../../../../docs/handbook/standards/engineering-and-writing.md#工程变更)为准。按目标包的清单、锁文件和 TSConfig 确认实际配置。工具语义查对应版本的官方文档，日常操作见[工具链专题](../../../references/workloom-toolchain/README.md)。下表保留参考项目实例，供比较设计时查阅。

| 场景 | 参考项目实例 | 在 Workloom 如何核对 |
| --- | --- | --- |
| 共享包无法按公开路径导入 | T3 Code 的[包入口](https://github.com/pingdotgg/t3code/blob/2d558c4dad/packages/contracts/package.json)和[依赖版本目录](https://github.com/pingdotgg/t3code/blob/2d558c4dad/pnpm-workspace.yaml) | 修改跨包引用后，检查真实消费包的依赖声明与类型检查结果。 |
| 根检查遗漏目标环境 | Orca 的[按目标执行检查](https://github.com/stablyai/orca/blob/69f26c40c9a/AGENTS.md) | 入口变化时，按实际调用方验证 Node 加载或浏览器构建。 |

## Effect

1. 从目标工作区的清单和锁文件识别实际解析的 `effect` 和相关 `@effect/*` 版本。检查已安装包是否与锁文件一致。
2. 先读目标包随附的 `AGENTS.md`（如有），再查相同版本的本地源码、类型声明和测试。若目标版本恰为 4.1.3，也可查看[官方随包指南的离线副本](../../../references/standards/effect-4.1.3/package-guide.md)。只在锁定 Effect 4 时按下表查专题。专题里的 API 与小版本条件以目标包证据为准。
3. 版本未知或不是 Effect 4 时，跳过 v4 专题。精确签名、导出或示例无法从同版本本地证据确认时，只给通用机制与验证方向。列明缺失证据，不执行下载、安装或升级。

| 任务 | 本地快照 | 版本限制 |
| --- | --- | --- |
| 定义服务、组装 Layer | [服务与 Layer](upstream/effect-v4/services-layers.md) | 文中组合 Layer 的缓存说明带 4.0.6 条件 |
| 编解码、校验、可空值 | [Schema](upstream/effect-v4/schema-jsonschema.md) · [Option / Null](upstream/effect-v4/option-null.md) | 文中动态 Record 的可选字段说明带 4.0.7 条件 |
| 资源释放、取消、并发 | [运行与资源](upstream/effect-v4/runtime.md) | 核对目标包的 Scope、Fiber 和平台 API |
| Effect 测试、虚拟时钟 | [测试](upstream/effect-v4/testing.md) | 核对实际 `effect`、`@effect/vitest`、Vitest 组合和例子的最低版本；不按快照改变依赖 |

**快照来源：** [PaulRBerg/agent-skills](https://github.com/PaulRBerg/agent-skills/tree/bdffbd3403b335864c820ba2264491f004ce5314/skills/effect-ts/references)，提交 `bdffbd3403b335864c820ba2264491f004ce5314`。表内各文件与上游同名且原样保留；Option / Null 是 Schema 相对链接的依赖。[原 MIT 许可](upstream/effect-v4/LICENSE.md)随快照分发。版本查证方法借鉴 [Effect 官方 Skill](../../../../Reference/catalog/agent-skills/effect-ts-skills/README.md)；不采用安装指令或升级流程。

## 其他本地资料

| 本地资料 | 维护来源 |
| --- | --- |
| [集成模式对照](../../../references/standards/integration-patterns-map.md) | Enterprise Integration Patterns 概念对照与现代分布式、Agent 工程实践；本地自编速查，无外部依赖 |
| [Node.js 24](../workloom-host/references/nodejs.md) | Node.js 24 官方文档与[本地 mcollina Node 专题](upstream/mcollina-node/upstream-SKILL.md)；不采用上游默认依赖 |
| [SQLite 日常开发](../workloom-host/references/sqlite-basics.md) | TerminalSkills SQLite；SQL 语义与 SQLite 官方文档交叉核对 |
| [SQLite 与 Outbox](../workloom-host/references/sqlite.md) | SQLite 官方 WAL 和备份文档、Workloom 协作专题 |
| [Host 首跑范例](../workloom-host/references/host-first-run.md) | Addy Osmani 的 API 设计 Skill、T3 Code 回放 Skill 与 Workloom 运行契约 |
| [传输、驱动与工具](../workloom-host/references/host-tooling.md) | [Workloom 运行契约](../../../../docs/architecture/02-runtime-and-providers.md)与对应协议规范。包管理和测试分别见仓内 [pnpm](../../../references/workloom-toolchain/references/pnpm.md) 和 [Vitest](../../../references/workloom-toolchain/references/vitest.md) 指引。 |

### Node.js 上游快照

[mcollina/skills 的 Node 入口](https://github.com/mcollina/skills/blob/c75d70dbfbe991d8cec42aeda0b64ff14fbb9ac7/skills/node/SKILL.md)固定在 `c75d70dbfbe991d8cec42aeda0b64ff14fbb9ac7`。入口原文以 [upstream-SKILL.md](upstream/mcollina-node/upstream-SKILL.md) 保存，保留它引用的全部 15 篇 `rules/*.md` 和[原 MIT 许可](upstream/mcollina-node/LICENSE.md)。只改入口文件名，正文和相对专题链接保持原样。未纳入安装描述、未被正文引用的可执行样例或其他上游 Skill。此快照不会注册为活动 Skill。

## GitHub 选材与适配

| 固定上游 | 采用的做法 | 保持 Workloom 边界 |
| --- | --- | --- |
| [TerminalSkills SQLite](https://github.com/TerminalSkills/skills/blob/42289059901710441bfa8081c08c3a9f36b93f9c/skills/sqlite/SKILL.md) · [Apache-2.0](https://github.com/TerminalSkills/skills/blob/42289059901710441bfa8081c08c3a9f36b93f9c/LICENSE) | 连接设置、约束和参数绑定 | 自建 SQL 练习，不沿用安装命令、`better-sqlite3`、固定 PRAGMA 调参或 FTS 教程 |
| [Addy Osmani API 设计](https://github.com/addyosmani/agent-skills/blob/39b723ceebf81474d0557c1fecd01eddab585563/skills/api-and-interface-design/SKILL.md) · [MIT](https://github.com/addyosmani/agent-skills/blob/39b723ceebf81474d0557c1fecd01eddab585563/LICENSE) | 边界解码、错误分类、幂等与未知结果 | 不沿用 REST 路由和响应格式；沿用 Workloom 的 HTTP/WebSocket 分工 |
| [T3 Code 测试 Skill](https://github.com/pingdotgg/t3code/blob/90a098bb4b5f22bb9178f1e4d129a0e09bedccbb/.agents/skills/test-t3-app/SKILL.md)及[适配器测试](https://github.com/pingdotgg/t3code/blob/90a098bb4b5f22bb9178f1e4d129a0e09bedccbb/docs/internals/adding-a-provider.md#tests) · [MIT](https://github.com/pingdotgg/t3code/blob/90a098bb4b5f22bb9178f1e4d129a0e09bedccbb/LICENSE) | 隔离测试状态、录制协议回放与真实运行分开取证 | 不复制 T3 的命令、配对、数据、夹具或实现 |

两份指南为本仓编写。GitHub 链接只用于维护，不随 Skill 安装外部实现。SQLite 校验依据：[外键](https://www.sqlite.org/foreignkeys.html)、[事务](https://www.sqlite.org/lang_transaction.html)、[查询计划](https://www.sqlite.org/eqp.html)、[ALTER TABLE](https://www.sqlite.org/lang_altertable.html)。

## 更新资料

任务明确更新资料时，先选定上游版本或提交，再比对所选材料。验证改动、相对链接和许可；同时提交资产与本索引。上游整仓留在参考区。使用阶段不依赖被 Git 忽略的克隆，也不执行上游脚本。

## 通用工具资料

pnpm、Vite、Vitest 与 Tailwind 直接使用技能库中的同一份资料。antfu 的固定版本见[来源清单](../../sources.json)，[MIT 许可](upstream/antfu/LICENSE.md)随仓保留。

- [pnpm](../../../references/upstream/antfu/pnpm/README.md)
- [vite](../../../references/upstream/antfu/vite/README.md)
- [vitest](../../../references/upstream/antfu/vitest/README.md)
- [tailwindcss](../../../references/frontend/tailwindcss/README.md)
- [web-design-guidelines](upstream/web-design-guidelines/upstream-SKILL.md)
