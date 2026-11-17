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
| `AFFiNE/` | 融合文档、白板与数据库的本地优先协作工作区 | [README](AFFiNE/README.md) |

## 阅读顺序

1. 阅读 `yjs`，理解共享类型和数据更新。
2. 阅读 `yjs-demos`，了解编辑器接入方式。
3. 阅读 `y-prosemirror`，研究编辑器状态同步。
4. 阅读 `y-indexeddb`，研究浏览器本地持久化。
5. 阅读 `AFFiNE`，研究文档与白板的产品组织。

## 版本与使用边界

- 本地 `y-prosemirror` README 描述开发版 `@y/prosemirror`，面向 Yjs v14（`@y/y`）。
- 该 README 将 `y-prosemirror` 1.x 与 Yjs v13 列为稳定版组合。不要直接混用两套 API。
- `y-indexeddb` 负责本地持久化，不替代网络同步服务。
- `yjs-demos` README 使用公共 WebSocket 服务。运行演示前确认连接地址，避免发送私有数据。
- `AFFiNE` 提供应用层参考。阅读其 README 后，再按研究目标查看 `blocksuite/` 与 `packages/`。
- 第三方源码保持只读。本文不代表依赖已安装或演示已验证。

## 本地参考提交

| 项目 | 提交 |
| --- | --- |
| yjs | `ee37f0a0e23a7c3e14531bae335d439e54c743e6` |
| y-prosemirror | `47a7385201bcefb55fcd5f1c8df23f48f46fa223` |
| y-indexeddb | `ff468b5e9cb329165d7db7a9a9c4cf948aee5f5f` |
| yjs-demos | `f3dacd02f880fd86fc168a00f647c18a90fae673` |

| AFFiNE | `dc2b2212441602452f3cf0ea50a4eaedaf03bcc2` |

返回 [Reference 索引](../README.md)。
