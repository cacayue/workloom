import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { cn } from "@/lib/cn";
import { closeVisibleRunReview, ReviewOutlet } from "@/lib/review-slots";
import { useCallback, useContext, useEffect, useLayoutEffect } from "react";
import type { ThreadBinding, ThreadSummary } from "@workloom/contracts";
import { useId, useState, type ComponentType, type ReactNode } from "react";
import { emptyPanel, resolveFileOriginTabId, useRightPanelStore } from "@/stores/right-panel-store";
import { useUiStore } from "@/stores/ui-store";
import { readMemberBinding, useWorkspaceFile } from "./api/use-workspace-file";
import { DiffReview } from "./diff-review";
import { InspectorPanel } from "./inspector-panel";
import type { InspectorFileContent } from "./types";

const MAX_LIVE_HTML_PREVIEWS = 8;

interface LiveHtmlPreviewSession {
  readonly key: string;
  readonly threadKey: string;
  readonly projectId: string | null;
  readonly worktreeId: string | null;
  readonly sourceThread: string;
  readonly sourceProjectId: string | null;
  readonly sourceWorktreeId: string | null;
  readonly tabId: string;
  readonly path: string;
  readonly title: string;
  readonly previewUrl?: string | undefined;
  readonly srcDoc?: string | undefined;
  readonly fileVersion: string;
  readonly reloadNonce: number;
  readonly lastUsedSeq: number;
}

interface LivePreviewState {
  readonly sessions: readonly LiveHtmlPreviewSession[];
  readonly activeKey: string | null;
  readonly seq: number;
}

const INITIAL_LIVE_STATE: LivePreviewState = { sessions: [], activeKey: null, seq: 0 };

function previewSessionKey(threadKey: string, binding: ThreadBinding, tabId: string, sourceThread: string, sourceBinding: ThreadBinding): string {
  return JSON.stringify([threadKey, binding.projectId, binding.worktreeId, tabId,
    sourceThread, sourceBinding.projectId, sourceBinding.worktreeId]);
}

function extractPreviewVersion(payload: InspectorFileContent): string | null {
  if (payload.status !== "ready" || payload.imageUrl) return null;
  if (payload.previewUrl) {
    const queryIndex = payload.previewUrl.indexOf("?");
    if (queryIndex >= 0) {
      const version = new URLSearchParams(payload.previewUrl.slice(queryIndex + 1)).get("v");
      if (version) return `v:${version}`;
    }
    return `url:${payload.previewUrl}`;
  }
  return `doc:${payload.content ?? ""}`;
}

