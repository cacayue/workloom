---
owner: apps/desktop/src
last_verified_at: 2026-12-15
recheck_when: main.tsx、router.tsx、workbench-shell.tsx、workbench-settings.tsx、use-conversation-controller.ts、preload.mts 或跨模块缓存与订阅边界变更
---

# 工作台画面由谁决定

## 职责与非职责

[运行详情与原成员定位](features/thread/DOCUMENTATION.md#怎样核对一次发送的桌面耗时)由线程视图维护。查询续页、撤权与返回原消息见[查询边界](../../../docs/architecture/11-observability.md#查询与运行详情)。

先从[用户动作](../../../docs/product/README.md)确认期望，再用[界面地图](../../../ui-design/README.md#界面地图)定位控件。这里解释现行跨模块状态；交互约束看设计，运行终态与写入权限看 Host。

[入口](main.tsx)等待语言初始化，创建 QueryClient，挂载 DesktopWindow 和[路由](router.tsx)。Web 与 Electron 共用 `/` 的 WorkbenchShell；`/threads` 保留有效的 threadId、runId 查询参数转回首页。原生窗口通过[预加载桥](../electron/preload.mts)连接[主进程](../electron/main.mts)，[菜单](../electron/menus.mts)和[任务通知](../electron/tasks.mts)是额外入口。重复跳转先查菜单与页面监听的注册、卸载和目标线程，不能据通知次数推断执行次数。

[工作台外壳](components/workbench/workbench-shell.tsx)统一使用[阅读样式](components/workbench/paper-scale.css)和[交织标志](components/ui/weave.tsx)。悬停截断标题可看全名；在会话行按 Tab 打开详情按钮，Enter 查看，Esc 返回原位。引用选区与返回底部共用阅读区外的固定操作行。

[窗口较矮时](components/workbench/short-window-reading.css)，已有会话和成员追问先给正文、回执和操作行保留高度。长草稿在编辑器内滚动。若工具栏和权限仍放不下，可在输入区下滚或按 Tab 到达，不必滚走正文。新对话沿用原有布局。

[会话顶栏](components/workbench/workbench-top-bar.tsx)按实际栏宽排版。空间不足时，英文[收尾和恢复按钮](features/thread/thread-lifecycle-action.tsx)简写为 Settle 和 Reopen；悬停或用 Tab 聚焦可操作的按钮可查看完整动作和会话名。快捷键提示与设置页共用[按键名称](components/workbench/workbench-shortcuts.ts)。窄窗里再次按切换工作面的快捷键可收起工作面；Tab 在溢出的标签栏内移动时，标签与关闭按钮一起滚入视野。

[历史导航](components/workbench/use-thread-tabs.ts)只记录已到过的历史位置与线程编号，不保存正文或授权。点击前进、后退才核对目标；[准入](features/thread/thread-admission.ts)仅在实际路由与核准快照都匹配时把同一次读取交给[线程订阅](features/thread/use-thread-stream.ts)，包括直接进入和重新查询。侧栏行保留时间节点，沿用双行标题和原位快捷动作。

[侧栏导航](components/workbench/use-sidebar-navigation.ts)在前台输入框就绪后还焦。窄窗点行或在两个已有会话间前进、后退，会收起抽屉；经过新建草稿时仍可连续翻找，关闭抽屉才回到已恢复的草稿选区。核权期间失窗、另选、转去搜索、Tab、Esc 或出现审批时，迟到的编辑器不能夺走焦点。

## 拥有的状态与唯一写入入口

- **窗口、导航与偏好**：[工作台壳](components/workbench/workbench-shell.tsx)组合[线程历史](components/workbench/use-thread-tabs.ts)、抽屉与浮层；[UI Store](stores/ui-store.ts)保存当前设置目标。首绘按[本地语言偏好](i18n/start.ts)和主题启动；Host 的 workbench 快照到达后由壳同步主题、语言和续发偏好。原生菜单语言另查菜单装配。
- **草稿与运行**：Zustand 中的可编辑草稿和未确认续发请求可以跨刷新保存；已受理输入、执行进度与待办来自 Host。切换成员时按子线程重新订阅，不能沿用父级游标。见[线程说明](features/thread/DOCUMENTATION.md)。
- **弹窗与用量**：[用量弹窗](features/usage/usage-dialog.tsx)用局部状态选择范围、实例和线程，Query 获取汇总。[显示指标](features/usage/usage-metrics.tsx)区分尝试和已知费用；平均费用用已知费用次数作分母，缺失时不补零。见[界面叫法](../../../docs/product/glossary.md#界面叫法与实际对象)。

### 设置与连接

[设置容器](components/workbench/workbench-settings.tsx)组合[对话框](components/workbench/settings-shell.tsx)、[五区与损坏横幅](components/workbench/settings-focus.tsx)、[设置 Query](features/settings/use-settings.ts)和实例状态。先看哪个请求完成，再看哪次回调写缓存。[工作台材质](components/workbench/workspace-material.css)仅在设置弹窗挂载期间把 `5px` 模糊从遮罩移到 `#root`（Storybook 为 `#storybook-root`），保留遮罩配色并避免影响同 `chrome="settings"` 的用量面板及其他弹窗。

[窄矮窗的设置](components/workbench/short-window-settings.css)把关闭键移到搜索框旁，保留导航按钮间距。高亮项已经标明当前分区，表单不再重复显示标题。搜索滤掉当前项时标题重新显示，选中结果后才切换表单。

| 症状 | 从哪个动作追查 | 读回点 |
|---|---|---|
| 点重新读取仍是旧配置 | 首次加载失败走 snapshot.refetch → settings.get；损坏横幅和文件正常时的[系统分区](components/workbench/settings-system-section.tsx)都走 onReloadDiagnostic → settings.reload | 后两处重读磁盘。按[服务边界](../../../docs/architecture/codebase-domain-map.md#设置与诊断)核对返回快照与诊断 |
| 保存失败后重读或确认覆盖 | 普通保存、重读、恢复通用默认与确认覆盖共用 useSettings 的 change。当前操作决定错误提示，文件诊断来自快照 | 取消确认不发请求。覆盖失败显示本次错误；成功后检查新快照、文件诊断与备份。重读仍可能返回损坏诊断 |
| 恢复通用默认中途失败 | restoreGeneral 先 resetWorkbench，返回的 continueThreadsAfterRestart 偏离默认时再 update。change 等整段成功才发布返回值 | [设置查询](features/settings/settings-container.tsx)不随弹窗关闭而卸载。失败时等重读磁盘成功后分别核对两项持久值，见[操作后果](../../../docs/product/settings-and-recovery.md) |
| 诊断离线，系统页在线 | 侧栏、系统分区与诊断组件共用 [useHostStatus](features/host/api.ts)。首次待定为 checking，仅查询成功且状态为 ok 才是 online；失败时即使保留旧数据也为 offline | 同一 Host 先在线、重取失败、恢复，同次比较两处和最新请求。独立诊断 Story 无法验证此路径 |
| 已切换实例却收到旧反馈 | [登录 Hook](features/providers/api/login.ts)按身份和请求序号忽略迟到结果，卸载请求取消。[检测](features/providers/api/queries.ts)成功后先取消在途列表查询，再写新列表并使用量汇总失效 | 对照当前 instanceId 和 [Host 能力](../../server/src/providers/DOCUMENTATION.md)。失败后旧列表可见不代表检测成功 |

### 目录与检查器

[添加项目](components/workbench/add-project-palette.tsx)按请求代次过滤慢响应：从 A 切到 B 后，A 的迟到错误也不能覆盖 B；目录列表项（[CommandPaletteItem](components/ui/command-palette.tsx)）点击时不夺走路径输入框焦点，钻入/返回目录后保持输入框聚焦以直接响应 `Enter` 提交。[项目对话框](components/workbench/project-dialogs.tsx)与[项目设置](components/workbench/settings-project-panel.tsx)按目标核对项目及槽位；通过侧栏新增项目成功后会先写入项目列表缓存，并在当前激活标签为未绑定的可编辑草稿时经 `bindUnboundDraft` 原地绑定新项目（保留已输入内容，不覆盖既有绑定或已发送线程）。

工作台顶栏、按住 Shift 新建对话、输入区和右栏共用[当前线程解析](features/thread/thread-store.ts)：较新的索引优先，同时间已归档索引优先，否则采用当前快照。侧栏按索引可见范围解析绑定，监听目标和更新时间变化，不订阅正文增量，文件与差异按绑定隔离缓存。

[右栏 Store](stores/right-panel-store.ts)按线程持久化标签和选中项，不保存文件正文或实时拖动宽度，并在删除线程时清理对应标签状态。[检查器](features/inspector/thread-inspector-surface.tsx)每次进入成员文件标签先向 Host 核对父线程的读取权限和成员身份，再用成员自己的项目与工作树读取文件。显示期间复查授权；明确拒绝会关闭该成员的详情与文件标签，复查失败则隐藏文件并提供重试。

[文件查询](features/inspector/api/use-workspace-file.ts)按线程、项目、工作树、路径和可选历史 `runId` 隔离，成员文件再按访问会话隔离。历史文件只从对应回合的 Git checkpoint 读取。图片预览成功后，图注的“下载文件”沿用当前来源线程、相对路径和回合标识，由 Host 重新核对访问范围；工作区实时文件按下载时的内容读取。主线程实时 HTML 使用 Host 签发的 `/api/workspace-preview/<token>/...`，通过 `sandbox="allow-scripts"` 与独立 CSP 允许工作区相对资源运行。成员和历史 HTML 使用 [StaticHtmlPreview](features/thread/static-html-preview.tsx) 清理后在空 `sandbox` 中静态渲染，不执行脚本。

关闭来源文件时优先选择仍打开的来源标签；回到成员时先还焦报告按钮，再回退到成员标签。实时 HTML iframe 保活数量有上限；切线程、切标签、切换源码或收起面板时以 `hidden` 与 `inert` 原位保留，显式关闭、解绑、换绑或读取错误时卸载，主动刷新或文件版本变更时重载。

[改绑成功](features/thread/use-conversation-controller.ts)后，先取消该线程在途的 turn-diff 和 inspector-diff，再使两组查询失效并刷新。仅标失效可能复用尚未返回的首次请求。复核时对照[旧响应晚到](../../../docs/work/m1.5-diff-inflight-rebind-race.md)下的回合卡片与右侧补丁。

## 依赖方向与外部契约

工作台容器组合各 feature，公共原语不读业务 Store。请求经 [oRPC 客户端](api/orpc-client.ts)和[共享契约](../../../packages/contracts/DOCUMENTATION.md)；文件、附件与流另查[传输入口](../../server/src/transport/http/http-server.ts)。接线与签字边界见[前端指引](../../../.agents/skills/workloom/workloom-frontend/SKILL.md)。

## 不能破坏的约束

800px 宽时检查器为浮层，侧栏仍在布局内；400px 时侧栏也可成为抽屉。检查器优先，背景不可交互。[焦点管理](components/workbench/use-overlay-focus.ts)让菜单或列表框先处理按键；浮层接到 Esc 时关闭当前层，核对焦点回到原触发位置。只调间距且交互不变，不需要改 Host；改变默认折叠、待办入口或权限时，按[成员协作](../../../ui-design/README.md#成员协作)核对场景和裁决方。
