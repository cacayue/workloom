import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { PanelRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { DiffPatchPayload, RunDiffSummary } from "@/lib/diff-tree";
import { DiffTabView } from "./diff-tab-view";
import { FileLinkChip } from "./file-link-chip";
import { InspectorPanel } from "./inspector-panel";
import {
  inferInspectorFileFormat,
  supportsPreviewToggle,
  type InspectorDiffTab,
  type InspectorFileContent,
  type InspectorFileViewMode,
  type InspectorTab,
} from "./types";

const SAMPLE_HTML_DOC = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<style>
  body { font-family: system-ui, -apple-system, sans-serif; margin: 0; padding: 24px; background: #f8fafc; color: #0f172a; }
  h1 { font-size: 18px; margin: 0 0 6px; }
  p.sub { font-size: 13px; color: #475569; margin: 0 0 20px; }
  .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
  .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px; }
  .card h2 { font-size: 14px; margin: 0 0 8px; color: #0f172a; }
  .card ul { margin: 0; padding-left: 18px; font-size: 12px; line-height: 1.7; color: #334155; }
  .tag { display: inline-block; font-size: 11px; padding: 2px 6px; border-radius: 4px; background: #e0f2fe; color: #0369a1; margin-bottom: 8px; }
</style>
</head>
<body>
  <span class="tag">本地只读沙箱预览</span>
  <h1>主工作区与隔离工作树对照</h1>
  <p class="sub">Workloom 线程执行目录模型 · 本地生成的单页可视化说明</p>
  <div class="grid">
    <div class="card">
      <h2>主工作区（milestone/m1.5）</h2>
      <ul>
        <li>常驻当前活跃里程碑基线</li>
        <li>禁止原地切换并行切片分支</li>
        <li>适合直接验收、同步进度与归档</li>
      </ul>
    </div>
    <div class="card">
      <h2>独立工作树（.worktrees/*）</h2>
      <ul>
        <li>绑定唯一 Issue 与特性分支</li>
        <li>并行开发互不干扰未提交差量</li>
        <li>PR 合入后通过 delivery sync 清理</li>
      </ul>
    </div>
  </div>
</body>
</html>`;

const SAMPLE_MD_DOC = `# 右侧工作面交互说明

点击消息流中的本地文件芯片后，在右侧线程级工作面中打开对应标签，**不再发生页面自跳**。

## 支持的文件形态

- **本地 HTML**：默认在隔离沙箱中渲染，可一键切换查看源码。
- **Markdown 文档**：默认渲染排版，点击文档内相对路径链接可继续在右侧开新标签。
- **源码文件**：默认源码模式，支持从消息流携带行号并高亮目标行。`;

const SAMPLE_TSX_CODE = `import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { FileLinkChip } from "@/features/inspector/file-link-chip";
import { classifyLinkTarget, rewriteFileUri } from "@/features/inspector/lib/link-classify";

export function MessageMarkdown({ text, onOpenFile }: { text: string; onOpenFile: (p: string, l?: number) => void }) {
  return (
    <Markdown
      skipHtml
      remarkPlugins={[remarkGfm]}
      urlTransform={rewriteFileUri}
      components={{
        a({ href, children }) {
          const target = classifyLinkTarget(href ?? "");
          if (target.kind === "file") {
            return <FileLinkChip label={String(children)} path={target.target.path} line={target.target.line} onOpen={onOpenFile} />;
          }
          return <a href={href} target="_blank" rel="noreferrer noopener">{children}</a>;
        },
      }}
    >
      {text}
    </Markdown>
  );
}`;

const INITIAL_CONTENTS: Record<string, InspectorFileContent> = {
  "artifacts/visual/workspace-vs-worktree.html": {
    status: "ready",
    content: SAMPLE_HTML_DOC,
    sizeBytes: 1482,
    mimeType: "text/html",
  },
  "docs/plans/active/2026-12-09-issue-257-right-inspector-preview/design.md": {
    status: "ready",
    content: SAMPLE_MD_DOC,
    sizeBytes: 642,
    mimeType: "text/markdown",
  },
  "apps/desktop/src/features/thread/message-markdown.tsx": {
    status: "ready",
    content: SAMPLE_TSX_CODE,
    sizeBytes: 984,
    mimeType: "text/typescript",
  },
  "docs/very-long-architecture-specification-document-name-for-tab-truncation-check.md": {
    status: "ready",
    content: SAMPLE_MD_DOC,
    sizeBytes: 642,
    mimeType: "text/markdown",
  },
  "images/预览.svg": { status: "ready", imageUrl: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='80'%3E%3Ccircle cx='80' cy='40' r='35' fill='teal'/%3E%3C/svg%3E" },
  "data/sample.bin": { status: "error", errorCode: "BINARY", downloadUrl: "data:application/octet-stream;base64,AA==" },
  "/etc/passwd": {
    status: "error",
    errorCode: "OUT_OF_SCOPE",
  },
  "artifacts/dumps/trace-capture.json": {
    status: "error",
    errorCode: "TOO_LARGE", downloadUrl: "data:application/json,%7B%7D",
  },
  "apps/desktop/src/features/inspector/pending.ts": {
    status: "loading",
  },
  "apps/desktop/src/features/inspector/flaky.ts": {
    status: "error",
    errorCode: "LOAD_FAILED",
  },
};

const FILE_TITLES: Record<string, string> = {
  "artifacts/visual/workspace-vs-worktree.html": "workspace-vs-worktree.html",
  "docs/plans/active/2026-12-09-issue-257-right-inspector-preview/design.md": "design.md",
  "apps/desktop/src/features/thread/message-markdown.tsx": "message-markdown.tsx",
  "docs/very-long-architecture-specification-document-name-for-tab-truncation-check.md": "very-long-architecture-specification-document-name-for-tab-truncation-check.md",
  "/etc/passwd": "passwd",
  "artifacts/dumps/trace-capture.json": "trace-capture.json",
  "apps/desktop/src/features/inspector/pending.ts": "pending.ts",
  "apps/desktop/src/features/inspector/flaky.ts": "flaky.ts",
};

const WORKING_DIFF_TAB: InspectorDiffTab = {
  id: "diff:working", kind: "diff", title: "Diff", scope: "working", viewMode: "unified", revealRequestId: 1,
};
const DIFF_SOURCE_PATH = "apps/desktop/src/features/thread/message-markdown.tsx";
const WORKING_DIFF_SUMMARY: RunDiffSummary = {
  source: "git-working",
  files: [{ path: DIFF_SOURCE_PATH, status: "modified", additions: 1, deletions: 1 }],
  total: { fileCount: 1, additions: 1, deletions: 1, truncated: false },
};
const WORKING_DIFF_PATCHES: Readonly<Record<string, DiffPatchPayload>> = {
  [DIFF_SOURCE_PATH]: { status: "ready", patch: "@@ -5,1 +5,1 @@\n-export function MarkdownBody() {\n+export function MessageMarkdown() {" },
};

interface SceneProps {
  readonly initialTabs: readonly InspectorTab[];
  readonly initialActiveTabId: string | null;
  readonly panelWidth?: number;
  readonly narrow?: boolean;
}

function makeFileTab(path: string, line?: number, viewMode?: InspectorFileViewMode): InspectorTab {
  const format = inferInspectorFileFormat(path);
  return {
    id: `file:${path}`,
    kind: "file",
    path,
    title: FILE_TITLES[path] ?? path.split("/").at(-1) ?? path,
    format,
    viewMode: viewMode ?? (supportsPreviewToggle(format) ? "preview" : "source"),
    revealLine: line,
  };
}

function InspectorReviewWorkbench({ initialTabs, initialActiveTabId, panelWidth = 520, narrow }: SceneProps) {
  const [open, setOpen] = useState(true);
  const [tabs, setTabs] = useState<readonly InspectorTab[]>(initialTabs);
  const [activeTabId, setActiveTabId] = useState<string | null>(initialActiveTabId);
  const [contents, setContents] = useState<Record<string, InspectorFileContent>>(INITIAL_CONTENTS);
  const activeTab = tabs.find(tab => tab.id === activeTabId);
  const activeDiff = activeTab?.kind === "diff" ? activeTab : undefined;

  const openWorkingDiff = () => {
    setTabs(prev => [...prev, WORKING_DIFF_TAB]);
    setActiveTabId(WORKING_DIFF_TAB.id);
  };

  const updateDiff = (change: Partial<Pick<InspectorDiffTab, "scope" | "viewMode">>) => {
    setTabs(prev => prev.map(tab => tab.id === activeTabId && tab.kind === "diff" ? { ...tab, ...change } : tab));
  };

  const openFile = (path: string, line?: number) => {
    const id = `file:${path}` as const;
    setTabs(prev => {
      const existing = prev.find(t => t.id === id);
      if (existing && existing.kind === "file") {
        return prev.map(t => (t.id === id && t.kind === "file" ? { ...t, revealLine: line ?? t.revealLine } : t));
      }
      return [...prev, makeFileTab(path, line)];
    });
    setActiveTabId(id);
    setOpen(true);
  };

  const closeTab = (tabId: string) => {
    setTabs(prev => {
      const idx = prev.findIndex(t => t.id === tabId);
      const next = prev.filter(t => t.id !== tabId);
      if (activeTabId === tabId) {
        const fallback = next[Math.min(idx, next.length - 1)] ?? null;
        setActiveTabId(fallback?.id ?? null);
      }
      return next;
    });
  };

  const changeViewMode = (tabId: string, mode: InspectorFileViewMode) => {
    setTabs(prev => prev.map(t => (t.id === tabId && t.kind === "file" ? { ...t, viewMode: mode } : t)));
  };

  const retryFile = (path: string) => {
    setContents(prev => ({
      ...prev,
      [path]: { status: "ready", content: "// 重试后成功加载工作区文件\nexport const recovered = true;\n", sizeBytes: 72 },
    }));
  };

  return (
    <TooltipProvider>
      <div className="flex h-dvh w-full flex-col bg-canvas text-primary">
        {/* 顶部简化上下文条 */}
        <header className="flex h-10 shrink-0 items-center justify-between border-b border-hairline bg-canvas px-3">
          <div className="flex min-w-0 items-center gap-2 text-xs">
            <span className="font-semibold text-primary">Workloom</span>
            <span className="text-muted">/</span>
            <span className="truncate text-secondary">右侧多标签工作面与本地文件预览</span>
          </div>
          <Button
            size="sm"
            variant={open ? "outline" : "ghost"}
            aria-expanded={open}
            onClick={() => setOpen(v => !v)}
          >
            <PanelRight aria-hidden="true" className="size-3.5" />
            {open ? "收起工作面" : "打开工作面"}
          </Button>
        </header>

        {/* 主分屏区：左侧模拟对话流 + 右侧 InspectorPanel */}
        <div className="relative flex min-h-0 flex-1 overflow-hidden">
          <main className="min-w-0 flex-1 overflow-y-auto bg-surface p-6">
            <div className="mx-auto max-w-2xl space-y-5 text-sm leading-relaxed">
              <div className="ml-auto max-w-[80%] rounded-xl bg-subtle px-4 py-2.5 text-primary">
                帮我把主工作区与隔离工作树的差异整理成可视化 HTML，并附上设计文档与相关代码位置。
              </div>

              <div className="space-y-3 text-primary">
                <p>
                  已生成对照页与相关文档，点击下方任意文件芯片将在右侧工作面中打开对应标签，不再跳转回当前页：
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <FileLinkChip
                    label="查看本地 HTML：主工作区与隔离工作树对照"
                    path="artifacts/visual/workspace-vs-worktree.html"
                    active={open && activeTabId === "file:artifacts/visual/workspace-vs-worktree.html"}
                    onOpen={openFile}
                  />
                  <FileLinkChip
                    label="design.md"
                    path="docs/plans/active/2026-12-09-issue-257-right-inspector-preview/design.md"
                    active={open && activeTabId === "file:docs/plans/active/2026-12-09-issue-257-right-inspector-preview/design.md"}
                    onOpen={openFile}
                  />
                  <FileLinkChip
                    label="message-markdown.tsx"
                    path="apps/desktop/src/features/thread/message-markdown.tsx"
                    line={15}
                    active={open && activeTabId === "file:apps/desktop/src/features/thread/message-markdown.tsx"}
                    onOpen={openFile}
                  />
                </div>

                <div className="pt-2 text-xs text-muted">
                  异常态快速验证：
                  <span className="ml-2 inline-flex flex-wrap gap-1.5">
                    <FileLinkChip label="加载中" path="apps/desktop/src/features/inspector/pending.ts" onOpen={openFile} />
                    <FileLinkChip label="路径越界" path="/etc/passwd" onOpen={openFile} />
                    <FileLinkChip label="文件超限" path="artifacts/dumps/trace-capture.json" onOpen={openFile} />
                    <FileLinkChip label="失败可重试" path="apps/desktop/src/features/inspector/flaky.ts" onOpen={openFile} />
                  </span>
                </div>
              </div>
            </div>
          </main>

          <InspectorPanel
            open={open}
            width={narrow ? 360 : panelWidth}
            modal={narrow}
            tabs={tabs}
            activeTabId={activeTabId}
            fileContents={contents}
            onSelectTab={setActiveTabId}
            onCloseTab={closeTab}
            onClosePanel={() => setOpen(false)}
            onChangeViewMode={changeViewMode}
            onRetryFile={retryFile}
            onQuickLaunch={openWorkingDiff}
            diffContent={activeDiff && (
              <DiffTabView
                allowTurn={false}
                scope={activeDiff.scope}
                viewMode={activeDiff.viewMode}
                summaryStatus="ready"
                summary={activeDiff.scope === "working" ? WORKING_DIFF_SUMMARY : undefined}
                patches={WORKING_DIFF_PATCHES}
                onChangeScope={scope => updateDiff({ scope })}
                onChangeViewMode={viewMode => updateDiff({ viewMode })}
                onRefresh={() => {}}
                onOpenSourceFile={openFile}
              />
            )}
            renderMarkdown={content => (
              <div className="space-y-3 text-sm leading-relaxed text-primary">
                <h1 className="text-base font-semibold">右侧工作面交互说明</h1>
                <p className="text-secondary">
                  点击消息流中的本地文件芯片后，在右侧线程级工作面中打开对应标签，不再发生页面自跳。
                </p>
                <div className="rounded-md border border-hairline bg-subtle/50 p-3 text-xs leading-6 text-secondary">
                  {content.split("\n").filter(l => l.startsWith("- ")).map(line => (
                    <div key={line}>{line}</div>
                  ))}
                </div>
                <div className="pt-1">
                  <span className="mr-2 text-xs text-muted">文档内相对链接：</span>
                  <FileLinkChip
                    label="message-markdown.tsx"
                    path="apps/desktop/src/features/thread/message-markdown.tsx"
                    line={11}
                    onOpen={openFile}
                  />
                </div>
              </div>
            )}
          />
        </div>
      </div>
    </TooltipProvider>
  );
}

const meta = {
  title: "Design-Only/Right Inspector Panel",
  component: InspectorReviewWorkbench,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof InspectorReviewWorkbench>;

export default meta;
type Story = StoryObj<typeof meta>;

export const HtmlSandboxPreview: Story = {
  args: {
    initialTabs: [
      makeFileTab("artifacts/visual/workspace-vs-worktree.html", undefined, "preview"),
      makeFileTab("docs/plans/active/2026-12-09-issue-257-right-inspector-preview/design.md", undefined, "preview"),
      makeFileTab("apps/desktop/src/features/thread/message-markdown.tsx", 15, "source"),
    ],
    initialActiveTabId: "file:artifacts/visual/workspace-vs-worktree.html",
  },
};

export const MarkdownPreviewAndSource: Story = {
  args: {
    initialTabs: [
      makeFileTab("docs/plans/active/2026-12-09-issue-257-right-inspector-preview/design.md", undefined, "preview"),
      makeFileTab("artifacts/visual/workspace-vs-worktree.html", undefined, "preview"),
    ],
    initialActiveTabId: "file:docs/plans/active/2026-12-09-issue-257-right-inspector-preview/design.md",
  },
};

export const CodeFileWithLineHighlight: Story = {
  args: {
    initialTabs: [
      makeFileTab("apps/desktop/src/features/thread/message-markdown.tsx", 15, "source"),
    ],
    initialActiveTabId: "file:apps/desktop/src/features/thread/message-markdown.tsx",
  },
};

export const MultiTabWithBrowserPreview: Story = {
  args: {
    initialTabs: [
      makeFileTab("artifacts/visual/workspace-vs-worktree.html", undefined, "preview"),
      makeFileTab("docs/very-long-architecture-specification-document-name-for-tab-truncation-check.md", undefined, "preview"),
      makeFileTab("apps/desktop/src/features/thread/message-markdown.tsx", 15, "source"),
      {
        id: "browser:local-dev",
        kind: "browser",
        url: "http://localhost:5173/?preview=true",
        title: "localhost:5173",
        previewHtml: SAMPLE_HTML_DOC,
      },
    ],
    initialActiveTabId: "browser:local-dev",
    panelWidth: 540,
  },
};

export const EmptyLauncher: Story = {
  args: {
    initialTabs: [],
    initialActiveTabId: null,
  },
};

export const OutOfScopeError: Story = {
  args: {
    initialTabs: [
      makeFileTab("/etc/passwd"),
      makeFileTab("artifacts/dumps/trace-capture.json"),
      makeFileTab("apps/desktop/src/features/inspector/flaky.ts"),
    ],
    initialActiveTabId: "file:/etc/passwd",
  },
};

export const NarrowViewportDrawer: Story = {
  args: {
    initialTabs: [
      makeFileTab("artifacts/visual/workspace-vs-worktree.html", undefined, "preview"),
      makeFileTab("docs/very-long-architecture-specification-document-name-for-tab-truncation-check.md", undefined, "preview"),
    ],
    initialActiveTabId: "file:artifacts/visual/workspace-vs-worktree.html",
    narrow: true,
  },
  parameters: {
    viewport: { defaultViewport: "mobile1" },
  },
};

export const ImageAndDownloads: Story = {
  args: {
    initialTabs: ["images/预览.svg", "data/sample.bin", "artifacts/dumps/trace-capture.json"].map(path => makeFileTab(path)),
    initialActiveTabId: "file:images/预览.svg",
  },
};
