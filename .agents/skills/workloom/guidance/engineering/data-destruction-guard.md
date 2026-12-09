---
id: data-destruction-guard
domain: engineering
baseline: Workloom / Node 24 / TypeScript 6
triggers: Data Destruction Guard 持久态 不可逆 删表 删列 删数据 清库 DROP TABLE DROP COLUMN TRUNCATE SQLite 备份 回滚 定向授权
enforced_by: review human-confirmation
---

# Data Destruction Guard（持久态破坏性操作硬停）

## ❌ 禁止

- 未取得针对精确对象与环境的定向确认前：**不执行不可逆删除、不调用破坏性工具、不把可执行破坏性命令作为下一步输出**。
- 拒绝宽泛的“OK / 继续 / 看着办”；**目标对象、库路径或环境范围一变，原授权立即失效**，必须重新确认。
- 提及、检索或加载本指引卡不等于授予破坏性执行权限。

## ✅ 硬停闸门与确认卡片

命中 `persistent-state`（生产 SQLite 表/列/业务行、真值文件、权限/审计记录）或触及持久态的 `live-state mutation surface`（`DROP TABLE`、`DROP COLUMN`、`TRUNCATE`、批量删业务数据、清不可重建队列）时，立即停止常规退役流程并输出：

```text
Data Destruction Guard:
- Target Class: persistent-state | live-state mutation surface
- Exact Target(s): <库路径 / 表 / 列 / 文件路径>
- Environment: <dev / staging / prod / 本机路径>
- Why Irreversible: <不可逆原因>
- Backup / Rollback Note: <备份位置与恢复办法>
- Allowed Read-Only Next Steps: <仅允许的只读盘点项>
- Blocked Destructive Steps: <当前被拦截的破坏性动作>
- Status: awaiting scoped confirmation
```

## 例外边界

- 仅修改 Drizzle schema 或迁移源码属于 `contract-carrying code`，不等于获准执行真实删表/删数据。
- 可完整重建的 `derived-state`（如 FTS5 索引、临时缓存）在验证可重建后不走本硬停卡，按[反熵删除分级](retirement-and-fallback-boundaries.md)处理。

## A→B→C 验证

A. 只读核对精确目标对象、影响行数/范围及备份恢复可用性。

B. 核对人工定向确认已明确覆盖本次精确目标与环境，且执行前范围未发生变动。

C. 执行后读回目标库或存储状态，确认仅预期范围变更、相邻真值数据完好。
