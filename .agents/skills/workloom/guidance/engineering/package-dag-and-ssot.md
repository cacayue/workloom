---
id: package-dag-and-ssot
domain: engineering
baseline: Workloom / Node 24 / TypeScript 6
triggers: DAG 跨包 类型复制 浏览器 contracts 纯TS effect @types/node kebab-case 共享包 oRPC Zod 线协议 依赖白名单
enforced_by: C5 C7 C8 C11 C22 C25 no-restricted-imports
---

# 沿依赖方向共享符号并保持契约纯净

## ❌ 禁止

共享包不得依赖 `@types/node`。不要把 Host 实现、UI 元数据或上游兼容胶水（如 `SchemaTransformation`、`NodeJS.ProcessEnv`）放入 `packages/contracts`，也不要从其源码导入 `node:*`。契约包和桌面端均不得依赖或导入 `effect`（含子路径）；`provider-core` 不得运行时导入 `effect/Schema` 或 `effect/Context`。

桌面端 C11 禁止 `api → features/components/stores`、不同 feature 互引，以及 `components/ui → workbench/features/api/stores`。服务端 C25 禁止 `providers → runtime`。

## ✅ 现代做法

在符号归属包导出，从消费包引用原定义。按 [ADR 0009](../../../../../docs/decisions/0009-orpc-zod-protocol-contracts-and-boundaries.md)，`packages/contracts` 的运行时依赖仅允许浏览器安全、无副作用的 `zod` 与 `@orpc/contract`，用于定义真实跨进程线协议。未传输的内部契约保留纯 TS。契约按领域子目录和 `kebab-case` 组织，根目录只保留 `index.ts`。共享包中进程环境变量使用 `Readonly<Record<string, string | undefined>>`；Host 本地校验、服务端异常与 Effect 生命周期留在 `apps/server`。

示例：

```ts
import type { ProviderDriverKind } from "@workloom/contracts";
export type ProcessEnvironment = Readonly<Record<string, string | undefined>>;
```

## 例外边界

即使只导入类型，也要在直接消费包声明依赖。需要按运行时隔离浏览器模块时，必须先登记受控子路径并在 `check-repo-conventions.mts` 中显式声明。

## A→B→C 验证与字典指针

A. 检查定义归属、目录分组与首次导出。

B. 验证消费包实际解析的入口且无逆向依赖或未声明依赖。

C. 核对浏览器与服务端构建产物不含跨端污染。

涉及工作区改动时，从仓库根目录执行：

```sh
pnpm run check
```

按实际运行时查[离线规范目录](../../../../references/standards/README.md)。
