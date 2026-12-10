---
name: playwright-skill
description: 显式查阅 Playwright 定位、CDP 与浏览器观测资料。desktop 仅用 ui:inspect 无断言观测；4B 浏览器取证仅限获授权的核心集成任务。
disable-model-invocation: true
license: MIT
---

# Playwright 浏览器观测参考

按 [ADR 0012](../../../../docs/decisions/0012-desktop-verification-without-test-suite.md)，`apps/desktop` 固定走 4A：使用仓内基于 `playwright-core` 的 `pnpm ui:inspect` 做无断言观测，禁止编写 Playwright 断言套件。定位页面元素可查[定位策略](../../../references/playwright-skill/core/locator-strategy.md)，连接浏览器可查 [CDP](../../../references/playwright-skill/core/browser-apis.md)。

只有获授权的核心集成任务才经 [workloom-test 的 4B 流程](../../workloom-guide/flows/testing-and-verify.md#4b--完整测试与独立验收流需明确授权)按需查阅[截图](../../../references/playwright-skill/playwright-cli/screenshots-and-media.md)和[追踪](../../../references/playwright-skill/playwright-cli/tracing-and-debugging.md)取证。其余[上游专题](../../../references/playwright-skill/REFERENCE.md)供参考，不作为本仓测试流程。
