# 代码架构与契约设计：右侧线程级多标签工作面与本地文件预览

## 目标与不变量

1. **零误跳不变量**：任何 `file://` 或本地文件路径链接不得渲染为空 `href=""` 的原生 `<a>`，点击后不得触发当前页面自跳或刷新。
2. **按线程隔离不变量**：切换线程时，右侧工作面的开关状态、打开的 Tab 列表与激活 Tab 严格按 `threadId` 独立恢复，互不串态。
3. **作用域隔离不变量**：全局宿主状态（`HostOverview` / `ProvidersView`）不混入线程级 `RightPanelTab` 列表。
4. **安全隔离不变量**：
   - 后端文件读取严格校验符号链接与根目录边界，拒绝路径遍历（`..`）、跨根逃逸与超限大文件。
   - 本地 HTML 预览必须运行在隔离沙箱中（禁止同时开启 `allow-scripts` 与 `allow-same-origin`），无法访问主站 API、Cookie 或 `localStorage`。

---

## 架构与模块边界

### 总体数据流

```text
Markdown 链接 (message-markdown.tsx) / 未来: 文件树 / Diff / 快捷按钮
  │
  ▼
[链接解析与分类] features/inspector/lib/link-classify.ts (纯函数, 无 React/DOM)
  ├─ http(s)://  ──► 新标签页(noopener,noreferrer) [Phase 3 可路由至 browser Tab]
  ├─ mailto/tel  ──► OS handler
  └─ file:// | 本地路径 ──► rightPanelStore.openFileTab(threadId, target)
                                │
                                ▼
[状态层] stores/right-panel-store.ts (Zustand, byThreadId 持久化)
                                │
                                ▼
[视图容器] features/inspector/components/inspector-panel.tsx
  ├─ kind: "file"    ──► FileTabView ──► FileRendererRegistry (按后缀/MIME 分发)
  │                         ├─ .html/.htm → HtmlSandboxPreview (Preview ↔ Source)
  │                         ├─ .md        → MarkdownDocPreview (Preview ↔ Source)
  │                         ├─ image      → ImageFilePreview
  │                         └─ 其他文本    → CodeSourcePreview (支持行号高亮)
  ├─ kind: "files"   ──► [Phase 2 预留]
  ├─ kind: "diff"    ──► [Phase 2 预留]
  └─ kind: "browser" / "terminal" ──► [Phase 3 预留]
                                │
                                ▼
[后端受控读取] apps/server/src/transport/http/workspace-files.ts
  └─ 复用 apps/server/src/runtime/workspace-file-guard.ts (realpath + O_NOFOLLOW + fd/inode)
```

### 目录落点与依赖方向

| 包 / 目录 | 文件 | 职责与边界 |
| --- | --- | --- |
| `packages/contracts` | `src/workspace-file.ts` | 只读文件读取响应结构、错误码枚举（`OUT_OF_SCOPE`、`TOO_LARGE`、`BINARY`、`NOT_FOUND`）与最大字节上限常量 |
| `apps/server` | `src/runtime/workspace-file-guard.ts` | 从 `transport/http/attachments.ts` 抽出通用安全路径解析与 fd/inode 防 TOCTOU 打开原语 |
| `apps/server` | `src/transport/http/workspace-files.ts` | 注册 `GET /api/threads/:threadId/workspace-file?path=...`，仅允许读取绑定工作区及白名单内的文件 |
| `apps/desktop` | `src/stores/right-panel-store.ts` | 线程级右侧多 Tab Zustand Store（按 `threadId` 存 `open / activeTabId / tabs`，LRU 持久化到 `localStorage`） |
| `apps/desktop` | `src/features/inspector/lib/link-classify.ts` | 纯函数：`rewriteFileUriToPath`、`classifyLinkTarget`、`resolveRelativeFilePath` |
| `apps/desktop` | `src/features/inspector/components/` | `inspector-panel.tsx`、`inspector-tab-bar.tsx`、`file-link-chip.tsx`、`file-tab-view.tsx` |
| `apps/desktop` | `src/features/inspector/renderers/` | `registry.ts`、`html-preview.tsx`、`markdown-preview.tsx`、`code-preview.tsx`、`image-preview.tsx` |
| `apps/desktop` | `src/features/thread/message-markdown.tsx` | 传入自定义 `urlTransform` 与 `a` 组件，本地文件链接渲染为 `FileLinkChip` |

