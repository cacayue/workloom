# 00 Workloom 架构总览

**面向 Agent 驱动的 ToB 单人/小团队（1–3 人）全流程交付工作台：Agent 承担调查、生产与验证，人类负责业务取舍、成果批注与验收。**
单个本机 Host 协调执行、权限与持久化；普通对话默认直接执行，协作委派与研发流程按需显式启用。先跑通本地交付与 Git 分支协作，不提前建设多人实时服务。

## 真相分工：去哪里查什么

本目录只维护系统架构与边界，**不维护交付进度表**。查阅前先按职责选唯一来源：

| 想确认什么 | 唯一维护源 | 边界说明 |
| --- | --- | --- |
| 当前已落地代码与写入入口 | [现行代码领域地图](codebase-domain-map.md) · 各源码目录 `DOCUMENTATION.md` | 描述已接线现状（As-Is），不推断未实现规划 |
| 用户动作、操作后果与界面规则 | [产品规则](../product/README.md) · [术语表](../product/glossary.md) · [界面地图](../../ui-design/README.md#界面地图) | 布局、Token 与签字 Story 归 `ui-design/` |
| 各领域架构与契约（当前 vs 目标） | 本目录 `01`–`11` 专题正文（见下表） | 专题内显式区分「当前实现」与「目标架构」 |
| 交付范围与分期口径 | [产品路线图](../../ROADMAP.md) · [里程碑](../milestones/) | 架构不记进度；路线图由本地 PM 确定性生成 |
| 某版本实测、签字与盲区证据 | [本地工作项](../work/) | 不把目标描述当成已通过验收或现行缺陷 |
| 关键取舍理由与重议条件 | [架构决策记录（ADR）](../decisions/README.md) | 仅记录重大权衡；旧 ADR 保留身份与修订反链 |

## 按用户与研发场景导航

从手头要解决的问题直接进入对应入口，避免从头通读全目录：

| 你要做什么 | 先看哪里 | 关键边界与读回点 |
| --- | --- | --- |
| **修改成员协作界面或降噪** | [界面地图 · 成员协作](../../ui-design/README.md#成员协作) → [09 协作与成果](09-collaboration.md) → [03 工作台与工具](03-workbench-and-tools.md#一个-thread两种布局) | 区分实页、Story 与目标差距；改变折叠/待办入口须经同构 Story 人工签字，不迁就实现 |
| **排查发送、断线重试或插话未知** | [术语 · 重试重放与重连](../product/glossary.md#重试重放与重连) → [代码地图 · 运行与恢复](codebase-domain-map.md#运行与恢复) → [02 发送与恢复](02-runtime-and-providers.md#发送原生回合与中断恢复) | 明确要求再执行才建新输入，不向旧 Run 追加 Attempt；空快照不等于未受理；重连不重发 |
| **在线程内换模型、实例或驱动** | [02 能力协商](02-runtime-and-providers.md#能力协商) → [02 任务恢复与上下文选择](02-runtime-and-providers.md#任务恢复与上下文选择) → [Provider 模块说明](../../apps/server/src/providers/DOCUMENTATION.md) | 现行 `(threadId, instanceId)` 分开绑定，换驱动不保证自动上下文交接；M1.9 才规划原地切换与续接 |
| **排查成员委派、权限或工作区冲突** | [09 委派与执行](09-delegation.md) → [04 协作与并发](04-collaboration.md) → [运行时模块说明](../../apps/server/src/runtime/DOCUMENTATION.md#共享工作区委派) | 委派工具与底稿授权分开；同检出单活跃写 Run 互斥，并行写用独立 Worktree；消费需同一父 Run 读取并成功 |
| **排查设置损坏、重载或存储状态** | [设置恢复说明](../product/settings-and-recovery.md) → [代码地图 · 设置与诊断](codebase-domain-map.md#设置与诊断) → [前端总览](../../apps/desktop/src/DOCUMENTATION.md#设置与连接) | 区分 `settings.get` 与 `settings.reload`；`resetWorkbench` 与续跑开关无共同回滚 |
| **核对归档、恢复与物理删除** | [产品 · 对话与归档](../product/README.md#对话与归档) → [代码地图 · 归档与删除](codebase-domain-map.md#归档与删除) → [02 项目选择与执行绑定](02-runtime-and-providers.md#项目选择与执行绑定) | 软归档撤回提示约 6 秒；现行 Host 另有物理删除路径，与软归档目标存在差距 |
| **区分预设、底稿与后续知识库或画布** | [09 委派](09-delegation.md#执行预设与计划派发) · [09 协作](09-collaboration.md#共享工作底稿) · [07 知识与记忆](07-knowledge-memory.md) · [10 UI 设计画布](10-ui-design-canvas.md) | 预设与底稿已接线；正式知识索引和画布仍属 Later |

## 当前系统图与目标架构图

图示目录见 [架构图示总览](diagrams/index.html) 与 [图示维护说明](diagrams/README.md)。历史旧图（原图 01/02/04–06）已退出默认入口，保留于 `diagrams/` 供证据追溯。

### 当前实现系统图（As-Is · 含 M1.8 已接线能力）

![当前实现系统图：Desktop/Electron、oRPC HTTP + 双 SSE、Host 运行内核与 按会话授权的 MCP、node:sqlite 与三驱动原生会话](diagrams/current-architecture.png)

[放大 SVG](diagrams/current-architecture.svg) · [Mermaid 源](diagrams/current-architecture.mmd) · [核心图示总览](diagrams/index.html)

当前已交付核心闭环：
- **客户端**：`apps/desktop`（React 19 + Vite + TanStack Router）与可选 Electron 壳（`apps/desktop/electron/`）通过 oRPC HTTP 与两条单向 SSE 流（`/api/threads/stream`、`/api/threads/:threadId/stream`）连接本机 Host；前端草稿与面板偏好落 `localStorage`，线程快照缓存于 `threadViews`（TanStack QueryClient）。
- **本机 Host**：`apps/server/src/host-program.ts` 用 Effect Layer 装配 `SettingsService`、`ProviderRegistry`（Codex App Server、Pi RPC、Antigravity ACP）、`HostStateDb`（`node:sqlite` + Drizzle ORM，WAL + 触发器校验）与 `RuntimeHost`；MCP 可达时默认提供底稿读写，协作父线程另挂载委派和预设工具，执行单层纯异步星型委派、共享目录单活跃写 Run 互斥与独立 Worktree 并行开发。
- **真相边界**：对话正文与原生续接归各 Provider 原生会话；`host-state.db` 持有输入、回执、Run/Attempt、因果事件、底稿修订、委派账本与审计；代码与文档归项目工作区与 Git。

### 目标架构图（Target · 演进全景）

![目标架构堆叠图：双布局前端、Host 接入、运行核心与可选流程、能力端口与持久化](diagrams/stack.png)

[交互式架构图](diagrams/stack.html) · [深色预览](diagrams/stack-dark.png) · [可编辑源](diagrams/stack-draft.html)

图中 `PROPOSED` 表示目标设计，分层表示职责边界而非五组微服务：

| 层 | 核心职责 | 边界与现状差异 |
| --- | --- | --- |
| 双布局前端 | 对话与右侧检查器（已实现）；工作台、知识库、设计画布回嵌（Later 目标） | 不持有 Provider 密钥，不直接执行 Shell；未上线入口保持隐藏 |
| [Host 接入](01-technology-stack.md#本机客户端接入) | 回环 HTTP/oRPC、两条 SSE、文件与附件守卫（已实现）；终端 WS 与局域网多成员认证（Later 目标） | 当前仅 `127.0.0.1` + `local` 作用域，不认证成员身份 |
| 运行核心与可选流程 | 线程、队列、Run/Attempt、恢复、单层委派（已实现）；预设/底稿/历史索引（M1.8）、切换接管（M1.9 草案）、研发阶段插件（Later） | 普通对话无需研发流程，不挂载委派工具 |
| 能力端口 | Codex / Pi RPC / Antigravity ACP 与本机 Git/FS（已实现）；CodeGraph 产品检索、浏览器、终端 PTY、PM 适配器（Later） | 外部执行器直连各自模型服务，Workloom 不建模型网关 |
| 持久化 | `host-state.db` 与 `stateDir/attachments`（已实现）、工作区 Markdown + Git、Provider 原生会话；本机项目 Markdown 经验与派生索引库 `knowledge-index.db`（Later Knowledge） | 索引与缓存可清空重建，不取代正文或主库事实；**评论、原始证据、审计与个人记忆不是缓存** |

## 全局架构公理（Architectural Invariants）

所有专题与实现均受以下五条不变量约束：

- **INV-01（单协调中心）**：单个 Host 拥有运行状态、数据库与权限裁决；前端仅为视图与交互壳，页面关闭时后台继续运行，刷新或重连只同步已发生事实，不重发执行命令；结果未知的外部写入须先对账。
- **INV-02（流程按需显式启用）**：默认对话直接执行；协作委派、研发工作台、项目管理与离线整理均按需显式启用，不设全局强制门禁。
- **INV-03（事实各有唯一来源）**：正式项目知识以当前工作区 Markdown + Git 为准；[ADR 0033](../decisions/0033-project-memory-and-dream.md) 规定非正式经验以本机项目 Markdown 为原件，同项目默认共享，不跨项目。项目经验与个人记忆分开，[写入沿用运行模式](../decisions/0034-memory-scope-and-dream-recovery.md)。原生对话历史归 Provider，`host-state.db` 持有运行与协调事实；索引、反链与快照缓存均属可重建派生视图，评论、原始证据与个人记忆不是缓存（个人记忆默认私有，须明确授权才共享）。
- **INV-04（知识维护无审批，删除与业务取舍由人定）**：已有明确结论与授权内的文档更新及索引刷新直接执行，不设保存审批流；未决业务取舍由人决定；物理文件删除须经写前基线核对与一次明确确认。
- **INV-05（动作完成 ≠ 业务验收）**：Provider 回合结束、成员任务完成、通知被父级消费、工具退出 0 或 CI 通过均不自动等于业务验收、合并、发布或关闭工作项；讨论、开发、验收与发布保留各自独立授权边界。

## 专业领域入口

专题编号用于稳定引用，不代表实施顺序。各专题同时维护该领域的「当前实现」与「目标架构」边界：

| 编号 | 专题 | 唯一维护内容 | 当前落点与后续归属 |
| --- | --- | --- | --- |
| — | [代码库领域地图](codebase-domain-map.md) | 现行组合根、Electron、契约、事件、恢复与数据写入入口 | 当前实现（As-Is） |
| 01 | [技术栈与构建边界](01-technology-stack.md) | 选型理由、现行栈（`threadViews`、`localStorage`、`host-program`、`node:sqlite`）与未来路径 | 现行底座 + 未来选型边界 |
| 02 | [运行核心与 Provider](02-runtime-and-providers.md) | 身份、幂等受理、队列/插话/取消、Run/Attempt、动态能力、重连恢复、工作区、历史与切换 | 现行运行与回查 + M1.9/Later 目标 |
| 03 | [工作台、插件与工具呈现](03-workbench-and-tools.md) | 用户任务入口到返回、实页/样稿/规划区分、快捷键、Composer、插件与 Bootstrap | 实页与 Later 目标 |
| 04 | [协作、并发与审计](04-collaboration.md) | 现行写 Run 互斥与独立 Worktree、未来受控通道、评论锚点、资源归属与局域网演进 | M1.7 写互斥 + Later 多人协作 |
| 05 | [项目管理与本地迭代](05-project-management.md) | 本仓 `pnpm pm:gh`、M1.8 自主交付验收、Later PM 插件、依赖就绪与 Feature 验收 | 本仓工具 + M1.8 已交付 + Later Workbench |
| 06 | [代码图谱与影响分析](06-code-intelligence.md) | 开发期 CodeGraph MCP 与产品侧 0-Token 代码图谱/偏差视图的分界 | 仓内开发工具 + Later Knowledge |
| 07 | [知识库与记忆](07-knowledge-memory.md) | 项目经验与正式知识、按需查读、纠错、Dream 整理与跨任务复用 | Later Knowledge（不阻断 M1） |
| 08 | [参考采纳索引](08-references.md) | 上游方法/参考项目与 Workloom 本地边界选择（含 `diagnosing-bugs` 等溯源） | 按需查阅，非实施阶段 |
| 09 | [多 Agent 协作编排底座](09-orchestrator.md) | 跨线程不变量、三层架构与分期；细则分载 [委派](09-delegation.md)、[协作](09-collaboration.md) 与 [矩阵](09-subagent-matrix.md) | M1.7/M1.8 已交付 + M1.9 地基收口/草案 |
| 10 | [UI 设计画布与设计交接](10-ui-design-canvas.md) | `design-studio`、`design-handoff` 冻结交接包、`html-to-layers` 与人工 UI 签字边界 | Later Canvas-Collab（尚未实现） |
| 11 | [对话执行可观测性](11-observability.md) · [事实目录](11-facts.md) | 事实归属、采集隔离、因果投影与内容边界 | M1.10 目标设计；目录标注现状 |

UI 视觉规范、双主题（Loom Atelier：`Loom Obsidian` / `Loom Vellum`）与令牌契约唯一维护于 [DESIGN.md](../../ui-design/DESIGN.md)，画面与组件在 [Storybook 离线评审包](../../ui-design/README.md) 核验。

## 分阶段交付路线图（M1–M4）

交付范围、状态与验收口径由 [ROADMAP.md](../../ROADMAP.md) 与 [里程碑目录](../milestones/) 唯一维护，实时进度运行 `pnpm pm:status` 现算：

| 阶段 | 当前定位 | 权威里程碑入口 | 关键边界 |
| --- | --- | --- | --- |
| **M1.1–M1.7** | 已交付底座 | [M1.6](../milestones/M1.6.md) · [M1.6.1](../milestones/M1.6.1.md) · [M1.7](../milestones/M1.7.md) | 本机单 Host 对话、三驱动独立执行、Linux 桌面安装与单层异步星型托管委派已交付 |
| **M1.8** | 已交付（`shipped`） | [M1.8](../milestones/M1.8.md) | F1–F6（历史回查、预设/Crew、目标重验、子线程续问、共享 Board、请求键查账）及[切回阅读位置](../work/m1.8-f7-reading-restore.md)主体已交付；6 项长路径/实机体验终审承接至 [A2](../milestones/A2.md)；[长期内存](../work/m1.8-f7-a-desktop-memory.md)、[场景知识](../work/m1.8-scenario-knowledge.md)与[交接契约](../work/m1.8-handoff-contract.md)剥离至 [Governance](../milestones/Governance.md) |
| **M1.9** | 例外收口 | [M1.9](../milestones/M1.9.md) | 执行者切换、上下文恢复与责任接管已合入 dev，剩余复验交 A2 |
| **M1.10（Now）** | 已锁定 | [M1.10](../milestones/M1.10.md) | 对话全链路监控，默认采集与按需诊断 |
| **M1.11（Next）** | 草案 | [M1.11](../milestones/M1.11.md) | 项目记忆与 Dream |
| **A2（Later）** | 人工终审 | [A2](../milestones/A2.md) | 满足[编排器完成条件](09-orchestrator.md#编排器完成条件)后，由人在真实项目中完成讨论与研发两条路径终审 |
| **Later 主题** | 远期方向 | [Knowledge](../milestones/Later-Knowledge.md) · [Workbench](../milestones/Later-Workbench.md) · [Canvas-Collab](../milestones/Later-Canvas-Collab.md) | 知识库与代码图谱、插件装配与 PM 工作台、UI 设计画布回嵌与局域网多人协作；均按后续实证立项 |

### 关键架构约束（Non-Goals）

- **不限制交付项目技术栈、不提前拆分微服务或模型网关**：Workloom 自身技术栈不限制目标交付项目技术栈；单 Host 直接驱动本地执行器，执行器按自身配置直连模型服务，不提前建设多人实时服务或微服务。
- **不把目标写成现行缺陷或已批准实现，不以自用成功替代产品验收**：未落地功能以里程碑和工作项核权；UI 新布局与交互改变须经同构 Story 人工签字。
- **质量优先级与 Token 效率约束**：优先保护可恢复执行、准确状态、权限与文件内容，不以减少上下文或模型成本牺牲权限、事实依据与必要验证；本地确定性筛选（FTS5/AST）的 0 模型 Token 不覆盖 Agent 分析用量。
- **判断协调劳动收益的复盘口径**：里程碑复盘可对照同类任务的原生执行与 Workloom 结果（记录人工准备/恢复耗时、上下文重复率、遗漏返工与汇总用量，缺测标未知），但不以单次样本替代行为验收。

文档维护遵循 [父级规则](../AGENTS.md)、[局部规则](AGENTS.md) 与 [文档生命周期](../handbook/standards/document-lifecycle.md)。
