---
id: workspace-catalog-deps
domain: engineering
baseline: Workloom / Node 24 / TypeScript 6
triggers: workspace catalog 直接依赖 漏包
enforced_by: C1 C3 Knip
---

# 让消费包自己声明依赖

## ❌ 禁止

不要依赖另一个包碰巧安装的模块。

## ✅ 现代做法

catalog 固定版本，dependencies 声明谁消费它。

示例：

```json
"dependencies": { "effect": "catalog:" }
```

## 例外边界

内部包使用 workspace:*；仅检查工具放 devDependencies。

## A→B→C 验证与字典指针

A. 检查workspace 实际列出的包。

B. 验证导入方 package.json。

C. 核对Knip 未声明依赖报告。

涉及工作区改动时，从仓库根目录执行：

```sh
pnpm run check
```

按实际运行时查[离线规范目录](../../../../references/standards/README.md)。
