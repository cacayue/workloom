---
name: workloom-test
description: 仅明确获准的核心包或治理 4B 测试与协议回放。桌面仅 4A。
---

# Workloom 测试与验收

先核[目录、授权与反例交接](../../../../docs/handbook/standards/engineering-and-writing.md#测试编写边界)，取 deterministic-tests。按[行为](../../verify/features/)选主断言层，核对 Effect 版本、直接消费者和夹具。Vitest 保留最小复现，同路径验证接受、拒绝与恢复；分开报告 Mock、回放与真实 Provider。desktop 仅 4A。
