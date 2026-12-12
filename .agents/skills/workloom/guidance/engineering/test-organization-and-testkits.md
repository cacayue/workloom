---
id: test-organization-and-testkits
domain: engineering
baseline: Workloom / Node 24 / TypeScript 6 / Vitest
triggers: vitest testkit __tests__ 测试拆分 断言 夹具
enforced_by: C10 no-restricted-imports vitest/max-nested-describe review
---

# 按行为组织测试与夹具

授权、拆分和反例交接见[测试编写边界](../../../../../docs/handbook/standards/engineering-and-writing.md#测试编写边界)。Host 场景复用[隔离装配](../../../../../apps/server/src/runtime/__tests__/host-harness.testkit.ts)；驱动协议使用外部 stdio 夹具。

## Living Reference

范例目录：[apps/server/src/providers/codex/`__tests__`/](../../../../../apps/server/src/providers/codex/__tests__/)

| 要看什么 | 测试与夹具 |
| --- | --- |
| 进程夹具与作用域清理 | [fake-process.testkit.ts](../../../../../apps/server/src/providers/codex/__tests__/fake-process.testkit.ts) |
| Adapter 共用夹具 | [codex-adapter.testkit.ts](../../../../../apps/server/src/providers/codex/__tests__/codex-adapter.testkit.ts) |
| 审批、会话与策略出站参数 | [Adapter 契约](../../../../../apps/server/src/providers/codex/__tests__/codex-adapter-contract.test.ts) |
| 子进程 stdio 与退出 | [真实线协议](../../../../../apps/server/src/providers/codex/__tests__/codex-stdio-wire.test.ts) |

从仓库根目录运行 `pnpm test` 和 `pnpm run check`。异步等待见[确定性测试](deterministic-tests.md)。
