---
type: roadmap
milestone: M1.4
updated_at: 2026-12-02
---

# Workloom 全局路线图（领域 × 体验里程碑）

派生只读视图，由 `pnpm progress:sync` 从 [docs/roadmap.json](docs/roadmap.json)、[任务工作包](docs/plans/README.md) 与 GitHub Issues/Milestones 同源生成；不手写实时完成状态。

<!-- auto:start -->

## 1. 版本周期与成熟度总览

| 阶段 | 定位 | 能力槽完成度 | 待拆票 | 目标闭环摘要 | 本阶段不做（Non-Goals） |
| --- | --- | --- | --- | --- | --- |
| [M1.1 · 用 Codex 完成可恢复对话](docs/architecture/README.md#分阶段交付路线图m1m4) | Shipped | 3 / 3 | 0 | 桌面完成真实只读 Codex 回合；运行中刷新恢复同一 Run、启动次数 = 1；断连待核对后人工解除 | 项目绑定、取消与设计稿工作台重构留 M1.2；插件配置面板、多人实时协作与画布 |
| [M1.2 · 工作台对话体验与项目 Worktree 隔离](docs/architecture/README.md#分阶段交付路线图m1m4) | Shipped | 4 / 4 | 0 | 按设计稿重构工作台外壳、可折叠线程侧栏、多标签顶栏、统一对话流与 Unified Composer；绑定项目与隔离槽位，拒绝失效槽位，取消运行中的 Run | 工具时间线留 M1.3；Pi 与底部终端留 M1.5；知识库/待办/PR/画布入口暂隐藏 |
| [M1.3 · 对话核心硬化与实时交互闭环](docs/architecture/README.md#分阶段交付路线图m1m4) | Shipped | 8 / 10 | 0 | 在项目间切换对话，实时查看回复、审批请求和工具执行结果；支持无锁自动重启恢复与进程清场、工作台简中/英语双语切换、延迟持久化草稿与线程收尾 | 输入升级、附件与运行中补充指令单列 M1.4，不扩容拖慢 M1.3 收口；插件装配留 M3；插件配置面板、多人实时协作与画布 |
| [M1.4 · 对话底座重构与完整交互闭环](docs/decisions/0011-conversation-timeline-hot-switch-and-attachments.md) | Current (Now) | 0 / 8 | 7 | 清理测试 DB 重建对话底座（输入信箱与执行权解耦、统一续跑原语、完整因果时间线、单通道增量流），交付 6 态主按钮（含 ▶ 一键续跑与 500ms 防误触）、运行中 Queue/Steer、Tiptap 富输入与两阶段附件图片渲染、乐观上屏与滚动位置恢复、长回复体验（文件芯片、本轮更改文件 +N/-N 折叠卡、轮次进度轨）、项目常驻与折叠持久化、侧边栏悬停卡/预取/撤回条/右键菜单及全局三层微动效（含尺寸平滑与切主题防闪烁），为后续多 Agent 打牢基础 | 不做多 Agent 编排器、Subagent 与 Workflow（本轮底座预留插槽，留 M2+）；不做 Pi 驱动与跨实例上下文交接实装（留 M1.5，本轮仅预留时间线交接节点）；不做 Checkpoint、Turn Diff、对话/文件回滚、Fork 分支与 Merge Back（留后续独立专题）；不做限流自动定时恢复、Token 压缩开关、Plan 产物卡、暂缓（Snooze）定时唤醒、多条 Stash 与语音输入；不做侧栏 @dnd-kit 拖拽排序/拖放接入、会话内 ⌘F 查找与划词引用浮条（留后续桌面体验专题） |
| [M1.5 · Pi 多驱动与工作台内建工具](docs/architecture/README.md#分阶段交付路线图m1m4) | Next | 0 / 3 | 3 | 用 Pi 完成对话，在工作台查看终端与文件结果 | 插件装配留 M3 |
| [M2.1 · 领域知识库与中文检索反链](docs/architecture/07-knowledge-memory.md#索引双链与按需检索) | Forward Looking | 0 / 2 | 1 | 点亮领域知识库入口，在三栏面板读写文档，以中文检索找回正文并核对反链 | 画像与图谱留 M2.2；不做知识文档富文本往返 |
| [M2.2 · 项目画像与代码图谱感知](docs/architecture/06-code-intelligence.md#接入验收) | Forward Looking | 0 / 3 | 2 | 查看带来源的项目画像，从 Graphify 关系定位源码 | 不引入向量检索；实时协作与插件装配留待 M3 |
| [M3.1 · 可选研发流与项目管理工作台](docs/architecture/05-project-management.md#目标清单与待我处理) | Forward Looking | 0 / 5 | 4 | 点亮项目与待办、Pull requests 与内联决策/验收卡片；启用插件后按需走研发阶段，在目标清单派发、待我处理中验收 | 画布留 M4；强制外置任务文件、插件市场、全局研发门禁 |
| [M4.1 · UX/UI 批注画布与测试验收](docs/architecture/03-workbench-and-tools.md#测试与验收视图) | Forward Looking | 0 / 2 | 2 | 点亮顶部 [对话 \| 画布] 分屏与组件抽屉，从设计批注定位修改，以快照和浏览器证据完成人工验收 | 多人协作留在 M5；多人实时同步房间、在线状态协同、多用户权限体系与分布式运行拆分 |
| [TBD · 待讨论里程碑（桌面体验延伸）](ui-design/DESIGN.md) | Forward Looking | 0 / 2 | 2 | 收录尚未锁定版本的桌面效率与工作台体验延伸项，待后续按真实使用痛点排入正式里程碑 | 不阻塞当前发布里程碑收口；未锁定具体排期前不提前建设专用后端契约 |

## 2. 按里程碑查看功能路线

### Current (Now)

#### M1.4 · 对话底座重构与完整交互闭环

- **[底座] 输入信箱、统一续跑与因果时间线** · Agent 运行与多驱动 · Beta · 🔵 待验收 — 清理旧测试 DB，拆分待发输入信箱（thread_inputs）与单车道 Run（含 queue_state 挂起与出队二次校验），统一 continuation 续跑原语并升级因果时间线账本。 [#189](https://github.com/cacayue/workloom/issues/189) [#191](https://github.com/cacayue/workloom/issues/191) [#192](https://github.com/cacayue/workloom/issues/192) [#193](https://github.com/cacayue/workloom/issues/193) [#194](https://github.com/cacayue/workloom/issues/194)
- **[底座] 单通道增量同步与前端归约层** · Agent 运行与多驱动 · Experimental · 🟠 待拆票 — 合并线程热流与低频状态变更，取消 1s/4s 多路轮询与无效全量历史重读；前端统一纯函数 Reducer、发送后乐观用户消息即时上屏与终态尾帧平滑交接消除闪屏。
- **[底座] 图片与文本附件及消息图片渲染** · Agent 运行与多驱动 · Experimental · 🟠 待拆票 — 两阶段上传图片或文本后随消息发送（支持预览条与未绑定回收），放开消息流受控白名单图片渲染。
- **[功能] 文件与指令胶囊** · 统一对话与工作台 · Experimental · 🟠 待拆票 — Tiptap 富输入支持 @文件 引用、/ 斜杠命令（明确 /clear 等本地命令分流），并将大段粘贴转为文本附件。
- **[功能] 6 态主按钮、队列流控与一键续跑** · Agent 运行与多驱动 · Experimental · 🟠 待拆票 — 单状态机主按钮（含停止落地 500ms 防误触与 ▶ 一键续跑/放行队列）；运行中支持 Steer 与待发队列（编辑、重排、取消、提升），按 Stop 挂起队列不偷跑。
- **[功能] 长回复阅读、文件芯片、更改文件卡与进度轨** · 统一对话与工作台 · Experimental · 🟠 待拆票 — 一键复制消息或代码块、折叠长输出、未读提示、一键回底与切回线程恢复上次滚动位置；正文内联文件渲染为带类型图标的胶囊芯片，回复底部展示本轮已更改文件 +N/-N 折叠卡，左侧提供长对话轮次进度刻度轨。
- **[功能] 项目常驻展示、侧边栏交互与 Worktree 管理** · 统一对话与工作台 · Experimental · 🟠 待拆票 — 空项目常驻侧栏（彩色徽标、折叠态本地持久化、项目右键菜单与顶部接入入口）及顶栏项目面包屑；侧栏浮起选中态、单例共享悬停详情卡、悬停意图预取、收尾/归档底部可撤回提示（Undo）与线程右键菜单（同分支新建、置顶、收尾、重命名、标为未读、筛选、复制、归档/删除），补齐 Composer 内联登记/新建 Worktree。
- **[功能] 全局工作台三层微动效原语层** · 统一对话与工作台 · Experimental · 🟠 待拆票 — 原语层（150–200ms 缓动、Base UI 浮层原点微缩放、grid-template-rows 折叠高度过渡、AnimatedHeight/AnimatedWidth 尺寸平滑原语消除队列条/附件条/主按钮形态切换硬跳与切主题防闪烁 .no-transitions 护栏）、反馈层（主按钮触感缩放、侧栏悬停交叉淡入、完成态微关键帧）与流式内容层（@starting-style 轻上浮入场、运行态柔和扫光）。

### Next

#### M1.5 · Pi 多驱动与工作台内建工具

- **[底座] 使用 Pi 对话** · Agent 运行与多驱动 · Experimental · 🟠 待拆票 — 用 Pi 完成真实对话回合。
- **[底座] 跨实例上下文交接** · Agent 运行与多驱动 · Experimental · 🟠 待拆票 — 跨 Provider 切换时由 Runtime 记录交接状态与回执，在对话流中准确展示待处理、进行中、已交接与失败原因（Phase 2，待后续讨论）。
- **[功能] 终端与文件结果** · 统一对话与工作台 · Experimental · 🟠 待拆票 — 在工作台内查看终端输出和文件变动。

### Forward Looking

#### M2.1 · 领域知识库与中文检索反链

- **[底座] 中文检索与反链** · 知识记忆与代码感知 · Forward Looking · ⏸ 已挂起 — 用中文查找正文并追溯引用。 [#6](https://github.com/cacayue/workloom/issues/6)
- **[功能] 知识库面板** · 知识记忆与代码感知 · Forward Looking · 🟠 待拆票 — 并排浏览目录、文档和引用关系。

#### M2.2 · 项目画像与代码图谱感知

- **[底座] 任务采用记录** · Agent 运行与多驱动 · Forward Looking · 🟠 待拆票 — 查看本次任务采用的技能和规则。
- **[底座] 代码关系导航** · 知识记忆与代码感知 · Forward Looking · ⏸ 已挂起 — 沿代码关系定位相关源码。 [#8](https://github.com/cacayue/workloom/issues/8)
- **[功能] 识别并启动项目** · 知识记忆与代码感知 · Forward Looking · 🟠 待拆票 — 查看画像来源并一键启动项目。

#### M3.1 · 可选研发流与项目管理工作台

- **[底座] 按需启用工作台** · 统一对话与工作台 · Forward Looking · 🟠 待拆票 — 按项目需要开启额外工具。
- **[底座] 并行开发隔离** · Agent 运行与多驱动 · Forward Looking · 🟠 待拆票 — 同时推进写任务而不覆盖彼此修改。
- **[功能] 阶段决策与验收** · 研发流程与视觉验收 · Forward Looking · 🟠 待拆票 — 在对话内确认阶段决策并核对证据。
- **[功能] 按项目匹配经验** · 知识记忆与代码感知 · Forward Looking · 🟠 待拆票 — 在项目中找到相关知识与全局经验。
- **[功能] 待办聚合** · 研发流程与视觉验收 · Forward Looking · ⏸ 已挂起 — 集中处理需要自己行动的事项。 [#7](https://github.com/cacayue/workloom/issues/7)

#### M4.1 · UX/UI 批注画布与测试验收

- **[功能] 对话与画布切换** · 研发流程与视觉验收 · Forward Looking · 🟠 待拆票 — 从选中的组件直接回到对话。
- **[功能] 多来源视觉验收** · 研发流程与视觉验收 · Forward Looking · 🟠 待拆票 — 在原型、组件样例或实页留下批注并核对结果。

#### TBD · 待讨论里程碑（桌面体验延伸）

- **[功能] 全局命令面板（⌘K）** · 统一对话与工作台 · Forward Looking · 🟠 待拆票 — 聚合活跃/已收尾对话、项目、新建对话与主题/侧栏/Surface 切换，并为后续知识库与待办预留扩展数据源。
- **[功能] 双栏设置弹窗与偏好持久化** · 统一对话与工作台 · Forward Looking · 🟠 待拆票 — 将设置弹窗升级为通用、外观、提供方、快捷键四分区双栏，并在本地持久化侧栏默认分组等工作台偏好。

### Shipped

#### M1.1 · 用 Codex 完成可恢复对话

- **[底座] 恢复运行现场** · Agent 运行与多驱动 · Production-Ready · ✅ 已验落地 — 刷新后接续已有运行，无需重新发起。 [#5](https://github.com/cacayue/workloom/issues/5) [#22](https://github.com/cacayue/workloom/issues/22) [#36](https://github.com/cacayue/workloom/issues/36)
- **[底座] 桌面连接** · 统一对话与工作台 · Production-Ready · ✅ 已验落地 — 从桌面连接宿主并查看会话。 [#35](https://github.com/cacayue/workloom/issues/35) [#43](https://github.com/cacayue/workloom/issues/43)
- **[功能] 使用 Codex 对话** · Agent 运行与多驱动 · Production-Ready · ✅ 已验落地 — 在桌面启动或恢复 Codex 会话。 [#5](https://github.com/cacayue/workloom/issues/5) [#37](https://github.com/cacayue/workloom/issues/37) [#46](https://github.com/cacayue/workloom/issues/46) [#48](https://github.com/cacayue/workloom/issues/48)

#### M1.2 · 工作台对话体验与项目 Worktree 隔离

- **[底座] 双主题工作台** · 统一对话与工作台 · Production-Ready · ✅ 已验落地 — 切换主题、折叠侧栏并管理标签。 [#53](https://github.com/cacayue/workloom/issues/53) [#54](https://github.com/cacayue/workloom/issues/54)
- **[底座] 项目隔离** · Agent 运行与多驱动 · Production-Ready · ✅ 已验落地 — 在项目内选择有效的隔离工作区。 [#55](https://github.com/cacayue/workloom/issues/55)
- **[底座] 中止与命名** · Agent 运行与多驱动 · Production-Ready · ✅ 已验落地 — 取消进行中的回复，按名称找回线程。 [#55](https://github.com/cacayue/workloom/issues/55)
- **[功能] 统一对话输入** · 统一对话与工作台 · Production-Ready · ✅ 已验落地 — 在同一个输入区发起和继续对话。 [#56](https://github.com/cacayue/workloom/issues/56) [#61](https://github.com/cacayue/workloom/issues/61)

#### M1.3 · 对话核心硬化与实时交互闭环

- **[底座] 独立临时对话** · Agent 运行与多驱动 · Beta · ✅ 已验落地 — 临时对话不会写入项目目录。 [#63](https://github.com/cacayue/workloom/issues/63)
- **[底座] 操作审批** · Agent 运行与多驱动 · Beta · ✅ 已验落地 — 确认敏感操作后再继续运行。 [#76](https://github.com/cacayue/workloom/issues/76) [#77](https://github.com/cacayue/workloom/issues/77) [#78](https://github.com/cacayue/workloom/issues/78) [#79](https://github.com/cacayue/workloom/issues/79)
- **[底座] 实时回复** · Agent 运行与多驱动 · Beta · ✅ 已验落地 — 边生成边阅读回复、推理与通知。 [#76](https://github.com/cacayue/workloom/issues/76) [#80](https://github.com/cacayue/workloom/issues/80) [#81](https://github.com/cacayue/workloom/issues/81)
- **[底座] 对话中调整推理** · Agent 运行与多驱动 · Beta · ✅ 已验落地 — 切换思考强度，在时间线内回答结构化问题。 [#92](https://github.com/cacayue/workloom/issues/92) [#93](https://github.com/cacayue/workloom/issues/93) [#94](https://github.com/cacayue/workloom/issues/94) [#95](https://github.com/cacayue/workloom/issues/95)
- **[底座] 无锁重启恢复与进程清场** · Agent 运行与多驱动 · Beta · 🔵 待验收 — 启动屏障自动清场遗留进程，废除待核对硬锁，重启后立即可续聊。 [#151](https://github.com/cacayue/workloom/issues/151) [#152](https://github.com/cacayue/workloom/issues/152) [#153](https://github.com/cacayue/workloom/issues/153) [#154](https://github.com/cacayue/workloom/issues/154) [#181](https://github.com/cacayue/workloom/issues/181) [#182](https://github.com/cacayue/workloom/issues/182) [#183](https://github.com/cacayue/workloom/issues/183)
- **[功能] 可靠首发与收尾** · Agent 运行与多驱动 · Beta · ✅ 已验落地 — 首条消息只受理一次，结束后可继续输入。 [#62](https://github.com/cacayue/workloom/issues/62) [#63](https://github.com/cacayue/workloom/issues/63)
- **[功能] 项目内草稿** · 统一对话与工作台 · Beta · ✅ 已验落地 — 在项目下找回草稿，发送后原位进入会话。 [#63](https://github.com/cacayue/workloom/issues/63) [#73](https://github.com/cacayue/workloom/issues/73)
- **[功能] 工作台双语切换** · 统一对话与工作台 · Beta · 🔵 待验收 — 无刷新热切简体中文与英语，不丢失活跃会话、草稿与焦点。 [#149](https://github.com/cacayue/workloom/issues/149) [#156](https://github.com/cacayue/workloom/issues/156)
- **[功能] 工具时间线** · 统一对话与工作台 · Beta · ✅ 已验落地 — 展开工具记录，查看执行结果。 [#76](https://github.com/cacayue/workloom/issues/76) [#82](https://github.com/cacayue/workloom/issues/82)
- **[功能] 跨项目导航与线程布局** · 统一对话与工作台 · Beta · ✅ 已验落地 — 从顶栏确认当前位置，在侧栏切换项目并继续对话。 [#87](https://github.com/cacayue/workloom/issues/87) [#88](https://github.com/cacayue/workloom/issues/88) [#89](https://github.com/cacayue/workloom/issues/89) [#110](https://github.com/cacayue/workloom/issues/110)

<!-- auto:end -->

[当前进度](PROGRESS.md) · [目标架构](docs/architecture/README.md) · [计划索引](docs/plans/README.md) · [延迟事项](TODOS.md)
