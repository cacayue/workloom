# 05 项目管理与本地迭代

目标架构；尚未实现。所属任务：[Issue #4](https://github.com/cacayue/workloom/issues/4)。
[返回总览](README.md)。

GitHub 为主已确认。Backlog.md 为本地迭代的推荐适配方案。
首版接入范围仍由 Issue #4 的待决项管理，不在此假定已经启用。
这与 UI 合同的“首版只贯通一个外部后端”一致：GitHub 是该后端。
Backlog.md 若接入，负责本地计划，不再拥有另一份 Issue 合同。

## 这个分工可行，但不能复制两套任务真相

**推荐分层混合，而不是把 GitHub 与 Backlog.md 做双向镜像。**
GitHub 保留问题、需求合同、外部讨论和关闭状态。
Backlog.md 保存迭代目标、实施拆分、执行顺序与计划记录。
Workloom 保存 Run、授权、检查点、设计审查和验证证据。

| 对象 | 唯一维护位置 | 其他位置保存什么 |
|---|---|---|
| Issue 目标、外部验收条款、负责人、open/closed | GitHub | 外部 ID、链接、最后核对时间和批准时快照 |
| 迭代范围、目标与任务编排 | Backlog.md 里程碑和计划记录 | Workloom 的列表、看板和依赖图投影 |
| 实施子任务、执行顺序、子任务检查项 | Backlog.md | 关联 Issue 与 Run；不复制整份 Issue 合同 |
| Agent 运行、权限、重试和恢复 | Workloom | 子任务记录引用相关 Run 与结果 |
| PR 与代码评审 | 既有 Git 平台 | 本地保存链接与最近读取状态 |
| 项目正式知识 | 原有文档与 ADR | 链接、检索索引和来源引用 |

一个 Issue 可以拆成多个 Backlog 子任务。
子任务验收只细化父 Issue 的合同，不能自行改变业务规则。
多个 Issue 可以进入同一迭代。首版不需要任意多对多映射。
小修复可以直接绑定 Issue 执行，不强迫创建重复 Backlog 记录。
Workloom 不对所有用户项目强制 Issue-first；按项目规则决定是否绑定。
本仓 Issue-first 仍适用于本仓开发，普通阅读和讨论不启动研发流程。

例如，一个退款需求 Issue 可拆为交互、实现、测试三个子任务。
标准工作台按合同组织验收；轻量流程在 Dev 内完成必要检查。
验收通过且具备关闭权限，才更新 GitHub Issue。
Agent 回合结束、子任务完成、Issue 关闭是不同状态。

## 降低的是哪种依赖

本地可完成计划拆分、依赖排序、资料阅读和已授权执行。
这些动作不必每次调用 GitHub Projects API，也不需要 Plane 服务。
离线时，GitHub 状态必须显示最后核对时间。

创建或修改 Issue、获取新评论、确认 PR 状态仍需要网络。
本地未知不能显示成远端已完成。
本仓 Issue-first 规则仍生效；新开发变更不能借离线模式绕过绑定。
这降低日常规划的在线依赖，不等于完全脱离 GitHub。

**代价：** 增加 Backlog CLI 依赖、Git 文件冲突和对象映射维护。
如果只是少量 Issue 加一个里程碑，GitHub 原生方案更省事。
本地 Agent 迭代场景优先试点这个混合方案。

## 开源项目没有统一做法

以下是核对的三个实例，不是开源生态的采用率统计。

| 实例 | 官方可见做法 | 可借鉴之处 |
|---|---|---|
| VS Code | 迭代计划配合 Issue；本轮工作进入当前 Milestone | 全部围绕 GitHub，减少同步机制 |
| Backlog.md 自身 | 仓库内维护 Markdown 任务台账，并关联 GitHub 工作 | 本地任务记录与公开协作可以并存 |
| Rust RFC | 重要设计在 RFC 仓库审议，接受与实际实现分开 | 设计知识不必全部塞进 Issue 正文 |

来源：[VS Code Issue Tracking](https://github.com/microsoft/vscode/wiki/Issue-Tracking)、[Backlog.md README](https://github.com/MrLesk/Backlog.md)、[Rust RFC 流程](https://github.com/rust-lang/rfcs/blob/main/README.md)。
Backlog.md 的本地样本 BACK-260 还显式引用 GitHub Issue #825。
这证明可链接两类记录，不证明已有满足 Workloom 规则的同步器。

## 最小接入边界

- 使用 gh 读取 Issue 与 PR，显式指定仓库并处理分页。
- 使用 Backlog CLI 修改台账，不直接绑定内部 TypeScript 类。
- 在任务开始与提交结果前核对远端合同变化。
- 只发布必要进度摘要，不镜像全部聊天和评论。
- 对远端写入回读结果；未知结果先对账。
- 保留不同状态的来源，不通过状态名称强行一一映射。

Backlog.md 的 Milestone 不等于 Plane 的完整 Sprint 系统。
时间盒、容量和燃尽图不是已验证能力。
Plane 继续参考项目视图；Archify 继续呈现计划与依赖。
两者不新增另一套任务主库。

局域网阶段，每个项目由 Host 管理一个计划工作副本。
Host 串行调用 Backlog CLI，代码 worktree 只引用任务 ID。
不要让多个 Agent 各自在不同工作副本修改同一迭代台账。
跨机器共同写入台账的问题留给多 Host 阶段解决。

## 接入验收

1. 从 GitHub 读取指定 Issue 和验收条款。
2. 将一个 Issue 拆为多个本地实施任务。
3. 更新本地计划并核对远端合同未被改写。
4. 模拟远端状态变化并显示冲突与读取时间。
5. 完成本地任务并确认 Issue 未自动关闭。
6. 恢复未知写入结果并确认没有重复创建记录。
