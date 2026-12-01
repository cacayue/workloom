---
type: dev-plan
issue: 50
milestone: Governance
track: foundation
prs: []
code_status: merged
verify_status: verified
created_at: 2026-11-27
updated_at: 2026-11-27
task_type: 流程与进度治理
status: archived
---

# 让体验里程碑、施工计划和进度视图指向同一事实

所属 [Issue #50](https://github.com/cacayue/workloom/issues/50)。Issue 保存任务合同；投影只读，不反向修改 Issue。本单不改产品代码或测试。

| 步骤 | 实施边界 | 验收与证据 |
| --- | --- | --- |
| 1 · GitHub 盘整 | 建立里程碑与标签，收窄 #5，说明承接关系后关闭 #36 | 回读归属；#5、#43 保持开放待实机验收 |
| 2 · 路线图与计划收口 | 对照[架构路线图](../../../architecture/README.md)，归档 oRPC 计划并刷新[活动索引](../../README.md) | 核对双轨字段及移动后的链接 |
| 3 · 进度投影 | 用 scripts/sync-progress.mjs 刷新 PROGRESS.md，手动维护 TODOS.md，配套 docs/progress.base，忽略本地 Obsidian 缓存 | 运行 `pnpm progress:sync`，核对 M1.1 双轨、焦点与漂移提示 |
| 4 · 导引接入 | 在 `$workloom-guide` 及子流中接入分流、关单策略与同步 | 按已有入口运行 `pnpm run check`、`pnpm test`；失败时保留现场，不登记通过 |

四步已全部实施并经全仓检查验证，随本单 PR 归档。
