import { useTranslation } from "react-i18next";
import { cn } from "@/lib/cn";
import { ReviewOutlet } from "@/lib/review-slots";
import { useCallback, useContext, useEffect } from "react";
import type { ThreadBinding, ThreadSummary } from "@workloom/contracts";
import { useState, type ComponentType, type ReactNode } from "react";
import { emptyPanel, useRightPanelStore } from "@/stores/right-panel-store";
import { useUiStore } from "@/stores/ui-store";
import { useWorkspaceFile } from "./api/use-workspace-file";
import { DiffReview } from "./diff-review";
import { InspectorPanel } from "./inspector-panel";
import type { InspectorFileContent } from "./types";

const MAX_LIVE_HTML_PREVIEWS = 8;

interface LiveHtmlPreviewSession {
  readonly key: string;
  readonly threadKey: string;
  readonly projectId: string | null;
  readonly worktreeId: string | null;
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

function previewSessionKey(threadKey: string, binding: ThreadBinding, tabId: string): string {
  return JSON.stringify([threadKey, binding.projectId ?? null, binding.worktreeId ?? null, tabId]);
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
  memberModal,
  restoreFocus,
  runReviewTarget,
  Handle,
  renderMarkdown,
}: {
  binding: ThreadBinding;
  threadKey: string;
  resolveThread: (id: string) => ThreadSummary | undefined;
  threadsLoaded: boolean;
  modal: boolean;
  memberModal?: boolean;
  restoreFocus: () => void;
  runReviewTarget?: ((node: HTMLDivElement | null) => void) | undefined;
  Handle: ComponentType;
  renderMarkdown: (content: string, path: string, sourceThread: string) => ReactNode;
}) {
  const { t } = useTranslation("workbench");
  const byThreadId = useRightPanelStore(s => s.byThreadId);
  const panel = byThreadId[threadKey] ?? emptyPanel;
  const actions = useRightPanelStore.getState();
  const inspecting = useRightPanelStore(s => s.inspection?.key === threadKey);
  const width = useUiStore(s => s.rightSurfaceWidth);
  const tab = panel.tabs.find(t => t.id === panel.activeTabId) ?? panel.tabs[0];
  const canRead = threadKey !== "__draft__" && (!threadsLoaded || !!resolveThread(threadKey));
  const path = canRead && tab?.kind === "file" && panel.open ? tab.path : undefined;
  const sourceThread = tab?.kind === "file" ? tab.sourceThreadId ?? threadKey : threadKey;
  const { content, retry } = useWorkspaceFile(sourceThread, binding, path);

  const isActiveHtmlPreview =
    panel.open &&
    canRead &&
    tab?.kind === "file" &&
    tab.format === "html" &&
    tab.viewMode === "preview";
  const activeSessionKey = isActiveHtmlPreview ? previewSessionKey(threadKey, binding, tab.id) : null;
  const activeFileVersion = isActiveHtmlPreview ? extractPreviewVersion(content) : null;

  const [liveState, setLiveState] = useState<LivePreviewState>(INITIAL_LIVE_STATE);

  const activeProjectId = binding.projectId ?? null;
  const activeWorktreeId = binding.worktreeId ?? null;
  const isSessionValid = (session: LiveHtmlPreviewSession) => {
    if (session.threadKey === "__draft__") return false;
    const threadPanel = byThreadId[session.threadKey];
    const openTab = threadPanel?.tabs.find(item => item.kind === "file" && item.id === session.tabId && item.format === "html");
    if (!openTab) return false;
    if (session.threadKey === threadKey) {
      if (session.projectId !== activeProjectId || session.worktreeId !== activeWorktreeId) return false;
      if (session.key === activeSessionKey && content.status === "error") return false;
    }
    if (threadsLoaded) {
      if (session.threadKey === threadKey) return canRead;
      const thread = resolveThread(session.threadKey);
      if (!thread) return false;
      if ((thread.projectId ?? null) !== session.projectId || (thread.worktreeId ?? null) !== session.worktreeId) return false;
    }
    return true;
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

  if (isActiveHtmlPreview && activeSessionKey && tab?.kind === "file" && content.status === "ready" && activeFileVersion !== null) {
    const existingIndex = nextSessions.findIndex(session => session.key === activeSessionKey);
    if (existingIndex === -1) {
      nextSeq += 1;
      const created: LiveHtmlPreviewSession = {
        key: activeSessionKey,
        threadKey,
        projectId: activeProjectId,
        worktreeId: activeWorktreeId,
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
      const versionChanged = existing.fileVersion !== activeFileVersion;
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
  const activePreviewVisible = Boolean(activeLiveSession);

  const handleReloadFile = () => {
    if (!activeSessionKey) {
      void retry();
      return;
    }
    const targetKey = activeSessionKey;
    void retry().then(result => {
      const fresh = result?.data;
      setLiveState(prev => {
        if (!prev.sessions.some(session => session.key === targetKey)) return prev;
        const seq = prev.seq + 1;
        return {
          ...prev,
          seq,
          sessions: prev.sessions.map(session => {
            if (session.key !== targetKey) return session;
            if (fresh?.status === "ready") {
              const nextVersion = extractPreviewVersion(fresh);
              return {
                ...session,
                previewUrl: fresh.previewUrl,
                srcDoc: fresh.previewUrl ? undefined : (fresh.content ?? ""),
                fileVersion: nextVersion ?? session.fileVersion,
                reloadNonce: session.reloadNonce + 1,
                lastUsedSeq: seq,
              };
            }
            return { ...session, reloadNonce: session.reloadNonce + 1, lastUsedSeq: seq };
          }),
        };
      });
    });
  };

  const livePreviews = nextSessions.length > 0 ? (
    <>
      {nextSessions.map(session => {
        const isActive = session.key === activeSessionKey;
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

  const attach = useContext(ReviewOutlet)?.attach;
  useEffect(() => {
    if (!attach || modal || !panel.open || tab?.kind !== "diff" || tab.scope !== "turn") return;
    function dismiss(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing ||
          document.querySelector('[aria-modal="true"], [role="menu"], [role="listbox"]')) return;
      if (event.target instanceof Element && event.target.closest('input, textarea, [contenteditable="true"]')) return;
      event.preventDefault();
      actions.setPanelOpen(threadKey, false);
      restoreFocus();
    }
    window.addEventListener("keydown", dismiss);
    return () => window.removeEventListener("keydown", dismiss);
  }, [actions, attach, modal, panel.open, restoreFocus, tab, threadKey]);
  const [navigation, setNavigation] = useState<HTMLDivElement | null>(null);
  const mount = useCallback((node: HTMLDivElement | null) => {
    attach?.(node && navigation ? { node, threadKey, navigation } : null);
  }, [attach, threadKey, navigation]);
  const overlay = attach && (memberModal || modal);
  return (<div id="member-inspector" role={overlay ? "dialog" : undefined} aria-modal={overlay || undefined}
    aria-label={overlay ? (memberModal ? "成员会话" : "检查器") : undefined}
    style={overlay ? { width: memberModal ? 440 : width } : undefined}
    className={cn(
      overlay ? "absolute inset-y-0 right-0 z-10 flex max-w-full flex-col bg-surface [&>#thread-inspector-panel]:relative" :
        attach && !modal ? "flex min-h-0 shrink-0 flex-col" : "contents",
      attach && (panel.open ? "[&>#thread-inspector-panel]:flex-1" : "[&>#thread-inspector-panel]:hidden"),
    )}>
    {attach && <>
      <div ref={setNavigation} className="flex w-0 min-w-full shrink-0 overflow-x-auto empty:hidden" />
      <div ref={mount} className={panel.open ? "hidden" : "flex min-h-0 w-[440px] max-w-full flex-1 empty:hidden"} />
    </>}
    <InspectorPanel
      {...panel}
      tabs={panel.tabs.map(item => item.kind === "run-review" ? { ...item, title: t("reviewTitle") } :
        item.kind === "diff" && item.scope === "turn" ? { ...item, title: t("diffTurn") } : item)}
      runReviewContent={(canRead || inspecting) && panel.open && tab?.kind === "run-review" &&
        <div key={threadKey} ref={runReviewTarget} data-review-owner={threadKey} className="flex min-h-0 flex-1 flex-col" />}
      modal={modal && !attach}
      width={width}
      resizeHandle={panel.open && <Handle />}
      onQuickLaunch={action => { if (action === "diff") actions.openDiffTab(threadKey, "working"); }}
      diffContent={canRead && panel.open && tab?.kind === "diff" && <DiffReview key={JSON.stringify([threadKey, binding.projectId, binding.worktreeId, tab.id])} binding={binding} threadId={threadKey} tab={tab} narrow={width < 560} />}
      fileContents={path ? { [path]: content } : {}}
      onRetryFile={() => void retry()}
      onReloadFile={handleReloadFile}
      onCopyPath={value => void navigator.clipboard.writeText(value)}
      onRevealFile={window.workloomDesktop && threadKey !== "__draft__" ? value => void window.workloomDesktop?.revealFile(sourceThread, value) : undefined}
      onClosePanel={() => {
        actions.setPanelOpen(threadKey, false);
        if (!inspecting) restoreFocus();
      }}
      onCloseTab={id => actions.closeTab(threadKey, id)}
      onSelectTab={id => actions.selectTab(threadKey, id)}
      onChangeViewMode={(id, mode) => actions.setFileViewMode(threadKey, id, mode)}
      renderMarkdown={(text, file) => renderMarkdown(text, file, sourceThread)}
      livePreviews={livePreviews}
      activePreviewVisible={activePreviewVisible}
    /></div>
  );
}
