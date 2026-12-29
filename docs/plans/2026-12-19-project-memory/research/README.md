# 项目记忆的技术依据与取舍

[开发计划](../PLAN.md) · [ADR 0033](../../../decisions/0033-project-memory-and-dream.md)

## 有哪些设计值得借用

- **Unix 的可组合性**：[《The Art of Unix Programming》基本原则](https://www.catb.org/esr/writings/taoup/html/ch01s06.html)强调可组合和策略、机制分离。Workloom 让搜索返回可传递的引用、读取返回当前版本、保存带条件；不要求每次走完三步。Dream 复用相同文件与操作，不另起一套知识服务。
- **Codex 把读取与整理分开**：[本地目录说明](../../../../Reference/catalog/agent-runtimes/codex/README.md)记录采集版本；下列分析另固定到上游提交 `75e1ca9d8`。[第一阶段](https://github.com/openai/codex/blob/75e1ca9d8dfe25102fe9cc5f7aa16a5c1f06c9ec/codex-rs/memories/write/src/phase1.rs#L274-L280)区分 V1 序列化与 V2 分级输入；[运行状态](https://github.com/openai/codex/blob/75e1ca9d8dfe25102fe9cc5f7aa16a5c1f06c9ec/codex-rs/state/src/runtime/memories.rs#L704-L739)用来源更新时间避免重复提取；[第二阶段](https://github.com/openai/codex/blob/75e1ca9d8dfe25102fe9cc5f7aa16a5c1f06c9ec/codex-rs/memories/write/src/phase2.rs#L137-L186)检查差异和产物；[V2 阅读提示](https://github.com/openai/codex/blob/75e1ca9d8dfe25102fe9cc5f7aa16a5c1f06c9ec/codex-rs/ext/memories/templates/memories/read_path_v2.md)要求在证据可能改变答案时才回查。借用增量与按需核证，不照搬全局目录、双写迁移或具体预算。按未审缺口续查是 Workloom 的设计。
- **Claude 的入口与离线整理**：[Claude Code 自动记忆](https://code.claude.com/docs/en/memory#how-it-works)限制启动时的目录大小，主题正文按需读。[Managed Agents Dreams](https://platform.claude.com/docs/en/managed-agents/dreams)把整理结果放到独立输出存储。两者是不同产品接口，不能从后者推断本地 Claude Code 的调度条件。Workloom 选择短指令加分页浏览，正式知识用局部 Diff 分开提案与生效。
- **评估不能只测召回**：[LongMemEval](https://arxiv.org/abs/2410.10813)把跨会话推理、时间关系、知识更新和无答案时克制等能力分开。这里把评估落到当前分支是否做对、是否重复派发、反例能否推翻旧经验。24 题是项目验收设计，不是论文基准分数。

## 本地 Host 为什么需要单独约定

以下为 `67e92f9a` 的接口依据，不是 Dream 已交付的证据。[ADR 0034](../../../decisions/0034-memory-scope-and-dream-recovery.md) 据此细化首版。

- [线程分段回查](../../../../apps/server/src/runtime/orchestration-facade.ts)按自身、直属成员或明确引用判断，[受托成员入口](../../../../apps/server/src/mcp/orchestration-handlers.ts)限制为自读。Dream 需要 Host 为本次运行选取可读材料，不能假设普通线程有全项目历史读取权。
- [运行模式](../../../decisions/0028-delegation-runtime-mode.md)限制受托成员的写入能力。共享经验只解决可见性；知识写入不能绕开它。[项目操作](../../../../apps/server/src/runtime/runtime-host.ts)提供归档和恢复，因此用同一项目的归档恢复验证原件保留。
- [Codex](../../../../apps/server/src/providers/codex/_internal/notifications.ts) 与 [Antigravity](../../../../apps/server/src/providers/antigravity/policy.ts) 可上报 token 而 `costUsd` 为空；[Pi](../../../../apps/server/src/providers/pi/turn.ts) 也存在金额未知的情况。默认以 Host 可控的限额调度，单独报告费用覆盖情况。

## 为什么关键词只能给候选

前期定位实验固定 Workloom `67e92f9a`，架构目录顶层 16 份 Markdown、1,395 个非空行；Node 24.21、中文 `Intl.Segmenter`、NFKC、大小写归一化、FTS5 分词后 AND。目标是[委派查账说明](../../../architecture/09-delegation.md)里的 `agent_ps` 行。

“刚才没收到回复，怎么避免再派一次？”没有命中。单搜 `requestKey` 有 9 行，目标排第 4；加 `agent_ps` 后唯一命中。按行实验只能说明口语与标识符之间有落差，不能证明正式段落索引的召回率。先让 Agent 根据任务语境改写、浏览并核验原文；若保留题仍反复漏检，再对照混合检索的准确性、额外成本和维护负担。

## 2026-12-24｜为什么先写最小经验，再编排主题

[本地资料索引](../../../../Reference/SourceDOC/agent-memory/README.md)含上下篇、读者讨论和原始资料，09 缺正文，32 仅笔记。以其编号定位：

- [Karpathy 的 LLM Wiki](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f) 用一句摘要导航；多写者避免共改总表。[结构笔记](https://zettelkasten.de/posts/three-layers-structure-zettelkasten/)按问题组织入口，[Obsidian 反链](https://help.obsidian.md/plugins/backlinks)和[标签](https://help.obsidian.md/tags)提供横向探索。44 A-MEM 启发动态关联，不照搬每条都运行模型。
- 02、05 区分用途与上下文；24、31 支持文件和按需阅读。33、40 对照事实更新与历史有效性，01、47 的时间信号不作为自动删除依据。27、36 启发后台整理与可纠正性。
- 32 与 43 提醒不同报告不能直接排名。37 LoCoMo、38 LongMemEval、39 MemoryAgentBench 分别借鉴长程找回、更新与拒答、增量学习与遗忘；Workloom 另核工具副作用与跨驱动真实行动。[评测设计](../04-evaluation.md)不把外部跑分当本机证据。
