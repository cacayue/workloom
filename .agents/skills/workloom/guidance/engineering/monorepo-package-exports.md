---
id: monorepo-package-exports
domain: engineering
baseline: Workloom / Node 24 / TypeScript 6
triggers: 共享包 exports 子路径 模块
enforced_by: C2 C4
---

# 共享包只发布根入口

## ❌ 禁止

三个模块不等于三个公共子路径。

## ✅ 现代做法

把模块文件放进 src，从 index.ts 选择公开符号。

示例：

```ts
export { parse } from "./parse.ts";
```

## 例外边界

需要不同运行时条件时，先确认真实调用方并登记子路径。`@workloom/provider-core/client` 指向 `src/client.ts`，供 `client-runtime` 直接导入，避免加载根入口的服务端模块。

## A→B→C 验证与字典指针

A. 检查包根 exports 与文件位置。

B. 验证消费方从包名导入。

C. 核对消费包 typecheck 和应用构建。

涉及工作区改动时，从仓库根目录执行：

```sh
pnpm run check
```

按实际运行时查[离线规范目录](../../resources/standards/README.md)。
