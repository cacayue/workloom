import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { FileCode2, GitCompareArrows, PanelRight, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Tooltip, TooltipProvider } from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import type {
  DiffPatchPayload,
  DiffScope,
  DiffViewMode,
  RunDiffSummary,
} from "@/lib/diff-tree";
import { DiffTabView } from "@/features/inspector/diff-tab-view";
import { TurnDiffTreeCard } from "@/features/thread/turn-diff-tree-card";

const SAMPLE_SUMMARY: RunDiffSummary = {
  source: "checkpoint",
  runId: "run_20261209_diff_01",
  files: [
    { path: "apps/desktop/src/features/inspector/diff-tab-view.tsx", status: "added", additions: 420, deletions: 0 },
    { path: "apps/desktop/src/features/inspector/inspector-panel.tsx", status: "modified", additions: 86, deletions: 42 },
    { path: "apps/desktop/src/lib/diff-tree.ts", status: "added", additions: 215, deletions: 0 },
    { path: "apps/desktop/src/features/thread/turn-changed-files-card.tsx", status: "modified", additions: 148, deletions: 52 },
    { path: "apps/server/src/runtime/workspace-git.ts", status: "modified", additions: 331, deletions: 834 },
    { path: "docs/plans/active/2026-12-09-issue-262-thread-diff-inspector/PLAN.md", status: "added", additions: 96, deletions: 0 },
    { path: "docs/plans/active/2026-12-09-issue-262-thread-diff-inspector/design.md", status: "added", additions: 295, deletions: 37 },
    { path: "packages/contracts/src/workspace/git-diff.ts", status: "added", additions: 5, deletions: 58 },
    { path: "PROGRESS.md", status: "modified", additions: 6, deletions: 3 },
  ],
  total: {
    fileCount: 21,
    additions: 1602,
    deletions: 1026,
    truncated: false,
  },
};

const DEGRADED_SUMMARY: RunDiffSummary = {
  source: "git-working",
  files: [
    { path: "apps/desktop/src/lib/diff-tree.ts", status: "modified", additions: 18, deletions: 4 },
    { path: "apps/desktop/public/hero-preview.png", status: "added", isBinary: true },
    { path: "artifacts/dumps/large-trace-export-with-very-long-filename-for-truncation-check.json", status: "modified", additions: 4200, deletions: 1800 },
    { path: "apps/server/src/runtime/flaky-diff.ts", status: "modified", additions: 12, deletions: 9 },
  ],
  total: {
    fileCount: 4,
    additions: 4230,
    deletions: 1813,
    truncated: true,
  },
};

const TOOL_REPORT_SUMMARY: RunDiffSummary = {
  source: "tool-report",
  runId: "run_non_git_02",
  files: [
    { path: "notes/architecture-overview.md", status: "modified", additions: 24, deletions: 6 },
    { path: "scripts/export-report.mjs", status: "added", additions: 58, deletions: 0 },
  ],
  total: {
    fileCount: 2,
    additions: 82,
    deletions: 6,
    truncated: false,
  },
};

