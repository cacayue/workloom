---
id: deterministic-tests
domain: engineering
baseline: Workloom / Node 24 / TypeScript 6
triggers: 测试 异步 时间 flaky 夹具 TestClock
enforced_by: C9 review
---

# 测试等待可观察的结果

固定初态，等一次写入后同对象读回，不睡眠。用例通过夹具通道和生命周期控制故障，勿硬编码。it.effect 推进 TestClock，跨 fiber 有限超时；真实时钟或子进程用 it.live。
