# ADR 0006：在同一 Thread 内选择阶段动作

目标架构；关联 [#23](https://github.com/cacayue/workloom/issues/23) 与 [#25](https://github.com/cacayue/workloom/issues/25)。

本决定修订（amends）[ADR 0002](0002-optional-flow-and-document-source.md) 的 D2：显式选择发生在对话的阶段边界，不再要求先进入独立研发工作台。沿用 [ADR 0004](0004-optional-plugin-composition.md) 的 Host 装配和权限边界；布局不是执行器。

切换布局保留草稿和正在执行的回合，用户不必预判整个任务属于哪条流程。代价是 Host 必须区分导航偏好、Thread 绑定与不可漂移的 Run 范围。若需要隔离上下文，用关联定稿与目标 Worktree 的新 Thread，而非隐式迁移原 Run。
