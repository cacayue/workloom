---
milestone: M1.11
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/881
---

# 会话任务进度统一重构与右上概览接入

## 验收标准

- [ ] 右上概览展示唯一当前计划，不占输入区。停止 2/6 后重试、切会话、重启，新尝试无旧计数，旧记录可回看。

## 执行步骤（Tasks）

- [ ] 按[已批准方案](../plans/2027-01-01-task-progress/PLAN.md)依次完成 P0 基线、P1 撤旧、P2 独立查漏；通过后 P3 同构 Story 人工签字，再 P4–P6 接线与独验。

## 验收证据

基线 ad46db7f3，wl/20270101-10867b。开工前仅规划单、方案及索引差量。批准右上概览设计方向与实施；不引入成员调度或兼容双轨。P5 已接线，P6 独立验收中。

### P0 · Host 基线

- ad46db7f3，隔离 withHost + 受控 Provider，真实 HTTP 读取线程快照。实例 a04606bf：六步完成两项 → 重复上报 → 清空，revision 依次 1、1、2，末次 plan 为空。实例 bc48f616：停止 2/6 后再次发送同一输入，读取两次尝试（cancelled、running），唯一六步快照仍属首个 Run。非真实驱动或桌面重试结论。
- 既有 bdd-recovery 5 项通过；run-details.test.ts:43 首败并复现：空目录创建项目返回 Runtime:WorktreeUnavailable，未到运行详情。与本次清理前基线分开记录，未改测试。
- Host 计划接收、落库、读取均有消费者，P1 不删。P4 核对 attempt-events.ts 写入异常后仍转发实时事件、live-stream-hub.ts 可能保留旧 revision 的风险；未做故障注入。

### P1 · 清理候选，待 P2

桌面 11 个文件，新增 24 行、删除 651 行。撤下 task-progress-card、会话流多套计划选择、过程详情与回复菜单的重复展示、相关滚动特判及失效文案。保留独立历史审查样例和 Host 快照输入。桌面类型检查、check:fast 及 git diff --check 通过。

首次缺口：P1 前未采集真实桌面操作对照。P2 需以 ad46db7f3 原件隔离复现并对照当前差量，核实非计划操作和历史快照；不能将后补记录称为清理前实测。通过前不进入 P3。

### P2 首验 · 未通过

UserFirst 中 0/2、1/2、无计划控件已不能改变计划展示，退回 P1 连同相关失效 Story 排查。首验桌面控制服务不可用，运行态缺证。保留首次候选和报告于本机 artifacts/task-progress/20270101-p2-acceptance/。已准备 Xvfb 与 Electron 44.10.1 补做基线，修正后按同一合同复验。P3 未放行。

### P1 修正 · 待 P2 复验

ad46db7f3 上桌面累计 15 文件 +29/-693。移除 UserFirst 残留按钮与分支、LiveTaskProgress 和 StatusPlan 失效场景、无消费者的 Story 计划参数及重复菜单样例。保留独立历史审查和持久化快照夹具。快检、差量格式通过；已安排基线后按相同旅程复验，尚未放行。

### P2 补录原版桌面基线

ad46db7f3 隔离 Electron 44.10.1 + 同版 Host + 受控 Provider。窗口首发、单次批准、停止、从原回复续跑、同文新发各自读回；重启后三次尝试的计划快照与审批回执一致。另起线程确认无计划续跑仅有工具步骤，2/6 仍属停止的首轮。原版记录位于本机 artifacts/task-progress/20270101-p2-acceptance/baseline/verification.md。非真实驱动，未覆盖完整回复、更新与清空。修正候选另验，不能用原版放行。

### P2 第一次复验 · 未通过

15 文件候选的 UserFirst 已实测无失效控件。隔离 Electron 与 Host、受控 Provider 下，审批、停止、原回复无计划续跑、同文新发、复制、重发、详情返回及重启读回通过。正式生产者已删除，过程摘要却仍有 finalizing 分支、类型和双语文案，退回 P1。未观察到运行故障。后续按修正差量复验，补无工具活动反馈和失败定位；真实驱动留 P6。本机记录 artifacts/task-progress/20270101-p2-acceptance/reverify/verification.md。

### P1 第二次修正 · P2 复验中

