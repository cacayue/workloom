# Workloom 技能目录

按主要交付物直接选入口，不必依次加载。

- [workloom-pm](workloom-pm/SKILL.md)：校准里程碑、按 Feature 拆票开工、核对验收与架构漂移。
- [workloom-toolchain](workloom-toolchain/SKILL.md)：共享包、依赖声明、TypeScript 编译范围与工具命令排障。
- [workloom-ui-design](workloom-ui-design/SKILL.md)：流 1 已定业务规格和状态矩阵后，用真实原语制作页面 Story，交人工审查签字。
- [workloom-frontend](workloom-frontend/SKILL.md)：签字后将同一 TSX 接到真实路由、状态与 Host；既有界面微调、前端审查和排障也走此入口。
- [workloom-host](workloom-host/SKILL.md)：Workloom Host 服务、协议、存储、执行器与协作服务的实现、审查和排障。
- [workloom-review](workloom-review/SKILL.md)：按指定模块或领域执行只读审查（无需非空 diff），沿职责、契约与真实消费者排查缺陷与反模式。
- [workloom-test](workloom-test/SKILL.md)：在 4B 授权范围交付核心用例、协议回放与独立验收证据；桌面观测走前端 4A。
- [workloom-build](workloom-build/SKILL.md)：构建 Workloom Web 与 Host，排查工作区、打包和产物启动问题。
- [workloom-deploy](workloom-deploy/SKILL.md)：为 Workloom 制定或执行已授权的环境部署、运行版本核验与恢复。

修弹窗焦点并验证走前端；只补回归用例走测试。产物缺静态资源走构建；正确产物未在目标环境生效走部署。刷新后重复启动 Run，先看客户端是否重发，再检查 Host 是否重复派发。跨层变更沿同一契约检查两端。

开发写入先绑定[本仓 Issue](../../../docs/handbook/workflows/issue-driven-development.md)。按目标包核对版本与脚本；缺少产品入口时记录缺项，不猜 API 或安装依赖。查资料不改变执行权限。纯 Git、Issue 管理和发布操作按[交付操作](../delivery-operations/README.md)执行。

[离线规范](../../references/standards/README.md)与[版本及来源](resources/sources.md)由各入口共享。

| 层 | 解决的问题 | 入口 |
| --- | --- | --- |
| L1 底座 | 哪条约定失败？ | `pnpm run check` |
| L2 真值 | 符号和依赖由谁维护？ | [包职责](../../../packages/AGENTS.md) |
| L3 Skill 与指引 | 眼前的改动怎么做？ | `pnpm guidance search "场景"` |
| L4 离线字典 | 此版本具体支持什么？ | [来源与版本](resources/sources.md) |

一次踩坑先用最小反例定位；可复用的修法写成指引卡，能稳定判定的违规再升为自动检查。只有改变职责或长期约束时才更新项目真值。

维护时，领域入口和指引卡建议 ≤60 行，总导引和单条 flow 建议 ≤100 行；超出只触发复核。新增技能或策略前按[技能库规则](../AGENTS.md)回答四问：现有入口能否扩展、谁实际使用、谁拦违规、何时退役。
