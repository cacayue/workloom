import { prepareReadingFonts } from "@/features/thread/reading-fonts";
import { ConversationReadFeedback } from "@/features/thread/conversation-read-feedback";
import { ThreadAccessRecheckError } from "@/features/thread/api";
import { isAccessDenied } from "@/api/member-access";
import { isThreadNotFound } from "@/features/thread/thread-failure";
import { lazy, memo, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { DelayedFeedback } from "@/components/ui/delayed-feedback";
import { closeVisibleRunReview, ReviewOutlet, RunReviewOutlet, type MemberOutlet } from "@/lib/review-slots";
import { Weave } from "../ui/weave";
import "./paper-scale.css";
import { useDraftLabel } from "@/features/thread/project-input";
import type { DesktopCommand } from "@/lib/desktop";
import { RememberModel, ThreadSettings } from "@/features/thread/thread-settings";
import { useSettings } from "@/features/settings/use-settings";
import { MarkdownLinks } from "@/features/thread/markdown-links";
import { MessageMarkdown } from "@/features/thread/message-markdown";
import { UsageDialog } from "@/features/usage/usage-dialog";

import { panelLinks } from "./inspector-links";
import { ResizeHandle } from "./resize-handle";
import { useBreakpoint, useOverlayFocus } from "./use-overlay-focus";
import { useApprovalClearance } from "./use-approval-clearance";
import { DiagnosticError } from "./diagnostic-error";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import type { ThreadBinding, ThreadSummary } from "@workloom/contracts";
import { ChartColumn, Activity, MessageSquare, Moon, Settings, Sun } from "lucide-react";
import { useUiStore } from "@/stores/ui-store";
import { ManagedConversation as Conversation } from "./managed-conversation";
import { bindUnboundDraft, discardDraft, editDraft, draftHasUserContent, generalBinding, openOrReuseDraft, useDraftStore } from "@/features/thread/draft-store";
import { beginThreadOpen, useThreadAdmission } from "@/features/thread/thread-admission";
import { useThreadIndex } from "@/features/thread/thread-index";
import { useHostStatus } from "@/features/host/api";
import { providersQueryOptions } from "@/features/providers/api/queries";
import { providerCheckPending, providerSignal } from "@/features/providers/provider-format";
import { StatusDot } from "../ui/badge";
import { Banner } from "../ui/banner";
import { Button } from "../ui/button";
import { Tooltip } from "../ui/tooltip";
import { SettingsContainer } from "@/features/settings/settings-container";
import { ThreadInspectorSurface } from "@/features/inspector/thread-inspector-surface";
import { useRightPanelStore } from "@/stores/right-panel-store";
import { setDocumentResizing } from "./resize-state";
import type { SidebarUndo } from "./sidebar-undo-notice";
import { ThreadSidebar } from "./thread-sidebar";
import { parseTabId, useThreadTabs, type WorkbenchTabId } from "./use-thread-tabs";
import { WorkbenchTopBar } from "./workbench-top-bar";

const StaticHtmlPreview = lazy(() => import("@/features/thread/static-html-preview"));
const WorkbenchSettings = lazy(() => import("./workbench-settings").then(module => ({ default: module.WorkbenchSettings })));

function useProviderSignal() {
  const { t } = useTranslation("workbench");
  const hostStatus = useHostStatus();
  const providers = useQuery({ ...providersQueryOptions(), enabled: hostStatus === "online" });
  if (hostStatus === "checking") return { tone: "muted", label: t("checking") } as const;
  if (hostStatus === "offline") return { tone: "danger", label: t("offline") } as const;
  if (providers.error) return { tone: "muted", label: t("providerUnknown") } as const;
  if (providers.data) {
    const signal = providerSignal(providers.data.providers);
    return { tone: signal.tone, label: t(signal.key) };
  }
  return { tone: "muted", label: t("providerLoading") } as const;
}

function focusAdmittedEditor() {
  const input = document.getElementById("message-input");
  if (document.hasFocus() && input?.isContentEditable && !input.closest("[inert]") &&
    !document.querySelector('[aria-modal="true"], [data-pending-approval-dock]'))
    input.focus({ preventScroll: true });
}

const IconRail = memo(function IconRail({ openUsage, running, returnToConversation }: {
  openUsage: () => void;
  running: boolean;
  returnToConversation: () => void;
}) {
  const { t } = useTranslation("workbench");
  const diagnostics = useProviderSignal();
  const theme = useUiStore(s => s.theme);
  const settings = useSettings();
  const workbench = settings.snapshot.data?.settings.workbench;
  useEffect(() => {
    if (!workbench) return;
    const ui = useUiStore.getState();
    if (ui.theme !== workbench.theme) ui.setTheme(workbench.theme);
    useUiStore.setState({ localePreference: workbench.localePreference });
    useDraftStore.setState({ followUpBehavior: workbench.followUpBehavior });
  }, [workbench]);
  const settingsOpen = useUiStore(s => s.settingsOpen);
  const setSettingsOpen = useUiStore(s => s.setSettingsOpen);
  const themeLabel = theme === "dark" ? t("light") : t("dark");

  return (
    <nav aria-label={t("workbench")} className="flex w-11 shrink-0 flex-col items-center gap-1.5 border-r border-hairline bg-canvas py-2">
      <Tooltip content={t("home")}>
        <Button size="icon" className="mb-1 text-primary" aria-label={t("home")} onClick={returnToConversation}>
          <Weave size={16} />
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
          <Button size="icon" aria-label={t("diagnostics")} className="relative" onClick={() => useUiStore.getState().openSettings({ section: "system" })}>
            <Activity aria-hidden="true" />
            <span className="absolute top-1 right-1 flex"><StatusDot tone={diagnostics.tone} /></span>
          </Button>
        </Tooltip>
        <Tooltip content={t("usageTitle")}>
          <Button size="icon" aria-label={t("usageTitle")} aria-haspopup="dialog" onClick={openUsage}>
            <ChartColumn aria-hidden="true" />
          </Button>
        </Tooltip>
        <Tooltip content={themeLabel}>
          <Button size="icon" aria-label={themeLabel} disabled={!workbench || settings.change.isPending} onClick={() => settings.change.mutate({ workbench: { theme: theme === "dark" ? "light" : "dark" } })}>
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
});

function useWorkbenchShortcuts({ openNew, toggleSidebar, toggleSurface, openThread }: {
  openNew: () => void;
  toggleSidebar: () => void;
  toggleSurface: () => void;
  openThread: (threadId: string) => void;
}) {
  useEffect(() => {
    const commands = { settings: () => useUiStore.getState().setSettingsOpen(true), sidebar: toggleSidebar, new: openNew, surface: toggleSurface } satisfies Record<Extract<DesktopCommand, string>, () => void>;
    function allowed(action: () => void, target: EventTarget | null) {
      if (!(target instanceof Element)) return true;
      const dialog = target.closest('[role="dialog"]');
      if (!dialog) return true;
      if (dialog.id === "thread-sidebar") return action === toggleSidebar;
      return action === toggleSurface && (dialog.id === "thread-inspector-panel" ||
        (dialog.id === "member-inspector" && !!target.closest("#thread-inspector-panel")));
    }
    if (window.workloomDesktop) return window.workloomDesktop.onMenu(command => {
      if (typeof command === "object") {
        useUiStore.getState().setSettingsOpen(false);
        openThread(command.threadId);
      } else if (allowed(commands[command], document.activeElement)) commands[command]();
    });
    function onKey(event: KeyboardEvent) {
      if ((!event.metaKey && !event.ctrlKey) || event.altKey || event.shiftKey || event.isComposing) return;
      const actions: Readonly<Record<string, () => void>> = {
        ",": commands.settings,
        b: toggleSidebar,
        n: openNew,
        "\\": toggleSurface,
      };
      const action = actions[event.code === "Backslash" ? "\\" : event.key.toLowerCase()];
      if (!action || !allowed(action, event.target)) return;
      event.preventDefault();
      if (!event.repeat) action();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openNew, toggleSidebar, toggleSurface, openThread]);
}

export function WorkbenchShell() {
  const hostOffline = useHostStatus() === "offline";
  const [runReviewTarget, setRunReviewTarget] = useState<HTMLDivElement | null>(null);
  const [memberThread, setMemberThread] = useState<string | null>(null);
  const [memberOutlet, attach] = useState<Omit<MemberOutlet, "threadKey"> | null>(null);
  const draftLabel = useDraftLabel();
  const { snapshot, change } = useSettings();
  const settings = snapshot.data?.settings;
  const { t } = useTranslation("workbench");
  useEffect(prepareReadingFonts, []);
  const [lifecycleTarget, setLifecycleTarget] = useState<HTMLDivElement | null>(null);
  const [notice, setNotice] = useState<SidebarUndo | null>(null);
  const tabs = useThreadTabs();
  const { activeId, open: openTab, replace: replaceTab, promoteTab } = tabs;
  const onPromoted = useCallback((draftId: string, thread: ThreadSummary) => {
    promoteTab(`draft:${draftId}`, `thread:${thread.id}`);
  }, [promoteTab]);
  const index = useThreadIndex(onPromoted);
  const drafts = useDraftStore(state => state.drafts);
  const latestTabs = useRef(tabs);
  useEffect(() => { latestTabs.current = tabs; }, [tabs]);
  const [usageOpen, setUsageOpen] = useState(false);
  const settingsOpen = useUiStore(state => state.settingsOpen);
  const providerList = useQuery(providersQueryOptions());
  const [viewport] = useState(() => window.matchMedia("(width < 768px)"));
  const [overlayViewport] = useState(() => window.matchMedia("(width < 1024px)"));
  const narrow = useBreakpoint(viewport);
  const overlayWidth = useBreakpoint(overlayViewport);
  const [desktopOpen, setDesktopOpen] = useState(!viewport.matches);
  const selected = activeId ? parseTabId(activeId) : null;
  const admission = useThreadAdmission(selected?.kind === "thread" ? selected.value : undefined);
  const activeParsed = admission.ready ? selected : null;
  const activeThreadId = activeParsed?.kind === "thread" ? activeParsed.value : undefined;
  const activeBinding = activeThreadId ? index.byId.get(activeThreadId) : undefined;
  const binding = activeParsed?.kind === "draft"
    ? drafts[activeParsed.value]?.binding ?? generalBinding : activeBinding ?? generalBinding;
  const threadKey = activeThreadId ?? "__draft__";
  const surfaceOpen = useRightPanelStore(s => s.byThreadId[threadKey]?.open ?? false);
  const inspecting = useRightPanelStore(s => s.inspection?.key === threadKey);
  const memberOpen = memberThread === threadKey && !surfaceOpen;
  const surfaceModal = (surfaceOpen || memberOpen) && overlayWidth;
  const mainRef = useRef<HTMLElement>(null);
  const { height: inspectorHeight, dock: approvalDock } = useApprovalClearance(mainRef, surfaceOpen && overlayWidth);
  const [compactQuery] = useState(() => window.matchMedia("(width < 1200px)"));
  const compactWidth = useBreakpoint(compactQuery);
  const compact = compactWidth && !overlayWidth && (surfaceOpen || memberOpen);
  const mode = narrow ? (surfaceModal ? "inspector" : "drawer") : compact ? "compact" : "desktop";
  const [previousMode, setPreviousMode] = useState(mode);
  const [temporaryOpen, setTemporaryOpen] = useState(false);
  if (previousMode !== mode) {
    setPreviousMode(mode);
    setTemporaryOpen(false);
  }
  const sidebarOpen = mode === "desktop" ? desktopOpen : temporaryOpen;
  const setSidebarOpen = mode === "desktop" ? setDesktopOpen : setTemporaryOpen;
  const drawerOpen = narrow && sidebarOpen && !surfaceModal;
  useEffect(() => {
    let timer = 0;
    function onResize() {
      setDocumentResizing("window", true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setDocumentResizing("window", false), 150);
    }
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      window.clearTimeout(timer);
      setDocumentResizing("window", false);
    };
  }, []);

  const focusTarget = useRef<HTMLElement>(null);
  const onFocusTarget = useCallback((node: HTMLElement | null) => { focusTarget.current = node; }, []);
  const togglePanel = useRightPanelStore(s => s.togglePanel);
  const seeded = useRef(false);
  useEffect(() => {
    if (seeded.current || index.loading || index.error) return;
    seeded.current = true;
    useUiStore.getState().seedVisitedThreads(index.rows);
  }, [index.loading, index.error, index.rows]);
  const completedAt = activeThreadId ? index.contexts[activeThreadId]?.completedAt : null;
  useEffect(() => {
    if (activeThreadId && completedAt) useUiStore.getState().markThreadVisited(activeThreadId, completedAt);
  }, [activeThreadId, completedAt]);

  const activeDraft = activeParsed?.kind === "draft" ? drafts[activeParsed.value] : undefined;
  const drawerDestination = useRef<number | null>(null);
  const closingDrawer = useRef(false);
  const sidebarFocus = useRef<{ id: WorkbenchTabId; from: WorkbenchTabId | null; source: Element | null } | null>(null);
  const cancelHistoryFocus = useCallback(() => {
    drawerDestination.current = null;
    sidebarFocus.current = null;
  }, []);
  useEffect(() => {
    window.addEventListener("blur", cancelHistoryFocus);
    return () => window.removeEventListener("blur", cancelHistoryFocus);
  }, [cancelHistoryFocus]);
  function travel(offset: -1 | 1) {
    sidebarFocus.current = null;
    drawerDestination.current = tabs.historyIndex + offset;
    tabs.travel(offset);
  }

  const dismissDrawer = useCallback(() => {
    closingDrawer.current = true;
    setSidebarOpen(false);
  }, [setSidebarOpen]);
  // The drawer owns focus until React removes inert from the conversation.
  useLayoutEffect(() => {
    const destination = drawerDestination.current;
    if (drawerOpen || (!admission.ready && !admission.error)) {
      // A disabled end-of-history button loses focus before access is ready.
      // Keep Tab/Escape with the sidebar until the user leaves or we can hand off.
      const focused = document.activeElement;
      if (destination === tabs.historyIndex && !surfaceModal && document.hasFocus()
        && (focused === document.body || focused?.matches("[data-draft-return]:disabled"))) {
        document.getElementById("thread-sidebar")?.focus({ preventScroll: true });
      }
      return;
    }
    drawerDestination.current = null;
    if (!closingDrawer.current) {
      if (destination !== tabs.historyIndex || !admission.ready || surfaceModal) return;
      const active = document.activeElement;
      if (active !== document.body && !active?.matches('#thread-sidebar, [data-draft-return="history"]')) return;
      focusAdmittedEditor();
      return;
    }
    closingDrawer.current = false;
    if (surfaceModal || document.querySelector('[aria-modal="true"]')) return;
    const editor = document.getElementById("message-input");
    if (destination === tabs.historyIndex && activeDraft && draftHasUserContent(activeDraft)
      && editor?.dataset.restoredDraft === activeDraft.id && editor.isContentEditable && !editor.closest("[inert]")) {
      editor.focus();
      return;
    }
    document.getElementById("thread-sidebar-toggle")?.focus();
  }, [drawerOpen, surfaceModal, tabs.historyIndex, activeDraft, admission]);

  const toggleSidebar = useCallback(() => {
    if (drawerOpen) return dismissDrawer();
    const nextOpen = !sidebarOpen;
    const focusInSidebar = document.getElementById("thread-sidebar")?.contains(document.activeElement);
    const focusOnToggle = document.activeElement?.id === "thread-sidebar-toggle";
    setSidebarOpen(nextOpen);
    if (!nextOpen ? (focusInSidebar || focusOnToggle) : (!narrow && focusOnToggle)) {
      requestAnimationFrame(() => document.getElementById("thread-sidebar-toggle")?.focus());
    }
  }, [dismissDrawer, drawerOpen, narrow, sidebarOpen, setSidebarOpen]);
  const openUsage = useCallback(() => setUsageOpen(true), []);
  const source = useRef<HTMLElement | null>(null);
  const reportTriggers = useRef(new Map<string, HTMLElement>());
  const rememberReportTrigger = useCallback((sourceThreadId: string, element: HTMLElement | null) => {
    if (element) reportTriggers.current.set(sourceThreadId, element);
    else reportTriggers.current.delete(sourceThreadId);
  }, []);
  const focusReportTrigger = useCallback((sourceThreadId: string) => {
    const element = reportTriggers.current.get(sourceThreadId);
    if (element?.isConnected && !element.closest("[hidden], [inert]")) {
      element.focus({ preventScroll: true });
      return document.activeElement === element;
    }
    return false;
  }, []);
  const restoreSurfaceFocus = useCallback(() => {
    const link = source.current;
    source.current = null;
    requestAnimationFrame(() => {
      if (link?.isConnected && link.getClientRects().length) {
        link.focus({ preventScroll: true });
        link.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
      } else document.getElementById("right-surface-toggle")?.focus();
    });
  }, []);
  function toggleSurface() {
    if (!inspecting && closeVisibleRunReview(threadKey)) return;
    if (!inspecting && document.getElementById("thread-inspector-panel")?.contains(document.activeElement)) {
      restoreSurfaceFocus();
    }
    togglePanel(threadKey);
  }

  function closeMember() {
    document.querySelector<HTMLButtonElement>("#member-inspector [data-member-back]")?.click();
  }
  useOverlayFocus(surfaceModal ? "member-inspector" : drawerOpen ? "thread-sidebar" : null, () => {
    if (surfaceModal) {
      const panel = useRightPanelStore.getState().byThreadId[threadKey];
      const active = panel?.tabs.find(item => item.id === panel.activeTabId) ?? panel?.tabs[0];
      if (panel?.open && active?.kind === "file") {
        useRightPanelStore.getState().closeTab(threadKey, active.id);
        if (panel.tabs.length <= 1) {
          useRightPanelStore.getState().setPanelOpen(threadKey, false);
          if (!inspecting) restoreSurfaceFocus();
        } else if (active.sourceThreadId) {
          requestAnimationFrame(() => focusReportTrigger(active.sourceThreadId!));
        }
        return;
      }
      if (memberOpen) closeMember();
      else if (!inspecting && closeVisibleRunReview(threadKey)) return;
      else { togglePanel(threadKey); if (!inspecting) restoreSurfaceFocus(); }
    } else dismissDrawer();
  }, surfaceModal && !memberOpen, inspectorHeight !== undefined ? approvalDock : undefined);

  const focusActiveComposer = useCallback(() => {
    requestAnimationFrame(() => document.getElementById('message-input')?.focus());
  }, []);

  const openNewDraft = useCallback((binding: ThreadBinding = generalBinding) => {
    const current = latestTabs.current.activeId;
    const currentParsed = current ? parseTabId(current) : null;
    const replacing = currentParsed?.kind === "draft" ? currentParsed.value : undefined;
    const { id, removed } = openOrReuseDraft(binding, replacing);
    const target = `draft:${id}` as const;
    if (removed) replaceTab(target);
    else openTab(target);
    return id;
  }, [openTab, replaceTab]);

  const openGeneral = useCallback(() => {
    openNewDraft();
    focusActiveComposer();
  }, [focusActiveComposer, openNewDraft]);
  useWorkbenchShortcuts({ openNew: openGeneral, toggleSidebar, toggleSurface, openThread: id => selectFromSidebar(`thread:${id}`) });

  useEffect(() => {
    if (activeId === null) replaceTab(`draft:${openOrReuseDraft(generalBinding).id}`);
  }, [activeId, replaceTab]);

  useLayoutEffect(() => {
    const pending = sidebarFocus.current;
    if (!pending) return;
    if (pending.id !== activeId) {
      if (activeId !== pending.from) sidebarFocus.current = null;
      return;
    }
    if (admission.pending || drawerOpen) return;
    sidebarFocus.current = null;
    if (!admission.ready || surfaceModal) return;
    const active = document.activeElement;
    if (active !== document.body && active !== pending.source) return;
    focusAdmittedEditor();
  }, [activeId, admission, drawerOpen, surfaceModal]);

  function selectFromSidebar(id: WorkbenchTabId) {
    // Re-selecting the pending destination must not abort its only snapshot.
    if (id === activeId && !admission.ready && !admission.error) return;
    // Record the click now so Tab, Escape or window blur can revoke the handoff
    // even while the cached destination is still checking access.
    const pending = { id, from: activeId, source: document.activeElement };
    sidebarFocus.current = id !== activeId || drawerOpen || admission.error ? pending : null;
    const target = parseTabId(id);
    beginThreadOpen(id !== activeId && target.kind === "thread" ? target.value : undefined, () => {
      if (latestTabs.current.activeId !== activeId) return;
      const at = target.kind === "thread" && index.contexts[target.value]?.completedAt;
      if (at) useUiStore.getState().markThreadVisited(target.value, at);
      if (id === activeId) {
        if (admission.error) admission.retry();
        else if (!drawerOpen && !surfaceModal) focusAdmittedEditor();
      }
      const navigation = openTab(id);
      if (drawerOpen) setSidebarOpen(false);
      return navigation;
    }, () => {
      if (sidebarFocus.current !== pending) return;
      sidebarFocus.current = null;
      // After a denial, keep navigation on the sidebar, never in the previous draft.
      if (latestTabs.current.activeId === activeId && document.hasFocus() && document.activeElement === document.body)
        document.getElementById("thread-sidebar")?.focus({ preventScroll: true });
    });
  }

  function openFromSidebar(withProject: boolean) {
    if (drawerOpen) setSidebarOpen(false);
    if (!withProject) { openGeneral(); return; }
    const { projectId, worktreeId } = binding;
    openNewDraft(projectId === null ? generalBinding : { projectId, worktreeId });
    focusActiveComposer();
  }

  function openForProject(projectId: string | null) {
    if (drawerOpen) setSidebarOpen(false);
    openNewDraft(projectId ? { projectId, worktreeId: useDraftStore.getState().lastWorktreeByProject[projectId] ?? null } : generalBinding);
    focusActiveComposer();
  }

  function leaveConversation(id: WorkbenchTabId, binding: ThreadBinding) {
    if (latestTabs.current.activeId !== id) return;
    const awaiting = new Set(Object.values(useDraftStore.getState().drafts).filter(draft => draft.pending).map(draft => draft.reservedThreadId));
    const next = index.rows.find(row => row.settledAt === null && `thread:${row.id}` !== id && !awaiting.has(row.id));
    replaceTab(next ? `thread:${next.id}` : `draft:${openOrReuseDraft(binding).id}`);
  }

  function discard(id: string) {
    const draft = useDraftStore.getState().drafts[id];
    if (draft && discardDraft(id)) leaveConversation(`draft:${id}`, draft.binding);
  }

  async function finishThread(id: string, action: "settle" | "archive") {
    const updated = await index[action](id);
    if (updated) {
      useUiStore.getState().unpinThread(id);
      leaveConversation(`thread:${id}`, updated);
      setNotice({ threadId: id, title: updated.title, action });
    }
    return updated;
  }

  const returnToConversation = useCallback(() => {
    if (latestTabs.current.activeId !== null) focusTarget.current?.focus();
    else openGeneral();
  }, [openGeneral]);

  const { projectId } = binding;
  const running = index.rows.some(row => row.activeRun?.status === "running");
  const activeLifecycleError = activeThreadId ? index.lifecycleErrors[activeThreadId] : undefined;
  return (
    <div onClickCapture={event => {
      const targetEl = event.target instanceof Element ? event.target : null;
      if (!drawerOpen && !targetEl?.closest('[data-draft-return="history"]')) cancelHistoryFocus();
      const reportLink = targetEl?.closest<HTMLElement>("[data-member-report-link]");
      if (reportLink?.dataset.memberReportLink) {
        reportTriggers.current.set(reportLink.dataset.memberReportLink, reportLink);
      }
      const link = targetEl?.closest<HTMLElement>("article [data-file-link], article [data-review], [data-insights], article [data-member-row], [data-reading-viewport] [data-file-link], [data-reading-viewport] [data-member-row]");
      if (link) source.current = link;
    }} className="paper-scale group/workbench relative flex h-dvh w-full overflow-hidden bg-canvas text-primary">
      <nav aria-label={t("skip")} className="contents"><a inert={drawerOpen || surfaceModal} href="#message-input"
        onClick={event => {
          // Jump within this conversation, without pushing a hash-only history slot.
          event.preventDefault();
          document.getElementById("message-input")?.focus();
        }}
        className="absolute left-2 top-2 z-50 hidden rounded-md bg-surface px-3 py-2 group-has-[#message-input]/workbench:block not-focus:sr-only">{t("skip")}</a></nav>
      <div className="flex" inert={drawerOpen || surfaceModal}><IconRail openUsage={openUsage} running={running} returnToConversation={returnToConversation} /></div>
      {drawerOpen && (
        <div
          aria-hidden="true"
          onClick={dismissDrawer}
          className="motion-backdrop absolute inset-0 z-20 bg-overlay md:hidden"
        />
      )}
      <ThreadSidebar modal={drawerOpen} blocked={surfaceModal} toggleSidebar={toggleSidebar} canGoBack={tabs.canGoBack} canGoForward={tabs.canGoForward} travel={travel} cancelHistoryFocus={cancelHistoryFocus} index={index} activeId={tabs.activeId} open={selectFromSidebar} drafts={drafts} onDiscard={discard} openNew={openFromSidebar} openForProject={openForProject} expanded={sidebarOpen} onFinish={finishThread}
        onProjectAdded={addedId => {
          const parsed = latestTabs.current.activeId ? parseTabId(latestTabs.current.activeId) : null;
          if (bindUnboundDraft(parsed?.kind === "draft" ? parsed.value : undefined, addedId)) {
            if (drawerOpen) setSidebarOpen(false);
            focusActiveComposer();
          }
        }}
        openSameBranch={({ projectId, worktreeId }) => {
          if (drawerOpen) setSidebarOpen(false);
          const id = openNewDraft(projectId ? { projectId, worktreeId } : generalBinding);
          editDraft(id, { environmentInitialized: true, isolateInWorktree: false, isolateBaseBranch: null });
          focusActiveComposer();
        }}
        notice={notice} onExpire={() => setNotice(null)} onUndo={async n => {
          const updated = await index[n.action === "settle" ? "unsettle" : "restore"](n.threadId);
          if (updated) setNotice(current => current === n ? null : current);
        }} />
      <ReviewOutlet.Provider value={{ target: memberOutlet && { ...memberOutlet, threadKey }, attach, setMemberThread, rememberReportTrigger, focusReportTrigger }}>
        <MarkdownLinks.Provider value={{ ...panelLinks(threadKey), threadKey,
          binding: id => index.byId.get(id), projectHint: id => index.contexts[id]?.projectHint, openThread: id => selectFromSidebar(`thread:${id}`) }}>
          <div inert={drawerOpen} className="isolate flex min-w-0 flex-1 flex-col">
            <div inert={surfaceModal}><WorkbenchTopBar threadTitle={!!activeThreadId} threadKey={threadKey} onLifecycleTarget={setLifecycleTarget} projectId={projectId} projectName={index.projectLabel(projectId)}
              title={!activeParsed ? null : activeParsed.kind === "draft" ? (drafts[activeParsed.value] && draftHasUserContent(drafts[activeParsed.value]) ? draftLabel(drafts[activeParsed.value]) : t("untitled")) : activeBinding?.title ?? null}
              sidebarOpen={sidebarOpen} toggleSidebar={toggleSidebar} toggleSurface={toggleSurface} onFocusTarget={onFocusTarget} /></div>
            {!drawerOpen && activeLifecycleError && <div inert={surfaceModal} className="border-b border-hairline p-2"><Banner tone="amber" role="alert"><DiagnosticError key={`${activeLifecycleError.threadId}:${activeLifecycleError.action}`} {...activeLifecycleError} /></Banner></div>}
            <div className="relative flex min-h-0 flex-1">
              <main ref={mainRef} inert={surfaceModal && inspectorHeight === undefined} aria-label={t("workspace")} className="relative min-w-0 flex-1 bg-canvas inert:isolate">
                {(admission.pending || admission.error) && <div className="mx-auto max-w-[760px] p-4">
                  <ConversationReadFeedback state={!admission.error ? { kind: "reading" }
                    : isAccessDenied(admission.error.cause) || isThreadNotFound(admission.error.cause) ? { kind: "revoked" }
                    : { kind: "failed", stage: admission.error.cause instanceof ThreadAccessRecheckError ? "access" : "snapshot", retry: admission.retry }} />
                </div>}
                {activeId && admission.ready && <RunReviewOutlet.Provider value={{ threadKey, node: runReviewTarget }}><ThreadSettings.Provider value={settings}><RememberModel.Provider value={selection => change.mutate({ remember: selection })}><Conversation key={tabs.handoffKey}
                  model={{ titleInBar: !!activeThreadId, lifecycleTarget, threadId: activeThreadId, draftId: activeParsed?.kind === "draft" ? activeParsed.value : undefined,
                    threadRows: index.allRows, initialThread: activeThreadId ? index.byId.get(activeThreadId) : undefined, active: true,
                    settling: !!activeThreadId && index.settlingIds.has(activeThreadId), projectList: index.projectList, projectsWaiting: index.projectsWaiting, hostOffline,
                    providers: providerList.data?.providers ?? [], providersLoading: providerList.isPending ||
                      (!providerList.isError && !!providerList.data?.providers.some(providerCheckPending)),
                    ...(providerList.isError && { retryProviders: () => void providerList.refetch() }) }}
                  actions={{ onThreadChange: thread => index.mergeCommandThread(thread, "binding"),
                    onRestore: async id => {
                      const updated = await index.restore(id);
                      if (updated && latestTabs.current.activeId === `thread:${id}`) focusActiveComposer();
                      if (updated && notice?.action === "archive" && notice.threadId === id) {
                        setNotice(current => current === notice ? null : current);
                      }
                      return updated;
                    },
                    onSettle: id => finishThread(id, "settle"), onUnsettle: index.unsettle, onPromoted: index.recordPromotion,
                    onDelete: async thread => {
                      const deleted = await index.deleteThread(thread.id);
                      if (deleted) {
                        useUiStore.getState().unpinThread(thread.id);
                        leaveConversation(`thread:${thread.id}`, thread);
                        setNotice(current => current?.threadId === thread.id ? null : current);
                      }
                      return deleted;
                    },
                    onForked: thread => { index.seedThreadIfAbsent(thread); openTab(`thread:${thread.id}`); },
                    renderReconnectError: error => <DiagnosticError error={error} action="reconnect" /> }} /></RememberModel.Provider></ThreadSettings.Provider></RunReviewOutlet.Provider>}
              </main>
              <ThreadInspectorSurface runReviewTarget={setRunReviewTarget} binding={binding} resolveThread={id => index.byId.get(id)} threadsLoaded={!index.loading} Handle={ResizeHandle} renderMarkdown={(text, basePath, source) => <MessageMarkdown text={text} basePath={basePath} threadId={source} files={[]} />} renderStaticHtml={source => <Suspense fallback={<DelayedFeedback><output className="block p-4 text-xs text-secondary">{t("loading")}</output></DelayedFeedback>}><StaticHtmlPreview source={source} className="block h-full w-full border-0 bg-white" /></Suspense>} modal={surfaceModal && !memberOpen} overlayHeight={inspectorHeight} memberModal={surfaceModal && memberOpen} restoreFocus={restoreSurfaceFocus} threadKey={threadKey} />
            </div>
          </div>
          <Suspense fallback={null}>
            {usageOpen && <UsageDialog threadId={activeThreadId} providers={providerList.data?.providers ?? []} onOpenChange={setUsageOpen} />}
            {settingsOpen && <SettingsContainer render={settings => <WorkbenchSettings settings={settings} projectList={index.projectList} projectsWaiting={index.projectsWaiting} rows={index.rows} />} />}
          </Suspense>
        </MarkdownLinks.Provider>
      </ReviewOutlet.Provider>
    </div>
  );
}
