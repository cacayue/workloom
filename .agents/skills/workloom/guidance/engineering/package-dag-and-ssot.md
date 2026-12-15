---
id: package-dag-and-ssot
domain: engineering
baseline: Workloom / Node 24 / TypeScript 6
triggers: DAG 跨包 类型复制 浏览器 contracts 纯TS effect @types/node kebab-case 共享包 oRPC Zod 线协议 依赖白名单
enforced_by: C5 C7 C8 C11 C22 C25 no-restricted-imports
---

# 沿依赖方向共享符号并保持契约纯净

从归属包导出，类型依赖也由消费包声明；查实际解析及双端产物。共享环境用只读字符串映射，Effect 生命周期留 Host。contracts 与 desktop 禁 Effect；provider-core 不运行时引 Schema/Context。C11：工作台组合独立 feature，API 不反依业务，UI 原语不读业务。C25：providers 不依赖 runtime。隔离子路径先登记到约定检查。
