import type { Project } from "@workloom/contracts";
import { ArrowDown, ArrowLeft, ArrowUp, Search } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import {
  CommandPaletteBody,
  CommandPaletteDialog,
  CommandPaletteFooter,
  CommandPaletteHeader,
} from "@/components/ui/command-palette";
import { Kbd } from "@/components/ui/kbd";
import {
  abbreviateHomePath,
  ensureTrailingSeparator,
  filterBrowseEntries,
  getBrowseTabCompletion,
  isPathLikeInput,
  isValidFolderName,
  joinChildPath,
  pathBasename,
  resolveBrowseAction,
  splitBrowsePath,
  type AddProjectRequest,
  type DirectoryBrowseResult,
} from "./add-project-palette-logic";
import { BrowsePanel, NewProjectPanel, SourcesPanel } from "./add-project-palette-views";

export type PaletteView = "sources" | "browse" | "new-project";

interface AddProjectPaletteProps {
  readonly open?: boolean;
  readonly projects: readonly Project[];
  readonly onBrowse: (path?: string) => Promise<DirectoryBrowseResult>;
  readonly onSubmit: (request: AddProjectRequest) => void;
  readonly onSettings?: ((projectId: string) => void) | undefined;
  readonly onClose: () => void;
  readonly pending?: boolean;
  readonly error?: string | undefined;
  readonly initialView?: PaletteView;
  readonly initialPath?: string;
}

interface PaletteRow {
  readonly id: string;
  readonly run: () => void;
}

