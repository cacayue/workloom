---
id: deterministic-tests
domain: engineering
baseline: Workloom / Node 24 / TypeScript 6
triggers: 测试 异步 时间 flaky 夹具 TestClock
enforced_by: C9 review
---

# 测试等待可观察的结果

C9 要求 server、contracts 和 provider-core 保留 Vitest 依赖、脚本及配置。desktop 不设自动化断言套件；移除 desktop 的测试依赖、runner 脚本、测试配置及 Storybook 测试 addon，用 `pnpm ui:inspect` 观测场景。

线协议、stdio、SQLite 迁移约束、并发及治理决策可在授权后补核心测试；浏览器、真实 Provider 和个人凭据不进入 `pnpm test`。

## ❌ 禁止

不要用固定睡眠推测异步写入结束，也不要把单测专用故障开关写死在共享测试夹具内部。

## ✅ 现代做法

等待操作完成并在同一资源上读回结果；需要故障注入或交错时序时，通过夹具的通道覆写与生命周期控制柄从用例侧驱动，在 `it.effect` 中显式推进 `TestClock` 并为跨 fiber 等待加有限超时保护。

示例：

```ts
await save(record);
expect(await load(record.id)).toEqual(record);
```

## 例外边界

真实时钟或真实子进程协议另设集成测试（`it.live`），不替换单元测试的确定输入。

测试拆分、夹具和断言见[按行为组织测试与夹具](test-organization-and-testkits.md)。

## A→B→C 验证与字典指针

A. 检查固定输入及初态。

B. 验证实际触发一次写入。

C. 核对读回同一对象并核对状态。

涉及工作区改动时，从仓库根目录执行：

```sh
pnpm run check
```

按实际运行时查[离线规范目录](../../../../references/standards/README.md)。
