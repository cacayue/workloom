import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Columns2,
  Copy,
  ExternalLink,
  FolderTree,
  GitBranch,
  GitCompareArrows,
  RefreshCw,
  Rows2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import {
  buildTurnDiffTree,
  formatCompactCount,
  type DiffFileStat,
  type DiffFileStatus,
  type DiffPatchPayload,
  type DiffScope,
  type DiffTreeNode,
  type DiffViewMode,
  type RunDiffSummary,
} from "@/lib/diff-tree";
import { DiffFileBody } from "./diff-file-body";

const EMPTY_FILES: readonly DiffFileStat[] = [];

const STATUS_BADGE: Record<DiffFileStatus, { readonly letter: string; readonly tone: "sage" | "amber" | "danger" | "blue" | "neutral" }> = {
  added: { letter: "A", tone: "sage" },
  untracked: { letter: "U", tone: "sage" },
  modified: { letter: "M", tone: "amber" },
  deleted: { letter: "D", tone: "danger" },
  renamed: { letter: "R", tone: "blue" },
};

const SCOPE_LABELS: Record<DiffScope, string> = {
  turn: "本轮变更",
  working: "工作区",
  branch: "分支对比",
};

function MiniTree({
  nodes,
  depth,
  activePath,
  onSelectFile,
}: {
  readonly nodes: readonly DiffTreeNode[];
  readonly depth: number;
  readonly activePath?: string | undefined;
  readonly onSelectFile: (path: string) => void;
}) {
  return (
    <ul className="space-y-0.5">
      {nodes.map(node => {
        const paddingLeft = 8 + depth * 12;
        if (node.kind === "directory") {
          return (
            <li key={node.id}>
              <div
                style={{ paddingLeft }}
                className="truncate py-1 pr-2 font-mono text-[11px] text-muted"
                title={node.id}
              >
                {node.label}
              </div>
              <MiniTree
                nodes={node.children}
                depth={depth + 1}
                activePath={activePath}
                onSelectFile={onSelectFile}
              />
            </li>
          );
        }
        const selected = activePath === node.file.path;
        return (
          <li key={node.id}>
            <button
              type="button"
              onClick={() => onSelectFile(node.file.path)}
              style={{ paddingLeft }}
              title={node.file.path}
              className={cn(
                "flex w-full cursor-pointer items-center justify-between gap-1.5 rounded-xs py-1 pr-2 text-left font-mono text-[11px] transition-colors",
                selected ? "bg-active text-primary" : "text-secondary hover:bg-hover hover:text-primary",
              )}
            >
              <span className="truncate">{node.label}</span>
              <span className="shrink-0 text-[10px] tabular-nums">
                {node.file.additions !== undefined && <span className="text-sage">+{node.file.additions}</span>}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export interface DiffTabViewProps {
  readonly scope: DiffScope;
  readonly viewMode: DiffViewMode;
  readonly summaryStatus: "loading" | "ready" | "error" | "not_git";
  readonly summary?: RunDiffSummary | undefined;
  readonly errorMessage?: string | undefined;
  readonly patches: Readonly<Record<string, DiffPatchPayload>>;
  readonly focusPath?: string | undefined;
  readonly revealRequestId?: number | undefined;
  readonly narrow?: boolean | undefined;
  readonly onChangeScope: (scope: DiffScope) => void;
  readonly onChangeViewMode: (mode: DiffViewMode) => void;
  readonly onRefresh: () => void;
  readonly onRequestPatch?: ((path: string) => void) | undefined;
  readonly onOpenSourceFile: (path: string) => void;
  readonly onCopyPath?: ((path: string) => void) | undefined;
}

export function DiffTabView({
  scope,
  viewMode,
  summaryStatus,
  summary,
  errorMessage,
  patches,
  focusPath,
  revealRequestId = 0,
  narrow = false,
  onChangeScope,
  onChangeViewMode,
  onRefresh,
  onRequestPatch,
  onOpenSourceFile,
  onCopyPath,
}: DiffTabViewProps) {
  const [showTree, setShowTree] = useState(!narrow);
  const [copiedPath, setCopiedPath] = useState<string | null>(null);
  const [collapsedAt, setCollapsedAt] = useState<ReadonlyMap<string, number>>(() => new Map());
  const handledRevealRef = useRef<number>(0);
  const sectionRefs = useRef<Map<string, HTMLElement>>(new Map());

  const files = summary?.files ?? EMPTY_FILES;
  const tree = useMemo(() => buildTurnDiffTree(files), [files]);
  const effectiveViewMode: DiffViewMode = narrow ? "unified" : viewMode;

  useEffect(() => {
    if (!focusPath || revealRequestId <= handledRevealRef.current) return;
    if (summaryStatus !== "ready" || !files.some(f => f.path === focusPath)) return;

    handledRevealRef.current = revealRequestId;
    onRequestPatch?.(focusPath);
    sectionRefs.current.get(focusPath)?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [focusPath, revealRequestId, summaryStatus, files, onRequestPatch]);

  const isSectionCollapsed = (path: string) => {
    const marked = collapsedAt.get(path);
    if (marked === undefined) return false;
    if (focusPath === path && revealRequestId > marked) return false;
    return true;
  };

  const toggleSection = (path: string) => {
    const currentlyCollapsed = isSectionCollapsed(path);
    setCollapsedAt(prev => {
      const next = new Map(prev);
      if (currentlyCollapsed) {
        next.delete(path);
      } else {
        next.set(path, revealRequestId);
      }
      return next;
    });
    if (currentlyCollapsed) onRequestPatch?.(path);
  };

  const allCollapsed = files.length > 0 && files.every(f => isSectionCollapsed(f.path));
  const toggleAll = () => {
    if (allCollapsed) setCollapsedAt(new Map());
    else setCollapsedAt(new Map(files.map(f => [f.path, revealRequestId])));
  };

  const handleCopy = (path: string) => {
    onCopyPath?.(path);
    setCopiedPath(path);
    window.setTimeout(() => setCopiedPath(prev => (prev === path ? null : prev)), 1500);
  };

  const revealFile = (path: string) => {
    setCollapsedAt(prev => {
      if (!prev.has(path)) return prev;
      const next = new Map(prev);
      next.delete(path);
      return next;
    });
    onRequestPatch?.(path);
    sectionRefs.current.get(path)?.scrollIntoView({ block: "start", behavior: "smooth" });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-surface">
      <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-hairline bg-surface px-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <fieldset
            aria-label="差异范围"
            className="inline-flex items-center rounded-sm border border-hairline bg-canvas p-0.5"
          >
            {(["turn", "working", "branch"] as const).map(item => (
              <button
                key={item}
                type="button"
                aria-pressed={scope === item}
                onClick={() => onChangeScope(item)}
                className={cn(
                  "inline-flex h-5 cursor-pointer items-center rounded-xs px-1.5 text-[11px] font-medium transition-colors",
                  scope === item ? "bg-active text-primary" : "text-secondary hover:text-primary",
                )}
              >
                {SCOPE_LABELS[item]}
              </button>
            ))}
          </fieldset>

          {summary && summaryStatus === "ready" && (
            <span className="hidden items-center gap-1.5 font-mono text-[11px] tabular-nums sm:inline-flex">
              <span className="text-secondary">{summary.total.fileCount} 文件</span>
              {summary.total.additions !== undefined && (
                <span className="text-sage">+{formatCompactCount(summary.total.additions)}</span>
              )}
              {summary.total.deletions !== undefined && (
                <span className="text-danger">-{formatCompactCount(summary.total.deletions)}</span>
              )}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {!narrow && (
            <Tooltip content={showTree ? "隐藏文件树" : "显示文件树"} side="bottom">
              <Button
                size="iconSm"
                aria-label={showTree ? "隐藏文件树" : "显示文件树"}
                aria-pressed={showTree}
                onClick={() => setShowTree(v => !v)}
              >
                <FolderTree aria-hidden="true" className="size-3.5" />
              </Button>
            </Tooltip>
          )}

          {!narrow && (
            <fieldset
              aria-label="差异布局"
              className="inline-flex items-center rounded-sm border border-hairline bg-canvas p-0.5"
            >
              <button
                type="button"
                aria-pressed={effectiveViewMode === "unified"}
                aria-label="单栏视图"
                onClick={() => onChangeViewMode("unified")}
                className={cn(
                  "inline-flex size-5 cursor-pointer items-center justify-center rounded-xs transition-colors",
                  effectiveViewMode === "unified" ? "bg-active text-primary" : "text-secondary hover:text-primary",
                )}
              >
                <Rows2 aria-hidden="true" className="size-3" />
              </button>
              <button
                type="button"
                aria-pressed={effectiveViewMode === "split"}
                aria-label="并排视图"
                onClick={() => onChangeViewMode("split")}
                className={cn(
                  "inline-flex size-5 cursor-pointer items-center justify-center rounded-xs transition-colors",
                  effectiveViewMode === "split" ? "bg-active text-primary" : "text-secondary hover:text-primary",
                )}
              >
                <Columns2 aria-hidden="true" className="size-3" />
              </button>
            </fieldset>
          )}

          <Tooltip content={allCollapsed ? "全部展开" : "全部折叠"} side="bottom">
            <Button
              size="iconSm"
              aria-label={allCollapsed ? "全部展开" : "全部折叠"}
              onClick={toggleAll}
            >
              {allCollapsed ? (
                <ChevronsUpDown aria-hidden="true" className="size-3.5" />
              ) : (
                <ChevronsDownUp aria-hidden="true" className="size-3.5" />
              )}
            </Button>
          </Tooltip>

          <Tooltip content="刷新差异" side="bottom">
            <Button size="iconSm" aria-label="刷新差异" onClick={onRefresh}>
              <RefreshCw aria-hidden="true" className="size-3.5" />
            </Button>
          </Tooltip>
        </div>
      </div>

      {summaryStatus === "loading" ? (
        <output aria-label="正在加载差异" className="block space-y-3 p-4">
          <div className="h-7 w-full animate-pulse rounded-sm bg-subtle" />
          <div className="h-24 w-full animate-pulse rounded-sm bg-subtle" />
          <div className="h-7 w-full animate-pulse rounded-sm bg-subtle" />
          <div className="h-20 w-full animate-pulse rounded-sm bg-subtle" />
        </output>
      ) : summaryStatus === "not_git" ? (
        <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
          <div className="flex max-w-xs flex-col items-center gap-2.5 rounded-md border border-hairline bg-subtle/50 p-5">
            <GitBranch aria-hidden="true" className="size-5 text-muted" />
            <p className="text-sm font-medium text-primary">当前目录不是 Git 仓库</p>
            <p className="text-xs leading-relaxed text-secondary">
              无法计算工作区或分支差异；你仍可在对话流中查看工具回报的变更文件。
            </p>
          </div>
        </div>
      ) : summaryStatus === "error" ? (
        <div role="alert" className="flex flex-1 flex-col items-center justify-center p-6 text-center">
          <div className="flex max-w-xs flex-col items-center gap-3 rounded-md border border-hairline bg-subtle/50 p-5">
            <AlertTriangle aria-hidden="true" className="size-5 text-danger" />
            <div className="space-y-1">
              <p className="text-sm font-medium text-primary">读取差异失败</p>
              <p className="text-xs text-secondary">{errorMessage ?? "Git 命令执行超时或返回异常。"}</p>
            </div>
            <Button size="sm" variant="outline" onClick={onRefresh}>
              <RefreshCw aria-hidden="true" className="size-3.5" />
              重新加载
            </Button>
          </div>
        </div>
      ) : files.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
          <div className="flex max-w-xs flex-col items-center gap-2 rounded-md border border-hairline bg-subtle/40 p-5">
            <GitCompareArrows aria-hidden="true" className="size-5 text-muted" />
            <p className="text-sm font-medium text-primary">当前范围内无文件变更</p>
            <p className="text-xs text-secondary">工作区与基准快照一致。</p>
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 overflow-hidden">
          {showTree && !narrow && (
            <aside
              aria-label="变更文件树"
              className="w-44 shrink-0 overflow-y-auto border-r border-hairline bg-canvas/50 p-1.5"
            >
              <MiniTree
                nodes={tree}
                depth={0}
                activePath={focusPath}
                onSelectFile={revealFile}
              />
            </aside>
          )}

          <div className="min-w-0 flex-1 overflow-y-auto p-2.5">
            <div className="space-y-2.5">
              {files.map(file => {
                const isCollapsed = isSectionCollapsed(file.path);
                const statusMeta = STATUS_BADGE[file.status];
                const isFocused = focusPath === file.path;

                return (
                  <section
                    key={file.path}
                    ref={el => {
                      if (el) sectionRefs.current.set(file.path, el);
                      else sectionRefs.current.delete(file.path);
                    }}
                    className={cn(
                      "overflow-hidden rounded-md border bg-surface",
                      isFocused ? "border-strong" : "border-hairline",
                    )}
                  >
                    <header className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-hairline bg-canvas px-2.5 py-1.5">
                      <button
                        type="button"
                        aria-expanded={!isCollapsed}
                        onClick={() => toggleSection(file.path)}
                        className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left"
                      >
                        <ChevronRight
                          aria-hidden="true"
                          className={cn("size-3.5 shrink-0 text-muted transition-transform", !isCollapsed && "rotate-90")}
                        />
                        <Badge tone={statusMeta.tone}>{statusMeta.letter}</Badge>
                        <span
                          title={file.path}
                          className="truncate font-mono text-xs font-medium text-primary"
                        >
                          {file.path}
                        </span>
                      </button>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="inline-flex gap-1 font-mono text-[11px] tabular-nums">
                          {file.additions !== undefined && <span className="text-sage">+{file.additions}</span>}
                          {file.deletions !== undefined && <span className="text-danger">-{file.deletions}</span>}
                        </span>

                        <Tooltip content="在文件标签页打开" side="bottom">
                          <Button
                            size="iconSm"
                            aria-label={`打开源文件 ${file.path}`}
                            onClick={() => onOpenSourceFile(file.path)}
                          >
                            <ExternalLink aria-hidden="true" className="size-3" />
                          </Button>
                        </Tooltip>

                        <Tooltip content={copiedPath === file.path ? "已复制路径" : "复制路径"} side="bottom">
                          <Button
                            size="iconSm"
                            aria-label={`复制路径 ${file.path}`}
                            onClick={() => handleCopy(file.path)}
                          >
                            {copiedPath === file.path ? (
                              <Check aria-hidden="true" className="size-3 text-sage" />
                            ) : (
                              <Copy aria-hidden="true" className="size-3" />
                            )}
                          </Button>
                        </Tooltip>
                      </div>
                    </header>

                    {!isCollapsed && (
                      <DiffFileBody
                        file={file}
                        payload={patches[file.path]}
                        viewMode={effectiveViewMode}
                        onOpenSourceFile={onOpenSourceFile}
                        onRetryPatch={onRequestPatch}
                      />
                    )}
                  </section>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
