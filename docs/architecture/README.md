# 00 Workloom 架构总览

Workloom 在本机 Host 中协调输入的受理、执行与恢复。普通对话不依赖专业工作台。根线程默认允许按需委派；简单问题可以直接回答。能否挂载工具取决于线程角色、驱动和端点；是否派发由人或获授权的 Agent 决定。关闭研发工作台不会禁用内置协作。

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
| **能否派发或补读别人的线程？** | [09 会话范围](09-delegation.md#会话角色与对象范围) | 工具可见不等于对象可读；引用片段不授予整账权限 |
| **如何核对运行详情？** | [01 本机接入](01-technology-stack.md#本机客户端接入) → [11 查询](11-observability.md#查询与运行详情) → [事实目录](11-facts.md) | 先辨认构建，再核对身份、水位和缺口；查账不重发 |
| **换成员或判断成果是否采用** | [09 任务归属](09-orchestrator.md#任务优先的协作边界) → [消费与采纳](09-collaboration.md#消费与采纳) | 同人追问，换人新委派；原结果看原处置 |
| **重新启用工作台后继续旧任务？** | [03 启停目标](03-workbench-and-tools.md#启停配置在-host-重启后生效) | 重新启用只恢复能力，旧动作逐项确认 |
| **修改成员协作界面或降噪** | [界面地图 · 成员协作](../../ui-design/README.md#成员协作) → [09 协作与成果](09-collaboration.md) → [03 工作台与工具](03-workbench-and-tools.md#一个-thread两种布局) | 区分实页、Story 与目标差距；改变折叠/待办入口须经同构 Story 人工签字，不迁就实现 |
| **排查发送、断线重试或插话未知** | [术语 · 重试重放与重连](../product/glossary.md#重试重放与重连) → [代码地图 · 运行与恢复](codebase-domain-map.md#运行与恢复) → [02 发送与恢复](02-runtime-and-providers.md#发送原生回合与中断恢复) | 明确要求再执行才建新输入，不向旧 Run 追加 Attempt；空快照不等于未受理；重连不重发 |
| **在线程内换模型、实例或驱动** | [02 能力协商](02-runtime-and-providers.md#能力协商) → [02 任务恢复与上下文选择](02-runtime-and-providers.md#任务恢复与上下文选择) → [Provider 模块说明](../../apps/server/src/providers/DOCUMENTATION.md) | 核对原生会话兼容性、补入材料和实际投递；切换不移交旧任务 |
| **排查成员委派、权限或工作区冲突** | [09 委派与执行](09-delegation.md) → [04 协作与并发](04-collaboration.md) → [运行时模块说明](../../apps/server/src/runtime/DOCUMENTATION.md#共享工作区委派) | 委派工具与底稿授权分开；同检出单活跃写 Run 互斥，并行写用独立 Worktree；消费需同一父 Run 读取并成功 |
| **排查设置损坏、重载或存储状态** | [设置恢复说明](../product/settings-and-recovery.md) → [代码地图 · 设置与诊断](codebase-domain-map.md#设置与诊断) → [前端总览](../../apps/desktop/src/DOCUMENTATION.md#设置与连接) | 区分 `settings.get` 与 `settings.reload`；`resetWorkbench` 与续跑开关无共同回滚 |
| **核对归档、恢复与物理删除** | [产品 · 对话与归档](../product/README.md#对话与归档) → [代码地图 · 归档与删除](codebase-domain-map.md#归档与删除) → [02 项目选择与执行绑定](02-runtime-and-providers.md#项目选择与执行绑定) | 软归档撤回提示约 6 秒；现行 Host 另有物理删除路径，与软归档目标存在差距 |
| **区分预设、底稿与后续知识库或画布** | [09 委派](09-delegation.md#执行预设与计划派发) · [09 协作](09-collaboration.md#共享工作底稿) · [07 知识与记忆](07-knowledge-memory.md) · [10 UI 设计画布](10-ui-design-canvas.md) | 预设与底稿已接线；M1.11 草案含限定正式文档索引、项目经验、工作台和 Dream；领域知识库、代码图谱和画布属 Later |

## 当前系统图与目标架构图

图示目录见 [架构图示总览](diagrams/index.html) 与 [图示维护说明](diagrams/README.md)。历史旧图（原图 01/02/04–06）已退出默认入口，保留于 `diagrams/` 供证据追溯。

### 当前实现系统图（As-Is · 含 M1.8 已接线能力）

![当前实现系统图：桌面、开发 CLI、含客户端的 Linux deb 候选与 MCP 分别访问本机 Host](diagrams/current-architecture.png)

[放大 SVG](diagrams/current-architecture.svg) · [Mermaid 源](diagrams/current-architecture.mmd) · [核心图示总览](diagrams/index.html)

当前实现：[运行详情](codebase-domain-map.md#从原消息查运行详情)按入口分别授权。

- **客户端**：`apps/desktop`（React 19 + Vite + TanStack Router）与可选 Electron 壳（`apps/desktop/electron/`）通过 oRPC HTTP 与两条单向 SSE 流（`/api/threads/stream`、`/api/threads/:threadId/stream`）连接本机 Host；前端草稿与面板偏好落 `localStorage`，线程快照缓存于 `threadViews`（TanStack QueryClient）。
- **本机 Host**：`apps/server/src/host-program.ts` 用 Effect Layer 装配 `SettingsService`、`ProviderRegistry`（Codex App Server、Pi RPC、Antigravity ACP）、`HostStateDb`（`node:sqlite` + Drizzle ORM，WAL + 触发器校验）与 `RuntimeHost`；按[会话范围](09-delegation.md#会话角色与对象范围)挂载 MCP，执行单层纯异步星型委派、共享目录单活跃写 Run 互斥与独立 Worktree 并行开发。
- **真相边界**：对话正文与原生续接归各 Provider 原生会话；`host-state.db` 持有输入、回执、Run/Attempt、因果事件、底稿修订、委派账本与审计；代码与文档归项目工作区与 Git。

### 目标架构图（Target · 演进全景）

![目标架构堆叠图：双布局前端、Host 接入、运行核心与可选流程、能力端口与持久化](diagrams/stack.png)

[交互式架构图](diagrams/stack.html) · [深色预览](diagrams/stack-dark.png) · [可编辑源](diagrams/stack-draft.html)

图中 `PROPOSED` 表示目标设计，分层表示职责边界而非五组微服务：

| 层 | 核心职责 | 边界与现状差异 |
| --- | --- | --- |
| 双布局前端 | 对话与右侧检查器（已实现）；知识与记忆工作台（M1.11 草案）；专业工作台、领域知识库和设计画布（Later 目标） | 不持有 Provider 密钥，不直接执行 Shell；未上线入口保持隐藏 |
| [Host 接入](01-technology-stack.md#本机客户端接入) | 回环 HTTP/oRPC、两条 SSE、文件与附件守卫（已实现）；终端 WS 与局域网多成员认证（Later 目标） | HTTP 仅回环，含 CLI 的 Linux deb 候选另有只读连接，不认证成员身份 |
| 运行核心与可选流程 | 线程、队列、Run/Attempt、恢复、单层委派（已实现）；预设、底稿、历史索引与执行者切换（已接线）、研发阶段插件（Later） | 普通对话无需研发流程，委派按权限和能力挂载 |
| 能力端口 | Codex / Pi RPC / Antigravity ACP 与本机 Git/FS（已实现）；CodeGraph 产品检索、浏览器、终端 PTY、PM 适配器（Later） | 外部执行器直连各自模型服务，Workloom 不建模型网关 |
| 持久化 | `host-state.db` 与 `stateDir/attachments`（已实现）、工作区 Markdown + Git、Provider 原生会话；[项目经验](07-knowledge-memory.md)（M1.11 草案）及限定文档和经验的派生索引库 `knowledge-index.db`（M1.11 草案） | 索引与缓存可清空重建，不取代正文或主库事实；**评论、原始证据、审计与个人记忆不是缓存** |

## 全局架构公理（Architectural Invariants）

所有专题与实现均受以下五条不变量约束：

- **INV-01（单协调中心）**：单个 Host 拥有运行状态、数据库与权限裁决；前端仅为视图与交互壳，页面关闭时后台继续运行，刷新或重连只同步已发生事实，不重发执行命令；结果未知的外部写入须先对账。
- **INV-02（流程按需显式启用）**：默认对话直接执行；内置委派按需调用；研发工作台、项目管理与离线整理按需启用，不设全局强制门禁。
- **INV-03（事实各有唯一来源）**：正式项目知识以当前工作区 Markdown + Git 为准；[ADR 0033](../decisions/0033-project-memory-and-dream.md) 规定非正式经验以本机项目 Markdown 为原件，同项目默认共享，不跨项目。项目经验与个人记忆分开，[写入沿用运行模式](../decisions/0034-memory-scope-and-dream-recovery.md)。原生对话历史归 Provider，`host-state.db` 持有运行与协调事实；索引、反链与快照缓存均属可重建派生视图，评论、原始证据与个人记忆不是缓存（个人记忆默认私有，须明确授权才共享）。
- **INV-04（知识维护无审批，删除与业务取舍由人定）**：已有明确结论与授权内的文档更新及索引刷新直接执行，不设保存审批流；未决业务取舍由人决定；物理文件删除须经写前基线核对与一次明确确认。
- **INV-05（动作完成 ≠ 业务验收）**：Provider 回合结束、成员任务完成、通知被父级消费、工具退出 0 或 CI 通过均不自动等于业务验收、合并、发布或关闭工作项；讨论、开发、验收与发布保留各自独立授权边界。

## 专业领域入口

专题编号用于稳定引用，不代表实施顺序。各专题同时维护该领域的「当前实现」与「目标架构」边界：

| 编号 | 专题 | 唯一维护内容 |
| --- | --- | --- |
| — | [代码库领域地图](codebase-domain-map.md) | 现行组合根、Electron、契约、事件、恢复与数据写入入口 |
| 01 | [技术栈与构建边界](01-technology-stack.md) | 选型理由、现行栈（`threadViews`、`localStorage`、`host-program`、`node:sqlite`）与未来路径 |
| 02 | [运行核心与 Provider](02-runtime-and-providers.md) | 身份、幂等受理、队列/插话/取消、Run/Attempt、动态能力、重连恢复、工作区、历史与切换 |
| 03 | [工作台、插件与工具呈现](03-workbench-and-tools.md) | 用户任务入口到返回、实页/样稿/规划区分、快捷键、Composer、插件与 Bootstrap |
| 04 | [工作区并发与资源隔离](04-collaboration.md) | 现行写 Run 互斥与独立 Worktree、未来受控通道、评论锚点、资源归属与局域网演进 |
| 05 | [项目管理与本地迭代](05-project-management.md) | 本仓 `pnpm pm:gh`、M1.8 自主交付验收、Later PM 插件、依赖就绪与 Feature 验收 |
| 06 | [代码图谱与影响分析](06-code-intelligence.md) | 开发期 CodeGraph MCP 与产品侧 0-Token 代码图谱/偏差视图的分界 |
| 07 | [知识库与记忆](07-knowledge-memory.md) | 项目经验与正式知识、按需查读、纠错、Dream 整理与跨任务复用 |
| 08 | [参考采纳索引](08-references.md) | 上游方法/参考项目与 Workloom 本地边界选择（含 `diagnosing-bugs` 等溯源） |
| 09 | [多 Agent 协作编排底座](09-orchestrator.md) | 跨线程不变量、委派、唤醒与续接；细则分载 [委派](09-delegation.md)、[协作](09-collaboration.md) 与 [矩阵](09-subagent-matrix.md) |
| 10 | [UI 设计画布与设计交接](10-ui-design-canvas.md) | `design-studio`、`design-handoff` 冻结交接包、`html-to-layers` 与人工 UI 签字边界 |
| 11 | [对话执行可观测性](11-observability.md) · [事实目录](11-facts.md) | 事实归属、采集隔离、因果投影与内容边界 |

UI 视觉规范、双主题（Loom Atelier：`Loom Obsidian` / `Loom Vellum`）与令牌契约唯一维护于 [DESIGN.md](../../ui-design/DESIGN.md)，画面与组件在 [Storybook 离线评审包](../../ui-design/README.md) 核验。

## 分阶段交付路线图（M1–M4）

交付与复验分别查 [路线图](../../ROADMAP.md)、[里程碑](../milestones/)和[原工作项](../work/)。[编排器完成条件](09-orchestrator.md#编排器完成条件)与 [A2 人工终审](../milestones/A2.md)分开核对。

### 关键架构约束（Non-Goals）

- **不限制交付项目技术栈、不提前拆分微服务或模型网关**：Workloom 自身技术栈不限制目标交付项目技术栈；单 Host 直接驱动本地执行器，执行器按自身配置直连模型服务，不提前建设多人实时服务或微服务。
- **不把目标写成现行缺陷或已批准实现，不以自用成功替代产品验收**：未落地功能以里程碑和工作项核权；UI 新布局与交互改变须经同构 Story 人工签字。
- **质量优先级与 Token 效率约束**：优先保护可恢复执行、准确状态、权限与文件内容，不以减少上下文或模型成本牺牲权限、事实依据与必要验证；本地确定性筛选（FTS5/AST）的 0 模型 Token 不覆盖 Agent 分析用量。
- **判断协调劳动收益的复盘口径**：里程碑复盘可对照同类任务的原生执行与 Workloom 结果（记录人工准备/恢复耗时、上下文重复率、遗漏返工与汇总用量，缺测标未知），但不以单次样本替代行为验收。

文档维护遵循 [父级规则](../AGENTS.md)、[局部规则](AGENTS.md) 与 [文档生命周期](../handbook/standards/document-lifecycle.md)。
