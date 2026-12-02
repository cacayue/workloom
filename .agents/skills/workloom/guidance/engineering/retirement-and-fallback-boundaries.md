---
id: retirement-and-fallback-boundaries
domain: engineering
baseline: Workloom / Node 24 / TypeScript 6
triggers: 退役 旧路径 兼容层 fallback 回退 重复 合并 删除 分级 职责 载体 派生态 持久态 SQLite 不可逆 删表
enforced_by: C25 knip check:conventions review
---

# 退役旧入口与反熵删除分级

## ❌ 禁止

- 不要让新旧内部入口长期并行，不要在排障时用堆叠 fallback 掩盖旧路径缺陷。
- 不要只因代码相似就合并变化原因不同的错误类型（如 `RuntimeError` 映射固定业务错误码到 HTTP 状态；`RunExecutorError` 传递执行失败码、消息与原因）。
- 不要因载体上存在一条失效权责就误删仍有独立合法职责的载体；先分职责，再分载体。
- 不要把讨论/加载规则或宽泛的“OK / 继续”当成破坏性删除授权。

## ✅ 5 类删除分级与默认路径

动手前先定位失效/重复权责，再按载体对象分级裁决：

| 分级 | 典型对象 | 默认路径 |
| --- | --- | --- |
| `code-retirement` | 内部源码、重复归属、过时回退/兼容壳、死配置 | `delete-first`：迁完调用方，同切片直接删 |
| `contract-carrying code` | Drizzle schema/迁移源码、公共契约、持久化读写代码 | 内部优先 `delete-first` + 高风险验证；已分发且消费者不可观测走 `confirmation-first` |
| `live-state mutation surface` | 会变更线上库、对象存储或队列的脚本与命令 | 先只读盘点与分级；触及持久态硬停进 Guard |
| `derived-state` | 可重建缓存、FTS5 索引、临时导出与可重算产物 | 先验证可完整重建，再决定清理 |
| `persistent-state` | 生产 SQLite 表/列/业务行、真值文件、权限与审计记录 | `confirmation-first`：硬停进 [Data Destruction Guard](data-destruction-guard.md) |

新增共享抽象前做“删除测试”：假设拿掉它，哪条规则会散回多个调用方？若只是少一层转发，就不建。

## 例外边界与定向授权

- **`compat-exception` 准入（缺一不可）**：仅当同时满足——触及外部边界、存在**活跃外部依赖证据**、删除会破坏已发布或已文档化契约、本切片无法完成新 owner 修复或调用方迁移，且就近写清退役三元组（**留存理由、观察指标/判据、撤旧条件与责任人**）时才允许保留兼容；仅“不清楚有没有调用方”不构成保留理由。
- **定向授权与外部风险确认**：改 Drizzle schema 或迁移源码不等于获准执行数据删除。触及 `persistent-state` 须经 [Data Destruction Guard](data-destruction-guard.md) 确认精确对象与环境；触及**已分发且消费者不可观测的外部契约**时，须先披露风险并由用户**明确接受具体外部破坏风险**与精确退役范围（不得从宽泛删接口请求推断其接受未知外部调用方中断）。**范围一变，原授权立即失效**，须重新确认。

## A→B→C 验证

A. 按旧符号、导出和入口检索残留引用，分清已迁与暂留调用方，确认合法职责未被误删。

B. 从真实调用方走新入口，读回结果并核对边界未被意外破坏。

C. 重放原会触发旧路径的输入，确认它不再触发；保留回退时，分别核对触发与不触发条件。

见[开发前四项检查](../../../../../docs/handbook/workflows/issue-driven-development.md#开发前四项检查)与 [Data Destruction Guard](data-destruction-guard.md)。
