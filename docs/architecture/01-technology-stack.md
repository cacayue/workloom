# 01 技术栈与构建边界

目标架构；尚未实现。所属任务：[Issue #4](https://github.com/cacayue/workloom/issues/4)。
[返回总览](README.md)。

| 部位 | 首选技术 | 采用理由与边界 |
|---|---|---|
| 主前端 | React + TypeScript + Vite + TanStack Router | 接近 T3；不需要 Next.js 服务端渲染 |
| UI 组件 | Tailwind + Base UI + Workloom 设计约定 | 统一键盘、焦点与可访问性；不混用多套顶层组件库 |
| 对话 | 共享 ThreadStore、流式消息、结构化工具卡片 | 普通布局和画布布局使用同一对话实现 |
| 文档 | Markdown 文件 + Tiptap/ProseMirror 编辑视图 | 保留源码入口；先验证无损保存，再接实时协作 |
| 设计编辑 | open-pencil/open-pencil Core + Vue SDK | React 外壳挂载独立 Vue 编辑区域；保留既有编辑能力 |
| 后端 | Node.js 24 系列 + TypeScript + Effect | 借鉴 T3 的服务、流和可取消资源作用域 |
| 应用协议 | 版本化 Schema + HTTP + WebSocket | HTTP 处理文件；WebSocket 处理命令、订阅与终端 |
| 本地数据 | SQLite WAL + 事务 + Outbox | 一个 Host 拥有数据库；副作用在事务提交后执行 |
| 成果存储 | Markdown + Git；设计与证据使用受控文件 | 文档不另建 Revision；设计快照和证据按资源类型保留 |
| 文档索引 | SQLite + 全文检索 + Markdown 链接解析 | 正反向导航可重建；中文检索单独验证 |
| 代码 | Git + worktree + 版本化差异 | 每个并行写任务使用独立 worktree |
| 终端 | node-pty + xterm.js | 后端拥有 PTY；前端仅显示与发送输入 |
| 浏览器 | Chromium + Playwright/CDP | 先贯通可见浏览器、接管与截图证据 |
| 协作 | Yjs 13 兼容组合 + y-websocket | 中央认证房间；IndexedDB 仅作本地恢复 |
| 测试 | Vitest + Provider 回放夹具 + Playwright | 分别验证规则、协议翻译和真实交互 |
| 构建与交付 | pnpm workspace；本地 Web 优先 | 服务与前端分别构建；后续 Electron 只做安装和系统桥接 |

SDK 指软件开发工具包。Host 指持有执行资源的后端服务。

**具体包版本在实施 Issue 中锁定。** 上表是技术方向，不是已经验证的兼容锁文件。
Effect 负责后端资源生命周期。DSH 提供插件设计参考，首版不再加入第二套 Cordis 容器。
T3 当前终端使用 libghostty-vt。选择 xterm.js 是减少原生构建链的取舍，不是对 T3 源码的描述。

## 前后端分离不等于安装复杂

个人版由启动器运行一个 Host，并提供构建后的前端。
开发时前端独立热更新。部署时前端可独立托管，也可由 Host 提供。
浏览器不持有 Provider 密钥，不直接访问工作目录或执行 Shell。
关闭页面不终止 Agent。重连读取快照和事件游标。

## 目标代码边界

以下路径是实现时的边界建议，不是已存在的产品源码。

```text
apps/
  web/ | React 双布局、对话与工具面板
  host/ | API、鉴权、协调、持久化与运行资源
packages/
  contracts/ | 版本化命令、事件与能力描述
  rd-core/ | 可选研发工作台的阶段与交付方法
  providers/ | Codex、Pi、ACP 适配器
  workbenches/ | 工作台清单与默认能力组合
  integrations/ | 设计、浏览器、项目管理、文档索引与记忆
```

运行核心不依赖 rd-core 才能创建 Thread 或 Run。
文档索引服务横向服务普通模式与工作台，复用成熟解析器。
SQLite 索引与独有评论、私人记忆采用不同的清理与备份边界。

## 协作编辑版本约束

| 本地包 | 版本/依赖 | 结论 |
|---|---|---|
| @open-pencil/collab | 0.17.0-beta.4；yjs ^13.6.32 | beta 包，需固定同一 OpenPencil 发布组合 |
| Reference/Yjs/yjs | @y/y 14.0.0-rc.30 | 不是上述 yjs 13 包 |
| Reference/Yjs/y-prosemirror | @y/prosemirror 2.0.0-15；依赖 Yjs 14 RC | 不能按稳定版文档混用 |
| y-indexeddb | 9.0.12；peer yjs ^13.0.0 | 只负责浏览器本地持久化 |

协作试点推荐 **Yjs 13 + y-prosemirror 1.x + 对应编辑器绑定**。
该组合不是单人 Markdown 编辑和双向索引的前置条件。
上游仍建议多数用户采用该稳定组合。
AFFiNE 只补充文档与白板的统一工作区参考，首版不引入整套运行时。

版本表是 2026-11-17 本地参考快照，不是兼容测试结果。
实施时先锁定同一发布组合，再验证编辑、保存、恢复和协作。
参考身份见[采纳索引](08-references.md)。
