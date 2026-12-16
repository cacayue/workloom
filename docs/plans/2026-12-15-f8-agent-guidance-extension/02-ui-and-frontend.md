# 界面地图与前端工程

[返回 F8 扩展计划](PLAN.md) · 第二批桌面部分。以[十组用户动作](01-knowledge-and-product.md#f8-b-十组用户动作)为入口。用“点诊断后去哪里”查 UI，用“为什么两处健康状态不同”查前端，两条路径应在同一实际页面会合。

## F8-C 界面地图与设计依据

建议以[设计首页](../../../ui-design/README.md)维护用户理解的区域层级，以[设计规范](../../../ui-design/DESIGN.md)维护视觉、布局和交互约束。复杂区域按[成员协作](../../../ui-design/README.md#成员协作)的写法列代表动作、异常分支、复用组件、Story 和批准范围。组件 API 回源码，主题、字号、间距和焦点颜色回设计 Token，不手抄 React 层级树或复制色表。

### 界面地图怎么读

按用户在工作台中看到的区域组织，先选区域，再选动作。下图是[设计首页](../../../ui-design/README.md)拟呈现的导航层级，不等于路由表或 React 组件树。

```text
工作台
├── 原生窗口与全局导航
├── 侧边栏 → 项目与工作树、线程列表、全局操作
├── 对话工作区 → 时间线与阅读、输入编辑器、附件与引用、排队与插话、审批与提问
├── 成员协作 → 选择成员、观察会话、处理待办、重读结果
├── 检查器 → 文件预览、变更列表、逐轮 Diff
├── 设置中心 → 通用、提供方、工作区、快捷键、系统与存储
├── 用量统计
└── 公共设计系统 → 原语、主题、焦点与动效
```

**打开“成员协作 → 处理待办”后**，先说明谁在等谁、从哪里进入和返回、哪些操作只对用户开放。从该动作回链[产品目录](../../product/README.md)的委派审批规则，不在设计页另写权限表。再列正常、加载、空态、失败和只读等适用状态，注明键盘、焦点和窄屏行为。设计条款解释约束，[PendingDecisions 场景](../../../apps/desktop/src/stories/workbench/delegation-surface.stories.tsx)展示待办，[工作台组件](../../../apps/desktop/src/components/workbench/delegation-workbench.tsx)说明如何复用；签字和接线各自链接工作项。其余区域按相同顺序选取有意义的内容，不设空栏目。

**Agent 接到“正常状态太吵，简化待办区域”时**，先按 [UI 设计指引](../../../.agents/skills/workloom/workloom-ui-design/SKILL.md)查批准范围和待办权限，再从上述入口分流：

- 只改间距：确认信息层级、状态和操作都不变，查相邻组件与原有场景即可，不必通读 Host。
- 改默认折叠或待办入口：沿前端组件核对可见性、焦点和状态来源；交互变化要更新相应 Story 并重新送审。
- 改谁能回答或审批：继续查[成员提问与审批](../../../apps/server/src/runtime/DOCUMENTATION.md#成员提问与审批)及[同号请求反例](../../work/m1.7-f3d-child-decisions.md)。谁能看见与谁能裁决是两个问题；权限未定时暂停该项，交产品负责人确认。

### 各区域的场景入口

审计时 Story 源码与本地构建索引共 37 组、243 个场景，含 10 组公共原语与 11 组 Design-Only。数量是查找范围，不是签字或上线率。实施时按候选版本重新核对名称；下表供作者按动作查漏，不逐区另验。

| 用户看到的区域 | 应关联的入口与场景 | 容易漏掉的判断 |
|---|---|---|
| 原生窗口、工作台与全局导航 | [Desktop Window](../../../apps/desktop/src/components/workbench/desktop-frame.stories.tsx)、[Workspace](../../../apps/desktop/src/components/workbench/workbench.stories.tsx) | Web 与桌面菜单、首焦、前进后退、关窗与退出不同。顶栏是上下文和操作入口，不是多线程标签栏 |
| 侧栏、项目与工作树 | [ProjectLifecycle](../../../apps/desktop/src/components/workbench/project-lifecycle.stories.tsx)、[添加项目](../../../apps/desktop/src/components/workbench/add-project-palette.stories.tsx)、[分支管理](../../../apps/desktop/src/components/workbench/workspace-branch-management.stories.tsx) | 区分本地项目与规划中的 PM 看板；检查占用、无目录、归档和撤回 |
| 对话、输入与待办 | [Conversation](../../../apps/desktop/src/components/workbench/conversation.stories.tsx)、[Composer](../../../apps/desktop/src/features/thread/tiptap-composer.stories.tsx)、[附件](../../../apps/desktop/src/stories/workbench/attachments.stories.tsx)、[队列](../../../apps/desktop/src/stories/workbench/steer-and-queue.stories.tsx) | 草稿、上传失败、排队、插话、审批和多题输入分别由谁操作；键盘与鼠标指向同一对象 |
| 阅读与跨线程导航 | [长对话](../../../apps/desktop/src/stories/workbench/stream-ergonomics.stories.tsx)、[引用](../../../apps/desktop/src/features/thread/thread-reference.stories.tsx) | 输入区增高时末行可见；引用回看有只读边界，返回时位置和焦点可恢复 |
| 成员协作 | [DelegationSurface](../../../apps/desktop/src/stories/workbench/delegation-surface.stories.tsx)、[成员工作台](../../../apps/desktop/src/components/workbench/delegation-workbench.tsx) | 空态、加载、只读、待答、审批、重读、失败与未派发不可混写；托管审批不能照搬普通审批选项 |
| Inspector、文件与 Diff | [检查器](../../../apps/desktop/src/features/inspector/inspector-panel.stories.tsx)、[逐轮 Diff](../../../apps/desktop/src/stories/workbench/thread-diff-inspector.stories.tsx)、[文件链接](../../../apps/desktop/src/components/workbench/inspector-links.stories.tsx) | 区分当前工作区和逐轮变更；窄屏抽屉、文件不可读、重绑后旧响应 |
| 设置、诊断、模型与用量 | [Settings Page](../../../apps/desktop/src/components/workbench/settings-page.stories.tsx)、[模型选择](../../../apps/desktop/src/features/thread/model-picker.stories.tsx)、[Usage](../../../apps/desktop/src/features/usage/usage-panel.stories.tsx) | 诊断进入“系统与存储”，实例管理在“提供方”；按[实际控件](../../../apps/desktop/src/components/workbench/provider-instance-controls.tsx)区分 CLI 引导、Antigravity 登录和单实例刷新。区分检测失败、旧列表和用量未知；同名“重新读取”要标出所在提示 |
| 公共原语与视觉系统 | [基础组件](../../../apps/desktop/src/components/ui/)、[生成样式](../../../apps/desktop/src/styles/tokens.css)、[共享样式](../../../apps/desktop/src/styles/workbench.css) | 告警语义与颜色分开。核对双主题、键盘、焦点返回、窄屏和真实内容增长；生成一致不等于可见性合格 |

### 先修正会把读者带错地方的指引

- **诊断入口**：设计规范 §4 仍描述右侧运行概览，提交 `d9c6c3ca` 已把[诊断操作](../../../apps/desktop/src/components/workbench/workbench-shell.tsx)改到设置的系统分区。[Host Diagnostics](../../../apps/desktop/src/components/workbench/host.stories.tsx)只能证明独立样例存在。核对批准记录后再判断该改设计说明还是实现；规范中已删除的 Provider 页面示例可核对[现行告警用法](../../../apps/desktop/src/components/workbench/managed-conversation.tsx)。
- **失效场景**：[Storybook 操作说明](../../../apps/desktop/.storybook/README.md)、[开发导引](../../../.agents/skills/workloom/guidance/framework/desktop-design-tokens-and-stories.md)与[验证卡](../../../.agents/skills/verify/features/provider-runtime.md)仍引用 `workbench-providers-surface--*`。现有 `workbench-settings-page--providers-failed` 可查检测失败与重试，不能承接详情返回或移除实例后的还焦。逐项核对原动作，有等价路径才替换；否则保留缺口，涉及治理文件的修订另核授权。
- **上线与批准**：Desktop Window、Right Inspector Panel、Thread Diff Inspector 虽列在 Design-Only，却复用了已接线组件。按实际消费关系标明边界，保留旧 Story ID 与历史引用。对照[成员设计签字](../../work/m1.7-f4a-delegation-ui-story-and-signoff.md)和[后续接线](../../work/m1.7-f4b-delegation-ui-wiring-and-4a-verify.md)，分别记录签字稿、修订和实页证据。

**界面核对**：对动作涉及的区域，能找到实际入口、适用条款、代表状态和批准范围；变化涉及交互、布局结构或状态矩阵时，能判断哪些场景要重新送审。既有间距或文案微调未改变语义与交互时，沿用[前端分流](../../../.agents/skills/workloom/workloom-frontend/SKILL.md)。新页面、面板、复杂弹窗或布局重构按[UI 设计流程](../../../.agents/skills/workloom/workloom-ui-design/SKILL.md)先走同构 Story 人工签字。

## F8-D 前端状态与接线

[领域地图](../../architecture/codebase-domain-map.md)将桌面概括为无状态视图，难以解释刷新、切换和断连后的行为。六个 feature 中仅[线程模块](../../../apps/desktop/src/features/thread/DOCUMENTATION.md)有相邻说明。建议用以下分工避免重复维护：

- **领域地图 D7** 回答“这件事该去哪查”，连接 D1 通信、D8 设计和前端总览，不重复写状态转换。
- **拟新增的 `apps/desktop/src/DOCUMENTATION.md`** 回答“哪个值决定画面”。只讲 Web / Electron 装配、路由和跨模块状态归属，接线规范沿用[前端指引](../../../.agents/skills/workloom/workloom-frontend/SKILL.md)。以设置恢复和检查器改绑为例，标出谁写入、谁读取、何时失效和如何恢复。
- **相邻模块说明** 保留具体不变量与反例。跨模块总览链接到它们，不再复制草稿晋升、双流恢复等细节。仅在总览无法解释局部复杂行为时拆篇，不强求每个 feature 对应一份文档。

以下七类情形用来追问“为什么画面和保存结果不同”，只查当前动作涉及的状态。

| 情形 | 应查的持有者和写入点 | 前端作者需要说明的失效或恢复条件 |
|---|---|---|
| 启动和窗口事件 | [应用入口](../../../apps/desktop/src/main.tsx)、[原生桥](../../../apps/desktop/electron/preload.mts)、[任务投影](../../../apps/desktop/electron/tasks.mts) | 区分 Web 与 Electron。IPC、菜单、快捷键如何避免重复处理，Host 重启为何不等于重发消息 |
| 线程导航与编辑 | [路由历史](../../../apps/desktop/src/components/workbench/use-thread-tabs.ts)、[草稿 Store](../../../apps/desktop/src/features/thread/draft-store.ts)、[线程订阅](../../../apps/desktop/src/features/thread/use-thread-stream.ts) | 区分持久化的续发命令和[显式重试](../../../apps/desktop/src/features/thread/use-turn-retry.ts)仅存于组件的未确认命令；切换线程后旧订阅不得继续更新当前画面 |
| 设置与 Provider | [工作台设置](../../../apps/desktop/src/components/workbench/workbench-settings.tsx)、[设置 Query](../../../apps/desktop/src/features/settings/use-settings.ts)、[实例刷新](../../../apps/desktop/src/features/providers/api/queries.ts) | 弹窗目标归本地 Store，保存结果从 Host 读回。查[登录请求](../../../apps/desktop/src/features/providers/api/login.ts)卸载时如何取消、如何忽略迟到响应，以及实例列表和用量缓存何时失效 |
| 项目与目录 | [添加项目](../../../apps/desktop/src/components/workbench/add-project-palette.tsx)、[项目对话框](../../../apps/desktop/src/components/workbench/project-dialogs.tsx) | A 目录响应慢于 B 时按代次与目标排除过期结果；项目和槽位变化后刷新哪些查询 |
| 面板与文件 | [右栏 Store](../../../apps/desktop/src/stores/right-panel-store.ts)、[文件缓存](../../../apps/desktop/src/features/inspector/api/use-workspace-file.ts)、[Diff](../../../apps/desktop/src/features/inspector/diff-review.tsx) | 标签持久化、宽度内存态和内容缓存分开；切换检出后旧补丁不能覆盖新结果 |
| 浮层、焦点与断点 | [工作台壳](../../../apps/desktop/src/components/workbench/workbench-shell.tsx)、[还焦逻辑](../../../apps/desktop/src/components/workbench/use-overlay-focus.ts) | 侧栏与检查器分别在 768、1024px 以下改变交互。800px 与 400px 下 Esc 先退哪层，焦点回到哪里 |
| 用量、语言与主题 | [用量筛选](../../../apps/desktop/src/features/usage/usage-dialog.tsx)、[语言启动](../../../apps/desktop/src/i18n/start.ts)、[UI Store](../../../apps/desktop/src/stores/ui-store.ts)、[原生菜单](../../../apps/desktop/electron/menus.mts) | 本地筛选和服务端汇总分开。首绘偏好与 Host 不同时谁覆盖谁，React 与原生菜单如何保持一致 |

**前端核对**：沿用户动作查实际写入者、消费者和冲突处理位置。非作者能从“旧值又出现了”分辨本地持久化、Query 缓存、订阅投影和 Host 真值，指出该从哪个版本、哪次请求或事件读回。不能只列文件名。

## 需分开处理的产品反例

以下为静态发现和拟复验动作。文档更新只负责说明差异和指向证据。实页取证、产品修复及设计签字由对应工作项承接。

| 发现与证据 | 复验条件与负责人 |
|---|---|
| [多题问答卡](../../../apps/desktop/src/features/thread/runtime-request-card.tsx)的数字键固定取第一道有选项的题，鼠标使用当前题 | 桌面作者优先核对两道选择题：甲选 1，在乙按 2，甲保持原值、乙选中 2。现有第二题为文本的样例不够 |
| [输入框](../../../apps/desktop/src/features/thread/tiptap-composer.tsx)去内环后使用外框聚焦。按基线 Token 计算，`border-strong` 对 `bg-elevated` 的暗、浅色对比分别约 1.46:1、1.47:1，低于设计规范的 3:1 | UI 负责人在两种主题下从键盘进入编辑器，实看内外背景和最终焦点提示，再决定专用样式。静态色对不代表整页测量 |
| 壳与系统页读取同一健康查询，前者检查 error，后者可能使用上次成功的值 | 前端作者用隔离 Host 先在线、重取失败、恢复，同次核对两处状态。不能凭缓存源码认定已经实机复现 |
| [队列操作](../../../apps/desktop/src/features/thread/queue-tray.tsx)未按成员通知来源限制编辑、插话，[Host](../../../apps/server/src/persistence/runtime/queue-store.ts)会拒绝 | 桌面与 Host 作者同查普通消息和通知共存时的动作与冲突提示。保留普通输入原有能力 |
| [中文用量](../../../apps/desktop/src/i18n/thread-controls.ts)把尝试写成执行、费用已知写成已计费；[界面计算](../../../apps/desktop/src/features/usage/usage-metrics.tsx)按尝试和已知费用计数 | 产品与桌面作者用上报、估算、未知三种输入对照双语文案与均值分母；沿用原统计口径 |
