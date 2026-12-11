# 工作区与工作树

切换工作区并返回；核对当前分支、实际 worktree 路径与线程绑定，确保相似分支名不导致跨工作区读回。

Story 入口：`workbench-workspace--grouped-sidebar`。视觉状态以[设计契约](../../../../ui-design/DESIGN.md)为准。

- `BD-WW-01` · [L2](../../../../apps/server/src/runtime/__tests__/bdd-workspace-worktree.test.ts)：队头目录失效暂停、恢复可继续；Git 摘要与补丁对应实际编辑；安全删除工作树后仍可读原线程。
