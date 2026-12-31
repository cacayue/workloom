import { ConversationLoading } from "@/features/thread/conversation-loading";
import { useDraftLabel } from "@/features/thread/project-input";
import { copyThreadReference } from "@/features/thread/reference-clipboard";
import { useHostInstance } from "@/features/host/api";
import { useSettings } from "@/features/settings/use-settings";
import { DiagnosticError } from "./diagnostic-error";
import { useTranslation } from "react-i18next";
import { Collapsible } from "@base-ui/react/collapsible";
import { SidebarFilters, type ThreadFilter } from "./sidebar-filters";
import { menuAria, workbenchShortcuts } from "./workbench-shortcuts";
import { ArrowLeft, ArrowRight, Check, PanelLeft, FolderPlus, ChevronRight, Pin, X } from "lucide-react";
import { MessageLookup } from "./message-lookup";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { threads } from "@/features/thread/api";
import { formatApiFailure } from "@/features/thread/thread-failure";
import { RenameThreadDialog } from "./rename-thread-dialog";
import { InspectThread, type SidebarThread } from "./paper-scale";
import { SidebarUndoNotice, type SidebarUndo } from "./sidebar-undo-notice";
import { groupPriority, indicators, sidebarActivity, sidebarStatus, statusText } from "./sidebar-status";
import { ActivityHeading, ActivityRow } from "./sidebar-activity";
import { useActivityOrder } from "./use-activity-order";
import { SidebarThreadItem } from "./sidebar-thread-item";
import type { Project, ThreadSummary } from "@workloom/contracts";
import { draftHasUserContent, type DraftSession } from "@/features/thread/draft-store";
import type { useThreadIndex } from "@/features/thread/thread-index";
import { useUiStore } from "@/stores/ui-store";
import { cn } from "@/lib/cn";
import { Button } from "../ui/button";
import { CollapsiblePanel } from "../ui/collapsible-panel";
import { Tooltip } from "../ui/tooltip";
import { ProjectImportDialog } from "./project-import-dialog";
import { ProjectTreeGroup } from "./sidebar-project-tree";
import { ProjectDialogs } from "./project-dialogs";
import { ThreadContextMenu, type ProjectAction, type ThreadAction } from "./sidebar-context-menus";
import { CompactThreadRow, DraftCard } from "./sidebar-items";
import type { WorkbenchTabId } from "./use-thread-tabs";

