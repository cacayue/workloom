# Issue #43：`apps/desktop` 前端基座与设计系统方案（已收敛移交索引）

- 所属 Issue：[cacayue/workloom#43](https://github.com/cacayue/workloom/issues/43)（已关闭）
- 文档状态：已按[文档生命周期](../../handbook/standards/document-lifecycle.md)收敛为移交索引；原方案与 `grill-with-docs` 决策记录留存于 Git 历史（收敛前版本：`git show 60581b0f:docs/work-items/issue-43/proposal.md`）。

## 正式正文与实现入口

| 主题 | 正式维护源 |
| --- | --- |
| 前端技术栈与边界 | [01 技术栈与构建边界](../../architecture/01-technology-stack.md#前端技术栈) · [ADR 0009](../../decisions/0009-orpc-zod-protocol-contracts-and-boundaries.md) |
| 设计规范与交互原型 | [DESIGN.md](../../../ui-design/DESIGN.md) · [workloom.html](https://github.com/cacayue/workloom/blob/9accd92ace395b3179e6d98485054db6fd300958/ui-design/workloom.html) |
| 跨端契约与单向依赖门禁 | [ServerProvider 契约](../../../packages/contracts/src/provider/server-provider.ts) · [check-repo-conventions.mjs](../../../scripts/check-repo-conventions.mjs)（`C11` 单向依赖约束） |
| 桌面端入口与清单 | [apps/desktop/package.json](../../../apps/desktop/package.json) · [oRPC 客户端](../../../apps/desktop/src/api/orpc-client.ts) |
| 已归档实施计划 | [2026-11-26-issue-43-desktop-foundation/PLAN.md](../../dev-plan/archive/2026-11-26-issue-43-desktop-foundation/PLAN.md) |
