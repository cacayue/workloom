# Workloom Agent 执行入口

## 全仓约束

- 从根到目标目录读取适用的 `AGENTS.md`。子目录只补局部规则。参考项目规则只在其范围内生效。
- **源码探索优先用 CodeGraph**：查代码结构、符号定义、跨文件调用链、路由映射或改动影响面时，优先直接调用 `codegraph_explore` MCP 工具（子 Agent 或无 MCP 环境使用 `codegraph explore <query>` CLI），不要先大范围 `grep` 或逐文件通读；仅在图谱提示文件过期（`⚠️`）、未索引或需核对精确修改上下文时再直接读文件。接入与健康检查见 [codegraph MCP](.agents/mcp/codegraph.md)。
- 查找外部资料先检索本地 `Reference/`；本地未收录的上游项目先拉取到 `Reference/` 再分析，线上搜索仅用于定位上游地址或获取非仓库实时信息，见[参考项目规则](Reference/AGENTS.md)。
- 按本轮交付物选择动作。讨论和拆分建议在对话中交付。运行已有构建或测试时报告执行结果。除 `DIRECT_FIX` 外，开发写入先绑定覆盖范围的工作项。建单和实施分别按授权执行，见[任务接入规则](docs/handbook/workflows/issue-driven-development.md#接入任务)。
- 项目管理按 [ADR 0021](docs/decisions/0021-arch-driven-local-pm.md) 迁移：Milestone → Feature → Issue → Task。里程碑验收复盘后头脑风暴校准，再锁定下一个；Feature 随里程碑保存在 `docs/milestones/`，每个 Issue 固定在 `docs/work/<slug>.md`，Task 不单建文件。
- 切换后用 `ROADMAP.md` 看战略、`pnpm pm:status` 看实时进度。GitHub 由 `pm-gh sync` 单向镜像，网页单一次性 `import`，PR/CI 只读 `enrich`；待人工验收的 PR 用 `Refs #N`，验收齐备且获关闭授权才用 `Closes #N`。迁移期间按[当前可用入口](docs/handbook/workflows/issue-driven-development.md#接入任务)操作。
- **先判目录，再判授权**：[ADR 0012](docs/decisions/0012-desktop-verification-without-test-suite.md) 规定 desktop 不设自动化断言套件，固定走 4A（静态检查、同构 Story、离屏观测与实页验收）。核心包及治理脚本默认不写测试：除非当前任务合同或用户本轮明确授权，否则不新增、修改或删除任何测试文件。运行已有测试不授予写测试权限。见[测试编写边界](docs/handbook/standards/engineering-and-writing.md#测试编写边界)。
- 核对仓库、分支、HEAD 和未提交差量。保全其他人的改动、凭据和私有数据。仅经安全存储或环境变量取得凭据。禁止提交秘密、会话和私有数据。
- 主仓常驻 `milestone/<id>`，禁止原地切切片分支；Track B 用 `pnpm delivery start|push|pr|sync` 开工和交付。
- 写入或提交前轨道不明时运行 `pnpm flow`，按 `track` 和 `verifyCmd` 执行。
- 日常内环与里程碑直修运行 `pnpm run check:fast`；跨包入口变更、PR 合入与里程碑收口运行 `pnpm run check && pnpm test`。
- 写入长文档或大段文件时，统一使用 [safe-file-write](.agents/skills/delivery-operations/safe-file-write/SKILL.md)。
- 禁止用 `--no-verify` 绕过钩子；按 stderr 提示修正。
- 初始化、提交、推送、合并、发布、清理和关闭 Issue 分别遵守当前授权。提交不代表验收完成。

## 按任务读取

| 任务 | 入口 |
| --- | --- |
| 不确定选哪个 Skill / 多阶段全流程自动导引 | [技能自动导引](.agents/skills/workloom-guide/SKILL.md) |
| Issue 接入、worktree、提交回写、Git 清理 | [Issue 驱动开发](docs/handbook/workflows/issue-driven-development.md) · [交付技能](.agents/skills/delivery-operations/README.md) |
| 恢复任务、核对验收 | [Issue 驱动开发 · 恢复任务](docs/handbook/workflows/issue-driven-development.md#恢复任务) |
| 编写开发或重构实施计划 | 先读[按复杂度实施](docs/handbook/workflows/issue-driven-development.md#按复杂度实施)；已有[计划工作包](docs/plans/README.md)在原路径修订 |
| 改动实现、重构或操作说明 | [工程与写作规范](docs/handbook/standards/engineering-and-writing.md) |
| 应用源码 | [应用目录](apps/AGENTS.md) |
| 共享包源码 | [共享包职责与依赖方向](packages/AGENTS.md) |
| Workloom 开发、测试、打包、部署与排障 | [Workloom 技能目录](.agents/skills/workloom/README.md) |
| 确认或修改产品术语 | [产品术语表及收录规则](docs/product/glossary.md#如何收录) |
| 维护文档、设计或执行证据 | [文档](docs/AGENTS.md) · [UI 设计](ui-design/AGENTS.md) · [执行证据](artifacts/AGENTS.md) |
| 维护 Skill、工具接入或策略 | [Agent 资产维护](.agents/AGENTS.md) · [技能库规则](.agents/skills/AGENTS.md) |
| 研究或维护参考资料 | [参考项目](Reference/AGENTS.md) · [工程参考库](SourceProject/AGENTS.md) |

目录和正文归属查 [目录职责](docs/handbook/repository-layout.md)。按当前任务读取入口，不预载全部规则。
