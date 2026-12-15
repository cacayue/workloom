---
id: node-24-modern-apis
domain: language
baseline: Workloom / Node 24 / TypeScript 6
triggers: node 现代 api fs fetch
enforced_by: prefer-node-protocol
---

# Host 优先使用 Node 原生 API

核对 Node 小版本，用 node: 内置 API，文件操作留 Host，浏览器禁引。验证正常、异常与退出释放。
