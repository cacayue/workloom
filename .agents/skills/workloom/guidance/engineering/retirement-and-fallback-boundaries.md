---
id: retirement-and-fallback-boundaries
domain: engineering
baseline: Workloom / Node 24 / TypeScript 6
triggers: 退役 旧路径 兼容层 fallback 回退 重复 合并 删除 分级 职责 载体 派生态 持久态 SQLite 不可逆 删表
enforced_by: C25 knip check:conventions review
---

# 退役旧入口与反熵删除分级

先分职责再删载体：不同错误语义不合并，拿掉只少转发的抽象。内部迁完即删；契约、迁移源码加高风险验证，不授权删数据。线上操作先只读盘点，持久态进[硬停](data-destruction-guard.md)，派生物证可完整重建再清。
已发布且消费者不可观测，须人明确接受具体外部中断风险与精确范围，范围变化重问。仅外部活跃依赖有据、删除破坏已发布或已文档化契约且本次无法迁移时可兼容，就近记理由、指标、撤旧条件和责任人。查残留导出，走新入口和原触发输入，核对保留职责及回退触发与不触发。
