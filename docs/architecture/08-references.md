# 08 参考采纳索引

本页只做**外部上游方法/参考项目**与**Workloom 本地架构选择**的溯源对照，按需查阅，不属于实施阶段。只收录已有本地取舍的条目，版本调查与比较实验留在[工作包](../plans/README.md)。外部参考保持只读，不自动成为运行时依赖、版本锁文件或本仓门禁。
[返回总览](README.md) · [Reference 总索引](../../Reference/README.md)。

> **阅读边界**：下表每一项都把「上游原件提供了什么」与「Workloom 本地实际选择了什么 / 不引入什么」分开表述；本仓已落地的本地 Skill 与规则以 `.agents/skills/` 和 `docs/handbook/` 为准，不把上游参考链接写成仓内规范，也不把仓内改造后的本地技能混写成上游原文。

## 运行、前端与工作台

| 上游参考（只读来源） | 上游核心方法 / 机制 | Workloom 本地选择与不引入边界 |
| --- | --- | --- |
| [T3 Code](../../Reference/catalog/agent-runtimes/t3code/README.md)（固定参考提交 `90a098bb4b` / `66cc44d75b`） | 默认对话入口、按 Thread 同步与独立启动回合、多驱动 `ProviderAdapter`、`ComposerPromptEditorTiptap` + `ChatMarkdown`、`effect-acp` 客户端、隐藏 `childThreadId` 与 Host MCP 委派 | **本地采用**：多驱动架构、oRPC + 双 SSE 同步、托管子线程与 Host 本地 MCP 委派；`apps/server/src/providers/acp/protocol/` 裁剪复用 `effect-acp`（保留 MIT 许可）。<br>**本地不引入**：Effect Atom React、上游 Web 断言套件（改走 [ADR 0012](../decisions/0012-desktop-verification-without-test-suite.md) 4A）、整套 Event Sourcing 与 45s 阻塞等待（D3 已淘汰） |
| [Pi](../../Reference/catalog/agent-runtimes/pi/README.md) | `pi --mode rpc`、协议扩展与原生 Skill 上报 | **本地采用**：作为 M1.6/M1.7 三驱动之一，每活跃线程独立 RPC 进程并显式加载审批扩展。<br>**本地不引入**：不重复建立第二套宿主状态 |
| [ABP 插件模块](https://github.com/abpframework/abp/blob/6d427b3b60ea9bb397093b4e9ed630f9de1e6a60/docs/en/framework/architecture/modularity/plugin-modules.md) · [DSH](../../Reference/catalog/agent-runtimes/deepseek-harness/README.md) | 启动期发现、依赖声明、资源作用域与成对卸载清理 | **本地选择（Later Workbench）**：借鉴显式依赖与重启生效装配骨架（[ADR 0004](../decisions/0004-optional-plugin-composition.md)）。<br>**本地不引入**：.NET 动态程序集、Cordis 容器、热替换与第二套运行循环 |
| [Codeg](../../Reference/catalog/agent-runtimes/codeg/README.md) | `@Agent` 点名派发、独立子会话与一次性消费 | **本地采用（M1.7）**：`@Agent` 仅指定本次目标，消费按父 Run 读取并成功核销。<br>**本地不引入**：第二套任务状态机、轮询或取消后复活 |
| [Orca](../../Reference/catalog/agent-runtimes/orca/README.md) | 区分独立启动/续问/委派、Monaco 源码微调与 Diff、Design Mode 点选元素 | **本地选择**：借鉴源码微调/Diff 审查思路（Later 在 CodeMirror 6 / Monaco 二选一，不接 LSP）；Design Mode 点选仅用于未来 `design-studio` 沙盒画板，不对生产页面注入 Inspector 或解析 SourceMap |
| [claw-code](../../Reference/catalog/agent-runtimes/claw-code/README.md) | 按权限与深度限制派生（去角色白名单） | **本地采用（M1.7）**：单层 `max_depth = 1` + 权限交集与诚实错误码。<br>**本地不引入**：裸进程 JSON/MD 状态存储与 `DangerFullAccess` 粗放权限 |
| [ACP](../../Reference/catalog/protocols-tools/agent-client-protocol/README.md) | Client 与 Agent 的会话/能力协商协议 | **本地采用（M1.6）**：对接 Antigravity `agy acp`；不替代 Host 任务协调或 MCP 工具暴露 |

## 设计、浏览器与协作

### 浏览器与设计编辑器选型调研备注

| 上游参考（只读来源） | 上游做法 | Workloom 本地选择（Later Canvas-Collab · [ADR 0022](../decisions/0022-unix-ui-design-canvas-and-handoff-boundary.md)） |
| --- | --- | --- |
| [Stitch](https://blog.google/innovation-and-ai/models-and-research/google-labs/stitch-ai-ui-design/) | 多方案并排、框选区域对话改稿 | 借鉴审阅态归一化框选与 `#1..#N` 批注交互；不假定嵌入闭源实现 |
| [OpenDesign](../../Reference/catalog/design-frontend/open-design/README.md) | 预览内框选批注浮窗、单数据根目录隔离、`mocks/` PATH-overlay 离线回放 | 借鉴批注浮窗 UX 与离线回放思路；不引入 Next.js/Electron 壳、SQLite 独立会话库与内置海量模板运行时 |
| [Onlook v2](../../Reference/catalog/design-frontend/onlook/README.md) | React Flow 画布模型、草稿置于 checkout 外、rAF 拾取合帧；v2 放弃 v1 AST 双向回写 | 借鉴画布模型与隔离思路（旁证 ADR 0022）；不引入 Electron/StyleX/非 Apache-2.0 素材，不直连运行中应用改码 |
| [open-pencil (TS)](../../Reference/catalog/design-frontend/open-pencil/README.md) · [openpencil (Rust)](../../Reference/catalog/standalone/openpencil/README.md) · [Penpot](../../Reference/catalog/design-frontend/penpot/README.md) | 矢量节点树（`.fig`/`.pen`/Skia/CanvasKit）或团队自托管设计平台 | 仅作对照，**全部不引入**；若外部采用 Penpot 须单独处理其焦点单标签限制 |
| [Lightpanda](../../Reference/catalog/browser-computer/browser/README.md) · [CUA](../../Reference/catalog/browser-computer/cua/README.md) · [Jev Ultrafast](../../Reference/catalog/browser-computer/jev-ultrafast/README.md) | 轻量机器读取、桌面视觉操作、编号动作观测 | 视觉验收仍以 Playwright/Chromium 为主；Lightpanda 不承担视觉验收；CUA 仅作显式绑定目标的补充 |

### 协作编辑本地包版本快照（2026-11-17）

| 本地参考包 | 当时版本 / 依赖 | 本地结论（不代表当前产品依赖） |
| --- | --- | --- |
| `@open-pencil/collab` | `0.17.0-beta.4`；`yjs ^13.6.32` | 历史参考，不作为设计工作台依赖 |
| `Reference/Yjs/yjs` | `@y/y 14.0.0-rc.30` | 非 yjs 13 稳定包，不得与 yjs 13 混用 |
| `Reference/Yjs/y-prosemirror` | `@y/prosemirror 2.0.0-15`（依赖 Yjs 14 RC） | 不能按稳定版文档混用 |
| `y-indexeddb` | `9.0.12`（`peer yjs ^13.0.0`） | 仅作浏览器本地持久化参考 |

单人阶段不接入 Yjs；设计画板与交接包是文件并归 Git，不用 Yjs。后续多人协作试点时锁定 **Yjs 13 + y-prosemirror 1.x** 兼容组合再实测。

## 跨任务交付与项目管理参考

| 上游参考与快照 | 上游思路 | Workloom 本地选择与边界 |
| --- | --- | --- |
| [Symphony](../../Reference/catalog/agent-runtimes/symphony/README.md) `be10a1b7` · [Paperclip](../../Reference/catalog/agent-runtimes/paperclip/README.md) `4de07b0a` | 续做前回读工作项、按环境判断会话复用、验收不绕过必要决定 | 融入 M1.9 恢复与 Later Feature 验收设计；不因任务开放就自动启新轮，不转交旧审批 |
| [GSD Core](../../Reference/catalog/agent-skills/gsd-core/README.md) `7a62c4ad` · [Beads](../../Reference/catalog/memory-knowledge/beads/README.md) `3a6b78c2` | 按角色交付交接材料、区分归属与阻塞依赖 | 不强制创建固定阶段文档、独立任务库或排程器 |
| [Agent Orchestrator](../../Reference/catalog/agent-runtimes/agent-orchestrator/README.md) `57a9be50` | 外部 CI/评审反馈按来源去重、冲突再现重新提醒 | 仅作只读观察，不赋予写/合/发权限 |
| [SpineCodex](../../Reference/catalog/agent-runtimes/SpineCodex/README.md) `3a148a98` · [spine-plugin](../../Reference/catalog/agent-runtimes/spine-plugin/README.md) `514def1b` | 区分历史轨迹与当前材料、保留用户更正 | Host 负责任务交接，不接管驱动推理循环 |
| [gh](https://cli.github.com/manual/gh_issue) · [Backlog.md](../../Reference/catalog/protocols-tools/Backlog.md/README.md) · [Archify](../../Reference/catalog/protocols-tools/archify/README.md) · [Plane](../../Reference/catalog/protocols-tools/plane/README.md) | GitHub CLI 结构化读取、本地 Markdown 台账与视图组织 | 本仓采用 Arch-PM + `pnpm pm:gh` 单向镜像（[ADR 0021](../decisions/0021-arch-driven-local-pm.md)）；Backlog.md 仅作外部项目可选来源，Plane/Archify 仅作视图参考 |
| [CodeGraph](../../Reference/catalog/protocols-tools/codegraph/README.md) · [groma.md](../../Reference/catalog/protocols-tools/groma.md/README.md) | 本地 Rust AST + FTS5 代码图谱；C4 Markdown 架构表达 | CodeGraph 已用于本仓开发期只读 MCP，并定为 Later 产品图谱方向；`groma.md` 只读参考、不安装 |

## 知识与记忆参考取舍详情

*(用于 [07 知识与记忆](07-knowledge-memory.md) 的 Later Knowledge 目标设计；原始研究笔记见 [记忆研究记录](../../Reference/SourceDOC/ChatGPT-Agent记忆研究项目%20恒一-20261117-1439.md))*

| 上游参考 | 启发 / 采用点 | Workloom 本地边界与不采用项 |
| --- | --- | --- |
| [Obsidian](https://obsidian.md/help/plugins/backlinks) · [SQLite FTS5](https://www.sqlite.org/fts5.html) | Markdown 唯一正文、正向链接派生反链、可选属性、本地全文检索 | 不要求安装 Obsidian、不强制 Wikilink；中文短词用 JS/CJK 辅助流，不引入原生编译扩展 |
| [llmwiki](../../Reference/catalog/memory-knowledge/llmwiki/README.md) · [Anthropic Knowledge Wiki](https://github.com/anthropics/claude-quickstarts/tree/main/managed-agents/knowledge-wiki) | 来源引用、增量提炼、查询时提示别名冲突、渐进试读、禁全局不存在断言、Dream 启动前成本与上游失败熔断 | 原位更新项目正文，不另建外置 Wiki 或双遍重编译管线，不用模型动态生成执行 JS；删档须基线核验 + 人工一次确认 |
| [ai-memory](https://github.com/akitaonrails/ai-memory) · [OpenViking](https://github.com/volcengine/OpenViking) | CJK 辅助检索、覆盖优先预算、可选 `code_stale`、跨轮同版召回冷却去重 | 不引入独立外置 Wiki 主库、Python/Rust/C++ 重型服务或 AGPL 传递依赖；不按访问衰减自动清理强制规范 |
| [Claude Code Memory](https://code.claude.com/docs/en/memory) · [dsh-superagent-fleet](https://github.com/geyonder/dsh-superagent-fleet)（同系 [prototype](../../Reference/catalog/agent-runtimes/dsh-superagent-prototype/README.md)） | 短导航、按需查原文、可组合的独立工具；[Codex 与 Claude 的取舍](../plans/2026-12-19-project-memory/research/README.md) | 本机项目经验、Git 正式知识、三项 Host MCP 操作和 Dream 复用验收见 [ADR 0033](../decisions/0033-project-memory-and-dream.md) 与 [ADR 0034](../decisions/0034-memory-scope-and-dream-recovery.md) |
| [Magpie](../../Reference/catalog/protocols-tools/magpie/README.md) · [mem0](../../Reference/catalog/memory-knowledge/mem0/README.md) · [memsearch](../../Reference/catalog/memory-knowledge/memsearch/README.md) · [claude-mem](../../Reference/catalog/memory-knowledge/claude-mem/README.md) · [TencentDB-Agent-Memory](../../Reference/catalog/memory-knowledge/TencentDB-Agent-Memory/README.md) | 作用域、分层读取、去重与团队可见性思路 | 不引入模型网关/Proxy、额外采集器或早期重型向量基础设施 |

## 规则、方法与检查工具

严格分开**上游方法原件**与**Workloom 本仓实际落地的本地技能/工具**：

| 主题 | 上游方法原件（只读参考） | Workloom 本地落地与边界 |
| --- | --- | --- |
| **工程方法与根因排查** | [Matt skills 索引](../../Reference/catalog/agent-skills/matt-skills/README.md)（含上游 [writing-for-agents](https://github.com/mattpocock/skills/blob/main/skills/productivity/writing-for-agents/SKILL.md)、[domain-modeling](https://github.com/mattpocock/skills/blob/main/skills/engineering/domain-modeling/SKILL.md)、[retro](https://github.com/mattpocock/skills/blob/main/skills/engineering/retro/SKILL.md) 及仓内离线参考 [.agents/references/upstream/mattpocock/codebase-design/README.md](../../.agents/references/upstream/mattpocock/codebase-design/README.md)、[.agents/references/upstream/mattpocock/diagnosing-bugs/scripts/hitl-loop.template.sh](../../.agents/references/upstream/mattpocock/diagnosing-bugs/scripts/hitl-loop.template.sh)）；[Addy skills](../../Reference/catalog/agent-skills/addy-agent-skills/README.md)；[Superpowers](../../Reference/catalog/agent-skills/superpowers/README.md) | 本仓未直接原样加载上游技能，而是按 Workloom 授权与验证规则收口为五动词活动技能（如只读定位根因用本地 [debug](../../.agents/skills/debug/SKILL.md)，实施用 [build](../../.agents/skills/build/SKILL.md)，独立验真用 [verify](../../.agents/skills/verify/SKILL.md)，见 [SKILLS_INDEX.md](../../.agents/skills/SKILLS_INDEX.md)）。上游 `diagnosing-bugs`、`retro` 等仅作方法溯源，不自动安装或替代本地规则 |
| **阶段交付参考** | [RD Harness 阅读副本](../../SourceProject/skills/rd-harness-auto.source.md) | 仅作 Later 标准工作台的方法参考，不加载旧仓入口，不成为普通对话前置门禁 |
| **Effect 与静态检查** | [Effect 官方 Skills](https://github.com/Effect-TS/skills) · [本地版本查证指引](../../.agents/skills/workloom/resources/sources.md#effect) · [ESLint no-restricted-imports](https://eslint.org/docs/latest/rules/no-restricted-imports) | Effect 仅用于服务端基础设施；本仓实际使用 `oxlint` 与 [check-repo-conventions.mts](../../scripts/check-repo-conventions.mts) 执行 C7/C11/C22/C25 静态门禁 |
| **浏览器观测与测试** | [Playwright Tracing](https://playwright.dev/docs/api/class-tracing) | `context.tracing` 只记操作与网络不记断言；本仓 desktop 采用 [ADR 0012](../decisions/0012-desktop-verification-without-test-suite.md) 4A（`pnpm ui:inspect` 离屏取证 + 实页验收），核心包按写测边界跑 Vitest |

## 使用证据的边界

- 上游原文调研不等于安装、兼容性或性能验收；第三方源码保持只读，引入前须核对目标版本与传递依赖许可。
- 已接受的产品设计、目标架构、仓内开发工具与已验证的产品实现必须分别标注。
