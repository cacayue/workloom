# Workloom Agent 执行规则

## Issue 与交付

- 所有开发写入先绑定本仓 Issue。纯讨论与有界只读调查可直接进行。
- 核对仓库、分支、HEAD 和未提交差量，保全其他 owner 的工作。
- 从根到目标目录读取适用的 `AGENTS.md`。参考资料的规则不自动生效。
- 按语义及时提交。提交消息关联 Issue，提交后回写并回读。
- commit、push、合并、发布、关闭 Issue 分别遵守当前授权；提交不自动代表验收完成。

遇到 Issue 接入、worktree、提交回写或清理任务时，读取 [交付任务路由](.agents/AGENTS.md#交付任务路由)。

## 事实与任务恢复

Issue 正文维护当前任务合同和进度，评论保留决定及审计。按 Issue → 最新相关评论 → commit → 计划 → 适用决定和设计恢复任务。

- [目录职责](docs/handbook/repository-layout.md)定义正文归属。
- [Issue 开发流程](docs/handbook/workflows/issue-driven-development.md)定义实施和交接。
- [文档生命周期](docs/handbook/standards/document-lifecycle.md)定义讨论、批准、提炼和退役。
- 修改前读取完整受影响段、调用方、测试及配置。完成必要消费者与验证。
- 重构固定既有行为；业务调整先确认目标规则、兼容和验收条件。
- 分别报告源码检查、运行验证、浏览器和人工验收。失败或未执行不得标为通过。
- 凭据仅经安全存储或环境变量取得；不提交秘密、会话和私有数据。


## Output & Communication Protocol (ASD-STE100)

When generating **implementation plans, task breakdowns, README documentation, or system prompts**, strictly follow 80% ASD-STE100 (Simplified Technical English) rules:

1. **One Action Per Sentence**: Write only one instruction per sentence. Use numbered lists for sequential steps.
2. **Short Sentences**: Keep procedural sentences under 20 words. Keep descriptive sentences under 25 words.
3. **Active Voice & Imperative Mood**: Start every task step with a clear action verb (e.g., `Create`, `Update`, `Verify`, `Run`, `Delete`).
4. **Consistent Terminology**: Use the exact same term for the same variable, module, or concept. Do not use synonyms.
5. **No Ambiguity**: Avoid filler words, idioms, and vague modifiers (e.g., `properly`, `simply`, `etc.`, `maybe`). Replace pronouns (`it`, `this`) with explicit nouns.

*Note: You may use normal conversational English/Chinese during brainstorming or high-level architectural discussions, but switch to ASD-STE100 for concrete execution plans.*

## Workspace Layout

本仓库名为 Workloom（`workloom`），已初始化本地 Git 仓库。
当前本地目录仍为 `/home/cacayue/Workspaces/MyAgent`。主要入口如下：

| 目录 | 用途 |
| --- | --- |
| `AGENTS.md` | 本文件：Issue、执行、交付与写作规则。 |
| `docs/` | 产品知识、架构、决定、手册和任务材料。 |
| `ui-design/` | 当前产品设计。 |
| `.agents/` | 研发技能、策略、工具接入与经验。 |
| `artifacts/` | 运行证据；默认忽略，按范围审查保留。 |
| `Design/` | 设计讨论与导出的研究文档（只读参考资料）。 |
| `Reference/` | 本地参考项目，按领域分组存放。入口见 [`Reference/README.md`](Reference/README.md)。 |
| `SourceProject/` | 软件工程参考库。入口见 [`SourceProject/README.md`](SourceProject/README.md)。 |

规则：

1. `Reference/catalog/`、总索引和校验工具可维护并提交。第三方源码保持本地只读。
2. 进入某个参考项目前，先读它自己的 `AGENTS.md`。
3. 参考项目按领域登记。独立项目保留原路径。先读 catalog，再按需查看本地源码。
4. 新增参考资料后同步总索引与 catalog。运行 `python3 Reference/check-index.py --catalog`；源码齐全时追加默认严格检查。
5. `SourceProject/` 供工程研究。维护资料时读取其 `AGENTS.md`；原项目规则不自动启用。
6. 根 `.agents/skills/` 是现有活动技能库。本次资料迁移不改变宿主加载路径。
7. Git 忽略不删除本地资料。初始化、提交、推送与清理分别按用户授权执行。
