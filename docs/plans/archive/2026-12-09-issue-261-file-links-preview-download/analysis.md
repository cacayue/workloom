# #261 根因分析与参考项目对标

## 1. 现象与一手取证

在 `milestone/m1.5`（基线 `84f13144`）中，Codex 会话「提供当前codex接入的核心provider的代码」返回了以下原始 Markdown：

- `[下载当前 Workloom 的 Codex Provider 源码（ZIP）](sandbox:/mnt/data/workloom-codex-provider-db5cf92d/codex-provider-source.zip)`
- `[codex-adapter.ts](sandbox:/mnt/data/workloom-codex-provider-db5cf92d/apps/server/src/providers/codex/codex-adapter.ts)`
- `[打开 HTML 源码导读（含 openSession 原始代码）](sandbox:/mnt/data/workloom-codex-provider-db5cf92d/codex-provider.html)`
- 正文行内代码：`` `codex-adapter.ts` ``

上述所有链接在 Workloom 对话区均退化为普通黑色文本，无法点击跳转，HTML 导读与 ZIP 下载均不可用。

## 2. 本仓四层断链调用链

1. **源头约定缺失**：`apps/server/src/providers/codex/codex-adapter.ts` 未向 `thread/start` / `thread/resume` 传入 `developerInstructions`，模型沿用 `sandbox:/mnt/data/...` 约定并将产物写入工作区外。
2. **前端协议清洗清空**：
   - `apps/desktop/src/features/thread/message-markdown.tsx` 将 `urlTransform={links.transform}` 传入 `react-markdown`。
   - `apps/desktop/src/features/inspector/lib/link-classify.ts` 的 `rewriteMarkdownFileUri` 未识别 `sandbox:`，落到 `defaultUrlTransform` 后 `href` 被清空为 `""`。
   - `classifyLinkTarget("")` 返回 `{ kind: "unsupported" }`，`inspector-links.tsx` 直接 `return <>{children}</>`，静默降级为纯文本。
3. **行内代码跳转断线**：
   - `message-markdown.tsx` 渲染 `<InlineFileChip raw={children} files={files} />` 未传 `onOpen`。
   - `conversation-stream.tsx` 在 `deferredProcess` 折叠态下未拉取 `tools`，导致 `files` 为空，连静态 Chip 也无法识别。
4. **工作面预览与下载断层**：
   - `apps/server/src/runtime/workspace-file-guard.ts` 严格限制只读当前线程工作区根目录内文件（工作区外返回 `403 OUT_OF_SCOPE`）。
   - `apps/server/src/transport/http/workspace-files.ts` 仅支持 UTF-8 文本预览（上限 2 MiB，含空字节直接 `415 BINARY`），无二进制下载通道。
   - `apps/desktop/src/features/inspector/inspector-tab-views.tsx` 缺少 `format === "image"` 分支，图片走文本接口会触发 `415 BINARY`（SVG 会误进 `CodeSourceView`）。

## 3. 同步清点的其余同类边界缺陷

| 位置 | 缺陷表现 | 后果 |
| --- | --- | --- |
| `link-classify.ts` | `location = /(?:#L|:)([1-9]\d*)$/` 不支持 `#L10-L20`、`:10-20`、`:10:5`、`#L10C5` | 范围后缀残留导致 `404`；`foo.ts:10:5` 命中 `scheme` 正则被判 `unsupported` 变纯文本 |
| `link-classify.ts` | `file://` 分支写死 `if (url.hostname \|\| url.search) return ""` | `file://localhost/...` 和带 `?v=1` 的文件 URI 全部变纯文本 |
| `link-classify.ts` | 未先切 `#`/`?` 再 `decodeURIComponent` | 文件名含 `%23`/`%3F` 时切分错位 |
| `safe-markdown-image.tsx` | 仅允许 ASCII `[\w -]` 相对路径 | 中文路径、`./` 前缀、`file://` 内嵌图片直接报 `attBroken` |
| `inspector-tab-views.tsx` | `BINARY` / `TOO_LARGE` 错误卡仅提供复制路径 | ZIP / PDF / 大文件无下载出口 |

## 4. 本地参考项目对标（`Reference/`）

- **T3 Code**（`Reference/agent-runtimes/t3code`）：
  - `packages/shared/src/markdownLinks.ts` 显式解析 `sandbox:/...`（`parseMarkdownSandboxFileLink`），并支持启发式行内代码路径识别。
  - `packages/shared/src/fileLinks.ts` 完整支持 `:line`、`:line:col`、`:start-end`、`#L10`、`#L10C5`、`#L10-L20` 与 `file://localhost/...`。
  - `apps/web/src/components/files/useFileDownload.ts` 通过 `disposition: "attachment"` 的只读流 URL 触发浏览器原生下载，同时在运行时提示词中直接约定模型使用绝对路径。
- **Codeg**（`Reference/agent-runtimes/codeg`）：
  - `src/lib/link-classify.ts` 统一支持 `#L10-25`、`#L10-L25`、`#line=10`、`#10`、`:10:5`，并强调先切原始 `#`/`?` 再安全解码。
  - `src/components/ai-elements/remark-file-uri-links.ts` 在前置阶段规避 sanitize 把盘符或根文件名冒号误判为未知协议。
