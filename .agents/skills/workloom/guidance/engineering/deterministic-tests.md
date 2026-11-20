---
id: deterministic-tests
domain: engineering
baseline: Workloom / Node 24 / TypeScript 6
triggers: 测试 异步 时间 flaky
enforced_by: review
---

# 测试等待可观察的结果

## ❌ 禁止

不要用固定睡眠推测异步写入结束。

## ✅ 现代做法

等待操作完成，在同一资源上读回结果。

示例：

```ts
await save(record);
assert.deepEqual(await load(record.id), record);
```

## 例外边界

真实时钟协议另设集成测试，不替换单元测试的确定输入。

## A→B→C 验证与字典指针

A. 检查固定输入及初态。

B. 验证实际触发一次写入。

C. 核对读回同一对象并核对状态。

涉及工作区改动时，从仓库根目录执行：

```sh
pnpm run check
```

按实际运行时查[离线规范目录](../../resources/standards/README.md)。
