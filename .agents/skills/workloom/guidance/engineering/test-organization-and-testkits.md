---
id: test-organization-and-testkits
domain: engineering
baseline: Workloom / Node 24 / TypeScript 6 / Vitest
triggers: vitest testkit __tests__ 测试拆分 断言 夹具
enforced_by: C10 no-restricted-imports vitest/max-nested-describe review
---

# 按行为组织测试与夹具

按[测试边界](../../../../../docs/handbook/standards/engineering-and-writing.md#测试编写边界)交接反例。Host 用 [隔离装配](../../../../../apps/server/src/runtime/__tests__/host-harness.testkit.ts)，[驱动](../../../../../apps/server/src/providers/codex/__tests__/)分 Adapter 契约、进程夹具与外部 stdio。
