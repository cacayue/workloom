---
milestone: M1.11
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/848
---

# 侧栏统一活动区与线程状态原位更新

## 验收标准
- [x] A3：多项目、空项目与无项目名称同列；保留空项目新建入口。折叠未读有提示，展开后标题不被时间挤压。

- [x] 请求仅改提示，活动按线程去重、保序，主运行结束但成员活跃时不移出；暂停区别于排队。
- [x] 最后活动结束恢复原归属，保留正文、草稿、置顶和筛选；中断不得误报成功。

## 执行步骤（Tasks）

- [x] 方案 A：先审中英明暗同构 Story，再接侧栏、核对 Host 终态并独立走桌面旅程。
- 不改审批和队列控制语义。仅凭数量显示待处理，避免误报类型。

## 验收证据

A1 · 已由 A3 取代。Story: design-only-sidebar-activity--stable；组件 apps/desktop/src/components/workbench/sidebar-activity.tsx，排序 use-activity-order.ts。复核两条请求减到一条、反转快照、暂停、成员接续、完成及失败归位。仅模拟数据，未接 Host。
首次构建复数键校验失败；长项目名挤压时间、名称不一致及描述属性检查失败均已修复。check:fast、tokens:check、Storybook 构建通过；240px 中浅、200px 英深活动行均 54px，两种请求态侧栏 axe 扫描无报告项。

A2 · 取代 A1 单项目样例，已由 A3 取代。sidebar-project-tree.tsx，Story design-only-sidebar-activity--projects 与 --stable。200/240/320px 已目视，折叠、MOM 新建目标和无项目选择已回放。首轮提示语义与时间对比度问题修正后快检、构建及三档侧栏 axe 复验通过。

A3 · 整合评审版 design-only-sidebar-activity--stable。组合搜索、仅运行、新建目标、活动区、多项目与已收尾。模拟数据三档宽度读回，用户于 2026-12-31 明确通过 A3，授权正式重构及子代理实施。

## A3 正式重构方案

基线 c3447f327，桌面 Story design-only-sidebar-activity--stable。复用 sidebar-activity.tsx、sidebar-project-tree.tsx 和 use-activity-order.ts；模拟控制条和样例数据不进入产品。保留现有 Host、设置与权限边界。

1. 状态与归属。thread-index 提供事实，sidebar-status 统一判断。请求提示优先，其次 heldRunId、排队、运行、仅成员执行。无活动再按最新结果与访问记录显示未读；未知终态不得画成功勾。请求数不改变活动归属。审批回执前不清提示。
2. 活动区。thread-sidebar 先按未筛选的顶层活动 ID 保序，新增追加，再按可见集合统计线程和待处理数。启用分组才提到顶部；关闭时原位表达。最后活动退出后回原置顶、项目、平铺或已收尾位置，折叠与仅运行筛选仍有效。
3. 项目树与行。正式菜单、快捷操作、拖动或键盘入口沿用原回调。空项目仍可直接新建，同名路径提示、项目置顶、归档错误与恢复入口不得丢失。撤除被替换的旧行布局和重复状态映射，不创建第二套导航。
4. 前端自验后交独立验收。正式桌面从项目新建与切换开始，核对并发请求、成员接续、停止与再次发送、结束归位、已读、搜索清除、重连和刷新。记录同次线程 ID、当前正文和未发草稿，先看刷新前再看刷新后。200/240/320px 与双主题对照 A3；记录真实最窄宽度及偏离。首败和缺证留在本单，Story 不代替 Host。

## A3 首次独验 · FAIL
隔离 Host + 受控 Provider。甲置顶后后台完成，乙和无项目仍运行；同窗刷新后两行互换。要求本窗口刷新保序，不跨应用重开保存。另观察到无项目输入框显示甲未发文本；原生复查未覆盖甲后台完成，待按原序核对两侧存储与显示。前端修复后独立复验。证据 .local/verification/sidebar-a3-independent-20261231/report.md（08、09、11、15）。原生完成归位、双请求计数、中断后再发局部通过，其他未测项见报告。

修复候选：按 Host 实例隔离同窗 sessionStorage 顺序，加载未完成不清空。开发读回 .local/verification/sidebar-a3-fix-20261231/readback.json 的 09/11 顺序一致，09/15 无项目输入为空，仅甲存有草稿。check:fast 通过；首次串显未定因，等待独立复验。

## A3 原路径复验 · 刷新保序 PASS
隔离 Host + 受控 Provider，浏览器 04/06/07 与原生 21/23/24 的活动顺序均为乙、无项目。两侧各快速切换 12 次，采样中草稿仅属甲；首轮缺同步存储，原因未定。浏览器 Host 重启、原生已收尾重开均找回正文和草稿。证据 .local/verification/sidebar-a3-reverify-20261231/report.md。待补成员接续、挂起 Run 与排队等；待发输入暂停不替代挂起 Run。

## A3 定向补验
隔离原生桌面、受控 Provider。父运行结束后显示 1 名成员，成员结束触发父续发，续发完成后归位。审批回执延迟 6 秒期间保持待处理。原生重连后显示中断，项目置顶保留，同名项目路径区分，Ctrl+B/N 通过。原生最小窗口 400 px，侧栏实宽 240 px。见 .local/verification/sidebar-a3-decisive-20261231/report.md。两个同目录写入均直接运行，未覆盖未投递 Run，改用隔离受控工作区阻塞专项验证。

## A3 专项与交付结论
正式桌面核心路径通过。隔离工作区阻塞下，同一输入和 Run 依次显示 Queued → Paused → Running，恢复后仅一个 Attempt，最终 succeeded。证据 .local/verification/sidebar-a3-held-20261231/answer.html 与 evidence/01、02、05、06 读回。使用正式 Host 队列逻辑及本地受控 Provider，未模拟真实孤儿进程的退出监控。

开发与独验完成，保留 verifying 等待正式界面人工验收。原生实测侧栏 240 CSS px；200/320 px 的设计对照来自 Story。首次草稿异常在原路径未复现，历史原因未定。未覆盖真实外部 Provider、原生目录选择器全流程或完整快捷键矩阵。
