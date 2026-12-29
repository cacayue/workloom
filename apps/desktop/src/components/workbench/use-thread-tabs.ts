import { getRouteApi, useRouter, useRouterState } from "@tanstack/react-router";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createStore, useStore } from "zustand";
import { useDraftStore } from "@/features/thread/draft-store";
import { getView } from "@/features/thread/thread-store";
import { beginThreadOpen } from "@/features/thread/thread-admission";

export type WorkbenchTabId = `draft:${string}` | `thread:${string}`;

declare module "@tanstack/react-router" {
  interface HistoryState { draftId?: string; handoffFrom?: WorkbenchTabId }
}

export function parseTabId(id: WorkbenchTabId): { readonly kind: "draft" | "thread"; readonly value: string } {
  return id.startsWith("draft:") ? { kind: "draft", value: id.slice(6) } : { kind: "thread", value: id.slice(7) };
}

const home = getRouteApi("/");

export function useThreadTabs() {
  const router = useRouter();
  const navigate = home.useNavigate();
  const { state, search } = useRouterState({ select: s => s.location });
  const threadId = typeof search.threadId === "string" && search.threadId.trim() ? search.threadId : undefined;
  const draftId = state.draftId;
  const activeDraft = useDraftStore(s => draftId ? s.drafts[draftId]?.id : undefined);
  const activeId: WorkbenchTabId | null = threadId ? `thread:${threadId}` : activeDraft ? `draft:${activeDraft}` : null;
  const [start] = useState(state.__TSR_index);
  const [end, setEnd] = useState(start);
  // A visited slot is a hint for checking access, never a navigation target.
  // The router still owns the destination; admission matches its exact ID.
  const visited = useRef(new Map<number, string>());
  useLayoutEffect(() => {
    if (threadId) visited.current.set(state.__TSR_index, threadId);
    else visited.current.delete(state.__TSR_index);
  }, [state.__TSR_index, threadId]);

  function travel(offset: -1 | 1) {
    const target = visited.current.get(state.__TSR_index + offset);
    const go = () => {
      if (router.latestLocation.state.__TSR_key !== state.__TSR_key) return;
      // Unlike navigate(), browser history.go() returns before the route commits.
      const committed = new Promise<void>(resolve => {
        const stop = router.subscribe("onResolved", () => { stop(); resolve(); });
      });
      router.history.go(offset);
      return committed;
    };
    beginThreadOpen(target && getView(target) ? target : undefined, go);
  }
  // Draft removal is an external store update. Publish its replacement on the
  // same synchronous lane, so the editor never unmounts between the two IDs.
  const [promoted] = useState(() => createStore<Record<string, WorkbenchTabId>>(() => ({})));
  const promotedTab = useStore(promoted, rows => draftId ? rows[draftId] : undefined);

  const select = useCallback((id: WorkbenchTabId, replace: boolean, handoffFrom?: WorkbenchTabId) => {
    const target = parseTabId(id);
    const current = router.latestLocation;
    if (target.kind === "thread" ? current.search.threadId === target.value :
      !current.search.threadId && current.state.draftId === target.value) return;
    return navigate({
      search: target.kind === "thread" ? { threadId: target.value } : {},
      state: { ...(target.kind === "draft" && { draftId: target.value }), ...(handoffFrom && { handoffFrom }) },
      replace,
    });
  }, [navigate, router]);

  const open = useCallback((id: WorkbenchTabId) => {
    const current = router.latestLocation;
    const push = !!(current.search.threadId || current.state.draftId);
    const navigation = select(id, !push);
    if (navigation && push) setEnd(current.state.__TSR_index + 1);
    return navigation;
  }, [router, select]);
  const replace = useCallback((id: WorkbenchTabId) => select(id, true), [select]);
  const promoteTab = useCallback((from: `draft:${string}`, to: `thread:${string}`) => {
    const id = from.slice(6);
    promoted.setState({ [id]: to });
    if (router.latestLocation.state.draftId === id) select(to, true, from);
  }, [router, select, promoted]);
  useEffect(() => {
    if (!threadId && promotedTab) replace(promotedTab);
  }, [threadId, promotedTab, replace]);

  return {
    activeId: activeId ?? promotedTab ?? null, handoffKey: state.handoffFrom ?? (draftId ? `draft:${draftId}` : activeId), open, replace, promoteTab,
    historyIndex: state.__TSR_index,
    canGoBack: state.__TSR_index > start, canGoForward: state.__TSR_index < end,
    travel,
  };
}
