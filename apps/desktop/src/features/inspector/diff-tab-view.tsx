import { SettingsSelect } from "@/components/ui/settings-control-rows";
import { useTranslation } from "react-i18next";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ChevronsDownUp,
  ChevronsUpDown,
  Columns2,
  FolderTree,
  GitBranch,
  GitCompareArrows,
  RefreshCw,
  Rows2,
} from "lucide-react";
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
import { DiffFileHeader } from "./diff-file-header";
import { diffDirectories } from "./diff-directories";
import { MiniTree } from "./diff-mini-tree";
import { DiffFileBody } from "./diff-file-body";
import { DiffStatusBars } from "./diff-status-bars";

const EMPTY_FILES: readonly DiffFileStat[] = [];

export interface DiffTabViewProps {
  readonly allowTurn?: boolean;
  readonly threadId?: string | undefined;
  readonly runId?: string | undefined;
  readonly switchTurn?: { readonly label: string; readonly onSwitch: () => void } | undefined;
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
  threadId,
  runId,
  switchTurn,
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
  const turnScope = scope === "turn";
  const Picker = turnScope ? SettingsSelect : Select;
  const [single, setSingle] = useState(false);
  const [wrap, setWrap] = useState(false);
  const [numbers, setNumbers] = useState(true);
  const [query, setQuery] = useState("");
  const panelRef = useRef<HTMLDivElement>(null);
  const [narrow, setNarrow] = useState(narrowHint);
  useLayoutEffect(() => {
    const panel = panelRef.current?.closest<HTMLElement>("#thread-inspector-panel") ?? panelRef.current;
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
  const patchViewport = useRef<HTMLDivElement>(null);
  const pendingReveal = useRef<string | null>(null);
  const sectionRefs = useRef<Map<string, HTMLElement>>(new Map());

  const files = summary?.files ?? EMPTY_FILES;
  const directories = useMemo(() => diffDirectories(files), [files]);
  const activePath = selectedPath ?? files[0]?.path;
  const tree = useMemo(() => buildTurnDiffTree(files.filter(file => file.path.toLowerCase().includes(query.toLowerCase()))), [files, query]);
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
  }, [files, collapsedAt, onRequestPatch, revealRequestId, focusPath, single, activePath]);
  const effectiveViewMode: DiffViewMode = narrow ? "unified" : viewMode;

  // A collapsed file at the end cannot scroll past the old bottom. Follow only
  // this selection until its patch has laid out, never a later manual scroll.
  useLayoutEffect(() => {
    if (!selectedPath || summaryStatus !== "ready") return;
    const section = sectionRefs.current.get(selectedPath);
    if (!section) return;
    pendingReveal.current = selectedPath;
    const cancel = () => { pendingReveal.current = null; };
    const events = ["wheel", "pointerdown", "keydown", "touchstart"];
    for (const event of events) window.addEventListener(event, cancel, true);
    return () => {
      cancel();
      for (const event of events) window.removeEventListener(event, cancel, true);
    };
  }, [selectedPath, picked, revealRequestId, summaryStatus, threadId, scope, runId]);

  useLayoutEffect(() => {
    const path = pendingReveal.current;
    if (!path) return;
    const section = sectionRefs.current.get(path);
    const viewport = patchViewport.current;
    if (!section || !viewport || !section.dataset.patchPath) return;
    viewport.scrollTop += section.getBoundingClientRect().top - viewport.getBoundingClientRect().top;
    const status = patches[path]?.status;
    if (status === "ready" || status === "error") pendingReveal.current = null;
  }, [patches, picked, selectedPath, revealRequestId, summaryStatus, threadId, scope, runId]);

  useEffect(() => {
    if (!focusPath || revealRequestId <= handledRevealRef.current) return;
    if (summaryStatus !== "ready" || !files.some(file => file.path === focusPath)) return;
    handledRevealRef.current = revealRequestId;
    onRequestPatch?.(focusPath);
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
  };

  return (
    <div ref={panelRef} className="workspace-clear flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-surface">
      <div className="workspace-clear flex h-9 shrink-0 items-center justify-between gap-2 border-b border-hairline bg-surface px-2.5">
        <div className="flex min-w-0 items-center gap-2">
          {turnScope ? <>
            <Button size="sm" aria-pressed={single} onClick={() => setSingle(!single)}>{single ? t("diffAllFiles") : t("diffSingleFile")}</Button>
            <Button size="sm" aria-pressed={wrap} onClick={() => setWrap(!wrap)}>{t("diffWrap")}</Button>
            <Button size="sm" aria-pressed={numbers} onClick={() => setNumbers(!numbers)}>{t("diffNumbers")}</Button>
            <Button size="sm" onClick={() => document.fullscreenElement ? void document.exitFullscreen() : void panelRef.current?.requestFullscreen()}>{t("diffFocus")}</Button>
          </> : <fieldset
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
          </fieldset>}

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

      <DiffStatusBars turnScope={turnScope} summaryStatus={summaryStatus} summary={summary} switchTurn={switchTurn} />
      {narrow && summaryStatus === "ready" && files.length > 0 && (
        <div className="shrink-0 border-b border-hairline px-2.5 py-1">
          <Picker size="sm" aria-label={t("diffTree")} placeholder={t("diffTree")}
            value={(turnScope ? activePath : selectedPath) ?? ""} onValueChange={revealFile}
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
            {scope === "working" && <p className="text-xs text-secondary">{t("diffSame")}</p>}
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 overflow-hidden">
          {showTree && !narrow && (
            <aside
              aria-label={t("diffTree")}
              className="w-44 shrink-0 overflow-y-auto border-r border-hairline bg-canvas/50 p-1.5"
            >
              {turnScope && <input type="search" aria-label="搜索变更文件" placeholder="搜索文件" value={query}
                onChange={event => setQuery(event.target.value)} className="mb-2 w-full rounded-md border border-hairline bg-surface px-2 py-1 text-xs" />}
              <MiniTree
                nodes={tree}
                depth={0}
                activePath={turnScope ? activePath : selectedPath}
                onSelectFile={revealFile}
              />
            </aside>
          )}

          <div ref={patchViewport} className="min-w-0 flex-1 overflow-y-auto p-2.5">
            <div className={cn("space-y-2.5", wrap && "[&_td.whitespace-pre]:whitespace-pre-wrap [&_td.whitespace-pre]:break-all",
              !numbers && "[&_td.tabular-nums]:hidden")}>
              {files.map(file => {
                if (single && file.path !== activePath) return null;
                const isCollapsed = isSectionCollapsed(file.path);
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
                    <DiffFileHeader
                      file={file}
                      directory={directories.get(file.path)}
                      isCollapsed={isCollapsed}
                      copiedPath={copiedPath}
                      toggleSection={toggleSection}
                      onOpenSourceFile={onOpenSourceFile}
                      handleCopy={handleCopy}
                    />

                    {!isCollapsed && (
                      <DiffFileBody
                        file={file}
                        payload={patches[file.path]}
                        viewMode={effectiveViewMode}
                        threadId={threadId}
                        runId={turnScope ? runId : undefined}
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
