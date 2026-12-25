import type { ServerProvider, ThreadSummary, SessionNotice, ThreadLiveSnapshot, ThreadSnapshotWithHistory } from "@workloom/contracts";
import { QueryClient, skipToken, useQuery } from "@tanstack/react-query";

export interface View {
  snapshot: ThreadSnapshotWithHistory;
  delegationSeq?: number;
  live?: ThreadLiveSnapshot | null;
  notices?: readonly SessionNotice[];
  settling?: { runId: string; attemptId: string };
  seeded?: boolean;
}
export const threadViews = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity, structuralSharing: false } } });
const key = (id: string | undefined) => ["thread-view", id] as const;
export function getView(id: string | undefined) {
  return threadViews.getQueryData<View>(key(id));
}
export function useThreadView(id: string | undefined) {
  return useQuery<View>({ queryKey: key(id), queryFn: skipToken }, threadViews).data;
}
// A missing native session may stay missing even when its provider is ready.
// Key the retry by binding, not by snapshot identity or periodic probe timestamps.
export function recoverableHistoryKey(snapshot: View["snapshot"] | undefined, providers: readonly ServerProvider[]) {
  const gaps = snapshot?.history?.filter(entry => entry.status === "unavailable" &&
    providers.some(p => p.instanceId === entry.binding.instanceId && p.enabled && p.status === "ready"));
  return gaps?.length ? JSON.stringify(gaps.map(entry => entry.binding)) : undefined;
}
export function currentThread(snapshot: View["snapshot"] | undefined, initialThread: ThreadSummary | undefined) {
  // A pre-archive hover snapshot can have the same timestamp as the index update.
  return initialThread && (!snapshot || initialThread.updatedAt > snapshot.thread.updatedAt ||
    initialThread.archivedAt && initialThread.updatedAt === snapshot.thread.updatedAt)
    ? initialThread : snapshot?.thread;
}

// Stream progress shares the same cache. Only signal a potential binding change.
export function subscribeThreadTargets(listener: (id: string) => void) {
  const seen = new WeakMap<object, ThreadSummary>();
  return threadViews.getQueryCache().subscribe(event => {
    if (event.type !== "updated" || event.action.type !== "success") return;
    const id = event.query.queryKey[1];
    if (typeof id !== "string") return;
    const thread = getView(id)?.snapshot.thread;
    if (!thread || thread.id !== id) return;
    const previous = seen.get(event.query);
    seen.set(event.query, thread);
    if (previous && previous.projectId === thread.projectId && previous.worktreeId === thread.worktreeId &&
        previous.updatedAt === thread.updatedAt) return;
    listener(id);
  });
}

const viewAccess = new WeakMap<object, number>();
export function touchView(id: string) {
  const entry = threadViews.getQueryCache().find({ queryKey: key(id), exact: true });
  if (entry) viewAccess.set(entry, Date.now());
}
export function putView(view: View) {
  const id = view.snapshot.thread.id;
  threadViews.setQueryData(key(id), view);
  touchView(id);
  const entries = threadViews.getQueryCache().getAll();
  if (entries.length > 12) {
    const oldest = entries.filter(q => !q.getObserversCount() && q.queryKey[1] !== id)
      .sort((a, b) => (viewAccess.get(a) ?? a.state.dataUpdatedAt) - (viewAccess.get(b) ?? b.state.dataUpdatedAt))[0];
    if (oldest) threadViews.removeQueries({ queryKey: oldest.queryKey, exact: true });
  }
}

export function clearView(id: string | undefined) {
  if (!id) return;
  threadViews.removeQueries({ queryKey: key(id), exact: true });
}

export function seedThreadView(thread: ThreadSummary) {
  if (!getView(thread.id)) {
    putView({ seeded: true, snapshot: { thread, throughSeq: 0, history: null, pendingRequests: [], attempts: [], runs: [], bindings: [] } });
  }
}
