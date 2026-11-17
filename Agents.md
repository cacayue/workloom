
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
| `Agents.md` | 本文件：输出与写作协议。 |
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
