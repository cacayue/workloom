import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { draftHasUserContent, type DraftSession } from "@/features/thread/draft-store";
import { beginThreadOpen, type useThreadAdmission } from "@/features/thread/thread-admission";
import type { useThreadIndex } from "@/features/thread/thread-index";
import { useUiStore } from "@/stores/ui-store";
import { parseTabId, type useThreadTabs, type WorkbenchTabId } from "./use-thread-tabs";

function focusAdmittedEditor() {
  const input = document.getElementById("message-input");
  if (document.hasFocus() && input?.isContentEditable && !input.closest("[inert]") &&
    !document.querySelector('[aria-modal="true"], [data-pending-approval-dock]'))
    input.focus({ preventScroll: true });
}

type Tabs = ReturnType<typeof useThreadTabs>;

export function useSidebarNavigation({
  tabs, latestTabs, contexts, admission, activeDraft, drawerOpen, surfaceModal, setSidebarOpen,
}: {
  tabs: Tabs;
  latestTabs: RefObject<Tabs>;
  contexts: ReturnType<typeof useThreadIndex>["contexts"];
  admission: ReturnType<typeof useThreadAdmission>;
  activeDraft: DraftSession | undefined;
  drawerOpen: boolean;
  surfaceModal: boolean;
  setSidebarOpen: (value: boolean) => void;
}) {
  const { activeId, historyIndex } = tabs;
  const history = useRef<{ index: number; fromThread: boolean } | null>(null);
  const closingDrawer = useRef(false);
  const sidebarFocus = useRef<{ id: WorkbenchTabId; from: WorkbenchTabId | null; source: Element | null; drawer: boolean } | null>(null);
  const cancelHistoryFocus = useCallback(() => {
    history.current = null;
    sidebarFocus.current = null;
  }, []);
  useEffect(() => {
    window.addEventListener("blur", cancelHistoryFocus);
    return () => window.removeEventListener("blur", cancelHistoryFocus);
  }, [cancelHistoryFocus]);
  function travel(offset: -1 | 1) {
    closingDrawer.current = false;
    sidebarFocus.current = null;
    history.current = { index: historyIndex + offset, fromThread: !!activeId?.startsWith("thread:") };
    tabs.travel(offset);
  }

  const dismissDrawer = useCallback(() => {
    sidebarFocus.current = null;
    closingDrawer.current = true;
    setSidebarOpen(false);
  }, [setSidebarOpen]);
  // Return to a conversation only after the route and its access check agree.
  // Browsing draft slots keeps the drawer until the user explicitly closes it.
  useLayoutEffect(() => {
    const destination = history.current;
    const reached = destination?.index === historyIndex;
    const focused = document.activeElement;
    const atControls = focused === document.body || focused?.matches('#thread-sidebar, [data-draft-return="history"]');
    if (drawerOpen || admission.pending) {
      if (!reached || surfaceModal || !document.hasFocus() || !atControls) return;
      if (drawerOpen && admission.ready && destination.fromThread && activeId?.startsWith("thread:")) {
        setSidebarOpen(false);
      } else if (focused === document.body || focused?.matches("[data-draft-return]:disabled")) {
        // A disabled end-of-history button would otherwise leave Tab and Esc on the page.
        document.getElementById("thread-sidebar")?.focus({ preventScroll: true });
      }
      return;
    }
    history.current = null;
    if (!closingDrawer.current) {
      if (reached && admission.ready && !surfaceModal && atControls) focusAdmittedEditor();
      return;
    }
    closingDrawer.current = false;
    if (surfaceModal || document.querySelector('[aria-modal="true"]')) return;
    const editor = document.getElementById("message-input");
    if (reached && activeDraft && draftHasUserContent(activeDraft)
      && editor?.dataset.restoredDraft === activeDraft.id && editor.isContentEditable && !editor.closest("[inert]")) {
      editor.focus();
      return;
    }
    document.getElementById("thread-sidebar-toggle")?.focus();
  }, [activeId, activeDraft, admission, drawerOpen, historyIndex, setSidebarOpen, surfaceModal]);

  useLayoutEffect(() => {
    const pending = sidebarFocus.current;
    if (!pending) return;
    if (pending.id !== activeId) {
      if (activeId !== pending.from) sidebarFocus.current = null;
      return;
    }
    if (admission.pending) return;
    const active = document.activeElement;
    if (surfaceModal || (active !== document.body && active !== pending.source)) {
      sidebarFocus.current = null;
      return;
    }
    // Don't remove the focused row while a cold read still has no editor.
    if (drawerOpen && pending.drawer) {
      setSidebarOpen(false);
      return;
    }
    sidebarFocus.current = null;
    if (admission.ready && !drawerOpen) focusAdmittedEditor();
  }, [activeId, admission, drawerOpen, setSidebarOpen, surfaceModal]);

  const [jobsTarget, setJobsTarget] = useState<{ threadId: string }>();
  if (jobsTarget && (activeId !== `thread:${jobsTarget.threadId}` || admission.error)) setJobsTarget(undefined);

  function selectFromSidebar(id: WorkbenchTabId, revealJobs = false) {
    // Re-selecting the pending destination must not abort its only snapshot.
    if (id === activeId && !admission.ready && !admission.error) return;
    // Record the click now so Tab, Escape or window blur can revoke the handoff
    // even while the cached destination is still checking access.
    closingDrawer.current = false;
    history.current = null;
    const pending = { id, from: activeId, source: document.activeElement, drawer: drawerOpen };
    sidebarFocus.current = id !== activeId || drawerOpen || admission.error ? pending : null;
    const target = parseTabId(id);
    beginThreadOpen(id !== activeId && target.kind === "thread" ? target.value : undefined, () => {
      if (latestTabs.current.activeId !== activeId) return;
      const at = target.kind === "thread" && contexts[target.value]?.completedAt;
      if (at) useUiStore.getState().markThreadVisited(target.value, at);
      if (id === activeId) {
        if (admission.error) admission.retry();
        else if (!drawerOpen && !surfaceModal) focusAdmittedEditor();
      }
      if (drawerOpen && (revealJobs || id === activeId)) setSidebarOpen(false);
      if (revealJobs && target.kind === "thread") setJobsTarget({ threadId: target.value });
      return tabs.open(id);
    }, () => {
      if (sidebarFocus.current !== pending) return;
      sidebarFocus.current = null;
      // After a denial, keep navigation on the sidebar, never in the previous draft.
      if (latestTabs.current.activeId === activeId && document.hasFocus() && document.activeElement === document.body)
        document.getElementById("thread-sidebar")?.focus({ preventScroll: true });
    });
  }

  const jobsRequest = admission.ready && !drawerOpen ? jobsTarget ?? null : null;
  return { cancelHistoryFocus, dismissDrawer, selectFromSidebar, travel, jobsRequest };
}
