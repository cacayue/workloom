---
type: roadmap
milestone: M1.3
updated_at: 2026-11-29
---

# Workloom 全局路线图（领域 × 体验里程碑）

派生只读视图，由 `pnpm progress:sync` 从 [docs/roadmap.json](docs/roadmap.json)、[开发实施计划](docs/dev-plan/README.md) 与 GitHub Issues/Milestones 同源生成；不手写实时完成状态。

<!-- auto:start -->

## 1. 阶段闭环与架构红线总览

| 阶段 | 定位 | 能力槽完成度 | 待拆票 | 目标闭环摘要 | 本阶段不做（Non-Goals） |
| --- | --- | --- | --- | --- | --- |
| [M1.1 · 用 Codex 完成可恢复对话](docs/architecture/README.md#分阶段交付路线图m1m4) | Shipped | 3 / 3 | 0 | 桌面完成真实只读 Codex 回合；运行中刷新恢复同一 Run、启动次数 = 1；断连待核对后人工解除 | 项目绑定、取消与设计稿工作台重构留 M1.2；插件配置 UI、Yjs、多用户、画布 |
| [M1.2 · 工作台对话体验与项目 Worktree 隔离](docs/architecture/README.md#分阶段交付路线图m1m4) | Shipped | 4 / 4 | 0 | 按设计稿重构工作台外壳、可折叠线程侧栏、多标签顶栏、统一对话流与 Unified Composer；绑定项目与隔离槽位，拒绝失效槽位，取消运行中的 Run | Pi、工具时间轴与底部终端留 M1.3；知识库/待办/PR/画布入口暂隐藏 |
| [M1.3 · Pi 驱动与基础工具](docs/architecture/README.md#分阶段交付路线图m1m4) | Now | 5 / 9 | 2 | 先清对话底债（思考强度热切、时间线轻量投影、结构化问答），再用 Pi 完成回合，在统一对话工作台读回单行工具时间轴与底部终端/文件结果 | M1.4 对话体验跃升（Tiptap / 附件 / Steer+Queue）单列下一里程碑，不扩容拖慢 M1.3 收口；插件装配留 M3；插件配置 UI、Yjs、多用户、画布 |
| [M1.4 · 对话体验跃升](docs/decisions/0011-conversation-timeline-hot-switch-and-attachments.md) | undefined | 0 / 4 | 4 | 一步切到轻量 Tiptap 底座与原子胶囊，支持两阶段多媒体附件、运行中默认 Steer 与待发队列管理，以及对话流现场复制与回底导航 | 安全网回溯（Git Checkpoint / Turn Diff / Revert / Fork / Worktree Handoff）留后续独立专题；划词引用批注与 Diff 行级评注回流留 M2–M4 合建；不做语音输入、图片涂鸦与视频转码 |
| [M2.1 · 领域知识库与中文检索反链](docs/architecture/07-knowledge-memory.md#索引双链与按需检索) | Next | 0 / 2 | 1 | 点亮领域知识库入口，在三栏面板读写文档，以中文检索找回正文并核对反链 | 画像与图谱留 M2.2；不做知识文档富文本往返 |
| [M2.2 · 项目画像与代码图谱感知](docs/architecture/06-code-intelligence.md#接入验收) | Next | 0 / 3 | 2 | 查看带来源的项目画像，从 Graphify 关系定位源码 | 不引入向量检索；实时协作与插件装配留待 M3 |
| [M3.1 · 可选研发流与项目管理工作台](docs/architecture/05-project-management.md#目标清单与待我处理) | Later | 0 / 5 | 4 | 点亮项目与待办、Pull requests 与内联决策/验收卡片；启用插件后按需走研发阶段，在目标清单派发、待我处理中验收 | 画布留 M4；强制 Backlog.md、插件市场、全局研发门禁 |
| [M4.1 · UX/UI 批注画布与测试验收](docs/architecture/03-workbench-and-tools.md#测试与验收视图) | Later | 0 / 2 | 2 | 点亮顶部 [对话 \| 画布] 分屏与组件抽屉，从设计批注定位修改，以快照和浏览器证据完成人工验收 | 多人协作留在 M5；Yjs 房间、Awareness、多用户在线权限体系、Hub/Runner 拆分 |
| [Governance · 工程协议、质量门禁与进度治理](docs/handbook/workflows/issue-driven-development.md) | Now（持续轨道） | 2 / 3 | 0 | 维护二维路线图账本、增量快检探针、四层 Agent 协同协议与重构量化质量门禁 | 不替代产品体验实机验收；不绑定单一重型项目管理外部后端 |

## 2. 6 大领域 × 体验阶段二维矩阵

状态图例：✅ 已验落地 · 🔵 待验收 · 🔄 进行中 · 📋 待开工 · ⏸ 已挂起 · 🟠 待拆票

| 领域 / 归属包 | Shipped（已封账） | Now（当前主线） | Next（M2 知识与图谱） | Later（M3–M4 研发流与画布） |
| --- | --- | --- | --- | --- |
| **D1 [运行核心与多驱动](docs/architecture/02-runtime-and-providers.md)**<br>`packages/provider-core` · `packages/contracts` · `apps/server` | [M1.1] ✅ Host 双 SQLite 持久化、Outbox 回执与断连待核对对账（[#5](https://github.com/cacayue/workloom/issues/5) [#22](https://github.com/cacayue/workloom/issues/22) [#36](https://github.com/cacayue/workloom/issues/36)）<br>[M1.1] ✅ Codex App-Server 驱动、会话恢复与启动顺序编排（[#5](https://github.com/cacayue/workloom/issues/5) [#37](https://github.com/cacayue/workloom/issues/37) [#46](https://github.com/cacayue/workloom/issues/46) [#48](https://github.com/cacayue/workloom/issues/48)）<br>[M1.2] ✅ 运行中原生 turn/interrupt 取消与线程自动/显式命名（[#55](https://github.com/cacayue/workloom/issues/55)） | [M1.3] ✅ 线程 Settled 收尾全链路与原子首发受理（[#62](https://github.com/cacayue/workloom/issues/62) [#63](https://github.com/cacayue/workloom/issues/63)）<br>[M1.3] ✅ 统一权限策略裁决、人机审批回路与可信宿主指令通道（[#76](https://github.com/cacayue/workloom/issues/76) [#77](https://github.com/cacayue/workloom/issues/77) [#78](https://github.com/cacayue/workloom/issues/78) [#79](https://github.com/cacayue/workloom/issues/79)）<br>[M1.3] ✅ 单向 SSE 实时对话流、思考链路与系统通知（[#76](https://github.com/cacayue/workloom/issues/76) [#80](https://github.com/cacayue/workloom/issues/80) [#81](https://github.com/cacayue/workloom/issues/81)）<br>[M1.3] 🔵 P0 对话底债清零（思考强度热切、时间线轻量元数据投影、结构化问答卡片）（[#92](https://github.com/cacayue/workloom/issues/92) [#93](https://github.com/cacayue/workloom/issues/93) [#94](https://github.com/cacayue/workloom/issues/94) [#95](https://github.com/cacayue/workloom/issues/95)）<br>[M1.3] 🟠 Pi 原生 Provider Driver 接入与真实回合闭环（[待拆票]） | [M2.2] 🟠 Run 本次任务采用记录与基础 Skill 按任务挂载（[待拆票]） | [M1.4] 🟠 两阶段资产上传通道、attachments[] 引用契约与图片/文本附件透传（[待拆票]）<br>[M1.4] 🟠 Codex 原生 Steer、运行中默认 Steer 三边界规则与待发 Queue 队列管理（[待拆票]）<br>[M3.1] 🟠 Thread 内可选研发阶段动作、结构化决策卡与 Dev 证据门禁（[待拆票]） |
| **D2 [工作台交互与基础工具](docs/architecture/03-workbench-and-tools.md)**<br>`apps/desktop` · `ui-design` | [M1.1] ✅ 桌面端技术栈基座与 oRPC+Zod 跨端契约客户端（[#35](https://github.com/cacayue/workloom/issues/35) [#43](https://github.com/cacayue/workloom/issues/43)）<br>[M1.2] ✅ Orca Dark / T3 Light 双主题外壳、可折叠侧栏与多标签顶栏（[#53](https://github.com/cacayue/workloom/issues/53) [#54](https://github.com/cacayue/workloom/issues/54)）<br>[M1.2] ✅ 统一对话流、Unified Composer 端到端联调与首屏 Provider 展示（[#56](https://github.com/cacayue/workloom/issues/56) [#61](https://github.com/cacayue/workloom/issues/61)） | [M1.3] 📋 新建对话草稿复用、原位晋升与按项目整理侧边栏（[#63](https://github.com/cacayue/workloom/issues/63) [#73](https://github.com/cacayue/workloom/issues/73)）<br>[M1.3] ✅ 语义化工具调用归一化与单行工具时间线读回（[#82](https://github.com/cacayue/workloom/issues/82)）<br>[M1.3] 🟠 工作台底部终端与基础文件读写结果入口（[待拆票]） | [M2.1] 🟠 领域知识库三栏面板（目录搜索 · 预览/源码/Diff · 出链/反链）（[待拆票]） | [M1.4] 🟠 轻量 Tiptap 输入底座、@文件与 /斜杠原子胶囊及大粘贴转附件（[待拆票]）<br>[M1.4] 🟠 对话流消息/代码块复制、语法高亮、超长输出折叠与滚动回底锚定（[待拆票]）<br>[M3.1] 🟠 启动时可选工作台插件装配骨架（[待拆票]）<br>[M4.1] 🟠 顶部 [对话 \| 画布] 双布局切换与组件上下文注入（[待拆票]） |
| **D3 [项目与环境隔离](docs/architecture/02-runtime-and-providers.md#项目选择与执行绑定)**<br>`packages/contracts` · `apps/server` | [M1.2] ✅ Project / WorktreeSlot 登记持久化与失效槽位 409 拦截（[#55](https://github.com/cacayue/workloom/issues/55)） | [M1.3] ✅ 通用对话 `<stateDir>/scratch` 独立非 Git 目录隔离（[#63](https://github.com/cacayue/workloom/issues/63)） | [M2.2] 🟠 带来源静态项目画像扫描、规则绑定与一键 Bootstrap（[待拆票]） | [M3.1] 🟠 并行写任务独立 Worktree 派发隔离（[待拆票]） |
| **D4 [知识记忆与代码图谱](docs/architecture/07-knowledge-memory.md)**<br>`docs/architecture` | —（本阶留白） | —（本阶留白） | [M2.1] ⏸ Markdown 双向链接、中文 FTS5 索引与零审批重建（[#6](https://github.com/cacayue/workloom/issues/6)）<br>[M2.2] ⏸ Graphify 代码图谱单仓只读 CLI 与源码关系定位（[#8](https://github.com/cacayue/workloom/issues/8)） | [M3.1] 🟠 项目知识与全局经验库两层隔离及按画像匹配（[待拆票]） |
| **D5 [项目管理与研发阶段](docs/architecture/05-project-management.md)**<br>`docs/architecture` | —（本阶留白） | —（本阶留白） | —（本阶留白） | [M3.1] ⏸ 本地任务台账、GitHub 可选适配、目标清单与待我处理聚合（[#7](https://github.com/cacayue/workloom/issues/7)） |
| **D6 [视觉验收与工程治理](docs/architecture/01-technology-stack.md)**<br>`scripts` · `.agents` | [Gov] ✅ 体验里程碑进度投影、一键归档与二维 Roadmap 账本（[#50](https://github.com/cacayue/workloom/issues/50) [#70](https://github.com/cacayue/workloom/issues/70) [#72](https://github.com/cacayue/workloom/issues/72)）<br>[Gov] ✅ pnpm flow 轨道探针、增量快检、Git Hooks 与四层 Agent 协议（[#64](https://github.com/cacayue/workloom/issues/64) [#65](https://github.com/cacayue/workloom/issues/65)） | [Gov] 📋 根 AGENTS 推进准则与重构量化质量指标约束（[#24](https://github.com/cacayue/workloom/issues/24) [#41](https://github.com/cacayue/workloom/issues/41)） | —（本阶留白） | [M4.1] 🟠 原型/Storybook/实页三源多点批注、DesignLinter 与 Playwright 验收视图（[待拆票]） |

## 3. 分阶段能力与证据台账

### M1.1 · 用 Codex 完成可恢复对话（Shipped · 已验 3/3）

| 能力槽 ID | 领域 | 轨道 | 状态 | 能力说明与架构契约 | 关联 Issue | 实施计划证据（PLAN.md） |
| --- | --- | --- | --- | --- | --- | --- |
| `m1.1-runtime-host` | D1 | `track:foundation` | ✅ 已验落地 | Host 双 SQLite 持久化、Outbox 回执与断连待核对对账（[架构规范](docs/architecture/02-runtime-and-providers.md#执行与恢复契约)） | [#5](https://github.com/cacayue/workloom/issues/5)、[#22](https://github.com/cacayue/workloom/issues/22)、[#36](https://github.com/cacayue/workloom/issues/36) | [#5 codex-client-refactor](docs/dev-plan/archive/2026-11-24-issue-5-codex-client-refactor/PLAN.md)、[#5 runtime-persistence](docs/dev-plan/archive/2026-11-26-issue-5-runtime-persistence/PLAN.md)、[#5 orpc-http-transport](docs/dev-plan/archive/2026-11-27-issue-5-orpc-http-transport/PLAN.md) |
| `m1.1-codex-driver` | D1 | `track:flow` | ✅ 已验落地 | Codex App-Server 驱动、会话恢复与启动顺序编排（[架构规范](docs/architecture/02-runtime-and-providers.md#agent-接入采用-t3-code-的多驱动路线)） | [#5](https://github.com/cacayue/workloom/issues/5)、[#37](https://github.com/cacayue/workloom/issues/37)、[#46](https://github.com/cacayue/workloom/issues/46)、[#48](https://github.com/cacayue/workloom/issues/48) | [#5 codex-client-refactor](docs/dev-plan/archive/2026-11-24-issue-5-codex-client-refactor/PLAN.md)、[#5 runtime-persistence](docs/dev-plan/archive/2026-11-26-issue-5-runtime-persistence/PLAN.md)、[#5 orpc-http-transport](docs/dev-plan/archive/2026-11-27-issue-5-orpc-http-transport/PLAN.md) |
| `m1.1-desktop-base` | D2 | `track:foundation` | ✅ 已验落地 | 桌面端技术栈基座与 oRPC+Zod 跨端契约客户端（[架构规范](docs/architecture/01-technology-stack.md#前端技术栈)） | [#35](https://github.com/cacayue/workloom/issues/35)、[#43](https://github.com/cacayue/workloom/issues/43) | [#43 desktop-foundation](docs/dev-plan/archive/2026-11-26-issue-43-desktop-foundation/PLAN.md) |

### M1.2 · 工作台对话体验与项目 Worktree 隔离（Shipped · 已验 4/4）

| 能力槽 ID | 领域 | 轨道 | 状态 | 能力说明与架构契约 | 关联 Issue | 实施计划证据（PLAN.md） |
| --- | --- | --- | --- | --- | --- | --- |
| `m1.2-workbench-shell` | D2 | `track:foundation` | ✅ 已验落地 | Orca Dark / T3 Light 双主题外壳、可折叠侧栏与多标签顶栏（[架构规范](ui-design/DESIGN.md)） | [#53](https://github.com/cacayue/workloom/issues/53)、[#54](https://github.com/cacayue/workloom/issues/54) | — |
| `m1.2-workspace-slots` | D3 | `track:foundation` | ✅ 已验落地 | Project / WorktreeSlot 登记持久化与失效槽位 409 拦截（[架构规范](docs/architecture/02-runtime-and-providers.md#项目选择与执行绑定)） | [#55](https://github.com/cacayue/workloom/issues/55) | [#55 project-worktree-cancel](docs/dev-plan/archive/2026-11-27-issue-55-project-worktree-cancel/PLAN.md) |
| `m1.2-run-cancel` | D1 | `track:foundation` | ✅ 已验落地 | 运行中原生 turn/interrupt 取消与线程自动/显式命名（[架构规范](docs/architecture/02-runtime-and-providers.md#执行与恢复契约)） | [#55](https://github.com/cacayue/workloom/issues/55) | [#55 project-worktree-cancel](docs/dev-plan/archive/2026-11-27-issue-55-project-worktree-cancel/PLAN.md) |
| `m1.2-unified-composer` | D2 | `track:flow` | ✅ 已验落地 | 统一对话流、Unified Composer 端到端联调与首屏 Provider 展示（[架构规范](docs/architecture/03-workbench-and-tools.md#composer-只编辑对话输入)） | [#56](https://github.com/cacayue/workloom/issues/56)、[#61](https://github.com/cacayue/workloom/issues/61) | — |

### M1.3 · Pi 驱动与基础工具（Now · 已验 5/9）

| 能力槽 ID | 领域 | 轨道 | 状态 | 能力说明与架构契约 | 关联 Issue | 实施计划证据（PLAN.md） |
| --- | --- | --- | --- | --- | --- | --- |
| `m1.3-thread-settle-launch` | D1 | `track:flow` | ✅ 已验落地 | 线程 Settled 收尾全链路与原子首发受理（[架构规范](docs/architecture/02-runtime-and-providers.md#执行与恢复契约)） | [#62](https://github.com/cacayue/workloom/issues/62)、[#63](https://github.com/cacayue/workloom/issues/63) | [#62 thread-settle](docs/dev-plan/archive/2026-11-29-issue-62-thread-settle/PLAN.md)、[#63 draft-thread-launch](docs/dev-plan/archive/2026-11-29-issue-63-draft-thread-launch/PLAN.md) |
| `m1.3-draft-reuse` | D2 | `track:flow` | 📋 待开工 | 新建对话草稿复用、原位晋升与按项目整理侧边栏（[架构规范](docs/architecture/03-workbench-and-tools.md#一个-thread两种布局)） | [#63](https://github.com/cacayue/workloom/issues/63)、[#73](https://github.com/cacayue/workloom/issues/73) | [#63 draft-thread-launch](docs/dev-plan/archive/2026-11-29-issue-63-draft-thread-launch/PLAN.md) |
| `m1.3-scratch-isolation` | D3 | `track:foundation` | ✅ 已验落地 | 通用对话 `<stateDir>/scratch` 独立非 Git 目录隔离（[架构规范](docs/architecture/02-runtime-and-providers.md#项目选择与执行绑定)） | [#63](https://github.com/cacayue/workloom/issues/63) | [#63 draft-thread-launch](docs/dev-plan/archive/2026-11-29-issue-63-draft-thread-launch/PLAN.md) |
| `m1.3-provider-approval-policy` | D1 | `track:foundation` | ✅ 已验落地 | 统一权限策略裁决、人机审批回路与可信宿主指令通道（[架构规范](docs/architecture/02-runtime-and-providers.md#能力协商)） | [#76](https://github.com/cacayue/workloom/issues/76)、[#77](https://github.com/cacayue/workloom/issues/77)、[#78](https://github.com/cacayue/workloom/issues/78)、[#79](https://github.com/cacayue/workloom/issues/79) | [#76 provider-policy-live-stream](docs/dev-plan/archive/2026-11-29-issue-76-provider-policy-live-stream/PLAN.md) |
| `m1.3-sse-live-stream` | D1 | `track:foundation` | ✅ 已验落地 | 单向 SSE 实时对话流、思考链路与系统通知（[架构规范](docs/architecture/02-runtime-and-providers.md#执行与恢复契约)） | [#76](https://github.com/cacayue/workloom/issues/76)、[#80](https://github.com/cacayue/workloom/issues/80)、[#81](https://github.com/cacayue/workloom/issues/81) | [#76 provider-policy-live-stream](docs/dev-plan/archive/2026-11-29-issue-76-provider-policy-live-stream/PLAN.md) |
| `m1.3-conversation-baseline` | D1 | `track:foundation` | 🔵 待验收 | P0 对话底债清零（思考强度热切、时间线轻量元数据投影、结构化问答卡片）（[架构规范](docs/decisions/0011-conversation-timeline-hot-switch-and-attachments.md)） | [#92](https://github.com/cacayue/workloom/issues/92)、[#93](https://github.com/cacayue/workloom/issues/93)、[#94](https://github.com/cacayue/workloom/issues/94)、[#95](https://github.com/cacayue/workloom/issues/95) | [#92 conversation-baseline-and-m1-4](docs/dev-plan/active/2026-11-29-issue-92-conversation-baseline-and-m1-4/PLAN.md) (active) |
| `m1.3-pi-driver` | D1 | `track:foundation` | 🟠 待拆票 | Pi 原生 Provider Driver 接入与真实回合闭环（[架构规范](docs/architecture/02-runtime-and-providers.md#agent-接入采用-t3-code-的多驱动路线)） | `[待拆票]` | — |
| `m1.3-tool-timeline` | D2 | `track:flow` | ✅ 已验落地 | 语义化工具调用归一化与单行工具时间线读回（[架构规范](docs/architecture/03-workbench-and-tools.md#工具结果契约)） | [#82](https://github.com/cacayue/workloom/issues/82) | — |
| `m1.3-workbench-tools` | D2 | `track:flow` | 🟠 待拆票 | 工作台底部终端与基础文件读写结果入口（[架构规范](docs/architecture/03-workbench-and-tools.md#工具结果契约)） | `[待拆票]` | — |

### M1.4 · 对话体验跃升（undefined · 已验 0/4）

| 能力槽 ID | 领域 | 轨道 | 状态 | 能力说明与架构契约 | 关联 Issue | 实施计划证据（PLAN.md） |
| --- | --- | --- | --- | --- | --- | --- |
| `m1.4-tiptap-composer` | D2 | `track:flow` | 🟠 待拆票 | 轻量 Tiptap 输入底座、@文件与 /斜杠原子胶囊及大粘贴转附件（[架构规范](docs/decisions/0011-conversation-timeline-hot-switch-and-attachments.md)） | `[待拆票]` | — |
| `m1.4-attachments-v1` | D1 | `track:foundation` | 🟠 待拆票 | 两阶段资产上传通道、attachments[] 引用契约与图片/文本附件透传（[架构规范](docs/decisions/0011-conversation-timeline-hot-switch-and-attachments.md)） | `[待拆票]` | — |
| `m1.4-steer-and-queue` | D1 | `track:flow` | 🟠 待拆票 | Codex 原生 Steer、运行中默认 Steer 三边界规则与待发 Queue 队列管理（[架构规范](docs/decisions/0011-conversation-timeline-hot-switch-and-attachments.md)） | `[待拆票]` | — |
| `m1.4-stream-ergonomics` | D2 | `track:flow` | 🟠 待拆票 | 对话流消息/代码块复制、语法高亮、超长输出折叠与滚动回底锚定（[架构规范](docs/architecture/03-workbench-and-tools.md#工具结果契约)） | `[待拆票]` | — |

### M2.1 · 领域知识库与中文检索反链（Next · 已验 0/2）

| 能力槽 ID | 领域 | 轨道 | 状态 | 能力说明与架构契约 | 关联 Issue | 实施计划证据（PLAN.md） |
| --- | --- | --- | --- | --- | --- | --- |
| `m2.1-doc-panel` | D2 | `track:flow` | 🟠 待拆票 | 领域知识库三栏面板（目录搜索 · 预览/源码/Diff · 出链/反链）（[架构规范](docs/architecture/03-workbench-and-tools.md#文档编辑与索引面板)） | `[待拆票]` | — |
| `m2.1-fts5-backlinks` | D4 | `track:foundation` | ⏸ 已挂起 | Markdown 双向链接、中文 FTS5 索引与零审批重建（[架构规范](docs/architecture/07-knowledge-memory.md#索引双链与按需检索)） | [#6](https://github.com/cacayue/workloom/issues/6) | — |

### M2.2 · 项目画像与代码图谱感知（Next · 已验 0/3）

| 能力槽 ID | 领域 | 轨道 | 状态 | 能力说明与架构契约 | 关联 Issue | 实施计划证据（PLAN.md） |
| --- | --- | --- | --- | --- | --- | --- |
| `m2.2-project-bootstrap` | D3 | `track:flow` | 🟠 待拆票 | 带来源静态项目画像扫描、规则绑定与一键 Bootstrap（[架构规范](docs/architecture/03-workbench-and-tools.md#项目分析与一键启动bootstrap)） | `[待拆票]` | — |
| `m2.2-run-adoption` | D1 | `track:foundation` | 🟠 待拆票 | Run 本次任务采用记录与基础 Skill 按任务挂载（[架构规范](docs/architecture/02-runtime-and-providers.md#本次任务采用记录)） | `[待拆票]` | — |
| `m2.2-graphify-intel` | D4 | `track:foundation` | ⏸ 已挂起 | Graphify 代码图谱单仓只读 CLI 与源码关系定位（[架构规范](docs/architecture/06-code-intelligence.md#接入验收)） | [#8](https://github.com/cacayue/workloom/issues/8) | — |

### M3.1 · 可选研发流与项目管理工作台（Later · 已验 0/5）

| 能力槽 ID | 领域 | 轨道 | 状态 | 能力说明与架构契约 | 关联 Issue | 实施计划证据（PLAN.md） |
| --- | --- | --- | --- | --- | --- | --- |
| `m3.1-plugin-assembly` | D2 | `track:foundation` | 🟠 待拆票 | 启动时可选工作台插件装配骨架（[架构规范](docs/architecture/03-workbench-and-tools.md#核心始终可用工作台按需装配)） | `[待拆票]` | — |
| `m3.1-stage-flow-gates` | D1 | `track:flow` | 🟠 待拆票 | Thread 内可选研发阶段动作、结构化决策卡与 Dev 证据门禁（[架构规范](docs/architecture/02-runtime-and-providers.md#研发工作台中的开发流程)） | `[待拆票]` | — |
| `m3.1-parallel-worktrees` | D3 | `track:foundation` | 🟠 待拆票 | 并行写任务独立 Worktree 派发隔离（[架构规范](docs/architecture/02-runtime-and-providers.md#项目选择与执行绑定)） | `[待拆票]` | — |
| `m3.1-knowledge-matching` | D4 | `track:flow` | 🟠 待拆票 | 项目知识与全局经验库两层隔离及按画像匹配（[架构规范](docs/architecture/07-knowledge-memory.md#两层知识与存储作用域)） | `[待拆票]` | — |
| `m3.1-pm-inbox` | D5 | `track:flow` | ⏸ 已挂起 | 本地任务台账、GitHub 可选适配、目标清单与待我处理聚合（[架构规范](docs/architecture/05-project-management.md#目标清单与待我处理)） | [#7](https://github.com/cacayue/workloom/issues/7) | — |

### M4.1 · UX/UI 批注画布与测试验收（Later · 已验 0/2）

| 能力槽 ID | 领域 | 轨道 | 状态 | 能力说明与架构契约 | 关联 Issue | 实施计划证据（PLAN.md） |
| --- | --- | --- | --- | --- | --- | --- |
| `m4.1-split-canvas` | D2 | `track:flow` | 🟠 待拆票 | 顶部 [对话 \| 画布] 双布局切换与组件上下文注入（[架构规范](docs/architecture/03-workbench-and-tools.md#一个-thread两种布局)） | `[待拆票]` | — |
| `m4.1-code-canvas-verify` | D6 | `track:flow` | 🟠 待拆票 | 原型/Storybook/实页三源多点批注、DesignLinter 与 Playwright 验收视图（[架构规范](docs/architecture/03-workbench-and-tools.md#测试与验收视图)） | `[待拆票]` | — |

### Governance · 工程协议、质量门禁与进度治理（持续轨道 · 已验 2/3）

| 能力槽 ID | 领域 | 轨道 | 状态 | 能力说明与架构契约 | 关联 Issue | 实施计划证据（PLAN.md） |
| --- | --- | --- | --- | --- | --- | --- |
| `gov-progress-roadmap` | D6 | `track:foundation` | ✅ 已验落地 | 体验里程碑进度投影、一键归档与二维 Roadmap 账本（[架构规范](docs/handbook/workflows/issue-driven-development.md)） | [#50](https://github.com/cacayue/workloom/issues/50)、[#70](https://github.com/cacayue/workloom/issues/70)、[#72](https://github.com/cacayue/workloom/issues/72) | [#50 progress-governance](docs/dev-plan/archive/2026-11-27-issue-50-progress-governance/PLAN.md) |
| `gov-flow-protocol` | D6 | `track:foundation` | ✅ 已验落地 | pnpm flow 轨道探针、增量快检、Git Hooks 与四层 Agent 协议（[架构规范](docs/handbook/workflows/issue-driven-development.md)） | [#64](https://github.com/cacayue/workloom/issues/64)、[#65](https://github.com/cacayue/workloom/issues/65) | [#64 unix-flow-and-fast-gates](docs/dev-plan/archive/2026-11-29-issue-64-unix-flow-and-fast-gates/PLAN.md)、[#65 four-layer-agent-protocol](docs/dev-plan/archive/2026-11-29-issue-65-four-layer-agent-protocol/PLAN.md) |
| `gov-quality-guidelines` | D6 | `track:foundation` | 📋 待开工 | 根 AGENTS 推进准则与重构量化质量指标约束（[架构规范](docs/handbook/standards/engineering-and-writing.md)） | [#24](https://github.com/cacayue/workloom/issues/24)、[#41](https://github.com/cacayue/workloom/issues/41) | — |

<!-- auto:end -->

[当前进度](PROGRESS.md) · [目标架构](docs/architecture/README.md) · [计划索引](docs/dev-plan/README.md) · [延迟事项](TODOS.md)
