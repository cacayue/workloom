# Workloom 后端资料索引

日常使用只读本地文件。上游链接供溯源和维护；不从 Skill 入口同步资料。

## Effect

1. 从目标工作区的清单和锁文件识别实际解析的 `effect` 和相关 `@effect/*` 版本。检查已安装包是否与锁文件一致。
2. 先读目标包随附的 `AGENTS.md`（如有），再查相同版本的本地源码、类型声明和测试。只在锁定 Effect 4 时按下表查专题。专题里的 API 与小版本条件以目标包证据为准。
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
| [Node.js 24](nodejs.md) | Node.js 24 官方文档；退出流程参考 [Matteo Collina 的 Node 材料](../../../../Reference/catalog/agent-skills/mcollina-skills/README.md)，不采用其默认依赖 |
| [SQLite 与 Outbox](sqlite.md) | SQLite 官方 WAL 和备份文档、Workloom 协作专题 |
| [传输、驱动与工具](host-tooling.md) | Workloom 架构、T3 采纳索引、仓内 pnpm / Vitest Skill |

## 更新资料

任务明确更新资料时，先选定上游版本或提交，再比对所选材料。验证改动、相对链接和许可；同时提交资产与本索引。上游整仓留在参考区。使用阶段不依赖被 Git 忽略的克隆，也不执行上游脚本。
