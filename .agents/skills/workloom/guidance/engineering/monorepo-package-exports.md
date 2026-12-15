---
id: monorepo-package-exports
domain: engineering
baseline: Workloom / Node 24 / TypeScript 6
triggers: 共享包 exports 子路径 模块
enforced_by: C2 C4
---

# 共享包只发布根入口

src/index.ts 选择公开符号，按包名导入。不同运行时确需子路径先确认消费者并登记。查 exports、消费端类型与构建。