const SAMPLE_PATCHES: Record<string, DiffPatchPayload> = {
  "PROGRESS.md": {
    status: "ready",
    patch: `@@ -12,6 +12,9 @@
 ## M1.5 进行中
 - #252 工作区与分支管理一期
 - #255 设置页面重构与工作台偏好管理
-- #257 右侧线程级多标签工作面（预览阶段）
+- #257 右侧线程级多标签工作面与本地文件预览（已合入）
+- #262 对话变更文件目录树卡片与右侧 Diff 审阅面板
+  - 已完成计划文档与同构 UI Design Story
+  - 等待人工审查签字后启动开发`,
  },
  "packages/contracts/src/workspace/git-diff.ts": {
    status: "ready",
    patch: `@@ -1,4 +1,9 @@
-export interface LegacyFileChange {
-  path: string;
-}
+export type DiffSource = "checkpoint" | "git-working" | "tool-report";
+export type DiffFileStatus = "added" | "modified" | "deleted" | "renamed" | "untracked";
+
+export interface DiffFileStat {
+  readonly path: string;
+  readonly status: DiffFileStatus;
+  readonly additions?: number;
+  readonly deletions?: number;
+}`,
  },
  "apps/desktop/src/lib/diff-tree.ts": {
    status: "ready",
    truncated: true,
    patch: `@@ -1,5 +1,11 @@
 export function buildTurnDiffTree(files: readonly DiffFileStat[]) {
-  return files.map(file => ({ kind: "file", id: file.path, file }));
+  const root = createMutableDir();
+  for (const file of files) {
+    insertIntoTrie(root, normalizePath(file.path), file);
+  }
+  return compressSingleChildDirectories(root);
 }`,
  },
  "apps/desktop/src/features/inspector/diff-tab-view.tsx": {
    status: "ready",
    patch: `@@ -1,3 +1,8 @@
+export function DiffTabView(props: DiffTabViewProps) {
+  // 支持 Scope 切换、Unified/Split 视图与按需加载
+  return <div className="flex min-h-0 flex-1 flex-col" />;
+}`,
  },
  "apps/desktop/src/features/inspector/inspector-panel.tsx": {
    status: "ready",
    patch: `@@ -48,6 +48,7 @@ export interface InspectorPanelProps {
   readonly onRetryFile?: ((path: string) => void) | undefined;
   readonly onCopyPath?: ((path: string) => void) | undefined;
   readonly onQuickLaunch?: ((action: "files" | "diff" | "browser" | "terminal") => void) | undefined;
+  readonly onOpenDiffTab?: (() => void) | undefined;
 }`,
  },
  "apps/desktop/src/features/thread/turn-changed-files-card.tsx": {
    status: "ready",
    patch: `@@ -14,5 +14,7 @@ export function TurnChangedFilesCard(props: Props) {
-  return <FlatList files={props.files} />;
+  return <TurnDiffTreeCard summary={props.summary} onOpenDiff={props.onOpenDiff} onSelectFile={props.onSelectFile} />;
 }`,
  },
  "apps/server/src/runtime/workspace-git.ts": {
    status: "ready",
    patch: `@@ -150,4 +150,9 @@ export function workspaceGit(store: WorkspaceStore) {
       await git([...args, "checkout", branch]);
       return gitOverview(projectId);
     },
+    async diffSummary(projectId: string) {
+      const raw = await git(["-C", root, "diff", "--numstat", "-z", "HEAD"]);
+      return parseNumstat(raw);
+    },
   };
 }`,
  },
  "docs/plans/active/2026-12-09-issue-262-thread-diff-inspector/PLAN.md": {
    status: "ready",
    patch: `@@ -0,0 +1,5 @@
+# #262 对话变更文件目录树卡片与右侧 Diff 审阅面板
+
+- Slice 1: 契约与只读 Git Diff 接口
+- Slice 2: 对话流压缩目录树卡片
+- Slice 3: 右侧 InspectorPanel Diff Tab`,
  },
  "docs/plans/active/2026-12-09-issue-262-thread-diff-inspector/design.md": {
    status: "ready",
    patch: `@@ -0,0 +1,4 @@
+# 设计：对话变更文件目录树卡片与右侧 Diff 审阅面板
+
+1. 单目录压缩树算法
+2. 复用型 Diff Tab 与 revealRequestId 异步定位`,
  },
  "apps/desktop/public/hero-preview.png": {
    status: "ready",
    skipReason: "binary",
  },
  "artifacts/dumps/large-trace-export-with-very-long-filename-for-truncation-check.json": {
    status: "ready",
    skipReason: "too_large",
  },
  "apps/server/src/runtime/flaky-diff.ts": {
    status: "error",
    errorMessage: "读取工作区差异超时，请重试。",
  },
};

interface ReviewWorkbenchProps {
  readonly initialOpen?: boolean;
  readonly initialSummary?: RunDiffSummary;
  readonly initialSummaryStatus?: "loading" | "ready" | "error" | "not_git";
  readonly initialScope?: DiffScope;
  readonly initialViewMode?: DiffViewMode;
  readonly initialFocusPath?: string;
  readonly panelWidth?: number;
  readonly narrow?: boolean;
}

