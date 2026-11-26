---
id: refactor-quality-metrics
domain: engineering
baseline: Workloom / Node 24
triggers: 重构 复杂度 重复 变异测试 CRAP DRY
enforced_by: review
---

# 重构前后比较同一范围的质量指标

1. 重构前运行 `pnpm metrics:crap <路径...>` 和 `pnpm metrics:dry <路径...>`，记录复杂度和重复候选。
2. 重构后对相同路径复跑，报告变化。未采集覆盖率时，CRAP 为 N/A，仅比较圈复杂度。
3. 核心逻辑收尾运行 `pnpm metrics:mutate <文件> -- <测试命令...>`，检查存活变异。将结果附在交付证据；不适用标记 `N/A`，环境缺失标记 `BLOCKED`。

见[工程与写作规范](../../../../../docs/handbook/standards/engineering-and-writing.md)。
