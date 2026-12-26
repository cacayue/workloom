# #601 · 工作区恢复候选与剩余验收

[计划](PLAN.md) · [工作项](../../work/feedback-recovery.md)

用户在 6018 确认恢复候选（`ba2c72ef`，在 `f506f4aa` 中内容相同），随后确认读态与设置候选 `f506f4aa`、Provider 修订 `7ebe788e`。签字覆盖交互，不代替正式接线验收。

## 人工签字：选择工作区

从 Storybook 的 **Design Only → Workspace Recovery** 打开 Missing Worktree。对话与洞察仍可读；输入区只报告原工作区不可用。选择项目后先核对分支与路径，确认后返回同一草稿。Story 发送禁用；真实文件引用和 Diff 的重读由正式接线负责。Unconfirmed Send 只允许查原请求；No Workspace 和 Binding Failed 分别覆盖无合法目标和确认失败。Story 的目标来自契约校验的 fixture，不提供 Host 回执或发送证据。

## 人工签字：正文、运行记录与设置

- **Design Only → ConversationInsights**：Waiting For Transcript Owner、Transcript Reading、Snapshot Read Failed、Access Recheck Failed、Records Read Failed、Read Failed、Empty、Transcript Revoked。区分前置等待、实际请求、成功无记录与撤权；运行记录失败时保留正文和已授权洞察。
- **Design Only → Settings Recovery**：工作树首次读取失败、保留旧列表并独立显示清理结果、Host 离线、单 Provider 失败、保留旧设置。展开「工作树管理」查看列表与恢复入口。旧列表不提供清理动作。

正式入口使用这些视图呈现 snapshot、changes、洞察和运行记录的请求状态，以及工作树、健康检查、Provider 与设置刷新。绑定恢复还需在真实 Host 核对文件引用、Diff 和原发送回执。

成员拒绝已核对桌面分支与 Host 边界；现有 `delegation-access.test.ts` 7 项通过，包含读期间撤权。尚未在桌面复现原拒绝场景，不修改成员检查器。无项目、非 Git 及切换迟到响应留独立验收。

## 连同原入口回归

| 入口 | 注入失败后读回 |
| --- | --- |
| 右侧 Diff | 工作区或单文件读失败只影响对应 Diff；换绑后不沿用原目标的 patch。 |
| 预设 / Crew | 预设目录重试不请求失败的 Crew 详情；所选 Crew 的详情重试仍走自己的入口。切项目后不得显示旧目录或成员配置。 |
| 委派 / 成员检查器 | 暂时失败不得解释为明确拒绝；明确撤权后关闭相应成员文件与正文，其他成员仍可读。 |
| 底稿 | 读取失败不改变对话及草稿；恢复后只接受当前线程的底稿。 |
| 用量 | 暂时失败仅影响当前筛选结果；撤权或切作用域不再显示原线程用量。 |

以上是验收条件，不代表已在真实 Host 跑过。源代码确认了目录与 Crew 详情有各自的重试入口，已移除目录重试对详情失败的附带重读。其余回归由独立验收在同一候选上以网络读回和状态证据判定。

## 已授权的指南更新

- [设计规范：上下文、确认与恢复](../../../ui-design/DESIGN.md#上下文确认与恢复)规定首屏只报告影响和一个可行主动作。
- [前端 Guidance：状态所有权](../../../.agents/skills/workloom/guidance/framework/react-19-state-ownership.md)区分等待、在途、已授权旧值、撤权与安全恢复。
- [Verify：复跑时怎样取证](../../../.agents/skills/verify/USER-JOURNEYS.md#复跑时怎样取证)要求用实际恢复结果和派发读回排除重复执行。
