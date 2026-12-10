---
id: node-24-modern-apis
domain: language
baseline: Workloom / Node 24 / TypeScript 6
triggers: node 现代 api fs fetch
enforced_by: prefer-node-protocol
---

# Host 优先使用 Node 原生 API

## ❌ 禁止

不要为删除目录或 HTTP 请求安装旧包装包。

## ✅ 现代做法

使用 node: 前缀区分内置模块和第三方依赖。

示例：

```ts
import { readFile } from "node:fs/promises";
const text = await readFile(path, "utf8");
```

## 例外边界

浏览器共享入口不能导入 Node 模块；文件操作放 Host。

## A→B→C 验证与字典指针

A. 检查目标 Node 小版本。

B. 验证实际调用与异常路径。

C. 核对退出后资源是否释放。

涉及工作区改动时，从仓库根目录执行：

```sh
pnpm run check
```

按实际运行时查[离线规范目录](../../../../references/standards/README.md)。
