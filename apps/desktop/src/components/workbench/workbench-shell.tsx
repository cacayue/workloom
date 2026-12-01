import { DiagnosticError } from "./diagnostic-error";
import { useTranslation } from "react-i18next";
import { getRouteApi } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ThreadBinding, ThreadSummary } from "@workloom/contracts";
import { Activity, MessageSquare, Moon, Settings, Sun } from "lucide-react";
import { useUiStore } from "@/stores/ui-store";
import { Conversation } from "@/features/thread/Threads";
import { discardDraft, draftHasUserContent, generalBinding, openOrReuseDraft, draftTitle, useDraftStore } from "@/features/thread/draft-store";
import { useThreadIndex } from "@/features/thread/thread-index";
import { healthQueryOptions } from "@/features/host/api";
import { providersQueryOptions } from "@/features/providers/api/queries";
import { providerSignal } from "@/features/providers/provider-format";
import { StatusDot } from "../ui/badge";
import { Banner } from "../ui/banner";
import { Button } from "../ui/button";
import { Tooltip } from "../ui/tooltip";
import { SettingsDialog } from "./settings-dialog";
import { RightSurface } from "./right-surface";
import { ThreadSidebar } from "./thread-sidebar";
import { parseTabId, useThreadTabs, type WorkbenchTabId } from "./use-thread-tabs";
import { WorkbenchTopBar } from "./workbench-top-bar";

function useProviderSignal() {
  const { t } = useTranslation("workbench");
  const health = useQuery(healthQueryOptions());
  const hostOk = !health.error && health.data?.status === "ok";
  const providers = useQuery({ ...providersQueryOptions(), enabled: hostOk });
  if (health.isPending) return { tone: "muted", label: t("checking") } as const;
  if (!hostOk) return { tone: "danger", label: t("offline") } as const;
  if (providers.error) return { tone: "muted", label: t("providerUnknown") } as const;
  if (providers.data) {
    const signal = providerSignal(providers.data.providers);
    return { tone: signal.tone, label: t(signal.key) };
  }
  return { tone: "muted", label: t("providerLoading") } as const;
}

function IconRail({ running, openDiagnostics, returnToConversation }: {
  running: boolean;
  openDiagnostics: (button: HTMLButtonElement) => void;
  returnToConversation: () => void;
}) {
  const { t } = useTranslation("workbench");
  const diagnostics = useProviderSignal();
  const theme = useUiStore(s => s.theme);
  const toggleTheme = useUiStore(s => s.toggleTheme);
  const settingsOpen = useUiStore(s => s.settingsOpen);
  const setSettingsOpen = useUiStore(s => s.setSettingsOpen);
  const themeLabel = theme === "dark" ? t("light") : t("dark");

  return (
    <nav aria-label={t("workbench")} className="flex w-11 shrink-0 flex-col items-center gap-1.5 border-r border-hairline bg-canvas py-2">
      <Tooltip content={t("home")}>
        <Button size="icon" className="mb-1 text-primary" aria-label={t("home")} onClick={returnToConversation}>
          <svg aria-hidden="true" viewBox="0 0 16 16" fill="none">
            <rect x="1.5" y="1.5" width="13" height="13" rx="3" stroke="currentColor" strokeOpacity=".32" strokeWidth="1.2" />
            <path d="M4.3 5.5L6.3 10.5L8 7L9.7 10.5L11.7 5.5" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="12.5" cy="3.5" r="1.4" className="fill-sage" />
          </svg>
        </Button>
      </Tooltip>
      <Tooltip content={running ? t("activeRuns") : t("runs")}>
        <Button size="icon" aria-current="page" aria-label={running ? t("activeRuns") : t("runs")}
          className="relative rounded-md bg-active text-primary" onClick={returnToConversation}>
          <MessageSquare aria-hidden="true" />
          {running && <span className="absolute top-1 right-1 flex"><StatusDot tone="sage" pulse /></span>}
        </Button>
      </Tooltip>
      <div className="mt-auto flex flex-col gap-1">
        <Tooltip content={t("diagnosticStatus", { status: diagnostics.label })}>
          <Button size="icon" aria-label={t("diagnostics")} className="relative" onClick={event => openDiagnostics(event.currentTarget)}>
            <Activity aria-hidden="true" />
            <span className="absolute top-1 right-1 flex"><StatusDot tone={diagnostics.tone} /></span>
          </Button>
        </Tooltip>
        <Tooltip content={themeLabel}>
          <Button size="icon" aria-label={themeLabel} onClick={toggleTheme}>
            {theme === "dark" ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
          </Button>
        </Tooltip>
        <Tooltip content={t("settings")}>
          <Button id="workbench-settings-trigger" size="icon" aria-label={t("settings")} aria-haspopup="dialog"
            aria-expanded={settingsOpen} onClick={() => setSettingsOpen(true)}>
            <Settings aria-hidden="true" />
          </Button>
        </Tooltip>
      </div>
    </nav>
  );
}

function useWorkbenchShortcuts({ openNew, toggleSidebar, toggleSurface }: {
  openNew: () => void;
  toggleSidebar: () => void;
  toggleSurface: () => void;
}) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((!event.metaKey && !event.ctrlKey) || event.altKey || event.shiftKey || event.isComposing) return;
      if (event.target instanceof Element && event.target.closest('[role="dialog"]')) return;
      const actions: Readonly<Record<string, () => void>> = {
        b: toggleSidebar,
        n: openNew,
        "\\": toggleSurface,
      };
      const action = actions[event.code === "Backslash" ? "\\" : event.key.toLowerCase()];
      if (!action) return;
      event.preventDefault();
      if (!event.repeat) action();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openNew, toggleSidebar, toggleSurface]);
}

