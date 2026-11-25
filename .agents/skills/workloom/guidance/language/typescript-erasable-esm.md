---
id: typescript-erasable-esm
domain: language
baseline: Workloom / Node 24 / TypeScript 6
triggers: typescript esm 枚举 类型 导入
enforced_by: C6 consistent-type-imports
---

# 运行原生 TypeScript 时只用可擦除语法

## ❌ 禁止

不要让类型导入产生运行时模块依赖。

## ✅ 现代做法

类型专用引用使用 import type，值使用普通导入。

示例：

```ts
import type { ProviderDriverKind } from "@workloom/contracts";
```

## 例外边界

需要值的 Schema 解码器不能改为类型导入。

## A→B→C 验证与字典指针

A. 检查包的 module 与继承项。

B. 验证生产者及消费方 typecheck。

C. 核对实际入口的模块解析。

涉及工作区改动时，从仓库根目录执行：

```sh
pnpm run check
```

按实际运行时查[离线规范目录](../../resources/standards/README.md)。
