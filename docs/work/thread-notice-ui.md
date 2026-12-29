---
milestone: M1.10
feature: bugfix
status: verifying
ref: https://github.com/cacayue/workloom/issues/758
---

# 对话流状态与成员通知 UI 候选

## 验收标准

- [ ] 区分排队、启动、思考和成员结果投递；混排可排序、取消，不暴露协议文本。

## 执行步骤（Tasks）

- [ ] 在 Storybook 复用 QueueTray，检查双主题和窄屏，待人工签字。第二版经用户要求进入 build，接入正式对话与 Host 现有队列投影。

## 验收证据

Story: Features/Member Delivery → Conversation。Chrome 浅色 640px、深色 355px，已检查七场景、Enter 展开、混排上移与取消。待人工确认单条通知折叠与混排位置。

第二版：七种场景拆为独立 Story；成员卡随历史滚动，混排队列与输入框位于底部。输入仅在 Story 内排队。

正式入口：Threads、TaskRows 和成员队列复用 Host 已有绑定。单条通知可在卡内展开；暂停、批量和未挂载的成员保留底部入口。按委派、Run 与 Attempt 三项绑定，不从正文解析。dispatched 仅表示交给主对话。

首次检查：计数缺复数形式、React 回调引用、排队时误取 startedAt、旧候选未引用和 Story 缺 history/pendingRequests，均已修正。现有 Host 委派存储与生命周期 31 项通过。隔离 Host 启动并打开新对话，真实成员回传端到端待验证。

独验 e2a76a0c 首败：取消后完整快照为 cancelled，24 轮分页遗漏，成员卡未显示取消状态。按当前页父运行关联委派历史补回已取消的成员通知，保留线程与回退过滤。复验需覆盖取消后刷新及混排。
