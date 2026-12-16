---
id: typescript-erasable-esm
domain: language
baseline: Workloom / Node 24 / TypeScript 6
triggers: typescript esm 枚举 类型 导入 scripts mts
enforced_by: C6 C20 consistent-type-imports
---

# 运行原生 TypeScript 时只用可擦除语法

类型用 import type，解码器导值。自研脚本用 Node 24 原生可擦除 .mts，根 scripts 含测试禁 JS/Python。仅 ML 服务、登记同步的上游技能、薄平台壳例外。核对 module 继承、typecheck:scripts、双端类型和实际解析。
