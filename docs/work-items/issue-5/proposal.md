# Issue #5：Run 构建讨论（已收敛移交索引）

- 所属 Issue：[cacayue/workloom#5](https://github.com/cacayue/workloom/issues/5)（已关闭）
- 文档状态：已按[文档生命周期](../../handbook/standards/document-lifecycle.md)收敛为移交索引；原讨论稿与决策正文留存于 Git 历史（收敛前版本：`git show 60581b0f:docs/work-items/issue-5/proposal.md`）。

## 正式正文与契约入口

| 主题 | 正式维护源 |
| --- | --- |
| 产品术语 | [产品术语表](../../product/glossary.md)（`Project`、`WorktreeSlot`、`Thread`、`Run`、`Attempt`） |
| 运行模型、发送幂等与待核对 | [02 运行核心、可选研发流程与 Agent Provider](../../architecture/02-runtime-and-providers.md#发送原生回合与待核对) |
| 技术栈与 Host 数据库边界 | [01 技术栈与构建边界](../../architecture/01-technology-stack.md#host-数据库与领域仓储) |
| 架构决策 | [ADR 0007](../../decisions/0007-knowledge-and-native-session-ownership.md) · [ADR 0008](../../decisions/0008-host-dual-sqlite-and-layer-boundaries.md) · [ADR 0009](../../decisions/0009-orpc-zod-protocol-contracts-and-boundaries.md) |
| 共享契约 | [Project](../../../packages/contracts/src/workspace/project.ts) · [WorktreeSlot](../../../packages/contracts/src/workspace/worktree-slot.ts) · [Run](../../../packages/contracts/src/runtime/run.ts) · [Attempt](../../../packages/contracts/src/runtime/attempt.ts) · [ErrorInfo](../../../packages/contracts/src/shared/error.ts) |

## 已归档实施计划

- [Codex app-server 客户端重构计划](../../dev-plan/archive/2026-11-24-issue-5-codex-client-refactor/PLAN.md)
- [Host 持久化与发送实施计划](../../dev-plan/archive/2026-11-26-issue-5-runtime-persistence/PLAN.md)
- [oRPC HTTP 传输实施计划](../../dev-plan/archive/2026-11-27-issue-5-orpc-http-transport/PLAN.md)（注：归档记录为 `verify_status: unit-only`，仍按 `pending-verify` 追踪待补齐验证）
