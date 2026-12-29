# Reference 索引

本地参考项目按领域分组收录，共 120 个。描述为按各项目 README 提炼的一句话摘要（≤50 字）；说明入口可离线阅读；本地源码按需恢复。

更新日期：2026-12-25。

## 分组一览

| 分组 | 目录 | 项目数 | 范围 |
| --- | --- | --- | --- |
| Agent 运行时、客户端与桌面应用 | [`agent-runtimes/`](agent-runtimes/) | 26 | 编码 Agent 的宿主、客户端与桌面交互参考 |
| 编码技能与方法论 | [`agent-skills/`](agent-skills/) | 37 | Agent 技能及其按需查阅的上游工程资料 |
| 记忆与知识管理 | [`memory-knowledge/`](memory-knowledge/) | 19 | 跨会话记忆、笔记与个人知识库 |
| 浏览器与计算机操作 | [`browser-computer/`](browser-computer/) | 5 | 让 Agent 操作浏览器、桌面与图形界面 |
| 设计与前端体验 | [`design-frontend/`](design-frontend/) | 11 | 设计工具、设计系统与前端审美约束 |
| 协议、架构与工程工具 | [`protocols-tools/`](protocols-tools/) | 12 | 协议标准、架构可视化与项目协作工具 |
| Yjs 协作编辑 | [`Yjs/`](Yjs/) | 5 | 协作数据、编辑器绑定、持久化与应用参考 |
| 后端框架 | [`backend/`](backend/) | 3 | .NET Web 与企业应用框架 |
| 独立参考项目 | [`./`](./) | 2 | 保留原路径的独立项目 |

## Yjs 协作编辑（5）

目录导读：[Yjs README](Yjs/README.md)。

