---
id: retirement-and-fallback-boundaries
domain: engineering
baseline: Workloom / Node 24 / TypeScript 6
triggers: 退役 旧路径 兼容层 fallback 回退 重复 合并 删除 SQLite 不可逆 删表
enforced_by: C25 knip check:conventions review
---

# 退役旧入口与保留回退

## ❌ 禁止

不要让新旧内部入口长期并行。不要只因代码相似就合并错误类型：`RuntimeError` 把固定业务错误码映射为 HTTP 状态；`RunExecutorError` 传递执行失败的错误码、消息和可选原因。

## ✅ 现代做法

迁完调用方，在同一切片删除旧入口和不再使用的分支。新增共享抽象前做“删除测试”：假设拿掉它，哪条规则会散回多个调用方？若只是少一层转发，就不建。

## 例外边界

- 跨切片兼容或保留默认回退时，就近记录：谁还需要它、用什么指标或判据观察、达到什么条件由谁删除。
- 改 Drizzle schema 或迁移源码不等于获准执行数据删除。实际删除生产 SQLite 表、列或业务数据前，单独列出目标库、影响范围与恢复办法，取得人工二次确认。

## A→B→C 验证

A. 按旧符号、导出和入口检索残留引用，分清已迁与暂留的调用方。

B. 从真实调用方走新入口，读回结果。

C. 重放原会触发旧路径的输入，确认它不再触发；保留回退时，分别核对触发与不触发的条件。

见[开发前四项检查](../../../../../docs/handbook/workflows/issue-driven-development.md)。
