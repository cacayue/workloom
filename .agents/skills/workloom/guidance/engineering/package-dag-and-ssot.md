---
id: package-dag-and-ssot
domain: engineering
baseline: Workloom / Node 24 / TypeScript 6
triggers: DAG 跨包 类型复制 浏览器 contracts 纯TS effect @types/node kebab-case 共享包
enforced_by: C5 C7 C8 no-restricted-imports
---

# 沿依赖方向共享符号并保持契约纯净

## ❌ 禁止

不要把 Host 实现、`@types/node` 或 `effect` 运行时带入 `packages/contracts` 及跨端共享包；不要在 `contracts/src/` 根目录平铺业务文件或复制上游兼容胶水（如 `SchemaTransformation`、`NodeJS.ProcessEnv`）。

## ✅ 现代做法

在符号归属包导出，从消费包引用原定义。`packages/contracts` 只导出纯 TS 跨端类型（`interface`/`type`/`as const`）并按领域子目录以 `kebab-case` 组织；共享包中进程环境变量统一使用 `Readonly<Record<string, string | undefined>>`；运行时校验、服务端异常与 `Effect` 生命周期留在 `apps/server`。

示例：

```ts
import type { ProviderDriverKind } from "@workloom/contracts";
export type ProcessEnvironment = Readonly<Record<string, string | undefined>>;
```

## 例外边界

即使只导入类型，也要在直接消费包声明依赖。需要按运行时隔离浏览器模块时，必须先登记受控子路径并在 `check-repo-conventions.mjs` 中显式声明。

## A→B→C 验证与字典指针

A. 检查定义归属、目录分组与首次导出。

B. 验证消费包实际解析的入口且无逆向依赖或未声明依赖。

C. 核对浏览器与服务端构建产物不含跨端污染。

涉及工作区改动时，从仓库根目录执行：

```sh
pnpm run check
```

按实际运行时查[离线规范目录](../../resources/standards/README.md)。
