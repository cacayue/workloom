---
id: test-organization-and-testkits
domain: engineering
baseline: Workloom / Node 24 / TypeScript 6 / Vitest
triggers: vitest testkit __tests__ 测试拆分 断言 夹具
enforced_by: C10 no-restricted-imports vitest/max-nested-describe review
---

# 按行为组织测试与夹具

desktop 不设自动化断言套件。C10 扫描整包（含 Story 与配置），拒绝 `__tests__`、`*.test.*`、`*.spec.*`、专用 testkit 和框架导入；Story 仅保留操作与查询。用 `pnpm exec vitest run --project scripts scripts/__tests__/test-policy.test.mjs` 复查允许与拒绝的样例。

以下组织规则适用于核心包及治理测试。

1. **目录**：一个源码文件只有一个测试文件时，可以就近放置。出现多个 `*.<aspect>.test.ts` 或 `*.testkit.ts` 时，把该模块的测试和夹具集中到 `<module>/__tests__/`。生产源码不要导入 testkit。
2. **快慢分离**：纯内存 Effect 测试用 `it.effect`；真实进程或 I/O 用 `it.live`，放入独立的 `*.stdio.test.ts` 或 `*.integration.test.ts`，让 Vitest 按文件并行调度。
3. **夹具边界**：至少两个测试文件共用的夹具提取到 `*.testkit.ts`。让每个用例持有自己的 Effect `Scope`，用 `Effect.addFinalizer` 注册清理，不用 `beforeEach` 维护共享可变状态。只用一次的辅助函数留在用例文件。
4. **文件与用例**：测试文件以约 200–600 行为宜，超过时按行为拆分。每个 `it` 验证一个明确行为；多组输入用 `it.each` 或 `it.effect.each`。
5. **断言与命名**：使用 Vitest 或 `@effect/vitest` 的 `expect`，不用 `node:assert`。最多嵌套两层 `describe`；标题描述行为，不加 `1.` 或 `Group 1:` 之类的手工编号。

## Living Reference

范例目录：[apps/server/src/providers/codex/`__tests__`/](../../../../../apps/server/src/providers/codex/__tests__/)

| 要看什么 | 测试与夹具 |
| --- | --- |
| 进程夹具与作用域清理 | [fake-process.testkit.ts](../../../../../apps/server/src/providers/codex/__tests__/fake-process.testkit.ts) |
| Adapter 共用夹具 | [codex-adapter.testkit.ts](../../../../../apps/server/src/providers/codex/__tests__/codex-adapter.testkit.ts) |
| 内存与真实 stdio 分离 | [app-server-client.test.ts](../../../../../apps/server/src/providers/codex/__tests__/app-server-client.test.ts) · [app-server-client.stdio.test.ts](../../../../../apps/server/src/providers/codex/__tests__/app-server-client.stdio.test.ts) |
| 按行为拆分 Adapter 测试 | [lifecycle](../../../../../apps/server/src/providers/codex/__tests__/codex-adapter.lifecycle.test.ts) · [turns](../../../../../apps/server/src/providers/codex/__tests__/codex-adapter.turns.test.ts) · [requests](../../../../../apps/server/src/providers/codex/__tests__/codex-adapter.requests.test.ts) · [snapshot](../../../../../apps/server/src/providers/codex/__tests__/codex-adapter.snapshot.test.ts) |

从仓库根目录运行 `pnpm test` 和 `pnpm run check`。异步等待见[确定性测试](deterministic-tests.md)。