export function AddProjectPalette({
  open = true,
  projects,
  onBrowse,
  onSubmit,
  onSettings,
  onClose,
  pending = false,
  error,
  initialView = "sources",
  initialPath = "~/",
}: AddProjectPaletteProps) {
  const { t } = useTranslation("workbench");
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const requestGenRef = useRef(0);
  const [composing, setComposing] = useState(false);

  const [view, setView] = useState<PaletteView>(initialView);
  const [sourceQuery, setSourceQuery] = useState("");
  const [browseQuery, setBrowseQuery] = useState(initialPath);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);

  const [newName, setNewName] = useState("");
  const [projectsRoot, setProjectsRoot] = useState("");
  const [initGit, setInitGit] = useState(true);
  const [hostSeparator, setHostSeparator] = useState<"/" | "\\">("/");
  const [homeDir, setHomeDir] = useState("");

  const [retryToken, setRetryToken] = useState(0);
  const [browseState, setBrowseState] = useState<{
    readonly targetDir: string;
    readonly token: number;
    readonly result: DirectoryBrowseResult | null;
    readonly failed: boolean;
  }>({ targetDir: "", token: -1, result: null, failed: false });

  const isMac = typeof navigator !== "undefined" && /mac|iphone|ipad/i.test(navigator.platform);
  const modLabel = isMac ? "⌘" : "Ctrl";
  const split = useMemo(() => splitBrowsePath(browseQuery, hostSeparator), [browseQuery, hostSeparator]);

  const activeProjectsByPath = useMemo(() => {
    const map = new Map<string, Project>();
    for (const p of projects) if (p.status === "active") map.set(p.workspaceRoot, p);
    return map;
  }, [projects]);

  const archivedProjects = useMemo(() => projects.filter(p => p.status === "archived"), [projects]);
  const archivedByPath = useMemo(() => {
    const map = new Map<string, Project>();
    for (const p of archivedProjects) map.set(p.workspaceRoot, p);
    return map;
  }, [archivedProjects]);

  useEffect(() => {
    if (!open || view !== "new-project" || projectsRoot) return;
    const gen = ++requestGenRef.current;
    void onBrowse(undefined).then(res => {
      if (requestGenRef.current !== gen) return;
      setHostSeparator(res.separator);
      setHomeDir(res.defaultRoot);
      setProjectsRoot(prev => prev || res.projectsRoot || res.defaultRoot);
    }, () => {});
  }, [open, view, projectsRoot, onBrowse]);

  useEffect(() => {
    if (!open || view !== "browse") return;
    const gen = ++requestGenRef.current;
    const requested = split.directoryPath;
    void onBrowse(requested).then(
      res => {
        if (requestGenRef.current !== gen) return;
        setHostSeparator(res.separator);
        if (res.defaultRoot) setHomeDir(res.defaultRoot);
        if (res.projectsRoot) setProjectsRoot(prev => prev || res.projectsRoot);
        setBrowseState({ targetDir: requested, token: retryToken, result: res, failed: false });
      },
      () => {
        if (requestGenRef.current !== gen) return;
        setBrowseState({ targetDir: requested, token: retryToken, result: null, failed: true });
      },
    );
  }, [open, view, split.directoryPath, retryToken, onBrowse]);

  useEffect(() => {
    if (open) queueMicrotask(() => inputRef.current?.focus());
  }, [open, view, browseQuery]);

  const isBrowseStale = browseState.targetDir !== split.directoryPath || browseState.token !== retryToken;
  const browseResult = isBrowseStale ? null : browseState.result;
  const { visibleEntries, exactEntry } = useMemo(
    () => filterBrowseEntries(browseResult?.entries ?? [], split.filterQuery),
    [browseResult, split.filterQuery],
  );

  const browseAction = useMemo(
    () => resolveBrowseAction({ result: browseResult, isStale: isBrowseStale, split, visibleEntries, exactEntry }),
    [browseResult, isBrowseStale, split, visibleEntries, exactEntry],
  );
  const targetPath = browseAction?.kind === "register" ? browseAction.path : browseAction?.fullPath;
  const submitTargetActive = targetPath ? activeProjectsByPath.get(targetPath) : undefined;
  const submitTargetArchived = targetPath ? archivedByPath.get(targetPath) : undefined;
  const canSubmitBrowse = Boolean(browseAction) && !pending && !submitTargetActive && !submitTargetArchived;

  const trimmedName = newName.trim();
  const canCreateProject = Boolean(!pending && projectsRoot.trim() && isValidFolderName(trimmedName));
  const previewPath = projectsRoot && trimmedName ? joinChildPath(projectsRoot, trimmedName, hostSeparator) : "";

  const openBrowse = useCallback(async (startPath?: string) => {
    if (!startPath && window.workloomDesktop) {
      const selected = await window.workloomDesktop.chooseDirectory();
      if (!selected) return;
      startPath = ensureTrailingSeparator(selected, hostSeparator);
    }
    setHighlightedId(null);
    setBrowseQuery(startPath ?? ensureTrailingSeparator("~", hostSeparator));
    setView("browse");
  }, [hostSeparator]);

  const goBack = useCallback(() => {
    if (pending) return;
    requestGenRef.current += 1;
    setHighlightedId(null);
    if (view !== "sources") setView("sources");
  }, [pending, view]);

  const drillInto = useCallback((fullPath: string) => {
    setHighlightedId(null);
    setBrowseQuery(ensureTrailingSeparator(abbreviateHomePath(fullPath, homeDir, hostSeparator), hostSeparator));
  }, [homeDir, hostSeparator]);

  const confirmBrowseTarget = useCallback(() => {
    if (!canSubmitBrowse || !browseAction) return;
    if (browseAction.kind === "create") {
      onSubmit({ mode: "create", parentDir: browseAction.parentDir, name: browseAction.name, initGit: true });
      return;
    }
    onSubmit({ mode: "register", workspaceRoot: browseAction.path, name: pathBasename(browseAction.path) || browseAction.path });
  }, [canSubmitBrowse, browseAction, onSubmit]);

  const confirmCreateProject = useCallback(() => {
    if (!canCreateProject) return;
    onSubmit({ mode: "create", parentDir: projectsRoot.trim(), name: trimmedName, initGit });
  }, [canCreateProject, onSubmit, projectsRoot, trimmedName, initGit]);

  const rows = useMemo<readonly PaletteRow[]>(() => {
    if (view === "sources") {
      const q = sourceQuery.trim().toLowerCase();
      const base: PaletteRow[] = [
        { id: "source:new-project", run: () => { setHighlightedId(null); setView("new-project"); } },
        { id: "source:local-folder", run: () => openBrowse() },
      ].filter(item => {
        if (!q) return true;
        const text = item.id === "source:new-project"
          ? `${t("createNewProject")} ${t("paletteNewProjectDesc")} new project`.toLowerCase()
          : `${t("paletteLocalFolder")} ${t("paletteLocalFolderDesc")} local folder`.toLowerCase();
        return text.includes(q);
      });
      const archivedRows: PaletteRow[] = onSettings
        ? archivedProjects
            .filter(p => !q || `${p.name} ${p.workspaceRoot}`.toLowerCase().includes(q))
            .map(p => ({ id: `archived:${p.id}`, run: () => { if (!pending) onSettings(p.id); } }))
        : [];
      return [...base, ...archivedRows];
    }
    if (view === "browse") {
      if (!browseResult || browseResult.status !== "ready") return [];
      const list: PaletteRow[] = [];
      if (browseResult.parentPath !== null && !split.filterQuery) {
        const upPath = browseResult.parentPath;
        list.push({ id: "browse:up", run: () => drillInto(upPath) });
      }
      for (const entry of visibleEntries) {
        list.push({ id: `browse:${entry.fullPath}`, run: () => drillInto(entry.fullPath) });
      }
      return list;
    }
    return [{ id: "new:git", run: () => setInitGit(prev => !prev) }];
  }, [view, sourceQuery, t, openBrowse, onSettings, archivedProjects, pending, browseResult, split.filterQuery, visibleEntries, drillInto]);

  const visibleRowIds = useMemo(() => new Set(rows.map(r => r.id)), [rows]);
  const effectiveHighlightId = useMemo(() => {
    if (highlightedId && visibleRowIds.has(highlightedId)) return highlightedId;
    if (view === "sources" && rows.length > 0) return rows[0]!.id;
    return null;
  }, [highlightedId, visibleRowIds, rows, view]);

  const isPrimaryMod = (e: KeyboardEvent) => (isMac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey);

  function handleInputKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (composing || e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (rows.length === 0) return;
      e.preventDefault();
      const idx = rows.findIndex(r => r.id === effectiveHighlightId);
      const next = e.key === "ArrowDown"
        ? (idx < 0 ? 0 : (idx + 1) % rows.length)
        : (idx <= 0 ? rows.length - 1 : idx - 1);
      setHighlightedId(rows[next]!.id);
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      if (e.repeat || pending) return;
      if (isPrimaryMod(e)) {
        if (view === "browse") confirmBrowseTarget();
        else if (view === "new-project") confirmCreateProject();
        return;
      }
      const activeRow = rows.find(r => r.id === effectiveHighlightId);
      if (activeRow) { activeRow.run(); return; }
      if (view === "browse") confirmBrowseTarget();
      else if (view === "new-project") confirmCreateProject();
      return;
    }
    if (e.key === "Backspace" && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
      const currentVal = view === "sources" ? sourceQuery : view === "new-project" ? newName : browseQuery;
      if (currentVal === "" && view !== "sources") { e.preventDefault(); goBack(); }
      return;
    }
    if (e.key === "Tab" && !e.shiftKey && view === "browse" && browseResult?.status === "ready" && !isBrowseStale) {
      const el = e.currentTarget;
      if (el.selectionStart !== el.value.length || el.selectionEnd !== el.value.length) return;
      const completion = getBrowseTabCompletion(visibleEntries, split.filterQuery);
      if (!completion) return;
      e.preventDefault();
      const baseDisplay = ensureTrailingSeparator(abbreviateHomePath(browseResult.currentPath, homeDir, hostSeparator), hostSeparator);
      setHighlightedId(null);
      setBrowseQuery(completion.isComplete ? ensureTrailingSeparator(`${baseDisplay}${completion.name}`, hostSeparator) : `${baseDisplay}${completion.name}`);
    }
  }

  const headerValue = view === "sources" ? sourceQuery : view === "new-project" ? newName : browseQuery;
  const headerPlaceholder = view === "sources" ? t("paletteSearchPlaceholder") : view === "new-project" ? t("paletteNewProjectPlaceholder") : `~${hostSeparator}`;
  const submitShortcut = effectiveHighlightId ? `${modLabel} Enter` : "Enter";

  const endAddon = view === "browse" ? (
    <Button size="xs" variant="ink" disabled={!canSubmitBrowse} onClick={confirmBrowseTarget}>
      <span>{browseAction?.kind === "create" ? t("paletteCreateAndAddAction") : t("paletteAddAction")}</span>
      <Kbd>{submitShortcut}</Kbd>
    </Button>
  ) : view === "new-project" ? (
    <Button size="xs" variant="ink" disabled={!canCreateProject} onClick={confirmCreateProject}>
      <span>{t("paletteCreateAction")}</span>
      <Kbd>{submitShortcut}</Kbd>
    </Button>
  ) : null;

  return (
    <CommandPaletteDialog open={open} onOpenChange={next => { if (!next && !pending) onClose(); }} title={t("addProject")} dismissDisabled={pending || composing}>
      <CommandPaletteHeader
        inputRef={inputRef}
        startAddon={view === "sources" ? <Search className="size-4" /> : (
          <Button size="iconSm" variant="ghost" aria-label={t("paletteBack")} disabled={pending} onClick={goBack}><ArrowLeft className="size-4" /></Button>
        )}
        endAddon={endAddon}
        inputProps={{
          value: headerValue,
          placeholder: headerPlaceholder,
          "aria-controls": listId,
          "aria-activedescendant": effectiveHighlightId ? `${listId}-${effectiveHighlightId}` : undefined,
          "aria-label": t("addProject"),
          className: view === "browse" ? "font-mono-code text-xs" : undefined,
          onCompositionStart: () => setComposing(true),
          onCompositionEnd: () => setComposing(false),
          onKeyDown: handleInputKeyDown,
          onChange: e => {
            const val = e.target.value;
            if (view === "sources") {
              if (!composing && isPathLikeInput(val)) openBrowse(val);
              else setSourceQuery(val);
            } else if (view === "new-project") setNewName(val);
            else setBrowseQuery(val);
          },
        }}
      />
      <CommandPaletteBody id={listId}>
        {view === "sources" && (
          <SourcesPanel listId={listId} visibleRowIds={visibleRowIds} archivedProjects={archivedProjects} highlightedId={effectiveHighlightId} pending={pending} onHover={setHighlightedId} onNewProject={() => { setHighlightedId(null); setView("new-project"); }} onLocalFolder={() => openBrowse()} onSettings={onSettings} />
        )}
        {view === "browse" && (
          <BrowsePanel listId={listId} isStale={isBrowseStale} failed={browseState.failed} result={browseResult} split={split} visibleEntries={visibleEntries} exactEntry={exactEntry} activeByPath={activeProjectsByPath} archivedByPath={archivedByPath} submitTargetArchived={submitTargetArchived} highlightedId={effectiveHighlightId} pending={pending} onRetry={() => setRetryToken(n => n + 1)} onHover={setHighlightedId} onDrillInto={drillInto} onSettings={onSettings} />
        )}
        {view === "new-project" && (
          <NewProjectPanel listId={listId} previewPath={previewPath} projectsRoot={projectsRoot} separator={hostSeparator} initGit={initGit} highlightedId={effectiveHighlightId} onHover={setHighlightedId} onToggleGit={() => setInitGit(prev => !prev)} />
        )}
        {error && <p role="alert" className="px-3 pt-2 text-xs text-danger">{error}</p>}
      </CommandPaletteBody>
      <CommandPaletteFooter>
        <span className="inline-flex items-center gap-1"><Kbd><ArrowUp className="size-2.5" /></Kbd><Kbd><ArrowDown className="size-2.5" /></Kbd><span>{t("paletteHintNavigate")}</span></span>
        <span className="inline-flex items-center gap-1">
          <Kbd>Enter</Kbd>
          <span>{view === "browse" && effectiveHighlightId ? t("paletteHintEnterDir") : view === "new-project" && !effectiveHighlightId ? t("paletteCreateAction") : t("paletteHintSelect")}</span>
        </span>
        {view !== "sources" && <span className="inline-flex items-center gap-1"><Kbd>Backspace</Kbd><span>{t("paletteHintBack")}</span></span>}
        <span className="inline-flex items-center gap-1"><Kbd>Esc</Kbd><span>{t("paletteHintClose")}</span></span>
      </CommandPaletteFooter>
    </CommandPaletteDialog>
  );
}
