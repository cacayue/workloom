---
id: package-dag-and-ssot
domain: engineering
baseline: Workloom / Node 24 / TypeScript 6
triggers: DAG 跨包 类型复制 浏览器
enforced_by: C5 no-restricted-imports
---

# 沿依赖方向共享符号

## ❌ 禁止

不要把 Host 的实现带入浏览器根入口。

## ✅ 现代做法

在符号归属包导出，从消费包引用原定义。

示例：

```ts
import type { ProviderDriverKind } from "@workloom/contracts";
```

## 例外边界

即使只导入类型，也要在直接消费包声明依赖。

## A→B→C 验证与字典指针

A. 检查定义与首次导出。

B. 验证消费包实际解析的入口。

C. 核对浏览器构建的运行时依赖。

涉及工作区改动时，从仓库根目录执行：

```sh
pnpm run check
```

按实际运行时查[离线规范目录](../../resources/standards/README.md)。