---

## 开发前检查

1. **归属与过载检查**
   - 链接分类纯逻辑归属 `apps/desktop/src/features/inspector/lib/link-classify.ts`，唯一入口为 `classifyLinkTarget`，直接调用方为 `message-markdown.tsx` 与 `markdown-preview.tsx`。
   - 线程级右侧多 Tab 状态归属 `apps/desktop/src/stores/right-panel-store.ts`，不塞入全局 `ui-store.ts`（仅共用 `rightSurfaceWidth` 宽度设置）。
   - 后端安全打开原语抽出至 `apps/server/src/runtime/workspace-file-guard.ts`，由 `attachments.ts` 与 `workspace-files.ts` 共同消费，避免复制安全校验代码。
2. **实现选择**
   - 选择**自建轻量容器 + 复用本仓安全原语**。不引入重型 Docking/IDE 布局库（退出成本高且与当前 Tailwind + Zustand 体系割裂）；Markdown 渲染直接复用现有 `react-markdown` + `remark-gfm` + `SafeMarkdownImage`。
3. **多阶段状态**
   - 右侧面板自身无复杂异步流式状态机；单 `file` Tab 的展示模式互斥为 `viewMode: "preview" | "source"`（仅当 `renderer.supportsPreviewToggle === true` 时允许切换，代码类文件始终为 `"source"`）。
4. **旧入口退役**
   - Issue #255（设置页重构）已通过 `settings-providers-section.tsx` 与 `settings-system-section.tsx` 承接原 `RightSurface` 中的全局宿主与提供方配置。
   - **退役方案（已拍板）**：本次不涉及设置页面，直接在 Step 4 接线时**同步退役旧 `RightSurface`**，由 `InspectorPanel` 原地接管右侧栏位与 `⌘\` 快捷键，并移除 `workbench-shell.tsx` 中仅为旧右侧栏服务的 `providerId` / `RightSurface` 挂载及相关冗余 Story，避免后续遗漏。

---

## 接口契约与状态机

### 1. 前端链接分类与 Tab 模型

```ts
export interface LocalFileTarget {
  path: string;
  line?: number;
  column?: number;
}

export type LinkTarget =
  | { kind: "file"; target: LocalFileTarget }
  | { kind: "http"; url: string }
  | { kind: "os-handler"; url: string }
  | { kind: "unsupported"; raw: string };

export type FileViewMode = "preview" | "source";

export type RightPanelTab =
  | {
      id: `file:${string}`;
      kind: "file";
      path: string;
      title: string;
      viewMode: FileViewMode;
      revealLine?: number;
      revealSeq?: number;
    }
  | { id: "files"; kind: "files" }
  | { id: `diff:${string}`; kind: "diff"; path?: string }
  | { id: `browser:${string}`; kind: "browser"; url: string; title: string }
  | { id: `terminal:${string}`; kind: "terminal"; sessionId: string };