桌面累计 17 文件 +32/-699。移除无来源的 finalizing 类型、活动判断、过程摘要与双语文案；独立成员样例收窄为实际传入的 running。check:fast 和差量格式通过。独立复验聚焦受影响摘要、无工具活动反馈与失败定位，P3 尚未放行。

### P2 第二次独立复验 · 通过，进入 P3

ad46db7f3 加 17 文件 +32/-699，当前桌面差量与本机 artifacts/task-progress/20270101-p2-acceptance/reverify-2/candidate.patch 逐字节一致。同目录 verification.md 记录两次残留已消除；隔离 Electron + Host、受控 Provider 验证无工具活动反馈、定位同次尝试的失败步骤、原回复重发成功且原失败可查。未变化路径沿用上次证据。真实驱动留 P6。P3 仅制作右上概览同构 Story，具体版本签字后才接线。

### P3 · 用户已签字

右上概览 P3 候选，Story design-only-task-progress-overview--interactive，Workloom 预览 b38f11a5-c495-4182-ae1c-1c80f8c2d2f2。本机 artifacts/task-progress/20270101-p3-story/review.html 收录 17 张画面。13 个场景；静态构建实测推进 2/6 → 3/6，关闭后 aria-expanded=false。候选采用容器宽 1040px 分界、280px 常驻区，保留概览按钮，成员显示可复用状态。未实测系统中文输入法候选窗和读屏器。2027-01-01 用户明确批准此预览并授权继续 P4–P6。

### P4 主路径读回与 P5 接线

本机 artifacts/task-progress/20270101-p4-host/verification.md：受控 Codex/ACP 事件经隔离 Host，事务拒写时实时、重订阅与历史均维持原版本；停止 2/6、续跑无旧计划、多组清空和重启读回已核。当前进度按同一线程、Run、Attempt 与版本合并；空数组为有效清空。P5 按此接口接线。审查补项：复核 ACP 最后一组删除遇拒写后重发同一删除的恢复。

快检 137 通过、8 失败，原版六文件对照同名八项失败（五项工作树不可用、附件边界、预设列表、Crew 权限）。保留原失败，不修改测试。真实驱动及正式桌面待 P6。

### P4 删除重发修正 · 已采用

隔离 Host 与受控 ACP 映射复现最后一组删除拒写后重发无效。修正后拒写保持 A/r1，恢复后未知组无影响，重发删除 A 提交空计划 r2，重复不升版；多组删除保留 B，最终清空 r6 同库重启一致。仅本次执行最近 1024 个已删除组 ID 可触发重报，1025 个删除验证淘汰边界。本机 artifacts/task-progress/20270101-p4-host/removal-replay/verification.md；实际 Host 差量与修订候选一致。P5 接口不变。

### P5 正式接线 · P6 待验

正式概览与运行详情已接入。前端执行因模型额度中断，保留已有差量与隔离桌面画面；接手修订全勾选时默认折叠、离线不自动展开、输入与组合态 Esc 不被概览截获。见本机 artifacts/task-progress/20270101-p5-desktop/review.html。最终候选含上述修订，另由 P6 验收。

pnpm run verify 构建和类型检查通过，测试首跑 425/434 通过，整体失败。8 项 server 失败与原版同名；scripts/cache-properties P15 增量诊断 5 秒超时，原预算单独复跑通过。首跑日志同目录 verify-root.log。

### P6 首轮 · 待补验

同版隔离 Electron + 真实 Codex 已观察到宽窄屏、停止 2/6 后续跑、切换与重启、审批、单计划清空、成员与后台任务并存。本机 artifacts/task-progress/20270101-p6-acceptance/verification.md。Gemini Neon、Hydrogen 额度耗尽，真实 ACP 尚未通过。继续补验其他桌面边界、可用 ACP 入口和受控协议重放。带草稿停止首试未找到控件，保留原条件补验。

P6 补验中间观察：验收人报告 1580px 窗口的容器宽 1295px，正文右缘 1160.5px，常驻概览左缘 1288px；首轮 1320px 窗口容器为 1035px，实际为窄屏弹层。Host 重启后两路验收自动接续，待正式报告核定；后续派发 Runtime:DispatchFailed 待查。