const workbenchRoute = getRouteApi("/");

export function WorkbenchShell() {
  const { t } = useTranslation("workbench");
  const [lifecycleTarget, setLifecycleTarget] = useState<HTMLDivElement | null>(null);
  const { threadId } = workbenchRoute.useSearch();
  const navigate = workbenchRoute.useNavigate();
  const tabs = useThreadTabs(threadId === undefined ? undefined : `thread:${threadId}`);
  const { activeId, open: openTab, remove, replace: replaceTab, promoteTab } = tabs;
  const onPromoted = useCallback((draftId: string, thread: ThreadSummary) => {
    promoteTab(`draft:${draftId}`, `thread:${thread.id}`);
  }, [promoteTab]);
  const index = useThreadIndex(onPromoted);
  const drafts = useDraftStore(state => state.drafts);
  const latestTabs = useRef(tabs);
  useEffect(() => { latestTabs.current = tabs; }, [tabs]);
  const providerList = useQuery(providersQueryOptions());
  const [viewport] = useState(() => window.matchMedia("(width < 768px)"));
  const [narrow, setNarrow] = useState(viewport.matches);
  const [sidebarOpen, setSidebarOpen] = useState(!viewport.matches);
  const drawerOpen = narrow && sidebarOpen;
  useEffect(() => {
    const update = () => setNarrow(viewport.matches);
    viewport.addEventListener("change", update);
    update();
    return () => viewport.removeEventListener("change", update);
  }, [viewport]);
  useLayoutEffect(() => {
    if (!drawerOpen) return;
    document.getElementById("thread-sidebar-toggle")?.focus();
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented || document.querySelector('[role="menu"], [role="dialog"]') ||
          !document.getElementById("thread-sidebar")?.contains(event.target as Node)) return;
      setSidebarOpen(false);
      requestAnimationFrame(() => document.getElementById("thread-sidebar-toggle")?.focus());
    }
    window.addEventListener("keydown", escape, true);
    return () => window.removeEventListener("keydown", escape, true);
  }, [drawerOpen]);
  const [providerId, setProviderId] = useState<string | null>(null);
  const focusTarget = useRef<HTMLElement>(null);
  const autoBooted = useRef(false);
  const onFocusTarget = useCallback((node: HTMLElement | null) => { focusTarget.current = node; }, []);
  const toggleRightSurface = useUiStore(s => s.toggleRightSurface);
  const activeParsed = activeId ? parseTabId(activeId) : null;
  const activeThreadId = activeParsed?.kind === "thread" ? activeParsed.value : undefined;
  useEffect(() => {
    if (threadId !== activeThreadId) {
      void navigate({ search: activeThreadId === undefined ? {} : { threadId: activeThreadId }, replace: true });
    }
  }, [activeThreadId, navigate, threadId]);

  const seeded = useRef(false);
  useEffect(() => {
    if (seeded.current || index.loading || index.error) return;
    seeded.current = true;
    useUiStore.getState().seedVisitedThreads(index.rows);
  }, [index.loading, index.error, index.rows]);
  const activeThread = activeThreadId ? index.byId.get(activeThreadId) : undefined;
  useEffect(() => {
    if (activeThread && activeThread.block?.kind !== "threadBusy") {
      useUiStore.getState().markThreadVisited(activeThread.id, activeThread.updatedAt);
    }
  }, [activeThread]);

  const toggleSidebar = useCallback(() => {
    const focusInSidebar = document.getElementById("thread-sidebar")?.contains(document.activeElement);
    const focusOnToggle = document.activeElement?.id === "thread-sidebar-toggle";
    setSidebarOpen(open => !open);
    if (focusInSidebar || focusOnToggle) {
      requestAnimationFrame(() => document.getElementById("thread-sidebar-toggle")?.focus());
    }
  }, []);
  const railOpener = useRef<HTMLButtonElement | null>(null);
  const surfaceOpen = useUiStore(s => s.rightSurfaceOpen);
  useLayoutEffect(() => {
    if (!surfaceOpen) railOpener.current = null;
  }, [surfaceOpen]);
  function openDiagnostics(button: HTMLButtonElement) {
    if (!surfaceOpen) railOpener.current = button;
    useUiStore.getState().setRightSurfaceOpen(true);
  }
  const restoreSurfaceFocus = useCallback(() => {
    const target = railOpener.current;
    (target?.isConnected ? target : document.getElementById("right-surface-toggle"))?.focus();
  }, []);
  const toggleSurface = useCallback(() => {
    if (document.getElementById("right-surface")?.contains(document.activeElement)) {
      restoreSurfaceFocus();
    }
    toggleRightSurface();
  }, [toggleRightSurface, restoreSurfaceFocus]);

  const focusActiveComposer = useCallback(() => {
    requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>('main textarea')?.focus());
  }, []);

  const openNewDraft = useCallback((binding: ThreadBinding = generalBinding, replace?: WorkbenchTabId) => {
    const current = replace ?? latestTabs.current.activeId;
    const currentParsed = current ? parseTabId(current) : null;
    const replacing = currentParsed?.kind === "draft" ? currentParsed.value : undefined;
    const { id, removed } = openOrReuseDraft(binding, replacing);
    const target = `draft:${id}` as const;
    if (replace || removed) {
      if (current) replaceTab(current, target);
    } else openTab(target);
  }, [openTab, replaceTab]);

  const openGeneral = useCallback(() => {
    openNewDraft();
    focusActiveComposer();
  }, [focusActiveComposer, openNewDraft]);
  useWorkbenchShortcuts({ openNew: openGeneral, toggleSidebar, toggleSurface });

  useEffect(() => {
    if (autoBooted.current || activeId !== null || index.loading || index.error) return;
    autoBooted.current = true;
    const awaiting = new Set(Object.values(useDraftStore.getState().drafts).filter(draft => draft.pending).map(draft => draft.reservedThreadId));
    const latest = index.rows.find(row => row.settledAt === null && !awaiting.has(row.id));
    if (latest) openTab(`thread:${latest.id}`);
    else openNewDraft();
  }, [activeId, index.error, index.loading, index.rows, openNewDraft, openTab]);

  function bindingOf(id: WorkbenchTabId | null): ThreadBinding {
    if (!id) return generalBinding;
    const parsed = parseTabId(id);
    return parsed.kind === "draft"
      ? useDraftStore.getState().drafts[parsed.value]?.binding ?? generalBinding
      : index.byId.get(parsed.value) ?? generalBinding;
  }

  function openFromSidebar(withProject: boolean) {
    if (!withProject) { openGeneral(); return; }
    const { projectId, worktreeId } = bindingOf(tabs.activeId);
    openNewDraft(projectId === null ? generalBinding : { projectId, worktreeId });
    focusActiveComposer();
  }

  function openForProject(projectId: string | null) {
    openNewDraft(projectId ? { projectId, worktreeId: useDraftStore.getState().lastWorktreeByProject[projectId] ?? null } : generalBinding);
    focusActiveComposer();
  }

  function leaveConversation(id: WorkbenchTabId, binding: ThreadBinding) {
    remove(id);
    if (latestTabs.current.activeId !== id) return;
    const awaiting = new Set(Object.values(useDraftStore.getState().drafts).filter(draft => draft.pending).map(draft => draft.reservedThreadId));
    const next = index.rows.find(row => row.settledAt === null && `thread:${row.id}` !== id && !awaiting.has(row.id));
    if (next) openTab(`thread:${next.id}`);
    else openNewDraft(binding.projectId === null ? generalBinding : { projectId: binding.projectId, worktreeId: binding.worktreeId });
  }

  const removeDraftTabs = useCallback((ids: readonly string[]) => {
    for (const id of ids) remove(`draft:${id}`);
  }, [remove]);

  function discard(id: string) {
    const draft = useDraftStore.getState().drafts[id];
    if (draft && discardDraft(id)) leaveConversation(`draft:${id}`, draft.binding);
  }

  async function handleSettle(id: string) {
    const updated = await index.settle(id);
    if (updated) {
      useUiStore.getState().unpinThread(id);
      leaveConversation(`thread:${id}`, updated);
    }
    return updated;
  }

  function returnToConversation() {
    if (tabs.activeId !== null) {
      focusTarget.current?.focus();
      return;
    }
    const latest = index.rows.find(row => row.settledAt === null);
    if (latest) openTab(`thread:${latest.id}`);
    else openGeneral();
  }

  const { projectId } = bindingOf(activeId);
  const running = index.rows.some(row => row.block?.kind === "threadBusy" && row.block.status === "running");
  return (
    <div className="group/workbench relative flex h-dvh w-full overflow-hidden bg-canvas text-primary">
      <a inert={drawerOpen} href="#message-input" className="absolute left-2 top-2 z-50 hidden rounded-md bg-surface px-3 py-2 group-has-[#message-input]/workbench:block not-focus:sr-only">{t("skip")}</a>
      <div className="flex" inert={drawerOpen}><IconRail openDiagnostics={openDiagnostics} running={running} returnToConversation={returnToConversation} /></div>
      <ThreadSidebar toggleSidebar={toggleSidebar} canGoBack={tabs.canGoBack} canGoForward={tabs.canGoForward} travel={tabs.travel} index={index} activeId={tabs.activeId} open={openTab} drafts={drafts} onDiscard={discard} openNew={openFromSidebar} openForProject={openForProject} expanded={sidebarOpen} onSettle={id => void handleSettle(id)} />
      <div inert={drawerOpen} className="flex min-w-0 flex-1 flex-col">
        <WorkbenchTopBar onLifecycleTarget={setLifecycleTarget} projectId={projectId} projectName={projectId ? index.projectsById.get(projectId)?.name ?? t("projectMissing") : t("noProject")}
          title={!activeParsed ? null : activeParsed.kind === "draft" ? (drafts[activeParsed.value] && draftHasUserContent(drafts[activeParsed.value]) ? draftTitle(drafts[activeParsed.value]) : t("untitled")) : index.byId.get(activeParsed.value)?.title ?? t("untitled")}
          sidebarOpen={sidebarOpen} toggleSidebar={toggleSidebar} onFocusTarget={onFocusTarget} />
        {index.lifecycleError && <div className="border-b border-hairline p-2"><Banner tone="amber" role="alert"><DiagnosticError {...index.lifecycleError} /></Banner></div>}
        <div className="relative flex min-h-0 flex-1">
          <main aria-label={t("workspace")} className="relative min-w-0 flex-1 bg-canvas">
            {tabs.activeId === null && (
              <div className="grid h-full place-content-center justify-items-center gap-3 p-4">
                {index.error ? (
                  <>
                    <Banner tone="amber" role="alert"><DiagnosticError error={index.error} action="threads" /></Banner>
                    <Button variant="ink" onClick={openGeneral}>{t("newThread")}</Button>
                  </>
                ) : (
                  <output className="text-[13px] text-secondary">{t("entering")}</output>
                )}
              </div>
            )}
            {activeId && <Conversation lifecycleTarget={lifecycleTarget} key={tabs.handoffKey(activeId)} threadId={activeThreadId}
                  draftId={activeParsed?.kind === "draft" ? activeParsed.value : undefined}
                  initialThread={activeThreadId ? index.byId.get(activeThreadId) : undefined}
                  active={true} onSnapshot={index.recordSnapshot} onThreadChange={index.recordThread}
                  onSettle={handleSettle} onUnsettle={index.unsettle} settling={!!activeThreadId && index.settlingIds.has(activeThreadId)}
                  onSendAccepted={index.refreshList} onPromoted={index.recordPromotion} onDraftsRemoved={removeDraftTabs}
                  providers={providerList.data?.providers ?? []} providersLoading={providerList.isPending}
                  renderReconnectError={error => <DiagnosticError error={error} action="reconnect" />} />}
          </main>
          <RightSurface restoreFocus={restoreSurfaceFocus} providerId={providerId} selectProvider={setProviderId} />
        </div>
      </div>
      <SettingsDialog />
    </div>
  );
}
