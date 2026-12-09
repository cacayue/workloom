# #261 详细设计与接口契约

## 1. L1：`apps/server` Provider 运行时路径约定

- **修改文件**：`apps/server/src/providers/codex/codex-adapter.ts`
- **做法**：在 `thread/start`（以及必要时 `thread/resume`）参数中传入简洁的 `developerInstructions`（不覆盖已有指令，若未来存在外部指令则拼接）：
  - 引用代码或文档时，使用当前工作区相对路径或绝对路径（例如 `[codex-adapter.ts](apps/server/src/providers/codex/codex-adapter.ts#L10)`），禁止使用 `sandbox:/mnt/data/...`。
  - 生成供用户查看的 HTML 导读或导出包时，写入当前工作区内目录；HTML 优先单文件自包含。

## 2. L2：`apps/desktop` 链接与行内代码解析

### 2.1 `link-classify.ts` 解析契约

1. **`rewriteMarkdownFileUri(href)`**：
   - `^sandbox:(?=\/)`：剥离 `sandbox:` 前缀，保留路径与 `#hash`（丢弃无意义的 `?query`）。
   - `^file:\/\/`：解析 `URL`，允许空 `hostname` 或 `localhost`；移除 Windows 盘符前导 `/`；保留 `#hash`（忽略 `?query`）。
   - 保留 Windows 盘符路径、`tel:`、以及剥离位置后缀后不含外部 scheme 的路径（支持 `:line`、`:line:col`、`:start-end`、`#L10`、`#L10C5`、`#L10-L20`、`#line=10`）。
   - 其余交由 `defaultUrlTransform(href)`。
2. **`classifyLinkTarget(rawHref)`**：
   - 先对原始字符串切分 `#hash` 与 `?query`，再分别 `decodeURIComponent`（失败时回退原串）。
   - 位置提取函数 `splitFilePosition(path, hash)`：
     - 路径尾部匹配 `:(\d+)(?::(\d+)|-(\d+))?$`；
     - Hash 匹配 `^#(?:L(\d+)(?:C\d+|-L?\d+)?|line=(\d+)|(\d+))$`（不区分大小写）；
     - 返回 `{ path, line }`（范围取起始行）。
   - 剥离位置后再校验 `!scheme.test(path) || drive.test(path)`，彻底避免 `foo.ts:10:5` 被误判为未知协议。

### 2.2 `InlineFileChip` 与 `inspectorLinks`

- **`message-markdown.tsx`**：给 `<InlineFileChip>` 传入 `onOpen={(path, line) => useRightPanelStore.getState().openFileTab(threadId || links.threadKey, path, line)}`。
- **`inline-file-chip.tsx`**：
  - 优先匹配 `files` 列表（精确或后缀匹配）；
  - 未命中时，若 `raw` 满足安全路径启发式（如含 `/` 且末段含扩展名或常见无扩展名构建文件、无空白且非 URL，支持尾部 `:line` / `:line:col`），同样渲染为可点击 Chip，解决过程折叠时 `files` 为空的问题。
- **`inspector-links.tsx`**：
  - 对下载型文件（见第 3 节）渲染带下载图标的 `FileLinkChip`，点击触发浏览器下载；
  - 对 `unsupported` 协议不再静默变普通黑字，保留可读的禁用态提示样式（带 `title` 说明协议不受支持）。

## 3. L3：`apps/server` + `apps/desktop` 图片预览与受控下载

### 3.1 新增受控只读流式下载端点

- **路由**：`GET /api/threads/:threadId/workspace-file/download?path=...`
- **位置**：`apps/server/src/transport/http/workspace-files.ts`（并由 `http-server.ts` 复用 `host.workspaceImageRoot(id)` 分发）。
- **安全与限流**：
  - 复用 `openWorkspaceFile(root, path)`，严格禁止越界（`403 OUT_OF_SCOPE`）、符号链接逃逸、非普通文件（`404 NOT_FOUND`）。
  - 独立下载上限 `WORKSPACE_DOWNLOAD_MAX_BYTES = 50 * 1024 * 1024`（50 MiB），超限返回 `413 TOO_LARGE`。
  - 响应头：
    - `Content-Type: application/octet-stream`
    - `Content-Length: file.info.size`
    - `Content-Disposition: attachment; filename="<asciiFallback>"; filename*=UTF-8''<rfc5987Encoded>`
    - `X-Content-Type-Options: nosniff`
    - `Cache-Control: private, no-store`
  - 传输：`pipeline(file.handle.createReadStream({ start: 0 }), res)`，并在 `finally` 关闭句柄。

### 3.2 图片预览闭环与前端下载入口

- **`types.ts`**：扩展 `InspectorFileFormat` 为 `"html" | "markdown" | "code" | "image" | "download"`（`.zip/.tar/.gz/.tgz/.7z/.rar/.pdf/.docx/.xlsx/.pptx` 归入 `download`）。
- **`use-workspace-file.ts` / `thread-inspector-surface.tsx`**：
  - `tab.format === "image"` 不请求 `/workspace-file` JSON，直接构造 `/api/threads/:id/workspace-image?path=...` 交给 `FileTabBody` 渲染图片预览（加载失败展示 `LOAD_FAILED` 与重试）。
- **`inspector-tab-views.tsx`**：
  - 新增 `tab.format === "image"` 预览分支（居中自适应缩放 + 背景棋盘/细边框 + 顶部元信息）。
  - `FileErrorState` 在 `code === "BINARY" || code === "TOO_LARGE"` 时展示「下载文件」按钮，直接触发 `/api/threads/:id/workspace-file/download?path=...`。
- **`safe-markdown-image.tsx`**：
  - 放宽本地相对图片正则，允许 `./` 前缀与 Unicode 文件名（保留拒绝 `..` 与空字节），支持常见光栅图及 `.svg`。

## 4. 验证矩阵

| 层级 | 验证方式 | 覆盖项 |
| --- | --- | --- |
| `apps/server`（已授权单测） | Vitest 单元测试 | 下载端点正常流式返回、中文 `Content-Disposition`、路径穿越 `403`、符号链接逃逸 `403`、超 50 MiB `413`、不存在 `404`、`codex-adapter` 注入 `developerInstructions` |
| `apps/desktop`（ADR 0012 4A） | 4A（静态检查 + Story + 离屏观测 + 实页验收） | `sandbox:` / `file://localhost` / `#L10-L20` / `:10:5` Chip 渲染、折叠态行内代码跳转、Inspector 图片预览、`BINARY`/`TOO_LARGE` 下载按钮、中英双语 |
| 全仓门禁 | `pnpm run check && pnpm test` | TypeScript、oxlint、knip、全仓已有单测 |