export function ThreadSidebar({ modal, blocked, index, activeId, open, drafts, openNew, openForProject, onProjectAdded, onDiscard, expanded, toggleSidebar, canGoBack, canGoForward, travel, cancelHistoryFocus, onFinish, notice, onExpire, onUndo }: {
  modal: boolean;
  blocked: boolean;
  index: ReturnType<typeof useThreadIndex>;
  activeId: WorkbenchTabId | null;
  open: (id: WorkbenchTabId) => void;
  drafts: Readonly<Record<string, DraftSession>>;
  openNew: (withProject: boolean) => void;
  openForProject: (projectId: string | null) => void;
  onProjectAdded?: (projectId: string) => void;
  onDiscard: (id: string) => void;
  expanded: boolean;
  toggleSidebar: () => void;
  canGoBack: boolean;
  canGoForward: boolean;
  travel: (offset: -1 | 1) => void;
  cancelHistoryFocus: () => void;
  onFinish: (id: string, action: "settle" | "archive") => void;
  notice: SidebarUndo | null; onExpire: () => void; onUndo: (notice: SidebarUndo) => void;
}) {
  const { t } = useTranslation("workbench");
  const draftLabel = useDraftLabel();
  const workbench = useSettings().snapshot.data?.settings.workbench;
  const [search, setSearch] = useState("");
  const [groupByProject, setGroupByProject] = useState(true);
  const [scope, setScope] = useState<ThreadFilter>("all");
  const [dialog, setDialog] = useState(false);
  // A thread switch changes the project used by Shift+New, not the filter controls.
  const navigation = useRef({ travel, openNew });
  useLayoutEffect(() => { navigation.current = { travel, openNew }; }, [travel, openNew]);
  const onHistoryKey = useCallback(({ key }: React.KeyboardEvent) => {
    if (key === "Tab" || (key === "Escape" && !modal)) cancelHistoryFocus();
  }, [cancelHistoryFocus, modal]);
  const controls = useMemo(() => (
    <>
      <div className="flex h-10 shrink-0 items-center gap-1 border-b border-hairline px-2">
        <Tooltip content={t("sidebar")} side="bottom" shortcut={workbenchShortcuts.sidebar.join("+")}>
          <Button data-overlay-close id={expanded ? "thread-sidebar-toggle" : undefined} size="iconSm" className="size-7 aria-expanded:text-primary" aria-label={t("sidebar")}
            aria-controls="thread-sidebar" aria-expanded={expanded} aria-keyshortcuts={menuAria("sidebar")} onClick={toggleSidebar}>
            <PanelLeft aria-hidden="true" />
          </Button>
        </Tooltip>
        <span className="mr-auto min-w-0 truncate text-sm font-semibold tracking-[-0.025em]">Workloom</span>
        <Tooltip content={t("addProject")} side="bottom">
          <Button size="iconSm" aria-label={t("addProject")} onClick={() => setDialog(true)}><FolderPlus /></Button>
        </Tooltip>
        <Tooltip content={t("back")} side="bottom">
          <Button size="iconSm" data-draft-return="history" aria-label={t("back")} disabled={!canGoBack} onClick={() => navigation.current.travel(-1)}><ArrowLeft aria-hidden="true" /></Button>
        </Tooltip>
        <Tooltip content={t("forward")} side="bottom">
          <Button size="iconSm" data-draft-return="history" aria-label={t("forward")} disabled={!canGoForward} onClick={() => navigation.current.travel(1)}><ArrowRight aria-hidden="true" /></Button>
        </Tooltip>
      </div>
      <SidebarFilters search={search} setSearch={setSearch} groupByProject={groupByProject} setGroupByProject={setGroupByProject}
        scope={scope} setScope={setScope} openNew={withProject => navigation.current.openNew(withProject)} />
    </>
  ), [canGoBack, canGoForward, expanded, groupByProject, scope, search, t, toggleSidebar]);
  const onlyRunning = scope === "running";
  const onlyArchived = scope === "archived";
  const collapsedProjects = useUiStore(state => state.collapsedProjectIds);
  const pinnedProjects = useUiStore(state => state.pinnedProjectIds);
  const setCollapsed = useUiStore(state => state.setProjectCollapsed);
  const setPinned = useUiStore(state => state.setProjectPinned);
  const [importProject, setImportProject] = useState<Project>();
  const [forkError, setForkError] = useState("");
  const forkTargets = useRef(new Map<string, string>());
  const forking = useRef(false);
  async function forkLatest(id: string) {
    if (forking.current) return;
    forking.current = true;
    setForkError("");
    let dispatched = false;
    try {
      const source = await threads.snapshot(id, new AbortController().signal, true, { limit: 1 });
      const run = source.runs.at(-1);
      if (!run || source.thread.activeRun || !("finishedAt" in run)) {
        setForkError(t("forkIncomplete"));
        return;
      }
      const key = JSON.stringify([id, run.id]);
      const target = forkTargets.current.get(key) ??
        source.pendingForks?.findLast(item => item.runId === run.id)?.targetId ?? crypto.randomUUID();
      forkTargets.current.set(key, target);
      dispatched = true;
      const result = await threads.fork(id, run.id, target);
      if (result.kind === "created") {
        forkTargets.current.delete(key);
        index.seedThreadIfAbsent(result.thread);
        open(`thread:${result.thread.id}`);
      } else if (result.reason === "unknown") {
        setForkError(t("forkUnknown", { id: target.slice(0, 8) }));
      } else if (result.reason === "notSent" || result.reason === "rejected") {
        setForkError(t("forkRejected", { id: target.slice(0, 8) }));
      } else {
        setForkError(t(result.reason === "unsupported" ? "forkUnavailable" : "forkIncomplete"));
      }
    } catch { setForkError(dispatched ? t("forkFailed") : errors("threads")); }
    finally { forking.current = false; }
  }
  const [copyError, setCopyError] = useState(false);
  const query = search.trim().toLowerCase();
  const activeThreadId = activeId?.startsWith("thread:") ? activeId.slice("thread:".length) : undefined;
  const activeLifecycleError = activeThreadId ? index.lifecycleErrors[activeThreadId] : undefined;

  const [filter, setFilter] = useState<string | null>();
  const [rename, setRename] = useState<ThreadSummary | null>(null);
  const { t: errors } = useTranslation("errors");
  const mutation = useMutation({
    mutationFn: ({ id, title }: { id: string; title: string }) => threads.rename(id, title),
    onSuccess: updated => { index.mergeCommandThread(updated, "lifecycle"); closeRename(); },
  });
  const visits = useUiStore(state => state.threadLastVisitedAt);
  const hostInstance = useHostInstance();
  const kindOf = (row: ThreadSummary) => sidebarStatus(row, index.contexts[row.id], visits[row.id]);
  const activityOrder = useActivityOrder(index.rows, {
    persist: true,
    loaded: !index.loading && !index.error,
    scope: hostInstance,
  });
  const activeOrderMap = new Map(activityOrder.map((id, i) => [id, i]));
  const pinnedThreadIds = useUiStore(state => state.pinnedThreadIds);
  const togglePinThread = useUiStore(state => state.togglePinThread);
  // The row can move between groups or disappear from the current search. Resolve it after commit.
  const focusAfterAction = useRef<string | null>(null);
  function closeRename() {
    focusAfterAction.current = rename?.id ?? null;
    setRename(null);
  }
  useLayoutEffect(() => {
    const id = focusAfterAction.current;
    focusAfterAction.current = null;
    if (!id) return;
    const row = document.getElementById(`sidebar-thread-${id}`);
    (row ?? document.querySelector<HTMLInputElement>('#thread-sidebar input[type="search"]'))?.focus();
  }, [pinnedThreadIds, rename]);
  const pins = new Set(pinnedThreadIds);
  const visiblePins = new Map<string, ThreadSummary>();
  const unpinnedRows: ThreadSummary[] = [];
  const working: ThreadSummary[] = [];
  const latest = new Map<string, string>();
  const settled: ThreadSummary[] = [];
  const archived = onlyArchived || (scope === "all" && query) ? index.archivedRows.filter(row => {
    if (filter !== undefined && row.projectId !== filter) return false;
    const name = index.projectLabel(row.projectId);
    return [row.title, name, row.sidebarMeta?.branch, row.latestProvider].some(value => value?.toLowerCase().includes(query));
  }) : [];
  for (const row of onlyArchived ? [] : index.rows) {
    if (row.parentThreadId) continue;
    if (filter !== undefined && row.projectId !== filter) continue;
    if (groupByProject && row.projectId && index.projectsById.get(row.projectId)?.status === "archived") continue;
    const key = row.projectId ?? "";
    if (row.updatedAt > (latest.get(key) ?? "")) latest.set(key, row.updatedAt);
    const context = index.contexts[row.id];
    const matches = !query || [row.title, index.projectLabel(row.projectId), context?.branch, row.latestProvider]
      .some(value => value?.toLowerCase().includes(query));
    if (!matches) continue;
    const activity = sidebarActivity(row);
    if (row.settledAt !== null && !activity) {
      settled.push(row);
    } else if (!onlyRunning || activity) {
      if (workbench?.sidebarRunningGroup && activity) working.push(row);
      else if (pins.has(row.id) && row.settledAt === null) visiblePins.set(row.id, row);
      else unpinnedRows.push(row);
    }
  }

  working.sort((a, b) => (activeOrderMap.get(a.id) ?? Infinity) - (activeOrderMap.get(b.id) ?? Infinity));
  const pinnedRows = pinnedThreadIds.flatMap(id => visiblePins.get(id) ?? []);
  const activeCount = working.length + pinnedRows.length + unpinnedRows.length;

  async function copyPath(path: string) {
    try { await navigator.clipboard.writeText(path); setCopyError(false); }
    catch { setCopyError(true); }
  }

  function perform(action: ThreadAction, row: SidebarThread) {
    const { thread } = row;
    const context = index.contexts[thread.id];
    switch (action) {
      case "fork": void forkLatest(thread.id); break;
      case "pin":
        focusAfterAction.current = thread.id;
        if (groupByProject && pins.has(thread.id) && collapsedProjects.includes(thread.projectId ?? "")) {
          setCollapsed(thread.projectId ?? "", false);
        }
        togglePinThread(thread.id);
        break;
      case "settle": if (thread.settledAt) void index.unsettle(thread.id); else onFinish(thread.id, "settle"); break;
      case "archive": onFinish(thread.id, "archive"); break;
      case "rename": mutation.reset(); setRename(thread); break;
      case "unread": if (!thread.activeRun && context?.completedAt) useUiStore.getState().markThreadUnread(thread.id, context.completedAt); break;
      case "filter": setFilter(filter === undefined ? thread.projectId : undefined); break;
      case "copyReference": void copyThreadReference(thread, thread.projectId ? context?.projectName : t("freeReference")).then(() => setCopyError(false), () => setCopyError(true)); break;
      case "copyTitle": void copyPath(thread.title); break;
      case "copyId": void copyPath(thread.id); break;
      case "copyBranch": if (row.branch) void copyPath(row.branch); break;
      case "copyPath": if (row.path) void copyPath(row.path); break;
    }
  }

  // One bridge for the entire list. Switching threads must not run a layout
  // effect for every row just to replace its action callbacks.
  const actions = useRef({ open, perform });
  useLayoutEffect(() => { actions.current = { open, perform }; });
  const rowActions = useMemo(() => ({
    onOpen: (id: string) => actions.current.open(`thread:${id}`),
    onAction: (action: ThreadAction, row: SidebarThread) => actions.current.perform(action, row),
  }), []);

  function renderActivityRow(thread: ThreadSummary) {
    const context = index.contexts[thread.id];
    const state = kindOf(thread);
    const project = thread.projectId ? index.projectsById.get(thread.projectId) : undefined;
    const projectLabel = index.projectLabel(thread.projectId);
    const pinned = pins.has(thread.id);
    const pending = index.settlingIds.has(thread.id);
    const row: SidebarThread = {
      thread, state,
      branch: context?.branch ?? null, path: context?.path ?? null, model: context?.model ?? null,
      completed: !!context?.completedAt, ...(context?.warning && { warning: context.warning }),
    };
    return <ThreadContextMenu key={thread.id} threadId={thread.id} pinned={pinned} busy={!!thread.activeRun}
      completed={row.completed} path={row.path} branch={row.branch} settled={!!thread.settledAt}
      filtered={filter !== undefined} canFork={!thread.readOnly && (!thread.projectId || project?.status === "active")}
      pending={pending} onAction={action => rowActions.onAction(action, row)}>
      <ActivityRow thread={thread} projectLabel={projectLabel} branch={row.branch} status={state}
        pinned={pinned} active={activeThreadId === thread.id} onOpen={rowActions.onOpen}
        actions={<>
          <InspectThread row={row} projectLabel={projectLabel} projectName={project?.name} />
          <Button size="iconSm" aria-label={t(pinned ? "unpin" : "pin")} aria-pressed={pinned}
            onClick={() => rowActions.onAction("pin", row)}><Pin className="size-3" /></Button>
          {!thread.activeRun && <Button size="iconSm" disabled={pending}
            aria-label={t("namedAction", { action: t(thread.settledAt ? "unsettle" : "settle"), title: thread.title })}
            onClick={() => rowActions.onAction("settle", row)}><Check className="size-3" /></Button>}
        </>} />
    </ThreadContextMenu>;
  }

  function renderThreadRow(thread: ThreadSummary, position: number, showProject: boolean, pinned = false) {
    const context = index.contexts[thread.id];
    const row: SidebarThread = { thread, state: kindOf(thread),
      branch: context?.branch ?? null, path: context?.path ?? null, model: context?.model ?? null,
      completed: !!context?.completedAt, ...(context?.warning && { warning: context.warning }) };
    return <SidebarThreadItem position={position} key={thread.id} {...row} projectLabel={index.projectLabel(thread.projectId)} projectHint={thread.projectId ? index.projectHints.get(thread.projectId) : undefined} project={thread.projectId ? index.projectsById.get(thread.projectId) : undefined}
      active={activeThreadId === thread.id} pinned={pinned} showProject={showProject} quickActions
      pending={index.settlingIds.has(thread.id)} filtered={filter !== undefined} {...rowActions} />;
  }

  const groups = new Map<string, ThreadSummary[]>();
  if (groupByProject && !onlyArchived) {
    const activeProjects = (index.projectList.data ?? []).filter(project => project.status === "active" && (filter === undefined || project.id === filter));
    for (const project of activeProjects) {
      if (!onlyRunning && index.projectLabel(project.id).toLowerCase().includes(query)) groups.set(project.id, []);
    }
    for (const row of [...pinnedRows, ...unpinnedRows]) {
      const key = row.projectId ?? "";
      const group = groups.get(key);
      if (group) group.push(row);
      else groups.set(key, [row]);
    }
  }
  const sort = workbench?.sidebarProjectSort ?? "pinned_recent";
  const name = (id: string) => index.projectsById.get(id)?.name ?? "";
  const orderedGroups = [...groups].sort(([a], [b]) => Number(!a) - Number(!b)
    || (sort === "pinned_recent" ? Number(pinnedProjects.includes(b)) - Number(pinnedProjects.includes(a)) : 0)
    || (sort === "name" ? 0 : (latest.get(b) ?? "").localeCompare(latest.get(a) ?? ""))
    || name(a).localeCompare(name(b)));

  function compactProject(id: string | null) {
    const hint = id && index.projectHints.get(id);
    return hint ? `${name(id)} · ${hint}` : undefined;
  }
  const visibleDrafts = onlyArchived ? [] : Object.values(drafts).flatMap(draft => {
    if (draft.phase !== "editing" || (!draftHasUserContent(draft) && !draft.mainPresetId && !draft.crewMix?.selectedPresetIds.length)) return [];
    const title = draftLabel(draft);
    const { projectId } = draft.binding;
    if (filter !== undefined && projectId !== filter) return [];
    const project = index.projectLabel(projectId);
    return [title, project].some(value => value?.toLowerCase().includes(query))
      ? [{ draft, title, project, projectId }]
      : [];
  });

  const noResults = !groups.size && visibleDrafts.length + activeCount + settled.length + archived.length === 0;
  const needsProjects = (groupByProject && !onlyArchived) || !!query;
  const projectsPending = needsProjects && index.projectList.isPending;
  const projectsFailed = needsProjects && !index.projectList.data && index.projectList.isError;
  const empty = index.loading
    ? <ConversationLoading className="block px-2 py-2 text-[12px] text-secondary" />
    : projectsPending ? (index.projectsWaiting ? t("projectsLoading") : null)
    : projectsFailed ? null
    : noResults && query && onlyRunning ? t("noRunningMatches", { menu: t("menu"), all: t("all") })
    : noResults && query ? <MessageLookup key={query} term={search.trim()} dismiss={modal ? toggleSidebar : undefined}
        sources={index.allRows.filter(row => !row.parentThreadId && (!onlyArchived || row.archivedAt) &&
          (filter === undefined || row.projectId === filter) &&
          (!groupByProject || !row.projectId || row.archivedAt || index.projectsById.get(row.projectId)?.status !== "archived"))
          .map(({ id, projectId, title }) => ({ id, projectId, title, project: index.projectLabel(projectId) ?? t("noProject") }))} />
    : onlyRunning && activeCount === 0 ? t("noRunning")
    : noResults ? t(onlyArchived ? "noArchivedThreads" : "noThreads")
    : null;

  function projectAction(project: Project, action: ProjectAction) {
    setCopyError(false);
    switch (action) {
      case "import": setImportProject(project); break;
      case "newThread": openForProject(project.id); break;
      case "settings": useUiStore.getState().openSettings({ section: "workspace", projectId: project.id }); break;
      case "pin": setPinned(project.id, !pinnedProjects.includes(project.id)); break;
      case "copyPath": void copyPath(project.workspaceRoot); break;
    }
  }
  return (
    <div
      id="thread-sidebar"
      aria-label={t("list")}
      role={modal ? "dialog" : "complementary"}
      aria-modal={modal || undefined}
      tabIndex={-1}
      onKeyDownCapture={onHistoryKey}
      inert={!expanded || blocked}
      className={cn(
        "workspace-nav workspace-sidebar w-[240px] shrink-0 flex-col border-r border-hairline bg-surface outline-none max-md:absolute max-md:inset-y-0 max-md:left-0 max-md:z-20 max-md:max-w-[max(85vw,min(192px,calc(100vw-8px)))] max-md:shadow-popover",
        expanded ? "flex" : "hidden",
      )}
    >
      {controls}

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2 [scrollbar-width:none]">
        {filter !== undefined && <Button size="xs" onClick={() => setFilter(undefined)}><X className="size-3" />{t("allProjects")} · {index.projectLabel(filter)}</Button>}
        {modal && activeLifecycleError && activeLifecycleError.action !== "archive" && <div role="alert" className="px-2 text-xs text-danger"><DiagnosticError key={`${activeLifecycleError.threadId}:${activeLifecycleError.action}`} {...activeLifecycleError} /></div>}
        {forkError && <p role="alert" className="px-2 py-1 text-xs text-danger">{forkError}</p>}
        {index.error && <div role="alert" className="px-2 py-1 text-[12px] text-danger"><DiagnosticError error={index.error} action="threads" /></div>}

        {needsProjects && index.projectList.isError && <div role="alert" className="px-2 text-xs text-danger">{t("projectsReadFailed")} <Button size="xs" onClick={() => void index.projectList.refetch()}>{t("attRetry")}</Button></div>}
        {copyError && <p role="alert" className="px-2 text-xs text-danger">{t("attCopyFailed")}</p>}
        {(onlyArchived || archived.length > 0) && (
          <section className="space-y-0.5" aria-label={t("archivedThreads")}>
            <h3 className="px-2 pb-0.5 text-meta font-medium text-muted">{t("archivedThreads")}</h3>
            {archived.map(thread => <CompactThreadRow key={thread.id} thread={thread}
              project={index.projectLabel(thread.projectId)} compactProject={compactProject(thread.projectId)}
              active={activeId === `thread:${thread.id}`} onOpen={() => open(`thread:${thread.id}`)} />)}
          </section>
        )}
        {working.length > 0 && (
          <section aria-label={t("activityTitle")} className={cn("space-y-0.5", (visibleDrafts.length > 0 || pinnedRows.length > 0 || unpinnedRows.length > 0) && "border-b border-hairline pb-2")}>
            <ActivityHeading visible={working} />
            {working.map(renderActivityRow)}
          </section>
        )}
        {visibleDrafts.length > 0 && (
          <section className={cn("space-y-1", activeCount > 0 && "border-b border-hairline pb-2")} aria-label={t("drafts")}>
            {visibleDrafts.map(({ draft, title, project, projectId }) => {
              const id = `draft:${draft.id}` as const;
              return (
                <DraftCard
                  key={id}
                  draft={draft}
                  title={title}
                  project={project}
                  compactProject={compactProject(projectId)}
                  projectId={projectId}
                  active={activeId === id}
                  onOpen={() => open(id)}
                  onDiscard={() => onDiscard(draft.id)}
                />
              );
            })}
          </section>
        )}

        {pinnedRows.length > 0 && (
          <section aria-label={t("pins")} className={cn("space-y-0.5", unpinnedRows.length > 0 && "border-b border-hairline pb-2")}>
            {pinnedRows.map((row, i) => renderThreadRow(row, i, true, true))}
          </section>
        )}

        {groupByProject ? (
          <div className="space-y-1.5">
            {orderedGroups.map(([projectKey, rows]) => {
              const project = index.projectsById.get(projectKey);
              const name = project?.name ?? index.projectLabel(projectKey);
              const isOpen = !!query || !collapsedProjects.includes(projectKey);
              const kinds = isOpen ? null : new Set(rows.map(kindOf));
              const dot = kinds && groupPriority.find(k => kinds.has(k));
              const memberCount = dot === "members" ? rows.reduce((sum, r) => sum + (r.activeDelegationCount ?? 0), 0) : 0;
              const unpinned = rows.filter(row => !pins.has(row.id));
              return <ProjectTreeGroup key={projectKey} projectId={projectKey || null} unassigned={!projectKey} name={name} hint={index.projectHints.get(projectKey)}
                fullLabel={index.projectLabel(projectKey)} open={isOpen}
                currentDraft={activeId?.startsWith("draft:") && drafts[activeId.slice(6)]?.binding.projectId === projectKey}
                count={rows.length} pinned={pinnedProjects.includes(projectKey)} onToggle={() => setCollapsed(projectKey, isOpen)}
                onNew={() => openForProject(projectKey || null)} onAction={project ? action => projectAction(project, action) : undefined}
                signal={dot && <span className={cn("size-1.5 shrink-0 rounded-full", indicators[dot].dot)}><span className="sr-only">{statusText(t, dot, memberCount)}</span></span>}>
                {rows.length > 0 && !unpinned.length && <p className="px-2 py-1.5 text-xs text-muted">{t("allThreadsPinned")}</p>}
                {unpinned.map((row, i) => renderThreadRow(row, i, false))}
              </ProjectTreeGroup>;
            })}
          </div>
        ) : (
          <div className="space-y-0.5">
            {unpinnedRows.map((row, i) => renderThreadRow(row, i, true))}
          </div>
        )}

        {!index.error && (typeof empty === "string" ? <p className="px-2 py-2 text-[12px] text-secondary">{empty}</p> : empty)}
      </div>

      {(!onlyArchived || notice) && <Collapsible.Root defaultOpen={false} className="shrink-0">
        <SidebarUndoNotice notice={notice} pending={!!notice && index.settlingIds.has(notice.threadId)} onExpire={onExpire} onUndo={onUndo}>
        <Collapsible.Trigger className="group flex h-9 w-full items-center gap-1.5 px-3 text-[12px] font-medium text-secondary hover:bg-hover">
          <span>{t("settled")}</span>
          <span className="ml-auto flex items-center gap-1.5 font-mono-code text-[11px] text-muted">
            {settled.length > 0 && <span>{settled.length}</span>}
            <ChevronRight className="size-3.5 motion-chevron group-data-[panel-open]:rotate-90" aria-hidden="true" />
          </span>
        </Collapsible.Trigger>
        </SidebarUndoNotice>
        {!onlyArchived && <CollapsiblePanel className="max-h-[26dvh] space-y-0.5 overflow-y-auto px-2 pb-2">
          {settled.length > 0
            ? settled.map((thread, i) => renderThreadRow(thread, i, true))
            : index.loading
              ? <ConversationLoading className="block px-2 py-1.5 text-meta text-muted" />
              : query && projectsPending
                ? (index.projectsWaiting && <output className="block px-2 py-1.5 text-meta text-muted">{t("projectsLoading")}</output>)
              : !index.error && !(query && projectsFailed) && <p className="px-2 py-1.5 text-meta text-muted">{t("noSettled")}</p>}
        </CollapsiblePanel>}
      </Collapsible.Root>}
      {rename && <RenameThreadDialog key={rename.id} title={rename.title} pending={mutation.isPending}
        error={mutation.error ? formatApiFailure(mutation.error, errors) : ""} onClose={closeRename}
        onRename={title => mutation.mutate({ id: rename.id, title })} />}
      {importProject && <ProjectImportDialog key={importProject.id} project={importProject}
        onImported={index.seedThreadIfAbsent} onClose={() => setImportProject(undefined)} />}
      {dialog && <ProjectDialogs
        projects={index.projectList.data ?? []} onSettings={projectId => { setDialog(false); useUiStore.getState().openSettings({ section: "workspace", projectId }); }}
        onClose={() => setDialog(false)} onAdded={id => {
          setCollapsed(id, false); setGroupByProject(true); setSearch(""); setScope("all"); setFilter(undefined); setDialog(false); onProjectAdded?.(id);
        }} />}
    </div>
  );
}