export function ThreadInspectorSurface({
  binding,
  threadKey,
  resolveThread,
  threadsLoaded,
  modal,
  overlayHeight,
  memberModal,
  restoreFocus,
  runReviewTarget,
  Handle,
  onOpenHtml,
  renderMarkdown,
  renderStaticHtml,
}: {
  binding: ThreadBinding;
  threadKey: string;
  resolveThread: (id: string) => ThreadSummary | undefined;
  threadsLoaded: boolean;
  modal: boolean;
  overlayHeight?: number | undefined;
  memberModal?: boolean;
  restoreFocus: () => void;
  runReviewTarget?: ((node: HTMLDivElement | null) => void) | undefined;
  Handle: ComponentType;
  onOpenHtml: (path: string) => void;
  renderMarkdown: (content: string, path: string, sourceThread: string, runId?: string) => ReactNode;
  renderStaticHtml?: (source: string) => ReactNode;
}) {
  const { t } = useTranslation("workbench");
  const panel = useRightPanelStore(s => s.byThreadId[threadKey] ?? emptyPanel);
  const actions = useRightPanelStore.getState();
  const inspection = useRightPanelStore(s => s.inspection?.key === threadKey ? s.inspection : null);
  const width = useUiStore(s => s.rightSurfaceWidth);
  const tab = panel.tabs.find(t => t.id === panel.activeTabId) ?? panel.tabs[0];
  const owningThread = resolveThread(threadKey);
  const canRead = threadKey !== "__draft__" && (!threadsLoaded || !!owningThread);
  const path = tab?.kind === "file" && panel.open ? tab.path : undefined;
  const originRunId = tab?.kind === "file" && panel.open ? tab.originRunId : undefined;
  const sourceThread = tab?.kind === "file" ? tab.sourceThreadId ?? threadKey : threadKey;
  const fromMember = sourceThread !== threadKey;
  const memberTarget = canRead && owningThread && path && fromMember ? JSON.stringify([threadKey, tab?.id]) : null;
  const surfaceId = useId();
  const [memberVisit, setMemberVisit] = useState({ target: memberTarget, revision: 0 });
  if (memberVisit.target !== memberTarget) {
    setMemberVisit({ target: memberTarget, revision: memberVisit.revision + 1 });
  }
  // Re-entering a tab requires fresh authorization and a fresh file read.
  const memberVisitKey = memberTarget === null ? undefined
    : `${surfaceId}:${memberTarget}:${memberVisit.revision}`;
  const memberAccess = useQuery({
    queryKey: ["inspector-member-binding", threadKey, sourceThread, memberVisitKey],
    queryFn: ({ signal }) => readMemberBinding(threadKey, sourceThread, signal),
    enabled: query => memberVisitKey !== undefined && query.state.data !== "denied",
    refetchInterval: 3000,
    gcTime: 0,
    retry: false,
  });
  const memberDenied = memberVisitKey !== undefined && memberAccess.data === "denied";
  useLayoutEffect(() => {
    if (memberDenied) actions.revokeThreadRead(threadKey, sourceThread);
  }, [actions, memberDenied, sourceThread, threadKey]);
  const memberBinding = memberVisitKey && memberAccess.isSuccess && memberAccess.data !== "denied"
    ? memberAccess.data ?? undefined : undefined;
  const sourceBinding = fromMember ? memberBinding : canRead ? owningThread : undefined;
  const file = useWorkspaceFile(sourceThread, sourceBinding, sourceBinding ? path : undefined, originRunId, memberVisitKey);
  const content: InspectorFileContent = sourceBinding ? file.content
    : memberVisitKey ? memberAccess.isPending || memberDenied ? { status: "loading" }
      : { status: "error", errorCode: memberAccess.isError ? "LOAD_FAILED" : "OUT_OF_SCOPE" }
    : threadsLoaded || threadKey === "__draft__" ? { status: "error", errorCode: "OUT_OF_SCOPE" } : { status: "loading" };
  const { retry } = file;

  const isStaticHtmlTab = Boolean(
    tab?.kind === "file" && (tab.staticPreview || tab.originRunId || tab.sourceThreadId || content.snapshotRunId),
  );
  const isActiveHtmlPreview =
    !window.workloomDesktop &&
    panel.open &&
    tab?.kind === "file" &&
    tab.format === "html" &&
    tab.viewMode === "preview" &&
    !isStaticHtmlTab;
  const activeSessionKey = isActiveHtmlPreview && sourceBinding
    ? previewSessionKey(threadKey, binding, tab.id, sourceThread, sourceBinding) : null;
  const activeFileVersion = isActiveHtmlPreview ? extractPreviewVersion(content) : null;

  const [liveState, setLiveState] = useState<LivePreviewState>(INITIAL_LIVE_STATE);

  const activeProjectId = binding.projectId ?? null;
  const activeWorktreeId = binding.worktreeId ?? null;
  const isSessionValid = (session: LiveHtmlPreviewSession) => {
    if (!canRead || !owningThread || session.threadKey !== threadKey ||
        session.projectId !== activeProjectId || session.worktreeId !== activeWorktreeId) return false;
    if (tab?.kind === "file" && session.sourceThread !== sourceThread) return false;
    const openTab = panel.tabs.find(item => item.id === session.tabId);
    if (openTab?.kind !== "file" || openTab.format !== "html" || openTab.path !== session.path ||
        openTab.staticPreview || openTab.originRunId ||
        (openTab.sourceThreadId ?? session.threadKey) !== session.sourceThread) return false;
    const source = resolveThread(session.sourceThread);
    if (!source || source.projectId !== session.sourceProjectId || source.worktreeId !== session.sourceWorktreeId) return false;
    return !(path && session.tabId === tab?.id && content.status === "error");
  };

  let nextSessions = liveState.sessions.filter(isSessionValid);
  let changed = nextSessions.length !== liveState.sessions.length;
  let nextSeq = liveState.seq;
  let nextActiveKey = liveState.activeKey;

  if (activeSessionKey !== liveState.activeKey) {
    nextActiveKey = activeSessionKey;
    changed = true;
    if (activeSessionKey !== null) {
      const activeIdx = nextSessions.findIndex(session => session.key === activeSessionKey);
      if (activeIdx >= 0) {
        nextSeq += 1;
        const seq = nextSeq;
        nextSessions = nextSessions.map((session, i) => (i === activeIdx ? { ...session, lastUsedSeq: seq } : session));
      }
    }
  }

  if (isActiveHtmlPreview && activeSessionKey && sourceBinding && content.status === "ready" && activeFileVersion !== null) {
    const existingIndex = nextSessions.findIndex(session => session.key === activeSessionKey);
    if (existingIndex === -1) {
      nextSeq += 1;
      const created: LiveHtmlPreviewSession = {
        key: activeSessionKey,
        threadKey,
        projectId: activeProjectId,
        worktreeId: activeWorktreeId,
        sourceThread,
        sourceProjectId: sourceBinding.projectId,
        sourceWorktreeId: sourceBinding.worktreeId,
        tabId: tab.id,
        path: tab.path,
        title: tab.title,
        previewUrl: content.previewUrl,
        srcDoc: content.previewUrl ? undefined : (content.content ?? ""),
        fileVersion: activeFileVersion,
        reloadNonce: 0,
        lastUsedSeq: nextSeq,
      };
      nextSessions = [...nextSessions, created];
      if (nextSessions.length > MAX_LIVE_HTML_PREVIEWS) {
        let evictIndex = -1;
        let oldest = Infinity;
        for (let i = 0; i < nextSessions.length; i++) {
          const candidate = nextSessions[i]!;
          if (candidate.key === activeSessionKey) continue;
          if (candidate.lastUsedSeq < oldest) {
            oldest = candidate.lastUsedSeq;
            evictIndex = i;
          }
        }
        if (evictIndex >= 0) nextSessions = nextSessions.filter((_, i) => i !== evictIndex);
      }
      changed = true;
    } else {
      const existing = nextSessions[existingIndex]!;
      const versionChanged = existing.fileVersion !== activeFileVersion || existing.previewUrl !== content.previewUrl;
      const titleChanged = existing.title !== tab.title;
      if (versionChanged || titleChanged) {
        // Keep existing array slot so sibling iframe DOM nodes never move or reload.
        nextSessions = nextSessions.map((session, i) => i !== existingIndex ? session : {
          ...session,
          title: tab.title,
          ...(versionChanged && {
            previewUrl: content.previewUrl,
            srcDoc: content.previewUrl ? undefined : (content.content ?? ""),
            fileVersion: activeFileVersion,
          }),
        });
        changed = true;
      }
    }
  }

  if (changed) {
    setLiveState({ sessions: nextSessions, activeKey: nextActiveKey, seq: nextSeq });
  }

  const activeLiveSession = activeSessionKey ? nextSessions.find(session => session.key === activeSessionKey) : undefined;
  const activePreviewVisible = !!activeLiveSession && content.status === "ready";

  const handleReloadFile = () => {
    if (!activeSessionKey) {
      void retry();
      return;
    }
    const targetKey = activeSessionKey;
    void retry().then(result => {
      if (!result?.isSuccess || result.data.status !== "ready") return;
      setLiveState(prev => {
        if (prev.activeKey !== targetKey || !prev.sessions.some(session => session.key === targetKey)) return prev;
        const seq = prev.seq + 1;
        return {
          ...prev,
          seq,
          sessions: prev.sessions.map(session => {
            if (session.key !== targetKey) return session;
            return {
              ...session,
              reloadNonce: session.reloadNonce + 1,
              lastUsedSeq: seq,
            };
          }),
        };
      });
    });
  };

  const livePreviews = nextSessions.length > 0 ? (
    <>
      {nextSessions.map(session => {
        const isActive = activePreviewVisible && session.key === activeSessionKey;
        const frameKey = `${session.key}:${session.fileVersion}:${session.reloadNonce}`;
        return (
          <div
            key={session.key}
            hidden={!isActive}
            inert={!isActive || undefined}
            aria-hidden={!isActive || undefined}
            className={isActive ? "flex min-h-0 flex-1 flex-col" : "hidden"}
          >
            {session.previewUrl ? (
              <iframe
                key={frameKey}
                title={session.title}
                sandbox="allow-scripts"
                referrerPolicy="no-referrer"
                src={session.previewUrl}
                className="h-full w-full border-0 bg-white"
              />
            ) : (
              <iframe
                key={frameKey}
                title={session.title}
                sandbox="allow-scripts"
                srcDoc={session.srcDoc ?? ""}
                className="h-full w-full border-0 bg-white"
              />
            )}
          </div>
        );
      })}
    </>
  ) : null;

  const reviewOutlet = useContext(ReviewOutlet);
  const attach = reviewOutlet?.attach;
  const focusReportTrigger = reviewOutlet?.focusReportTrigger;
  const activeMemberVisible = Boolean(panel.open && tab?.kind === "member");
  const readingMember = panel.open && tab?.kind === "member" && inspection?.memberTabId === tab.id;
  const showMember = activeMemberVisible && !readingMember;
  const hasMemberTab = panel.tabs.some(item => item.kind === "member");
  const closeTabWithReturn = useCallback((id: string, closePanelIfEmpty = false) => {
    const current = useRightPanelStore.getState().byThreadId[threadKey] ?? emptyPanel;
    const closing = current.tabs.find(item => item.id === id);
    const originId = closing?.kind === "file" ? resolveFileOriginTabId(threadKey, closing) : null;
    const originTab = originId ? current.tabs.find(item => item.id === originId) : undefined;
    actions.closeTab(threadKey, id);
    if (closePanelIfEmpty && current.tabs.length <= 1) {
      actions.setPanelOpen(threadKey, false);
      restoreFocus();
      return;
    }
    if (closing?.kind === "file" && originTab?.kind === "member") {
      requestAnimationFrame(() => {
        if (!focusReportTrigger?.(originTab.childThreadId)) {
          document.querySelector<HTMLElement>(`#thread-inspector-panel [data-inspector-tab="${CSS.escape(originTab.id)}"]`)?.focus({ preventScroll: true });
        }
      });
    }
  }, [actions, focusReportTrigger, restoreFocus, threadKey]);

  const backFromFileTab = tab?.kind === "file" && (() => {
    const originId = resolveFileOriginTabId(threadKey, tab);
    const hasOrigin = originId ? panel.tabs.some(item => item.id === originId) : false;
    if (!hasOrigin && !tab.sourceThreadId && !tab.originRunId) return undefined;
    return () => closeTabWithReturn(tab.id, panel.tabs.length <= 1);
  })();

  useEffect(() => {
    if (!attach || modal || !panel.open) return;
    function dismiss(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing ||
          document.querySelector('[aria-modal="true"], [role="menu"], [role="listbox"], [aria-expanded="true"][role="combobox"]')) return;
      if (tab?.kind === "diff" && event.target instanceof Element && event.target.closest('input, textarea, [contenteditable="true"]')) return;
      event.preventDefault();
      if (tab?.kind === "file") {
        closeTabWithReturn(tab.id, true);
      } else if (!closeVisibleRunReview(threadKey)) {
        actions.setPanelOpen(threadKey, false);
        restoreFocus();
      }
    }
    window.addEventListener("keydown", dismiss);
    return () => window.removeEventListener("keydown", dismiss);
  }, [actions, attach, closeTabWithReturn, modal, panel.open, restoreFocus, tab, threadKey]);

  useEffect(() => {
    if (!panel.open || tab?.kind !== "file") return;
    const activeEl = document.activeElement;
    if (!activeEl || activeEl === document.body || activeEl.closest("[hidden], [inert]")) {
      document.querySelector<HTMLElement>(`#thread-inspector-panel [data-inspector-tab="${CSS.escape(tab.id)}"]`)?.focus({ preventScroll: true });
    }
  }, [panel.open, tab?.id, tab?.kind]);

  const labeledTabs = panel.tabs.map(item =>
    item.kind === "run-review"
      ? { ...item, title: t("reviewTitle") }
      : item.kind === "diff" && item.scope === "turn"
        ? { ...item, title: item.turnNumber ? t("diffTurnNumber", { number: item.turnNumber }) : t("diffTurn") }
        : item,
  );
  const otherTurnDiff = tab?.kind === "diff" && tab.scope === "turn"
    ? labeledTabs.find(item => item.kind === "diff" && item.scope === "turn" && item.id !== tab.id && item.runId)
    : undefined;
  const switchTurn = otherTurnDiff && otherTurnDiff.kind === "diff" && otherTurnDiff.runId
    ? { label: otherTurnDiff.title, onSwitch: () => actions.selectTab(threadKey, otherTurnDiff.id) }
    : undefined;

  const [navigation, setNavigation] = useState<HTMLDivElement | null>(null);
  const mount = useCallback((node: HTMLDivElement | null) => {
    attach?.(node && navigation ? { node, navigation } : null);
  }, [attach, navigation]);
  const overlay = attach && (memberModal || modal);
  const memberMount = attach ? (
    <div
      ref={mount}
      hidden={panel.open && !showMember}
      className={panel.open
        ? (showMember ? "flex min-h-0 min-w-0 flex-1 flex-col empty:hidden" : "hidden")
        : "flex min-h-0 w-[440px] max-w-full flex-1 empty:hidden"}
    />
  ) : null;
  const reviewOwner = readingMember ? tab.childThreadId : threadKey;
  const reviewMount = <div key={reviewOwner} ref={runReviewTarget} data-review-owner={reviewOwner} className="flex min-h-0 flex-1 flex-col" />;
  const modalOverlay = overlay && overlayHeight === undefined;
  return (<div id="member-inspector" role={modalOverlay ? "dialog" : undefined} aria-modal={modalOverlay || undefined}
    aria-label={modalOverlay ? t(memberModal ? "inspectorMemberConversation" : "inspectorTitle") : undefined}
    style={overlay ? { width: memberModal ? 440 : width, height: overlayHeight } : undefined}
    className={cn(
      overlay ? "absolute inset-y-0 right-0 z-10 flex max-w-full flex-col bg-surface [&>#thread-inspector-panel]:relative" :
        attach && !modal ? "flex min-h-0 shrink-0 flex-col" : "contents",
      attach && (panel.open ? "[&>#thread-inspector-panel]:flex-1" : "[&>#thread-inspector-panel]:hidden"),
    )}>
    {attach && <div ref={setNavigation} className="hidden" />}
    {attach && !panel.open && !hasMemberTab && memberMount}
    <InspectorPanel
      {...panel}
      tabs={labeledTabs}
      runReviewContent={(canRead || inspection) && panel.open && tab?.kind === "run-review" && reviewMount}
      modal={modal && !attach && overlayHeight === undefined}
      overlayHeight={!attach ? overlayHeight : undefined}
      width={width}
      resizeHandle={panel.open && <Handle />}
      onQuickLaunch={canRead ? () => actions.openDiffTab(threadKey, "working") : undefined}
      diffContent={canRead && panel.open && tab?.kind === "diff" && (
        <DiffReview
          key={JSON.stringify([threadKey, binding.projectId, binding.worktreeId, tab.id])}
          binding={binding}
          threadId={threadKey}
          tab={tab}
          narrow={width < 560}
          switchTurn={switchTurn}
        />
      )}
      memberContent={attach && (panel.open || hasMemberTab) ? <>{memberMount}{readingMember && reviewMount}</> : undefined}
      activeMemberVisible={activeMemberVisible}
      fileContents={path ? { [path]: content } : {}}
      onBackToSource={backFromFileTab || undefined}
      onRetryFile={() => {
        if (memberVisitKey && !sourceBinding) void memberAccess.refetch();
        else void retry();
      }}
      onOpenHtml={sourceBinding && !isStaticHtmlTab ? onOpenHtml : undefined}
      onReloadFile={sourceBinding && !isStaticHtmlTab ? handleReloadFile : undefined}
      onCopyPath={value => navigator.clipboard.writeText(value)}
      onRevealFile={window.workloomDesktop && threadKey !== "__draft__" && !originRunId
        ? value => window.workloomDesktop!.revealFile(sourceThread, value) : undefined}
      onClosePanel={() => {
        if (!inspection && closeVisibleRunReview(threadKey)) return;
        actions.setPanelOpen(threadKey, false);
        if (!inspection) restoreFocus();
      }}
      onCloseTab={id => closeTabWithReturn(id)}
      onSelectTab={id => actions.selectTab(threadKey, id)}
      onChangeViewMode={(id, mode) => actions.setFileViewMode(threadKey, id, mode)}
      renderMarkdown={(text, file) => renderMarkdown(text, file, sourceThread, originRunId)}
      renderStaticHtml={renderStaticHtml}
      livePreviews={livePreviews}
      activePreviewVisible={activePreviewVisible}
    /></div>
  );
}
