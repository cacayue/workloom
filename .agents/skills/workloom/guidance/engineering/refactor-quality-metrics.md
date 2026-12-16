---
id: refactor-quality-metrics
domain: engineering
baseline: Workloom / Node 24 / TypeScript 6 / ub-tools
triggers: refactor 重构 crapper dryer mutator 复杂度 重复代码 变异测试 大文件 过载 热点 圈复杂度 拆函数 owner-fit 新增分支
enforced_by: metrics:crap metrics:dry metrics:mutate review
---

# 重构量化质量门禁

重构 Issue 留前后指标。只查变更文件：非测试 >400 行或 CC≥20 不加职责，接线、抽离、局部无新增分支修复看双方，不拼行。
前及中跑 pnpm metrics:crap、pnpm metrics:dry 加文件，查 CRAP≥10、重复度 0.8；中途 pnpm test，确认热点下降、重复消除。无 LCOV 仅 CC。稳定后 pnpm metrics:mutate <file> -- <vitest命令> 核对 sites/killed/survived/uncovered，清关键存活和死码，pnpm run check。
[工具](../../../../../scripts/check-refactor-metrics.mts)缺失或语法不支持记 BLOCKED 与错误。文档、配置、声明、图片样式 N/A；纯移动改名须证差量、显隐消费者、glob、资源、解析、导出、初始化及原入口不变才免，动态加载、公开契约变化或逻辑改动不免。
