# 03 工作台、插件与工具呈现

本文从用户任务出发，串联工作台从**入口 → 操作 → 返回**的交互与系统边界，并严格区分**当前实页已接线**、**Storybook 离线样稿（含 Design-Only）**、**目标规划（M1.8 / Later）**以及**实装与规划快捷键**。视觉尺寸、Loom Atelier 双主题（`Loom Obsidian` / `Loom Vellum`）与令牌契约唯一维护于 [DESIGN.md](../../ui-design/DESIGN.md)，场景与签字边界见 [ui-design/README.md](../../ui-design/README.md)。
[返回总览](README.md) · [前端总览](../../apps/desktop/src/DOCUMENTATION.md)。

## 实页、样稿与规划分界

判断是否已上线以 [workbench-shell.tsx](../../apps/desktop/src/components/workbench/workbench-shell.tsx) 与 [router.tsx](../../apps/desktop/src/router.tsx) 为准，不得由 Story 存在推定已接线或已获批准：

| 区域 / 能力 | 当前状态 | 入口与权威依据 |
| --- | --- | --- |
| **主工作台壳、侧栏项目/线程、分支与清理** | **实页已接线**（M1.2–M1.6.1） | `/` 路由；[workbench-shell.tsx](../../apps/desktop/src/components/workbench/workbench-shell.tsx) · [产品 · 项目与工作树](../product/README.md#项目与工作树) |
| **对话流、Tiptap Composer、排队/插话、附件、引用、查找与分叉** | **实页已接线**（M1.4–M1.6） | [Threads.tsx](../../apps/desktop/src/features/thread/Threads.tsx) · [composer.tsx](../../apps/desktop/src/features/thread/composer.tsx) · [产品 · 准备消息与发送](../product/README.md#准备消息) |
| **右侧检查器（文件预览/源码只读、逐轮与工作区 Diff）** | **实页已接线**（M1.5） | [inspector-panel.tsx](../../apps/desktop/src/features/inspector/inspector-panel.tsx) · [产品 · 检查工作](../product/README.md#检查工作) |
| **成员协作工作台（任务行、宽屏浮卡/分栏与窄屏切换、待办入口）** | **实页已接线**（M1.7，含已记录差距） | [delegation-workbench.tsx](../../apps/desktop/src/components/workbench/delegation-workbench.tsx) · [界面地图 · 成员协作](../../ui-design/README.md#成员协作) |
| **设置中心、提供方实例登录/探测、用量弹窗、存储诊断** | **实页已接线**（M1.5–M1.6.1） | [workbench-settings.tsx](../../apps/desktop/src/components/workbench/workbench-settings.tsx) · [usage-dialog.tsx](../../apps/desktop/src/features/usage/usage-dialog.tsx) |
| **同构组件/工作台 Story** | **离线评审样稿**（复用产品组件） | `apps/desktop/src/{components,features,stories/workbench}/**/*.stories.tsx`；用于签字与 `pnpm ui:inspect` |
| **PM 看板、知识库、PR 视图、设计画布、终端/工具抽屉** | **Design-Only 样稿 / Later 规划**（未接真实路由） | `apps/desktop/src/stories/design-only/*`；见 [Later-Workbench](../milestones/Later-Workbench.md) · [Later-Knowledge](../milestones/Later-Knowledge.md) · [Later-Canvas-Collab](../milestones/Later-Canvas-Collab.md) |
| **执行预设、Crew、输入区点名与实际采用（M1.8 + M1.9 R3/R5/R6）** | **实页已接线（M1.8 `shipped`；F5-B 底稿实页已接线；M1.9 R6 补齐 Crew CRUD）** | [managed-conversation.tsx](../../apps/desktop/src/components/workbench/managed-conversation.tsx) · [execution-team-dialog.tsx](../../apps/desktop/src/components/workbench/execution-team-dialog.tsx) · [crew-modal.tsx](../../apps/desktop/src/components/workbench/crew-modal.tsx) · [crew-editor-view.tsx](../../apps/desktop/src/components/workbench/crew-editor-view.tsx) · [selected-crew-card.tsx](../../apps/desktop/src/components/workbench/selected-crew-card.tsx) · [M1.8](../milestones/M1.8.md) |

## 从入口到返回：现行用户任务闭环

| 用户任务 | 入口 | 执行与状态归属 | 返回路径与防串写约束 |
| --- | --- | --- | --- |
| **发起/续聊对话** | 侧栏选项目或「新建对话」→ 底部 Composer | 草稿落 `localStorage`，首发受理后晋升为 Thread；状态归 Host | 切换线程保留最近活跃 `threadViews` 与各草稿；不触发重发 |
| **检查文件与 Diff** | 点击回复中的文件芯片、逐轮变更卡或右上角检查器 | 右栏标签按线程持久化（[right-panel-store.ts](../../apps/desktop/src/stores/right-panel-store.ts)）；内容从 Host 受守卫端点读取 | 关闭检查器或 `Esc`（窄屏浮层）焦点回原触发控件；改绑目录后先取消在途 Diff 再刷新 |
| **跟进成员与处理待办** | 主对话任务行、宽屏成员浮卡或「X 项待办」按钮 | 父子线程各自按 `throughSeq` 订阅；宽屏在父栏处理待办，窄屏进入成员页仅列该成员待办 | 宽屏点关闭回成员浮卡，窄屏点「返回上一对话」；返回后主草稿保留且不被成员输入覆盖 |
| **配置提供方、设置与诊断** | 左下角设置按钮或诊断入口 → 设置模态页 | 实例登录/探测按实例 ID 过滤迟到响应；区分 `settings.get` 与 `settings.reload` | 关闭设置回原对话，回到输入区须重新核对当前所选模型与能力 |

## 快捷键现状与规划分界

以 [workbench-shell.tsx](../../apps/desktop/src/components/workbench/workbench-shell.tsx)、[electron/menus.mts](../../apps/desktop/electron/menus.mts)、[composer.tsx](../../apps/desktop/src/features/thread/composer.tsx) 与 [settings-keybindings-section.tsx](../../apps/desktop/src/components/workbench/settings-keybindings-section.tsx) 为准，明确区分**已实装**与**仅展示/规划**：

| 状态 | 快捷键 | 行为与位置 |
| --- | --- | --- |
| **实页已接线** | `⌘N` / `Ctrl+N` | 新建对话（Web 键盘监听与 Electron 菜单均接线） |
| **实页已接线** | `⌘,` / `Ctrl+,` | 打开设置 |
| **实页已接线** | `⌘B` / `Ctrl+B` | 切换左侧项目/线程侧栏 |
| **实页已接线** | `⌘\` / `Ctrl+\` | 切换右侧检查器面板 |
| **实页已接线** | `⌘F` / `Ctrl+F` | 线程页内查找 |
| **实页已接线** | `⌘⇧E` / `Ctrl+Shift+E` | 切换当前模型推理档位 |
| **实页已接线** | `1–9` / `Enter` / `⇧Enter` / `Esc` | 审批/提问快捷选择、发送/换行、关闭当前浮层并还焦 |
| **仅 Electron 原生菜单** | `Ctrl+W` / `Ctrl+Q` | 关闭窗口（隐藏/保持 Host 运行）与退出 Workloom（停止 Host） |
| **设置页已列但未接线（差距）** | `⌘K` / `Ctrl+K`、`⌘J` / `Ctrl+J` | `settings-keybindings-section.tsx` 列出快速跳转与底部终端，但 `workbench-shell.tsx` 尚未绑定对应命令处理 |
| **目标规划（Later）** | `B / D / K / T / S` 单键、`[ 对话 \| 画布 ]` 切换 | 未来工作台与画布回嵌阶段的 Surface 快捷切换（[Later-Workbench](../milestones/Later-Workbench.md) / [Later-Canvas-Collab](../milestones/Later-Canvas-Collab.md)） |

## 一个 Thread，两种布局

- **当前实现（As-Is）**：单一对话布局（`44px` 图标轨 + 可折叠项目/线程侧栏 + 顶栏上下文 + 主对话/成员协作区 + 右侧可拖拽文件与 Diff 检查器；宽屏 `>=1200px` 保留侧栏开合偏好，`1024–1199px` 打开检查器时临时收起侧栏，允许手动展开，`768–1023px` 检查器为浮层，窄屏 `<768px` 侧栏与检查器均为全高抽屉且背景 `inert`）。成员详情分栏当前为固定比例（`42%` / `max-w-[680px]`），**不同于可拖拽的文件检查器，目前不支持拖拽调宽**。
- **目标架构（Later Canvas-Collab）**：同一 Thread 在启用 UI/UX 工作台后支持原地切换 `[ 对话 | 画布 ]` 双布局（共享草稿、Thread 身份与运行状态，不新建 Thread 或 Run），画布由独立 `design-studio` 经 `WorkloomThreadStudioAdapter` 回嵌，详见 [10 UI 设计画布](10-ui-design-canvas.md#单缝回嵌studiohostadapter)。对话本身不设顶栏多标签；文档、Diff、预览等辅助对象多标签留在右侧检查器/Surface 或独立知识空间。

### Composer 只编辑对话输入

采用 Tiptap/ProseMirror 承载结构化对话输入，普通文本与胶囊共同属于草稿，点选补全不自动发送或启动 Run。Composer 不编辑项目 Markdown 正文，也不把 ProseMirror 结构写入知识文件。

- **M1.6 已交付（统一输入与独立执行）**：
  - `@文件`、上传附件（两阶段上传后才可发送）与从侧栏复制的线程引用（[m1.5-thread-reference-chips.md](../work/m1.5-thread-reference-chips.md)）：仅提供材料，消费时由 Host 重验同项目/同工作树权限；手输地址仅作文本。
  - `/命令`：区分本地界面动作（如 `/clear`、`/model`，不启动 Run）与驱动原生命令（按真实回执反馈）。
  - `$技能`：按当前实例与 checkout 展示[原生可用技能](02-runtime-and-providers.md#skill-发现与多级目录对齐)；选中不代表模型已采用。切换目标后须重验附件、引用与技能有效性。
- **M1.7 / M1.8 / M1.9 R3 已交付（统一 4 类 `@` 执行点名胶囊）**：协作启用时，主输入区（`ConnectedComposer`）的 `@` 菜单将文件与执行对象分组，统一以内联胶囊承载 `preset`（执行预设）、`crew`（常用组合）、`child_thread`（已有子线程续问）与 `target`（裸模型目标）四类点名（以 `promptFragments` 为单真值，不再保留早期顶部独立 `@Agent` 横幅；裸模型 `target` 仅指定实例与模型，不改主线程默认值；成员子会话不提供此选择）。手输名字或引用正文中的同名文本不具备派发权。
- **Later 目标**：补齐 `[[文档双链`（Later Knowledge）与 `@Node` 画布选区胶囊（Later Canvas-Collab）。

## 对话内的阶段动作与从原线程派发开发

普通对话默认直接执行，不要求先建研发流程或 PM 条目。

### 从原线程派发开发

*（M1.8 已交付 `shipped`，长路径实机与体验终审承接 [A2](../milestones/A2.md) · M1.9 R3/R5/R6 已收口统一 4 类 `@` 胶囊、Crew 弹窗拆层与 Crew 增删改全流程；F5-B 在单人和协作主对话中复用同一份底稿）*

- **右侧悬浮窗**：宽屏从成员列表上方、窄屏从顶栏打开[工作底稿](09-collaboration.md#共享工作底稿)，无成员时也可用。署名标识整理人，点对话名在段下核对输入类型、原文与时间，已替代决定默认折叠；更正仍通过对话。**已选 Crew 纯只读展示区**（[selected-crew-card.tsx](../../apps/desktop/src/components/workbench/selected-crew-card.tsx)）——仅在用户确认选择 Crew 或临时混搭后出现，只保留组合名、已选人数、成员名称（及异常文本标记），删除模型、状态徽章与重复说明，无任何按钮、`×`、编辑、展开、跳转或悬浮/点击动作；未选择时不占位，窄屏一致且原有成员业务入口独立保留。
- **输入区预设与 Crew 统一居中弹窗**：在 `UnifiedComposer` 左下角附件回形针紧右侧提供团队按钮（主线程起步与对话均可用，原附件功能不变），点击打开视口水平垂直居中、随内容自适应高度并限高内滚的统一模态（[execution-team-dialog.tsx](../../apps/desktop/src/components/workbench/execution-team-dialog.tsx)），通过单一 `GET /api/presets/catalog` 快照与按需 `getCrew` 驱动默认自动聚焦搜索的预设与 Crew 列表：预设每行突出当前语境主动作（起步态用于主线程、对话态插入引用），编辑/复制新建及删除收于更多菜单；Crew 列表（[crew-modal.tsx](../../apps/desktop/src/components/workbench/crew-modal.tsx)）顶部提供直接「新建 Crew」入口，正常行主动作「插入 @Crew」、含失效成员行主动作「查看并修复」，次动作「仅本次调整」与底部「自由选人」支持不改动原组合的临时混搭并按需另存，`…` 更多菜单提供编辑与删除 Crew；统一编辑器（[crew-editor-view.tsx](../../apps/desktop/src/components/workbench/crew-editor-view.tsx)）支持失效成员原位「替换」（跳转新建预设时保留当前编辑草稿并返回原现场），删除采用互斥确认态（删除后同步清理草稿临时混搭并保留红色失效胶囊阻断发送）；所有子视图与确认均在同一居中弹窗内切换，取消编辑保留原选择，不在右侧或顶部放置选择器或重复入口。
- **本条消息点名**：用 `@` 选择对象，消息通过 `promptFragments` 携带类型和稳定 ID，不从普通文本猜人。预设（`preset`）指向新子线程，Crew（`crew`）提供候选组合，[已有子线程](09-delegation.md#成员索引与复用)（`child_thread`）指向续问，裸模型目标（`target`）指定单次实例与模型。引用交给父 Agent 结合用户要求处理，不直接执行、不绑定后续轮次。用户也可用[预设](09-delegation.md#执行预设与计划派发)开主线程。
- **自主分工**：不点名也能直接说目标。父 Agent 在授权范围内决定是否委派、找谁和何时复核。确认计划不等于批准开发；授权后沿用对话和现有委派能力，不设专门派发弹窗或流程按钮。
- **M1.9 目标**：在主/子线程内原地切换执行者，明示生效轮次、原生会话是否复用与重选缺项（见 [02 任务恢复与上下文选择](02-runtime-and-providers.md#任务恢复与上下文选择)）。

## 核心始终可用，工作台按需装配

*（Later Workbench 目标架构 · 依据 [ADR 0004](../decisions/0004-optional-plugin-composition.md)，当前尚未实现插件配置骨架与装配 UI）*

| 模块 | 启用后贡献的能力 | 未启用时的表现（Non-Goals） |
| --- | --- | --- |
| UI/UX 工作台 | Thread 内回嵌 `design-studio` 画布与 PNG 对比 | 隐藏画布切换入口；普通对话与检查器照常可用 |
| 研发工作台 | 按显式选择启动轻量或标准研发流程、测试与验收聚合视图 | 普通对话直接执行，不创建阶段门禁 |
| 项目管理 | 目标清单、待我处理（Blocked/Review）与来源适配器 | 不提供聚合看板或远端回写；普通 Markdown 与本地脚本照常可用 |

核心拥有基础界面、Thread、Run、运行权限、恢复、历史与审计。受信任插件声明 ID、依赖与贡献能力并在 Host 注册，通过显式类型化扩展点接入，不得拦截核心裁决或靠 Skill 文字扩权。工具权限始终取交集：**用户权限 ∩ 项目范围 ∩ 本次授权 ∩ Provider 实际约束**。

### 启停配置在 Host 重启后生效

*（Later Workbench 目标架构）*

1. 保存期望配置并显示「待重启」，保留当前生效能力；
2. 存在活跃 Run 时提示重启影响，保存配置不自动重启 Host；
3. 重启 Host 后按依赖装配并通过 Effect 作用域成对释放，向客户端公布生效/停用/失败模块；
4. 可选插件装配失败只禁用受影响模块，不阻断核心；停用后保留既有会话、历史引用与成果。首版不引入热替换、在线插件市场或任意第三方代码加载。

## 按任务动作选择默认 Skill

*（Later Workbench / M1.8 方法组合目标；本仓开发期已有 `.agents/skills/` 资产，产品侧工作台自动绑定尚未落地）*

用户按目标发起动作，由工作台清单与项目配置提供默认方法；用户显式选择的兼容 Skill 优先，方法选择不覆盖项目约束、必要检查或真实权限，历史 Run 保留原采用记录。方法按「动词工作方法 + 领域约束 + 场景指引」组合（例如本仓 `build` + `workloom-frontend` / `workloom-host`，独立复核切为 `verify`）。

### Debug 与 Test 如何选择

| 用户意图 | 方法与执行边界 | 可观察结果 |
| --- | --- | --- |
| **Debug：只读定位根因** | 上游方法参考 Matt `diagnosing-bugs` 与 Addy `debugging-and-error-recovery`（溯源见 [08 参考索引](08-references.md#规则方法与检查工具)）；本仓本地采用 [debug 技能](../../.agents/skills/debug/SKILL.md)。先复现、对照正常路径、每次改一变量并核对 `file:line` | 最小反例、根因依据与仍未知项；仅在获修复授权后进入修复与回归 |
| **Test：独立验证行为** | 从验收条件选择已有检查（本仓 `apps/desktop` 永久 4A 无断言套件，核心包按写测授权边界执行 Vitest）。只获验证授权时仅报告结果与盲区 | 绑定候选、实际命令、范围、日志/截图；区分通过、失败与未执行 |
| **Test：研发中新增/变更行为** | 获准范围按测试边界补足能区分新旧行为的检查，修复后重跑受影响项并保留原失败记录 | 当前候选的有效 `EvidenceRef`；验收决定仍由人作出 |

### 从接入项目到复用经验

*（Later Workbench / Knowledge 端到端目标场景）*

完整周期为：**接入项目（静态画像 → 经验匹配 → 确认落地）→ 确定目标与规则 → 设计/实施 → 验证与人工验收 → 将已证实的反例与检查沉淀回项目正文/经验**。未启用可选插件时，普通对话仍可直接完成排查、修改与验证。

## 工具结果契约

| 工具 | 当前状态 | 后端责任与边界 | 前端呈现 |
| --- | --- | --- | --- |
| **命令输出卡** | **实页已接线**（只读） | 归属 Run/Attempt 的命令输出与退出状态 | 对话流内折叠/展开查看；**不是交互终端，不可键入命令** |
| **文件与 Diff 检查器** | **实页已接线** | `workspace-file-guard.ts` 拦截越界与符号链接逃逸；按线程绑定分别计算摘要与单文件补丁 | 右侧检查器预览/源码只读与逐轮/工作区 Diff |
| **生成内容预览（Markdown / Mermaid / 静态 HTML）** | **实页已接线** | 渲染受控；不给前端注入 Host 凭据 | 消息内安全渲染与受限静态预览 |
| **交互终端（PTY）** | **Later 目标** | Host 持有 `node-pty`、cwd、日志限额与单写输入租约 | 底部抽屉/Surface `xterm.js`；隐藏不停止进程 |
| **受控浏览器预览** | **Later 目标** | Playwright/Chromium 绑定代码候选、会话与截图证据 | 可见浏览器面板与动作时间线；不注入源码探针 |
| **文档编辑与索引面板** | **Later Knowledge 目标** | Markdown 保存、写前基线冲突检测、Git 历史与派生 FTS5/反链索引 | 预览 / 轻量源码微调 / Diff 与反链；不走富文本往返 |
| **设计画布与批注** | **Later Canvas-Collab 目标** | 独立 `design-studio` 沙盒画板、PNG 对比与 `design-handoff` 导出 | 回嵌画布三态与 `@Node` 胶囊；不写业务源码 |

工具执行成功与业务验收通过严格分离（[INV-05](README.md#全局架构公理architectural-invariants)）。

## 测试与验收视图

*（[Later Canvas-Collab](../milestones/Later-Canvas-Collab.md) / Later Workbench 目标架构，尚未实现）*

未来工作台按验收条件聚合 `EvidenceRef`（Playwright/Chromium 可见浏览器验证、脱敏后的 API 契约检查、交接包 `previews/*.png` 与实页截图的视觉对比），分别展示[执行状态、检查结论、当前适用性与人的验收决定](02-runtime-and-providers.md#检查复用现有工具执行)，每份材料可回到原检查记录、产物与范围；评论沿用[既有锚点契约](04-collaboration.md#评论如何锚定)，聚合视图不另设 Dev 完成门禁。

### 验收视图最小判定表

| 判定场景 | 最小判定规则 | 严禁越界推断 |
| --- | --- | --- |
| **API 检查 vs UI 验收** | 视觉对比仅辅助人判断，需标明交接包版本、代码候选、视口、主题与页面状态 | **缺少浏览器证据时，严禁用 API 结果替代 UI 通过**；不凭视觉相似度自动验收 |
| **自由探索 vs 断言测试** | 浏览器自由探索与带断言的正式测试分别标识；按场景留存必要材料，不强制全程录屏 | 截图（状态）、录屏（交互）、trace（回看）与状态图（预期转换）**均不能单独证明断言通过** |
| **逐条件绑定候选与证据** | 每条验收条件引用原文，列出操作入口、前提、预期结果、实际检查与 `CandidateRef`、当前结论及原始 `EvidenceRef`；规则页、普通 Thread 与待我处理读取同一记录 | 局部检查只支持对应范围；**缺项单列，严禁用其他条件的通过结果填补** |
| **跳过 / 删除断言 / 扩大忽略** | 验收材料同附本任务的测试与检查配置 Diff，显式标出删除断言、跳过用例与扩大忽略范围等变化 | **严禁以“新检查通过”掩盖判定条件削弱** |
| **采集缺失 / 缺失证据** | 业务规则 Diff、测试配置 Diff 或检查产物无法采集时如实显示缺项 | **缺失证据严禁靠人工签字伪装为已验证** |
| **候选变化** | 代码或交付候选变化后保留原结论、原 `CandidateRef` 及适用范围说明，提示受影响条件重判 | **严禁把旧候选的通过或签字冒充新候选结论** |

人工可在视图中记录验收通过、退回及原因（关联候选、验收条件、`EvidenceRef`、实际主体与时间；视觉分层遵循 [DESIGN.md §6.3](../../ui-design/DESIGN.md#63-阻塞级审批卡决策卡与验收证据卡30-秒拍板协议)），并自动折叠附带本任务的[业务规则变更 Diff](07-knowledge-memory.md#业务规则变更-diff-随任务验收)与测试配置 Diff（回滚复用 Git）。正文保存后立即可读并触发索引刷新，业务效力依相应决定与适用范围判定（并非保存即生效），卡片确认亦不决定业务效力；人工签字不自动触发合并、发布或关闭工作项，也不作为所有普通对话的必填表单。

## 项目分析与一键启动（Bootstrap）

*（Later Workbench / Knowledge 目标架构；`workloom init` 为目标概念名，当前无此可执行命令）*

### 1. 静态画像扫描：Host 本地，0 模型 Token

导入新/老项目时，Host 在授权范围内读取清单、脚本定义、文档入口、`AGENTS.md`、Git 活跃度与可选 CodeGraph 骨架（不执行脚本、不调用模型、排除凭据与依赖目录），产出存于派生缓存的《项目画像》；保证对存量脏工作区零侵入写入。

### 2. 经验匹配与人机确认落地

Host 筛选画像与获准经验后交由 Agent 输出《快速启动方案》（单独计模型用量），经[结构化决策卡片](02-runtime-and-providers.md#结构化决策卡片)确认后，才在授权内写入轻量配置、初始化索引与挂载已安装兼容 Skill；插件启停仍待 Host 重启生效。

### 项目绑定配置

区分三层事实，不把“发现脚本”冒充“能力已验证”：
1. **扫描画像**：派生缓存，随来源变化重扫；
2. **项目绑定**（目标配置如 `workloom.config.json`，不含凭据明文）：记录 `target`、`ruleRefs`/`criteriaRefs`、`skillRef`、`definitionRef`、`entrypointRef`、`requires`、`resultContract`；
3. **本次采用记录**：随 Run 保留历史依据（见 [02 本次任务采用记录](02-runtime-and-providers.md#本次任务采用记录)）。

## 设计编辑器边界

*（Later Canvas-Collab 目标架构，尚未实现 · 依据 [ADR 0022](../decisions/0022-unix-ui-design-canvas-and-handoff-boundary.md) 部分取代 [ADR 0005](../decisions/0005-code-as-canvas.md)）*

画布本体、三态交互、交接包契约与安全护栏唯一维护于 [10 UI 设计画布](10-ui-design-canvas.md)。本节仅声明工作台回嵌与开发交接边界：
- **回嵌**：`design-studio` 经 `WorkloomThreadStudioAdapter` 嵌入 `[ 对话 | 画布 ]`，批注以 `#1..#N` 及 Tiptap `@Node` 胶囊进入下方草稿，走 Host 现有输入队列与审计；Agent 只写设计工作区，不触碰生产源码。
- **交接与 DesignLinter 归位**：签字导出单次冻结的 `design-handoff/<feature>/` 交接包后，开发侧按现行 [ADR 0015](../decisions/0015-ui-engineering-contract-and-isomorphic-storybook.md)（`DESIGN.md` → `pnpm tokens:sync`/`tokens:check` → 同构 Story）与 [ADR 0012](../decisions/0012-desktop-verification-without-test-suite.md)（4A）落地。DesignLinter（Workloom 侧即 desktop 静态护栏 C14–C19 与 `tokens:check`）归属开发侧检查，不再作为画布内门禁。
- **已退役的旧设计**：ADR 0005 时期的「原型 | 画廊 | 实页」三源实时切换、生产 DOM Inspector / SourceMap 探针、AST 生产属性直写及画布内 Lint 0 门禁均已取消。
