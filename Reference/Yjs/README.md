# Yjs 协作编辑参考

本目录收录 Yjs 核心、编辑器绑定、浏览器持久化和演示项目。
本文依据本地资料整理，核对日期为 2026-11-17。

## 项目入口

| 目录 | 用途 | 阅读入口 |
| --- | --- | --- |
| `yjs/` | CRDT（无冲突复制数据类型）核心，提供共享数据与并发合并 | [README](yjs/README.md) |
| `y-prosemirror/` | 连接 ProseMirror 编辑器与 Yjs，提供协作光标和撤销能力 | [README](y-prosemirror/README.md) |
| `y-indexeddb/` | 将 Yjs 数据持久化到浏览器 IndexedDB，支持离线恢复 | [README](y-indexeddb/README.md) |
| `yjs-demos/` | 展示多种编辑器的协作接入方式 | [README](yjs-demos/README.md) |
| `AFFiNE/` | 待恢复的参考仓库；当前仅有 Git 元数据 | [上游](https://github.com/toeverything/AFFiNE) |

## 阅读顺序

1. 阅读 `yjs`，理解共享类型和数据更新。
2. 阅读 `yjs-demos`，了解编辑器接入方式。
3. 阅读 `y-prosemirror`，研究编辑器状态同步。
4. 阅读 `y-indexeddb`，研究浏览器本地持久化。

## 版本与使用边界

- 本地 `y-prosemirror` README 描述开发版 `@y/prosemirror`，面向 Yjs v14（`@y/y`）。
- 该 README 将 `y-prosemirror` 1.x 与 Yjs v13 列为稳定版组合。不要直接混用两套 API。
- `y-indexeddb` 负责本地持久化，不替代网络同步服务。
- `yjs-demos` README 使用公共 WebSocket 服务。运行演示前确认连接地址，避免发送私有数据。
- `AFFiNE` 当前没有有效 HEAD 或 README。恢复源码后再补充用途、版本与阅读入口。
- 第三方源码保持只读。本文不代表依赖已安装或演示已验证。

## 本地参考提交

| 项目 | 提交 |
| --- | --- |
| yjs | `ee37f0a0e23a7c3e14531bae335d439e54c743e6` |
| y-prosemirror | `47a7385201bcefb55fcd5f1c8df23f48f46fa223` |
| y-indexeddb | `ff468b5e9cb329165d7db7a9a9c4cf948aee5f5f` |
| yjs-demos | `f3dacd02f880fd86fc168a00f647c18a90fae673` |

返回 [Reference 索引](../README.md)。