```

- **去重规则**：同一 `threadId` 下再次点击同一路径文件时，不新建 Tab，而是激活已有 `file:<normalizedPath>` Tab，并在传入 `line` 时递增 `revealSeq` 触发滚动定位。
- **渲染器注册表**：

```ts
export interface FileRendererDescriptor {
  kind: "html" | "markdown" | "image" | "code";
  match: (path: string, mime?: string) => boolean;
  supportsPreviewToggle: boolean;
  defaultMode: FileViewMode;
  Component: React.ComponentType<FileRendererProps>;
}
```

### 2. 后端受控文件读取契约

- **路由**：`GET /api/threads/:threadId/workspace-file?path=<encodedPath>`
- **校验链路**：
  1. 根据 `threadId` 解析绑定的 `workspaceRoot`（不存在返回 `404 NOT_FOUND`）。
  2. 规范化 `path`：支持工作区相对路径，或落在该 `workspaceRoot` 内的绝对路径（自动归约为相对路径）；拒绝空字节 `\0` 与越界路径（返回 `403 OUT_OF_SCOPE`）。
  3. 复用 `workspace-file-guard` 执行 `realpath` + `O_RDONLY | O_NOFOLLOW | O_NONBLOCK` + Linux `/proc/self/fd` 与 `ino/dev` 一致性校验。
  4. 大小限制：文本/HTML 默认上限 `2 MiB`（超限返回 `413 TOO_LARGE`）；二进制非图片文件返回 `415 BINARY`。
  5. 响应头固定附带 `X-Content-Type-Options: nosniff` 与 `Cache-Control: private, no-cache`。

### 3. 本地 HTML 沙箱策略

- **Phase 1（单文件 HTML，如 `visual-answer` 输出页）**：
  - 前端通过受控接口拉取 HTML 文本后，使用 `<iframe sandbox="allow-scripts" srcDoc={content} />` 渲染。
  - 严禁同时设置 `allow-same-origin`，确保 iframe 处于 opaque origin，无法访问主站 DOM、API、Cookie 与 `localStorage`。
  - 工具栏提供 `Preview ↔ Source` 切换与“复制本地路径”动作。
- **Phase 3 演进（多资源本地 HTML / 本地 Dev Server）**：
  - 升级为独立 origin 的只读预览服务或受控 `browser` Tab，继续保持与 Workloom 主站跨源隔离。

---

## UI 候选资产与审阅 Story

Phase 1 同构纯展示原语（遵守 C11，不读业务 Store / 真实 API）已在 worktree 落盘并归入 `Design-Only` 等待人工签字：

- **组件资产**：
  - `apps/desktop/src/features/inspector/types.ts`
  - `apps/desktop/src/features/inspector/file-link-chip.tsx`
  - `apps/desktop/src/features/inspector/inspector-panel.tsx`
  - `apps/desktop/src/features/inspector/inspector-tab-views.tsx`
- **Story 入口**：`apps/desktop/src/features/inspector/inspector-panel.stories.tsx`（标题 `Design-Only/Right Inspector Panel`）
  1. `design-only-right-inspector-panel--html-sandbox-preview`（HTML 沙箱预览 ↔ 源码切换、复制路径）
  2. `design-only-right-inspector-panel--markdown-preview-and-source`（Markdown 预览 ↔ 源码、文档内相对链接开新 Tab）
  3. `design-only-right-inspector-panel--code-file-with-line-highlight`（代码源码查看与 `:15` 行号高亮）
  4. `design-only-right-inspector-panel--multi-tab-with-browser-preview`（多 Tab 截断横向滚动 + 未来 `browser` 地址栏预览态）
  5. `design-only-right-inspector-panel--empty-launcher`（无打开 Tab 时的快捷启动器 `F/D/B/T`）
  6. `design-only-right-inspector-panel--out-of-scope-error`（`OUT_OF_SCOPE`、`TOO_LARGE`、`LOAD_FAILED` 重试态）
  7. `design-only-right-inspector-panel--narrow-viewport-drawer`（窄屏覆盖抽屉）

---

## 长期真值提炼目标

Phase 1 实现验收合入后，将稳定结论提炼至：

- `docs/architecture/`：补充右侧线程级工作面（`InspectorPanel` + 渲染器注册表）与受控工作区文件读取安全边界说明。
- `docs/product/`：补充消息流文件芯片与右侧预览的交互规范。
