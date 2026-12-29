---
id: workspace-catalog-deps
domain: engineering
baseline: Workloom / Node 24 / TypeScript 6
triggers: workspace catalog 直接依赖 漏包
enforced_by: C1 C3 Knip
---

# 让消费包自己声明依赖

消费包自声明 dependencies，版本用 catalog:，内部 workspace:*，仅检查工具用 devDependencies。核对工作区、消费清单和 Knip。
