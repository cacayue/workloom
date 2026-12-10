---
id: effect-v4-resource-scope
domain: framework
baseline: Workloom / Node 24 / TypeScript 6
triggers: effect 资源 scope layer 释放
enforced_by: review
---

# 让 Host 的资源随作用域释放

## ❌ 禁止

不要在共享包顶层连接外部服务或启动 Fiber。

## ✅ 现代做法

让获取与释放成对，并在 Host 的作用域中使用资源。

示例：

```ts
const resource = Effect.acquireRelease(open, close);
const result = Effect.scoped(Effect.flatMap(resource, use));
```

## 例外边界

纯 Schema 可以跨端复用；Runtime 和 Layer 装配留在 Host。

## A→B→C 验证与字典指针

A. 检查获取失败时的行为。

B. 验证成功及中断时释放。

C. 核对关闭后的进程与连接状态。

涉及工作区改动时，从仓库根目录执行：

```sh
pnpm run check
```

按实际运行时查[离线规范目录](../../../../references/standards/README.md)。