P6 协议补验：受控 ACP A+B → B → 空、拒写重发、重复及迟到、错 Run 隔离和 Host 游标断档通过。错 Session 首次观察为 streamLost，session-entry.ts 明确拒绝错 Session 并结束事件泵，未串写；不同于错 Run 后仍可继续。真实 Sonnet、Opus 选项可见但首发 ModelUnavailable，尚无 Run，待核实模型探测与派发条件。桌面断档恢复另验。本机 artifacts/task-progress/20270101-p6-protocol/verification.md。

### P6 桌面补验 · 带稿停止首败待复验

真实 Codex 2/6 带稿时 400px 和 1320px 仅显示引导，运行自然结束。原版 composer.tsx 同样缺少第二个按钮。修正后引导或排队旁复用已有停止控件，直接调用对应 Run 控制，不提交编辑器。桌面类型检查通过；原条件复验待回。宽屏常驻间隔 127.5px、全勾收尾折叠及手动展开、成功保留 1/3、暂停队列与原轮续跑分离已观察。见本机 artifacts/task-progress/20270101-p6-acceptance/followup/verification.md。

P6 ACP 续验：公开快照已认证、ready，定向刷新后 Sonnet medium 两次真实派发成功；先前 409 缺少当时请求证据，原因未定。两轮 Host 无 planUpdated，重启仍为空，未触发真实多组移除。待同轮核对原生通知。已结束线程注入断档后桌面重读快照，游标从 33 更新至 34 并恢复标题和回复。该桌面构建早于 composer.tsx 带稿停止修正。详见本机 artifacts/task-progress/20270101-p6-protocol/continuation.md。

### P6 真实 ACP 原生对照 · 多组未触发

Antigravity 1.6.7、Sonnet 5.5 Medium，Run 062c6443-8c44-4c73-b388-a5f9ddc4ca36 成功。客户端握手 v2 声明 plan，Agent 返回 v1；观察到 127 个消息片段、3 次工具调用通知和 10 次工具更新，但原生 plan、plan_update、plan_removed 均为 0，Host 同轮 planUpdated 与快照也为 0。当前不推断该版本永久不支持，不用正文补造进度。需要可实际发出多组计划的 ACP 任务或版本才能完成真实移除与重开验收。证据：本机 artifacts/task-progress/20270101-p6-protocol/native-observation.md。本轮沿用停止修正前桌面、相同 Host。

### P6 带稿停止原条件复验 · 通过

已核对 composer.patch 与当前源码差量一致。隔离桌面实际 Codex 两次在 2/6、400×850 和 1320×880 带稿停止，原 Run cancelled、Attempt interrupted，各只有一条原输入，草稿保留。插话、排队、Esc 与空稿单停止通过。新增正文并更新到 2/3 时可见锚点 y=318px、滚动位置 41px 不变。详见本机 artifacts/task-progress/20270101-p6-acceptance/reverify/verification.md。浏览器离线设置没有切断桌面代理，另验 SSE 中断；成员先失败和中文组合态独立续验。

### P6 断线首败 · 修正待复验

隔离 Host 未退出，切断线程 SSE 并阻断快照重读。概览离线保留 2/6，原回复却仍显示运行中；重连同一 Attempt 恢复 4/6，草稿保留。Threads.tsx 将线程流错误纳入回复的离线判断，保留 Host 与权限错误的分别提示；managed-conversation.tsx 同时考虑 Host 离线。原条件复验另记。首败见本机 artifacts/task-progress/20270101-p6-protocol/offline/verification.md。

### P6 成员中断与中文输入法 · 通过

真实 Codex 隔离成员进程受控终止后，成员 failed / streamLost，主计划仍为 r1、0/3。真实 fcitx5 拼音候选跨 0/3 → 1/3 更新保留，Esc 取消新候选后草稿“你好”未发送。见本机 artifacts/task-progress/20270101-p6-acceptance/special/verification.md。断线修正后 desktop typecheck 通过。

### P6 断线同条件复验 · 通过

重建桌面后，在受控 Provider、隔离 Host 持续运行条件下切断线程 SSE 并阻断快照重读，原回复与右上概览均提示断开、停止旋转，保留 2/6 和草稿。恢复后同一 Run、Attempt 读回 4/6，草稿不变。首败与对照见本机 artifacts/task-progress/20270101-p6-protocol/offline/reverify/verification.md。

开发完成，工作项保留 verifying。真实 Antigravity 须在原生通知能产生多组计划时复验更新与移除，受控通过不替代真实验收。全仓 verify 首跑仍为失败，基线对照和单项复跑结果见上文。
