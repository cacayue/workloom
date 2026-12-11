import { useTranslation } from "react-i18next";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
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
import { Select } from "@/components/ui/select";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import {
  buildTurnDiffTree,
  formatCompactCount,
  type DiffFileStat,

  type DiffPatchPayload,
  type DiffScope,

  type DiffViewMode,
  type RunDiffSummary,
} from "@/lib/diff-tree";
import { STATUS_BADGE } from "./diff-status";
import { MiniTree } from "./diff-mini-tree";
import { DiffFileBody } from "./diff-file-body";

const EMPTY_FILES: readonly DiffFileStat[] = [];

export interface DiffTabViewProps {
  readonly allowTurn?: boolean;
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
  readonly onRequestPatch?: ((path: string, retry?: boolean) => void) | undefined;
  readonly onOpenSourceFile: (path: string) => void;
  readonly onCopyPath?: ((path: string) => void) | undefined;
}

export function DiffTabView({
  scope, allowTurn = true,
  viewMode,
  summaryStatus,
  summary,
  errorMessage,
  patches,
  focusPath,
  revealRequestId = 0,
  narrow: narrowHint = false,
  onChangeScope,
  onChangeViewMode,
  onRefresh,
  onRequestPatch,
  onOpenSourceFile,
  onCopyPath,
}: DiffTabViewProps) {
  const { t } = useTranslation("workbench");
  const panelRef = useRef<HTMLDivElement>(null);
  const [narrow, setNarrow] = useState(narrowHint);
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const measure = () => setNarrow(panel.clientWidth < 560);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(panel);
    return () => observer.disconnect();
  }, []);
  const [showTree, setShowTree] = useState(true);
  const [picked, setPicked] = useState<{ path: string; revealId: number } | null>(null);
  const selectedPath = picked?.revealId === revealRequestId ? picked.path : focusPath;
  const [copiedPath, setCopiedPath] = useState<string | null>(null);
  const [collapsedAt, setCollapsedAt] = useState<ReadonlyMap<string, number>>(() => new Map());
  const handledRevealRef = useRef<number>(0);
  const sectionRefs = useRef<Map<string, HTMLElement>>(new Map());

  const files = summary?.files ?? EMPTY_FILES;
  const tree = useMemo(() => buildTurnDiffTree(files), [files]);
  useEffect(() => {
    if (!onRequestPatch) return;
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) {
        const path = (entry.target as HTMLElement).dataset.patchPath;
        if (path) onRequestPatch(path);
      }
    });
    for (const el of sectionRefs.current.values()) if (el.dataset.patchPath) observer.observe(el);
    return () => observer.disconnect();
  }, [files, collapsedAt, onRequestPatch, revealRequestId, focusPath]);
  const effectiveViewMode: DiffViewMode = narrow ? "unified" : viewMode;

  useEffect(() => {
    if (!focusPath || revealRequestId <= handledRevealRef.current) return;
    if (summaryStatus !== "ready" || !files.some(f => f.path === focusPath)) return;

    handledRevealRef.current = revealRequestId;
    onRequestPatch?.(focusPath);
    sectionRefs.current.get(focusPath)?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }, [focusPath, revealRequestId, summaryStatus, files, onRequestPatch]);

  const isSectionCollapsed = (path: string) => {
    const marked = collapsedAt.get(path);
    if (marked === undefined) return files.length > 20 && files.findIndex(f => f.path === path) >= 3 && focusPath !== path;
    if (marked === -1) return false;
    if (focusPath === path && revealRequestId > marked) return false;
    return true;
  };

  const toggleSection = (path: string) => {
    const currentlyCollapsed = isSectionCollapsed(path);
    setCollapsedAt(prev => {
      const next = new Map(prev);
      if (currentlyCollapsed) {
        next.set(path, -1);
      } else {
        next.set(path, revealRequestId);
      }
      return next;
    });
    if (currentlyCollapsed) onRequestPatch?.(path);
  };

  const allCollapsed = files.length > 0 && files.every(f => isSectionCollapsed(f.path));
  const toggleAll = () => {
    if (allCollapsed) setCollapsedAt(new Map(files.map(f => [f.path, -1])));
    else setCollapsedAt(new Map(files.map(f => [f.path, revealRequestId])));
  };

  const handleCopy = (path: string) => {
    onCopyPath?.(path);
    setCopiedPath(path);
    window.setTimeout(() => setCopiedPath(prev => (prev === path ? null : prev)), 1500);
  };

  const revealFile = (path: string) => {
    setPicked({ path, revealId: revealRequestId });
    setCollapsedAt(prev => {
      if (prev.get(path) === -1) return prev;
      const next = new Map(prev);
      next.set(path, -1);
      return next;
    });
    onRequestPatch?.(path);
    sectionRefs.current.get(path)?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  };

  return (
    <div ref={panelRef} className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-surface">
      <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-hairline bg-surface px-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <fieldset
            aria-label={t("diffScope")}
            className="inline-flex items-center rounded-sm border border-hairline bg-canvas p-0.5"
          >
            {(["turn", "working", "branch"] as const).map(item => (
              <button
                key={item}
                type="button"
                aria-pressed={scope === item}
                disabled={item === "turn" && !allowTurn} onClick={() => onChangeScope(item)}
                className={cn(
                  "inline-flex h-5 cursor-pointer items-center rounded-xs px-1.5 text-[11px] font-medium transition-colors",
                  scope === item ? "bg-active text-primary" : "text-secondary hover:text-primary",
                )}
              >
                {t(({ turn: "diffTurn", working: "diffWorking", branch: "diffBranch" } as const)[item])}
              </button>
            ))}
          </fieldset>

          {!narrow && summary && summaryStatus === "ready" && (
            <span className="hidden items-center gap-1.5 font-mono text-[11px] tabular-nums sm:inline-flex">
              <span className="text-secondary">{t("diffFiles", { count: summary.total.fileCount })}</span>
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
            <Tooltip content={showTree ? t("diffHideTree") : t("diffShowTree")} side="bottom">
              <Button
                size="iconSm"
                aria-label={showTree ? t("diffHideTree") : t("diffShowTree")}
                aria-pressed={showTree}
                onClick={() => setShowTree(v => !v)}
              >
                <FolderTree aria-hidden="true" className="size-3.5" />
              </Button>
            </Tooltip>
          )}

          {!narrow && (
            <fieldset
              aria-label={t("diffLayout")}
              className="inline-flex items-center rounded-sm border border-hairline bg-canvas p-0.5"
            >
              <button
                type="button"
                aria-pressed={effectiveViewMode === "unified"}
                aria-label={t("diffUnified")}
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
                aria-label={t("diffSplit")}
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

          <Tooltip content={allCollapsed ? t("diffExpandAll") : t("diffCollapseAll")} side="bottom">
            <Button
              size="iconSm"
              aria-label={allCollapsed ? t("diffExpandAll") : t("diffCollapseAll")}
              onClick={toggleAll}
            >
              {allCollapsed ? (
                <ChevronsUpDown aria-hidden="true" className="size-3.5" />
              ) : (
                <ChevronsDownUp aria-hidden="true" className="size-3.5" />
              )}
            </Button>
          </Tooltip>

          <Tooltip content={t("diffRefresh")} side="bottom">
            <Button size="iconSm" aria-label={t("diffRefresh")} onClick={onRefresh}>
              <RefreshCw aria-hidden="true" className="size-3.5" />
            </Button>
          </Tooltip>
        </div>
      </div>

      {narrow && summaryStatus === "ready" && files.length > 0 && (
        <div className="shrink-0 border-b border-hairline px-2.5 py-1">
          <Select size="sm" aria-label={t("diffTree")} placeholder={t("diffTree")}
            value={selectedPath ?? ""} onValueChange={revealFile}
            options={files.map(file => ({ value: file.path, label: file.path.split("/").at(-1), description: file.path, preserveI18n: true }))} />
        </div>
      )}
      {summaryStatus === "loading" ? (
        <output aria-label={t("diffLoading")} className="block space-y-3 p-4">
          <div className="h-7 w-full animate-pulse rounded-sm bg-subtle" />
          <div className="h-24 w-full animate-pulse rounded-sm bg-subtle" />
          <div className="h-7 w-full animate-pulse rounded-sm bg-subtle" />
          <div className="h-20 w-full animate-pulse rounded-sm bg-subtle" />
        </output>
      ) : summaryStatus === "not_git" ? (
        <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
          <div className="flex max-w-xs flex-col items-center gap-2.5 rounded-md border border-hairline bg-subtle/50 p-5">
            <GitBranch aria-hidden="true" className="size-5 text-muted" />
            <p className="text-sm font-medium text-primary">{t("diffNotGit")}</p>
            <p className="text-xs leading-relaxed text-secondary">
              {t("diffToolHint")}
            </p>
          </div>
        </div>
      ) : summaryStatus === "error" ? (
        <div role="alert" className="flex flex-1 flex-col items-center justify-center p-6 text-center">
          <div className="flex max-w-xs flex-col items-center gap-3 rounded-md border border-hairline bg-subtle/50 p-5">
            <AlertTriangle aria-hidden="true" className="size-5 text-danger" />
            <div className="space-y-1">
              <p className="text-sm font-medium text-primary">{t("diffError")}</p>
              <p className="text-xs text-secondary">{errorMessage ?? t("diffGitError")}</p>
            </div>
            <Button size="sm" variant="outline" onClick={onRefresh}>
              <RefreshCw aria-hidden="true" className="size-3.5" />
              {t("diffReload")}
            </Button>
          </div>
        </div>
      ) : files.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
          <div className="flex max-w-xs flex-col items-center gap-2 rounded-md border border-hairline bg-subtle/40 p-5">
            <GitCompareArrows aria-hidden="true" className="size-5 text-muted" />
            <p className="text-sm font-medium text-primary">{t("diffEmpty")}</p>
            <p className="text-xs text-secondary">{t("diffSame")}</p>
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 overflow-hidden">
          {showTree && !narrow && (
            <aside
              aria-label={t("diffTree")}
              className="w-44 shrink-0 overflow-y-auto border-r border-hairline bg-canvas/50 p-1.5"
            >
              <MiniTree
                nodes={tree}
                depth={0}
                activePath={selectedPath}
                onSelectFile={revealFile}
              />
            </aside>
          )}

          <div className="min-w-0 flex-1 overflow-y-auto p-2.5">
            <div className="space-y-2.5">
              {files.map(file => {
                const isCollapsed = isSectionCollapsed(file.path);
                const statusMeta = STATUS_BADGE[file.status];
                const isFocused = selectedPath === file.path;

                return (
                  <section
                    key={file.path} data-patch-path={isCollapsed ? undefined : file.path}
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

                        <Tooltip content={t("diffOpenSource")} side="bottom">
                          <Button
                            size="iconSm"
                            aria-label={t("diffOpenPath", { path: file.path })}
                            onClick={() => onOpenSourceFile(file.path)}
                          >
                            <ExternalLink aria-hidden="true" className="size-3" />
                          </Button>
                        </Tooltip>

                        <Tooltip content={copiedPath === file.path ? t("diffCopyDone") : t("diffCopy")} side="bottom">
                          <Button
                            size="iconSm"
                            aria-label={t("diffCopyPath", { path: file.path })}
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