function ThreadDiffReviewWorkbench({
  initialOpen = true,
  initialSummary = SAMPLE_SUMMARY,
  initialSummaryStatus = "ready",
  initialScope = "turn",
  initialViewMode = "unified",
  initialFocusPath,
  panelWidth = 620,
  narrow = false,
}: ReviewWorkbenchProps) {
  const [open, setOpen] = useState(initialOpen);
  const [activeTab, setActiveTab] = useState<"diff" | string>("diff");
  const [sourceTabs, setSourceTabs] = useState<string[]>([]);
  const [scope, setScope] = useState<DiffScope>(initialScope);
  const [viewMode, setViewMode] = useState<DiffViewMode>(initialViewMode);
  const [summaryStatus, setSummaryStatus] = useState(initialSummaryStatus);
  const [focusPath, setFocusPath] = useState<string | undefined>(initialFocusPath);
  const [revealRequestId, setRevealRequestId] = useState(initialFocusPath ? 1 : 0);
  const [patches, setPatches] = useState<Record<string, DiffPatchPayload>>(SAMPLE_PATCHES);

  const openDiff = (path?: string) => {
    setOpen(true);
    setActiveTab("diff");
    if (path) {
      setFocusPath(path);
      setRevealRequestId(prev => prev + 1);
    }
  };

  const openSourceFile = (path: string) => {
    setSourceTabs(prev => (prev.includes(path) ? prev : [...prev, path]));
    setActiveTab(path);
    setOpen(true);
  };

  const closeSourceTab = (path: string) => {
    setSourceTabs(prev => prev.filter(item => item !== path));
    if (activeTab === path) setActiveTab("diff");
  };

  const handleRetryPatch = (path: string) => {
    setPatches(prev => {
      if (prev[path]?.status === "ready") return prev;
      return {
        ...prev,
        [path]: {
          status: "ready",
          patch: `@@ -1,3 +1,5 @@\n export function recoveredDiff() {\n-  return false;\n+  return true;\n }`,
        },
      };
    });
  };

  const handleRefresh = () => {
    if (summaryStatus === "error") setSummaryStatus("ready");
  };

  return (
    <TooltipProvider>
      <div className="flex h-dvh w-full flex-col bg-canvas text-primary">
        <header className="flex h-10 shrink-0 items-center justify-between border-b border-hairline bg-canvas px-3">
          <div className="flex min-w-0 items-center gap-2 text-xs">
            <span className="font-semibold text-primary">Workloom</span>
            <span className="text-muted">/</span>
            <span className="truncate text-secondary">对话变更文件目录树与右侧 Diff 审阅</span>
          </div>
          <Button
            size="sm"
            variant={open ? "outline" : "ghost"}
            aria-expanded={open}
            onClick={() => setOpen(v => !v)}
          >
            <PanelRight aria-hidden="true" className="size-3.5" />
            {open ? "收起差异面板" : "打开差异面板"}
          </Button>
        </header>

        <div className="relative flex min-h-0 flex-1 overflow-hidden">
          <main className="min-w-0 flex-1 overflow-y-auto bg-surface p-6">
            <div className="mx-auto max-w-[760px] space-y-5 text-sm leading-relaxed">
              <div className="ml-auto max-w-[80%] rounded-xl bg-subtle px-4 py-2.5 text-primary">
                帮我补齐对话流的变更文件目录树卡片，并支持点击右侧打开差异与单文件定位。
              </div>

              <div className="space-y-4 text-primary">
                <p>
                  已完成本轮改动。你可以在下方展开目录树查看各目录增删行汇总，或直接点击文件行 /「打开差异」在右侧工作面中审阅完整补丁：
                </p>

                <TurnDiffTreeCard
                  summary={initialSummary}
                  defaultOpen
                  activePath={open && activeTab === "diff" ? focusPath : undefined}
                  onOpenDiff={() => openDiff()}
                  onSelectFile={path => openDiff(path)}
                />
              </div>
            </div>
          </main>

          <aside
            aria-label="右侧检查器"
            inert={!open}
            aria-hidden={!open || undefined}
            style={{ width: open ? (narrow ? 360 : panelWidth) : 0 }}
            className="motion-width relative z-10 flex min-h-0 max-w-full shrink-0 flex-col overflow-clip max-lg:absolute max-lg:inset-y-0 max-lg:right-0"
          >
            <div
              className="relative flex min-h-0 flex-1 flex-col border-l border-hairline bg-surface"
              style={{ width: narrow ? 360 : panelWidth, maxWidth: "100dvw" }}
            >
              <header className="flex h-10 shrink-0 items-center border-b border-hairline bg-canvas">
                <div
                  role="tablist"
                  aria-label="右侧面板标签"
                  className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto px-1.5 [scrollbar-width:none]"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === "diff"}
                    onClick={() => setActiveTab("diff")}
                    className={cn(
                      "flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-sm border px-2 text-xs font-medium transition-colors",
                      activeTab === "diff"
                        ? "border-hairline bg-surface text-primary"
                        : "border-transparent text-secondary hover:bg-hover hover:text-primary",
                    )}
                  >
                    <GitCompareArrows aria-hidden="true" className="size-3.5 text-amber" />
                    <span>变更差异</span>
                  </button>

                  {sourceTabs.map(path => {
                    const selected = activeTab === path;
                    const title = path.split("/").at(-1) ?? path;
                    return (
                      <div
                        key={path}
                        className={cn(
                          "group flex h-7 max-w-[168px] shrink-0 items-center gap-1 rounded-sm border pr-1 pl-2 text-xs transition-colors",
                          selected
                            ? "border-hairline bg-surface text-primary"
                            : "border-transparent text-secondary hover:bg-hover hover:text-primary",
                        )}
                      >
                        <button
                          type="button"
                          role="tab"
                          aria-selected={selected}
                          title={path}
                          onClick={() => setActiveTab(path)}
                          className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left"
                        >
                          <FileCode2 aria-hidden="true" className="size-3.5 shrink-0 text-secondary" />
                          <span className="truncate font-medium">{title}</span>
                        </button>
                        <button
                          type="button"
                          aria-label={`关闭 ${title}`}
                          onClick={() => closeSourceTab(path)}
                          className="flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-xs text-muted hover:bg-active hover:text-primary"
                        >
                          <X aria-hidden="true" className="size-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>

                <div className="flex shrink-0 items-center gap-1 border-l border-hairline px-2">
                  <Kbd>⌘\</Kbd>
                  <Tooltip content="收起面板" side="bottom">
                    <Button size="iconSm" aria-label="收起面板" onClick={() => setOpen(false)}>
                      <X aria-hidden="true" className="size-3.5" />
                    </Button>
                  </Tooltip>
                </div>
              </header>

              {activeTab === "diff" ? (
                <DiffTabView
                  scope={scope}
                  viewMode={viewMode}
                  summaryStatus={summaryStatus}
                  summary={initialSummary}
                  patches={patches}
                  focusPath={focusPath}
                  revealRequestId={revealRequestId}
                  narrow={narrow}
                  onChangeScope={setScope}
                  onChangeViewMode={setViewMode}
                  onRefresh={handleRefresh}
                  onRequestPatch={handleRetryPatch}
                  onOpenSourceFile={openSourceFile}
                  onCopyPath={value => void navigator.clipboard?.writeText(value)}
                />
              ) : (
                <div className="flex flex-1 flex-col overflow-auto p-4 font-mono text-xs text-secondary">
                  <div className="mb-2 border-b border-hairline pb-2 text-primary">{activeTab}</div>
                  <pre className="whitespace-pre-wrap text-[11px] leading-6">
                    {`// 已从 Diff 文件头跳转至只读源码标签页\n// 路径：${activeTab}`}
                  </pre>
                </div>
              )}
            </div>
          </aside>
        </div>
      </div>
    </TooltipProvider>
  );
}

const meta = {
  title: "Design-Only/Thread Diff Inspector",
  component: ThreadDiffReviewWorkbench,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof ThreadDiffReviewWorkbench>;

export default meta;
type Story = StoryObj<typeof meta>;

export const DefaultUnifiedDiff: Story = {
  args: {
    initialOpen: true,
    initialSummary: SAMPLE_SUMMARY,
    initialSummaryStatus: "ready",
    initialScope: "turn",
    initialViewMode: "unified",
    initialFocusPath: "PROGRESS.md",
    panelWidth: 600,
  },
};

export const SplitViewMode: Story = {
  args: {
    initialOpen: true,
    initialSummary: SAMPLE_SUMMARY,
    initialSummaryStatus: "ready",
    initialScope: "working",
    initialViewMode: "split",
    initialFocusPath: "packages/contracts/src/workspace/git-diff.ts",
    panelWidth: 700,
  },
};

export const LoadingState: Story = {
  args: {
    initialOpen: true,
    initialSummary: SAMPLE_SUMMARY,
    initialSummaryStatus: "loading",
    panelWidth: 560,
  },
};

export const EmptyDiffState: Story = {
  args: {
    initialOpen: true,
    initialSummary: {
      source: "git-working",
      files: [],
      total: { fileCount: 0, additions: 0, deletions: 0, truncated: false },
    },
    initialSummaryStatus: "ready",
    initialScope: "working",
    panelWidth: 560,
  },
};

export const DegradedAndRetryStates: Story = {
  args: {
    initialOpen: true,
    initialSummary: DEGRADED_SUMMARY,
    initialSummaryStatus: "ready",
    initialScope: "working",
    initialViewMode: "unified",
    panelWidth: 620,
  },
};

export const NonGitToolReportFallback: Story = {
  args: {
    initialOpen: true,
    initialSummary: TOOL_REPORT_SUMMARY,
    initialSummaryStatus: "not_git",
    initialScope: "turn",
    panelWidth: 560,
  },
};

export const NarrowViewportDrawer: Story = {
  args: {
    initialOpen: true,
    initialSummary: SAMPLE_SUMMARY,
    initialSummaryStatus: "ready",
    initialScope: "turn",
    initialViewMode: "split",
    initialFocusPath: "PROGRESS.md",
    narrow: true,
  },
  parameters: {
    viewport: { defaultViewport: "mobile1" },
  },
};