| 项目目录 | 描述 | GitHub | 说明 | 规则 |
| --- | --- | --- | --- | --- |
| [yjs](Yjs/yjs/) | 提供共享数据类型与并发合并的 CRDT 框架 | [yjs/yjs](https://github.com/yjs/yjs) | [参考说明](catalog/Yjs/yjs/README.md) | — |
| [y-prosemirror](Yjs/y-prosemirror/) | 连接 ProseMirror 与 Yjs 的协作编辑器绑定 | [yjs/y-prosemirror](https://github.com/yjs/y-prosemirror) | [参考说明](catalog/Yjs/y-prosemirror/README.md) | — |
| [y-indexeddb](Yjs/y-indexeddb/) | 将 Yjs 数据持久化到浏览器 IndexedDB | [yjs/y-indexeddb](https://github.com/yjs/y-indexeddb) | [参考说明](catalog/Yjs/y-indexeddb/README.md) | — |
| [yjs-demos](Yjs/yjs-demos/) | 展示多种编辑器接入 Yjs 的协作示例 | [yjs/yjs-demos](https://github.com/yjs/yjs-demos) | [参考说明](catalog/Yjs/yjs-demos/README.md) | — |
| [AFFiNE](Yjs/AFFiNE/) | 融合文档、白板与数据库的本地优先协作工作区 | [toeverything/AFFiNE](https://github.com/toeverything/AFFiNE) | [参考说明](catalog/Yjs/AFFiNE/README.md) | — |

## Agent 运行时、客户端与桌面应用（26）

包括编码 Agent 的宿主和客户端，也收录桌面应用的交互参考。

| 项目目录 | 描述 | GitHub | 说明 | 规则 |
| --- | --- | --- | --- | --- |
| [cyberslots](agent-runtimes/cyberslots/) | 集成本地编程 CLI、跨引擎子代理、多模型赛马与手机远控的桌面工作台 | [seeyaSisyphus/cyberslots](https://github.com/seeyaSisyphus/cyberslots) | [参考说明](catalog/agent-runtimes/cyberslots/README.md) | [AGENTS.md](agent-runtimes/cyberslots/AGENTS.md) |
| [agentscope-java](agent-runtimes/agentscope-java/) | AgentScope Java 的持久执行、工具回执与子任务恢复 | [agentscope-ai/agentscope-java](https://github.com/agentscope-ai/agentscope-java) | [参考说明](catalog/agent-runtimes/agentscope-java/README.md) | [AGENTS.md](agent-runtimes/agentscope-java/AGENTS.md) |
| [caveman](agent-runtimes/caveman/) | 让编码 Agent 少说少读、节省 token 的提效工具 | [JuliusBrussee/caveman](https://github.com/JuliusBrussee/caveman) | [参考说明](catalog/agent-runtimes/caveman/README.md) | [AGENTS.md](agent-runtimes/caveman/AGENTS.md) |
| [codeg](agent-runtimes/codeg/) | 多 Agent 编码工作台，在一个界面运行并协作多个 Agent | [spacering-net/codeg](https://github.com/spacering-net/codeg) | [参考说明](catalog/agent-runtimes/codeg/README.md) | [AGENTS.md](agent-runtimes/codeg/AGENTS.md) |
| [codex](agent-runtimes/codex/) | OpenAI Codex 官方仓库，含 CLI 与 IDE 集成 | [openai/codex](https://github.com/openai/codex) | [参考说明](catalog/agent-runtimes/codex/README.md) | — |
| [deepseek-harness](agent-runtimes/deepseek-harness/) | DeepSeek 开源 Agent 框架 dsh，一切皆插件 | [deepseek-ai/deepseek-harness](https://github.com/deepseek-ai/deepseek-harness) | [参考说明](catalog/agent-runtimes/deepseek-harness/README.md) | [AGENTS.md](agent-runtimes/deepseek-harness/AGENTS.md) |
| [opencode](agent-runtimes/opencode/) | 开源的终端编码 Agent | [anomalyco/opencode](https://github.com/anomalyco/opencode) | [参考说明](catalog/agent-runtimes/opencode/README.md) | [AGENTS.md](agent-runtimes/opencode/AGENTS.md) |
| [orca](agent-runtimes/orca/) | 支持工作树隔离、结构化聊天和终端会话的编码 Agent 工作台 | [stablyai/orca](https://github.com/stablyai/orca) | [参考说明](catalog/agent-runtimes/orca/README.md) | [AGENTS.md](agent-runtimes/orca/AGENTS.md) |
| [pi](agent-runtimes/pi/) | 极简可扩展的 Agent harness，用扩展与技能定制 | [earendil-works/pi](https://github.com/earendil-works/pi) | [参考说明](catalog/agent-runtimes/pi/README.md) | [AGENTS.md](agent-runtimes/pi/AGENTS.md) |
| [t3code](agent-runtimes/t3code/) | 在本机运行编码 Agent 的统一界面，可跨设备审批 | [pingdotgg/t3code](https://github.com/pingdotgg/t3code) | [参考说明](catalog/agent-runtimes/t3code/README.md) | [AGENTS.md](agent-runtimes/t3code/AGENTS.md) |
| [dsh-superagent-prototype](agent-runtimes/dsh-superagent-prototype/) | 面向单个 GitHub 仓库、基于 DeepSeek Harness 的主动编码研究原型 | [deepseek-ai/dsh-superagent-prototype](https://github.com/deepseek-ai/dsh-superagent-prototype) | [参考说明](catalog/agent-runtimes/dsh-superagent-prototype/README.md) | — |
| [dsh-superagent-fleet](agent-runtimes/dsh-superagent-fleet/) | 面向多仓库的 DeepSeek Harness 总控台插件与跨工具 `.memory/` 记忆协议 | [geyonder/dsh-superagent-fleet](https://github.com/geyonder/dsh-superagent-fleet) | [参考说明](catalog/agent-runtimes/dsh-superagent-fleet/README.md) | — |
| [multica](agent-runtimes/multica/) | 通过看板向编码 Agent 分派任务并跟踪执行的协作工作区 | [multica-ai/multica](https://github.com/multica-ai/multica) | [参考说明](catalog/agent-runtimes/multica/README.md) | [AGENTS.md](agent-runtimes/multica/AGENTS.md) |
| [paseo](agent-runtimes/paseo/) | 从移动端或浏览器远程查看、控制本地编码 Agent | [getpaseo/paseo](https://github.com/getpaseo/paseo) | [参考说明](catalog/agent-runtimes/paseo/README.md) | [AGENTS.md](agent-runtimes/paseo/AGENTS.md) |
| [Arke](agent-runtimes/Arke/) | 使用 Rust 和 GPU 渲染的 Windows 文件管理器 | [Koimsurai/Arke](https://github.com/Koimsurai/Arke) | [参考说明](catalog/agent-runtimes/Arke/README.md) | — |
| [opencode-rune](agent-runtimes/opencode-rune/) | 用 Rust 和 Rune GPU 引擎重写的跨平台 OpenCode 桌面客户端 | [anomalyco/opencode-rune](https://github.com/anomalyco/opencode-rune) | [参考说明](catalog/agent-runtimes/opencode-rune/README.md) | [AGENTS.md](agent-runtimes/opencode-rune/AGENTS.md) |
| [deepagents](agent-runtimes/deepagents/) | LangChain 开源 Agent 框架，支持规划、子智能体与技能渐进加载 | [langchain-ai/deepagents](https://github.com/langchain-ai/deepagents) | [参考说明](catalog/agent-runtimes/deepagents/README.md) | [AGENTS.md](agent-runtimes/deepagents/AGENTS.md) |
| [hermes-agent](agent-runtimes/hermes-agent/) | Nous Research 开源自进化智能体，支持轨迹压缩与技能迭代 | [NousResearch/hermes-agent](https://github.com/NousResearch/hermes-agent) | [参考说明](catalog/agent-runtimes/hermes-agent/README.md) | [AGENTS.md](agent-runtimes/hermes-agent/AGENTS.md) |
| [claw-code](agent-runtimes/claw-code/) | Rust 实现的 claw CLI 编码 Agent harness，含运行时与对齐测试台 | [instructkr/claw-code](https://github.com/instructkr/claw-code) | [参考说明](catalog/agent-runtimes/claw-code/README.md) | [AGENTS.md](agent-runtimes/claw-code/AGENTS.md) |
| [claude-quickstarts](agent-runtimes/claude-quickstarts/) | Anthropic 官方 Claude API 应用与 Agent 快速启动示例集合 | [anthropics/claude-quickstarts](https://github.com/anthropics/claude-quickstarts) | [参考说明](catalog/agent-runtimes/claude-quickstarts/README.md) | — |
| [openchamber](agent-runtimes/openchamber/) | 支持桌面、Web、VS Code 与移动端的开源 AI 编码任务运行与评审工作区 | [openchamber/openchamber](https://github.com/openchamber/openchamber) | [参考说明](catalog/agent-runtimes/openchamber/README.md) | [AGENTS.md](agent-runtimes/openchamber/AGENTS.md) |
| [SpineCodex](agent-runtimes/SpineCodex/) | 基于子任务树按需编译上下文的 Codex 发行版 | [GhabiX/SpineCodex](https://github.com/GhabiX/SpineCodex) | [参考说明](catalog/agent-runtimes/SpineCodex/README.md) | — |
| [spine-plugin](agent-runtimes/spine-plugin/) | Spine 上下文编译 SDK 及 Pi、DeepSeek Harness 插件 | [GhabiX/spine-plugin](https://github.com/GhabiX/spine-plugin) | [参考说明](catalog/agent-runtimes/spine-plugin/README.md) | — |
| [symphony](agent-runtimes/symphony/) | 按工作项分配独立工作区并调度 Codex 执行的编排服务 | [openai/symphony](https://github.com/openai/symphony) | [参考说明](catalog/agent-runtimes/symphony/README.md) | — |
| [paperclip](agent-runtimes/paperclip/) | 以任务、心跳和适配器管理多 Agent 的协作平台 | [paperclipai/paperclip](https://github.com/paperclipai/paperclip) | [参考说明](catalog/agent-runtimes/paperclip/README.md) | [AGENTS.md](agent-runtimes/paperclip/AGENTS.md) |
| [agent-orchestrator](agent-runtimes/agent-orchestrator/) | 管理并行编码会话、工作区与 PR 反馈的编排工具 | [OrchestratorInc/agent-orchestrator](https://github.com/OrchestratorInc/agent-orchestrator) | [参考说明](catalog/agent-runtimes/agent-orchestrator/README.md) | [AGENTS.md](agent-runtimes/agent-orchestrator/AGENTS.md) |

## 编码技能与方法论（37）

Agent 技能及其按需查阅的上游工程资料。

| 项目目录 | 描述 | GitHub | 说明 | 规则 |
| --- | --- | --- | --- | --- |
| [addy-agent-skills](agent-skills/addy-agent-skills/) | AI 编程代理的生产级工程技能集，覆盖定义到交付全流程 | [addyosmani/agent-skills](https://github.com/addyosmani/agent-skills) | [参考说明](catalog/agent-skills/addy-agent-skills/README.md) | [AGENTS.md](agent-skills/addy-agent-skills/AGENTS.md) |
| [andrej-karpathy-skills](agent-skills/andrej-karpathy-skills/) | 受 Karpathy 启发的 CLAUDE.md，规避 LLM 编码陷阱 | [multica-ai/andrej-karpathy-skills](https://github.com/multica-ai/andrej-karpathy-skills) | [参考说明](catalog/agent-skills/andrej-karpathy-skills/README.md) | — |
| [claude -skills](agent-skills/claude%20-skills/) | Anthropic 官方 Agent Skills 集合与示例 | [anthropics/skills](https://github.com/anthropics/skills) | [参考说明](catalog/agent-skills/claude%20-skills/README.md) | — |
| [ECC](agent-skills/ECC/) | 面向多种 Agent 的技能、本能、记忆与安全一体化工程系统 | [affaan-m/ECC](https://github.com/affaan-m/ECC) | [参考说明](catalog/agent-skills/ECC/README.md) | [AGENTS.md](agent-skills/ECC/AGENTS.md) |
| [effect-ts-skills](agent-skills/effect-ts-skills/) | Effect 官方 Agent 技能和版本迁移指南 | [Effect-TS/skills](https://github.com/Effect-TS/skills) | [参考说明](catalog/agent-skills/effect-ts-skills/README.md) | — |
| [elephant-goldfish-model](agent-skills/elephant-goldfish-model/) | Google 的软件设计与独立评审插件，隔离起草上下文并核对设计与代码偏差 | [google/elephant-goldfish-model](https://github.com/google/elephant-goldfish-model) | [参考说明](catalog/agent-skills/elephant-goldfish-model/README.md) | [AGENTS.md](agent-skills/elephant-goldfish-model/AGENTS.md) |
| [gstack](agent-skills/gstack/) | 把编码 Agent 变成虚拟工程团队的角色化工作流 | [garrytan/gstack](https://github.com/garrytan/gstack) | [参考说明](catalog/agent-skills/gstack/README.md) | [AGENTS.md](agent-skills/gstack/AGENTS.md) |
| [matt-skills](agent-skills/matt-skills/) | Matt Pocock 的日常工程技能集，拒绝 vibe coding | [mattpocock/skills](https://github.com/mattpocock/skills) | [参考说明](catalog/agent-skills/matt-skills/README.md) | [AGENTS.md](agent-skills/matt-skills/AGENTS.md) |
| [mcollina-skills](agent-skills/mcollina-skills/) | Matteo Collina 的 Node.js 与 TypeScript 技能集 | [mcollina/skills](https://github.com/mcollina/skills) | [参考说明](catalog/agent-skills/mcollina-skills/README.md) | [AGENTS.md](agent-skills/mcollina-skills/AGENTS.md) |
| [paulrberg-agent-skills](agent-skills/paulrberg-agent-skills/) | 含 Effect 4 专题的编码与交付技能集 | [PaulRBerg/agent-skills](https://github.com/PaulRBerg/agent-skills) | [参考说明](catalog/agent-skills/paulrberg-agent-skills/README.md) | [AGENTS.md](agent-skills/paulrberg-agent-skills/AGENTS.md) |
| [pm-skills](agent-skills/pm-skills/) | 面向产品经理的 72 个技能与 42 条链式工作流 | [phuryn/pm-skills](https://github.com/phuryn/pm-skills) | [参考说明](catalog/agent-skills/pm-skills/README.md) | [AGENTS.md](agent-skills/pm-skills/AGENTS.md) |
| [ponytail](agent-skills/ponytail/) | 让 Agent 少写代码、一行解决问题的技能 | [DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail) | [参考说明](catalog/agent-skills/ponytail/README.md) | [AGENTS.md](agent-skills/ponytail/AGENTS.md) |
| [superpowers](agent-skills/superpowers/) | 基于可组合技能的完整 Agent 软件开发方法论 | [obra/superpowers](https://github.com/obra/superpowers) | [参考说明](catalog/agent-skills/superpowers/README.md) | [AGENTS.md](agent-skills/superpowers/AGENTS.md) |
| [vercel-agent-skills](agent-skills/vercel-agent-skills/) | Vercel 官方 Agent Skills 集合 | [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills) | [参考说明](catalog/agent-skills/vercel-agent-skills/README.md) | [AGENTS.md](agent-skills/vercel-agent-skills/AGENTS.md) |
| [vite-plus](agent-skills/vite-plus/) | Vite Plus 构建与测试命令 | [voidzero-dev/vite-plus](https://github.com/voidzero-dev/vite-plus) | [参考说明](catalog/agent-skills/vite-plus/README.md) | [AGENTS.md](agent-skills/vite-plus/AGENTS.md) |
| [tanstack-router](agent-skills/tanstack-router/) | 类型安全路由与 React Router 技能 | [TanStack/router](https://github.com/TanStack/router) | [参考说明](catalog/agent-skills/tanstack-router/README.md) | [AGENTS.md](agent-skills/tanstack-router/AGENTS.md) |
| [tailwindcss](agent-skills/tailwindcss/) | Tailwind 样式与主题变量 | [tailwindlabs/tailwindcss](https://github.com/tailwindlabs/tailwindcss) | [参考说明](catalog/agent-skills/tailwindcss/README.md) | — |
| [base-ui](agent-skills/base-ui/) | 无样式可访问 React 控件 | [mui/base-ui](https://github.com/mui/base-ui) | [参考说明](catalog/agent-skills/base-ui/README.md) | [AGENTS.md](agent-skills/base-ui/AGENTS.md) |
| [shadcn-ui](agent-skills/shadcn-ui/) | 项目本地控件与 shadcn 技能 | [shadcn-ui/ui](https://github.com/shadcn-ui/ui) | [参考说明](catalog/agent-skills/shadcn-ui/README.md) | — |
| [cva](agent-skills/cva/) | 类型化样式变体 | [joe-bell/cva](https://github.com/joe-bell/cva) | [参考说明](catalog/agent-skills/cva/README.md) | [AGENTS.md](agent-skills/cva/AGENTS.md) |
| [tailwind-merge](agent-skills/tailwind-merge/) | Tailwind 类名冲突合并 | [dcastil/tailwind-merge](https://github.com/dcastil/tailwind-merge) | [参考说明](catalog/agent-skills/tailwind-merge/README.md) | [AGENTS.md](agent-skills/tailwind-merge/AGENTS.md) |
| [lucide](agent-skills/lucide/) | 图标与 React 组件 | [lucide-icons/lucide](https://github.com/lucide-icons/lucide) | [参考说明](catalog/agent-skills/lucide/README.md) | — |
| [zustand](agent-skills/zustand/) | React 外部状态与选择器 | [pmndrs/zustand](https://github.com/pmndrs/zustand) | [参考说明](catalog/agent-skills/zustand/README.md) | — |
| [effect-smol](agent-skills/effect-smol/) | Effect 4 与 React Atom 绑定 | [Effect-TS/effect-smol](https://github.com/Effect-TS/effect-smol) | [参考说明](catalog/agent-skills/effect-smol/README.md) | [AGENTS.md](agent-skills/effect-smol/AGENTS.md) |
| [tiptap](agent-skills/tiptap/) | 基于 ProseMirror 的编辑器与扩展 | [ueberdosis/tiptap](https://github.com/ueberdosis/tiptap) | [参考说明](catalog/agent-skills/tiptap/README.md) | [AGENTS.md](agent-skills/tiptap/AGENTS.md) |
| [prosemirror](agent-skills/prosemirror/) | ProseMirror 官方指南与示例 | [ProseMirror/website](https://github.com/ProseMirror/website) | [参考说明](catalog/agent-skills/prosemirror/README.md) | — |
| [react-markdown](agent-skills/react-markdown/) | 在 React 中渲染 Markdown | [remarkjs/react-markdown](https://github.com/remarkjs/react-markdown) | [参考说明](catalog/agent-skills/react-markdown/README.md) | — |
| [remark-gfm](agent-skills/remark-gfm/) | GFM 语法扩展 | [remarkjs/remark-gfm](https://github.com/remarkjs/remark-gfm) | [参考说明](catalog/agent-skills/remark-gfm/README.md) | — |
| [katex](agent-skills/katex/) | 数学公式排版 | [KaTeX/KaTeX](https://github.com/KaTeX/KaTeX) | [参考说明](catalog/agent-skills/katex/README.md) | — |
| [playwright-cli](agent-skills/playwright-cli/) | Playwright 浏览器操作技能 | [microsoft/playwright-cli](https://github.com/microsoft/playwright-cli) | [参考说明](catalog/agent-skills/playwright-cli/README.md) | [AGENTS.md](agent-skills/playwright-cli/AGENTS.md) |
| [react-docs](agent-skills/react-docs/) | React 官方文档与交互范例 | [reactjs/react.dev](https://github.com/reactjs/react.dev) | [参考说明](catalog/agent-skills/react-docs/README.md) | — |
| [modern-web-guidance-src](agent-skills/modern-web-guidance-src/) | 现代 Web 平台指南的生成与维护来源 | [GoogleChrome/modern-web-guidance-src](https://github.com/GoogleChrome/modern-web-guidance-src) | [参考说明](catalog/agent-skills/modern-web-guidance-src/README.md) | [AGENTS.md](agent-skills/modern-web-guidance-src/AGENTS.md) |
| [pstack](agent-skills/pstack/) | Cursor pstack 工程技能与工作流的独立镜像 | [backnotprop/pstack](https://github.com/backnotprop/pstack) | [参考说明](catalog/agent-skills/pstack/README.md) | — |
| [stitch-skills](agent-skills/stitch-skills/) | 面向 Google Stitch 的 Agent 技能与插件集合 | [google-labs-code/stitch-skills](https://github.com/google-labs-code/stitch-skills) | [参考说明](catalog/agent-skills/stitch-skills/README.md) | — |
| [Aegis](agent-skills/Aegis/) | 面向高可靠 AI 编码 Agent 的架构驱动方法包与工程约束技能集 | [GanyuanRan/Aegis](https://github.com/GanyuanRan/Aegis) | [参考说明](catalog/agent-skills/Aegis/README.md) | [AGENTS.md](agent-skills/Aegis/AGENTS.md) |
| [SkillOpt](agent-skills/SkillOpt/) | 将 Agent 技能文档视为可训练参数，以验证门控迭代优化技能的微软研究框架 | [microsoft/SkillOpt](https://github.com/microsoft/SkillOpt) | [参考说明](catalog/agent-skills/SkillOpt/README.md) | — |
| [gsd-core](agent-skills/gsd-core/) | 面向编码 Agent 的分阶段规划、上下文交接与验证框架 | [open-gsd/gsd-core](https://github.com/open-gsd/gsd-core) | [参考说明](catalog/agent-skills/gsd-core/README.md) | — |

## 记忆与知识管理（19）

跨会话记忆、笔记与个人知识库。

| 项目目录 | 描述 | GitHub | 说明 | 规则 |
| --- | --- | --- | --- | --- |
| [claude-mem](memory-knowledge/claude-mem/) | 为编码 Agent 提供跨会话持久记忆 | [thedotmack/claude-mem](https://github.com/thedotmack/claude-mem) | [参考说明](catalog/memory-knowledge/claude-mem/README.md) | [AGENTS.md](memory-knowledge/claude-mem/AGENTS.md) |
| [cross-agent-memory](memory-knowledge/cross-agent-memory/) | 让不同编码 Agent 共享同一份可验证的项目记忆 | [VladimirGutuev/cross-agent-memory](https://github.com/VladimirGutuev/cross-agent-memory) | [参考说明](catalog/memory-knowledge/cross-agent-memory/README.md) | — |
| [llmwiki](memory-knowledge/llmwiki/) | 由 AI 自主维护的个人维基与第二大脑 | [lucasastorian/llmwiki](https://github.com/lucasastorian/llmwiki) | [参考说明](catalog/memory-knowledge/llmwiki/README.md) | — |
| [mem0](memory-knowledge/mem0/) | 为个性化 AI 提供记忆层，兼顾检索的 token 效率 | [mem0ai/mem0](https://github.com/mem0ai/mem0) | [参考说明](catalog/memory-knowledge/mem0/README.md) | [AGENTS.md](memory-knowledge/mem0/AGENTS.md) |
| [memos](memory-knowledge/memos/) | 开源可自托管的轻量笔记应用，按时间线记录想法 | [usememos/memos](https://github.com/usememos/memos) | [参考说明](catalog/memory-knowledge/memos/README.md) | [AGENTS.md](memory-knowledge/memos/AGENTS.md) |
| [memsearch](memory-knowledge/memsearch/) | 面向编码 Agent 的跨平台语义记忆 | [zilliztech/memsearch](https://github.com/zilliztech/memsearch) | [参考说明](catalog/memory-knowledge/memsearch/README.md) | — |
| [obsidian-releases](memory-knowledge/obsidian-releases/) | Obsidian 公开发布与社区插件、主题目录，不含源码 | [obsidianmd/obsidian-releases](https://github.com/obsidianmd/obsidian-releases) | [参考说明](catalog/memory-knowledge/obsidian-releases/README.md) | — |
| [TencentDB-Agent-Memory](memory-knowledge/TencentDB-Agent-Memory/) | 腾讯云 Agent 记忆服务，多 Agent 共享 Memory Server | [TencentCloud/TencentDB-Agent-Memory](https://github.com/TencentCloud/TencentDB-Agent-Memory) | [参考说明](catalog/memory-knowledge/TencentDB-Agent-Memory/README.md) | — |
| [logseq](memory-knowledge/logseq/) | 注重隐私的知识管理与协作笔记工具 | [logseq/logseq](https://github.com/logseq/logseq) | [参考说明](catalog/memory-knowledge/logseq/README.md) | [AGENTS.md](memory-knowledge/logseq/AGENTS.md) |
| [langmem](memory-knowledge/langmem/) | LangChain 长期记忆 SDK，后台提取语义、情景与程序性记忆 | [langchain-ai/langmem](https://github.com/langchain-ai/langmem) | [参考说明](catalog/memory-knowledge/langmem/README.md) | — |
| [open-knowledge-format](memory-knowledge/open-knowledge-format/) | 面向人与 Agent 的开放知识格式规范，用 Markdown+YAML 封装知识包 | [open-knowledge-format/open-knowledge-format](https://github.com/open-knowledge-format/open-knowledge-format) | [参考说明](catalog/memory-knowledge/open-knowledge-format/README.md) | — |
| [letta-code](memory-knowledge/letta-code/) | Letta 活跃开源编码 Agent，支持持久化记忆块与 Git 上下文仓 | [letta-ai/letta-code](https://github.com/letta-ai/letta-code) | [参考说明](catalog/memory-knowledge/letta-code/README.md) | [AGENTS.md](memory-knowledge/letta-code/AGENTS.md) |
| [graphiti](memory-knowledge/graphiti/) | 面向 AI Agent 的实时双时态知识图谱引擎，支持事实版本与失效管理 | [getzep/graphiti](https://github.com/getzep/graphiti) | [参考说明](catalog/memory-knowledge/graphiti/README.md) | [AGENTS.md](memory-knowledge/graphiti/AGENTS.md) |
| [cognee](memory-knowledge/cognee/) | 为 AI Agent 构建向量与知识图谱记忆流水线的开源平台 | [topoteretes/cognee](https://github.com/topoteretes/cognee) | [参考说明](catalog/memory-knowledge/cognee/README.md) | [AGENTS.md](memory-knowledge/cognee/AGENTS.md) |
| [MemSkill](memory-knowledge/MemSkill/) | 让长时智能体从任务反馈闭环中学习并演进记忆技能的框架 | [ViktorAxelsen/MemSkill](https://github.com/ViktorAxelsen/MemSkill) | [参考说明](catalog/memory-knowledge/MemSkill/README.md) | — |
| [karpathy-wiki](memory-knowledge/karpathy-wiki/) | 基于多智能体编译与巡检实现 Karpathy LLM Wiki 模式的参考项目 | [danvega/karpathy-wiki](https://github.com/danvega/karpathy-wiki) | [参考说明](catalog/memory-knowledge/karpathy-wiki/README.md) | — |
| [OpenViking](memory-knowledge/OpenViking/) | 火山引擎开源的 AI Agent 上下文数据库，统一管理记忆、资源与技能 | [volcengine/OpenViking](https://github.com/volcengine/OpenViking) | [参考说明](catalog/memory-knowledge/OpenViking/README.md) | — |
| [ai-memory](memory-knowledge/ai-memory/) | 面向 AI 编码 Agent 的跨工具本地长期记忆系统，支持跨会话接续上下文 | [akitaonrails/ai-memory](https://github.com/akitaonrails/ai-memory) | [参考说明](catalog/memory-knowledge/ai-memory/README.md) | [AGENTS.md](memory-knowledge/ai-memory/AGENTS.md) |
| [beads](memory-knowledge/beads/) | 基于 Dolt 的 Agent 任务依赖图与持久化记忆工具 | [gastownhall/beads](https://github.com/gastownhall/beads) | [参考说明](catalog/memory-knowledge/beads/README.md) | [AGENTS.md](memory-knowledge/beads/AGENTS.md) |

## 浏览器与计算机操作（5）

让 Agent 操作浏览器、桌面与图形界面。

| 项目目录 | 描述 | GitHub | 说明 | 规则 |
| --- | --- | --- | --- | --- |
| [browser](browser-computer/browser/) | Lightpanda，用 Zig 从零为 AI Agent 打造的无头浏览器 | [lightpanda-io/browser](https://github.com/lightpanda-io/browser) | [参考说明](catalog/browser-computer/browser/README.md) | [AGENTS.md](browser-computer/browser/AGENTS.md) |
| [browser-use](browser-computer/browser-use/) | 开源浏览器 Agent，让模型在真实浏览器中写代码完成任务 | [browser-use/browser-use](https://github.com/browser-use/browser-use) | [参考说明](catalog/browser-computer/browser-use/README.md) | [AGENTS.md](browser-computer/browser-use/AGENTS.md) |
| [cua](browser-computer/cua/) | 为 Agent 提供完整桌面与计算机操作能力的工具集 | [trycua/cua](https://github.com/trycua/cua) | [参考说明](catalog/browser-computer/cua/README.md) | [AGENTS.md](browser-computer/cua/AGENTS.md) |
| [ego-lite](browser-computer/ego-lite/) | 让人与 Agent 共用、互不抢控制权的浏览器 | [citrolabs/ego-lite](https://github.com/citrolabs/ego-lite) | [参考说明](catalog/browser-computer/ego-lite/README.md) | [AGENTS.md](browser-computer/ego-lite/AGENTS.md) |
| [jev-ultrafast](browser-computer/jev-ultrafast/) | Browser Use × TypeSafe 的极速网页操作实验，已并入主项目 | [browser-use/jev-ultrafast](https://github.com/browser-use/jev-ultrafast) | [参考说明](catalog/browser-computer/jev-ultrafast/README.md) | [AGENTS.md](browser-computer/jev-ultrafast/AGENTS.md) |

## 设计与前端体验（11）

设计工具、设计系统与前端审美约束。

| 项目目录 | 描述 | GitHub | 说明 | 规则 |
| --- | --- | --- | --- | --- |
| [AI_Animation](design-frontend/AI_Animation/) | 面向 AI Agent 的单文件 HTML 动画与动态架构图技能集 | [Unclecheng-li/AI_Animation](https://github.com/Unclecheng-li/AI_Animation) | [参考说明](catalog/design-frontend/AI_Animation/README.md) | — |
| [designer-skills](design-frontend/designer-skills/) | 面向交互流、表单校验、状态流转与设计 Token 建模的设计师技能套件 | [Owl-Listener/designer-skills](https://github.com/Owl-Listener/designer-skills) | [参考说明](catalog/design-frontend/designer-skills/README.md) | — |
| [impeccable](design-frontend/impeccable/) | 给编码 Agent 的设计词汇与审美审查工具，拦截 AI 味 | [pbakaus/impeccable](https://github.com/pbakaus/impeccable) | [参考说明](catalog/design-frontend/impeccable/README.md) | [AGENTS.md](design-frontend/impeccable/AGENTS.md) |
| [json-render](design-frontend/json-render/) | 生成式 UI 框架，用预定义组件安全渲染提示生成的界面 | [vercel-labs/json-render](https://github.com/vercel-labs/json-render) | [参考说明](catalog/design-frontend/json-render/README.md) | [AGENTS.md](design-frontend/json-render/AGENTS.md) |
| [oil-ui](design-frontend/oil-ui/) | 支持 0→1 多方向视觉对比、独立截图评审与旧项目翻新的前端 UI 技能 | [oil-oil/oil-ui](https://github.com/oil-oil/oil-ui) | [参考说明](catalog/design-frontend/oil-ui/README.md) | — |
| [onlook](design-frontend/onlook/) | 面向真实代码仓的本地无限画布设计工作台，支持多视口预览与 BYOA 改码 | [onlook-dev/onlook](https://github.com/onlook-dev/onlook) | [参考说明](catalog/design-frontend/onlook/README.md) | [AGENTS.md](design-frontend/onlook/AGENTS.md) |
| [open-design](design-frontend/open-design/) | 协作式 AI 设计 Agent 工作台，按设计系统产出原型 | [nexu-io/open-design](https://github.com/nexu-io/open-design) | [参考说明](catalog/design-frontend/open-design/README.md) | [AGENTS.md](design-frontend/open-design/AGENTS.md) |
| [open-pencil](design-frontend/open-pencil/) | 开源设计编辑器，支持 .fig/.pen 与可编程 SDK | [open-pencil/open-pencil](https://github.com/open-pencil/open-pencil) | [参考说明](catalog/design-frontend/open-pencil/README.md) | [AGENTS.md](design-frontend/open-pencil/AGENTS.md) |
| [penpot](design-frontend/penpot/) | 开源设计平台，支持自托管与 SVG/CSS 等开放标准 | [penpot/penpot](https://github.com/penpot/penpot) | [参考说明](catalog/design-frontend/penpot/README.md) | [AGENTS.md](design-frontend/penpot/AGENTS.md) |
| [taste-skill](design-frontend/taste-skill/) | 提升前端设计品味、避免模板感的设计技能 | [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill) | [参考说明](catalog/design-frontend/taste-skill/README.md) | — |
| [ui-ux-pro-max-skill](design-frontend/ui-ux-pro-max-skill/) | 内置离线设计知识库与检索脚本的多行业 UI/UX 配色、字体与规范技能 | [nextlevelbuilder/ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) | [参考说明](catalog/design-frontend/ui-ux-pro-max-skill/README.md) | [AGENTS.md](design-frontend/ui-ux-pro-max-skill/AGENTS.md) |

## 协议、架构与工程工具（12）

协议标准、架构可视化与项目协作工具。

| 项目目录 | 描述 | GitHub | 说明 | 规则 |
| --- | --- | --- | --- | --- |
| [adrkit](protocols-tools/adrkit/) | 面向人和 Agent 的架构决策记录工具，可在 CI 中校验 | [mbeacom/adrkit](https://github.com/mbeacom/adrkit) | [参考说明](catalog/protocols-tools/adrkit/README.md) | [AGENTS.md](protocols-tools/adrkit/AGENTS.md) |
| [agent-client-protocol](protocols-tools/agent-client-protocol/) | 编辑器与编码 Agent 之间的通信协议标准（ACP） | [agentclientprotocol/agent-client-protocol](https://github.com/agentclientprotocol/agent-client-protocol) | [参考说明](catalog/protocols-tools/agent-client-protocol/README.md) | [AGENTS.md](protocols-tools/agent-client-protocol/AGENTS.md) |
| [archify](protocols-tools/archify/) | 把想法变成可交互可视化的架构与规划工具 | [tt-a1i/archify](https://github.com/tt-a1i/archify) | [参考说明](catalog/protocols-tools/archify/README.md) | [AGENTS.md](protocols-tools/archify/AGENTS.md) |
| [Backlog.md](protocols-tools/Backlog.md/) | 在任意文件夹生成自包含项目看板，供 Agent 管理任务 | [MrLesk/Backlog.md](https://github.com/MrLesk/Backlog.md) | [参考说明](catalog/protocols-tools/Backlog.md/README.md) | [AGENTS.md](protocols-tools/Backlog.md/AGENTS.md) |
| [codegraph](protocols-tools/codegraph/) | 面向编码 Agent 的本地代码知识图谱与 MCP 服务，提供符号调用链与影响面精准上下文 | [colbymchenry/codegraph](https://github.com/colbymchenry/codegraph) | [参考说明](catalog/protocols-tools/codegraph/README.md) | [AGENTS.md](protocols-tools/codegraph/AGENTS.md) |
| [easy-data-x-ai](protocols-tools/easy-data-x-ai/) | 面向 AI 爱好者的 Data 与 AI 基础知识入门教程 | [datawhalechina/easy-data-x-ai](https://github.com/datawhalechina/easy-data-x-ai) | [参考说明](catalog/protocols-tools/easy-data-x-ai/README.md) | — |
| [graphify](protocols-tools/graphify/) | 把代码、文档等映射为可查询知识图谱的 Agent 技能 | [Graphify-Labs/graphify](https://github.com/Graphify-Labs/graphify) | [参考说明](catalog/protocols-tools/graphify/README.md) | [AGENTS.md](protocols-tools/graphify/AGENTS.md) |
| [groma.md](protocols-tools/groma.md/) | 把仓库扫描成可维护的 C4 架构地图，以 Markdown 存入 Git | [MrLesk/groma.md](https://github.com/MrLesk/groma.md) | [参考说明](catalog/protocols-tools/groma.md/README.md) | [AGENTS.md](protocols-tools/groma.md/AGENTS.md) |
| [magpie](protocols-tools/magpie/) | 菜单栏工具，为所有 Agent 统一模型网关与账号切换 | [yetone/magpie](https://github.com/yetone/magpie) | [参考说明](catalog/protocols-tools/magpie/README.md) | [AGENTS.md](protocols-tools/magpie/AGENTS.md) |
| [plane](protocols-tools/plane/) | 开源项目管理工具，跟踪 issue、周期与路线图 | [makeplane/plane](https://github.com/makeplane/plane) | [参考说明](catalog/protocols-tools/plane/README.md) | [AGENTS.md](protocols-tools/plane/AGENTS.md) |
| [gepa](protocols-tools/gepa/) | 基于执行轨迹反思与帕累托进化搜索的提示词与智能体优化引擎 | [gepa-ai/gepa](https://github.com/gepa-ai/gepa) | [参考说明](catalog/protocols-tools/gepa/README.md) | [AGENTS.md](protocols-tools/gepa/AGENTS.md) |
| [WrenAI](protocols-tools/WrenAI/) | 开源语义层与 GenBI 引擎，为 Agent 提供可信数据访问指引与取数能力 | [Canner/WrenAI](https://github.com/Canner/WrenAI) | [参考说明](catalog/protocols-tools/WrenAI/README.md) | [AGENTS.md](protocols-tools/WrenAI/AGENTS.md) |

## 后端框架（3）

| 项目目录 | 描述 | GitHub | 说明 | 规则 |
| --- | --- | --- | --- | --- |
| [layerfs](backend/layerfs/) | 为并行 Agent 提供分支工作区、提交、合并与去重存储的文件系统 | [Ephemeral-AI-Lab/layerfs](https://github.com/Ephemeral-AI-Lab/layerfs) | [参考说明](catalog/backend/layerfs/README.md) | [AGENTS.md](backend/layerfs/AGENTS.md) |
| [abp](backend/abp/) | 在 ASP.NET Core 上构建模块化企业应用的 .NET 框架 | [abpframework/abp](https://github.com/abpframework/abp) | [参考说明](catalog/backend/abp/README.md) | — |
| [aspnetcore](backend/aspnetcore/) | 用于构建 Web 应用、API 和实时服务的跨平台 .NET 框架 | [dotnet/aspnetcore](https://github.com/dotnet/aspnetcore) | [参考说明](catalog/backend/aspnetcore/README.md) | — |

## 独立参考项目（2）

保留原路径。openpencil 与 open-pencil 是不同上游项目。

| 项目目录 | 描述 | GitHub | 说明 | 规则 |
| --- | --- | --- | --- | --- |
| [openpencil](openpencil/) | 支持多 Agent 协作的 AI 原生矢量设计工具 | [ZSeven-W/openpencil](https://github.com/ZSeven-W/openpencil) | [参考说明](catalog/standalone/openpencil/README.md) | [AGENTS.md](openpencil/AGENTS.md) |
| [Winc](Winc/) | 基于 Rust 与 CPUI 构建的轻量、快速、跨平台桌面代码编辑器 | [DEEIX-AI/Winc](https://github.com/DEEIX-AI/Winc) | [参考说明](catalog/standalone/Winc/README.md) | — |

## 研究资料

`SourceDOC/` 保存研究笔记、工程架构说明和来源包，不计入源码项目总数。

Agent 交付与协作：[01 人离开两小时，回来该接手什么？](SourceDOC/agent-workflows/01-attention-and-loops.md) · [02 Super-Agent 怎样接住中途改口？](SourceDOC/agent-workflows/02-super-agent.md)

## 阅读与恢复

项目说明与上游 README 快照保存在 `catalog/`，随主仓库交付。
项目目录和规则列指向本地源码，未恢复时可以不存在。
恢复命令、参考提交、许可和限制见各项目说明。
外部源码保持原路径，不修改、不删除。

## 维护方式

Agent 先读 [Reference 维护规则](AGENTS.md)。

- 归属：一个项目只属于一个领域目录；新增项目先决定领域，再放入对应目录。
- 描述：按项目 README 提炼一句话、≤50 字，说明「它是什么 / 解决什么问题」，不写安装步骤与营销语。
- 同步：新增、移动、删除或重命名项目后，更新分组表、明细表与项目总数。
- 校验：运行 `node Reference/check-index.mts`。默认严格检查本地源码。无源码时运行 `node Reference/check-index.mts --catalog`。两种模式均校验索引与 catalog；退出码 0 表示所选检查通过。
- GitHub 列取自各仓库 `remote.origin.url`；目录名与上游仓库名不一定一致，以该列为准。
- 索引仅反映本地目录，不代表上游版本、安装状态或可运行性。
