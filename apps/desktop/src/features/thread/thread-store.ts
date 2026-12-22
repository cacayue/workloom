import type { ThreadSummary, SessionNotice, ThreadLiveSnapshot, ThreadSnapshotWithHistory } from "@workloom/contracts";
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

export function putView(view: View) {
  const id = view.snapshot.thread.id;
  threadViews.setQueryData(key(id), view);
  const entries = threadViews.getQueryCache().getAll();
  if (entries.length > 12) {
    const oldest = entries.filter(q => !q.getObserversCount() && q.queryKey[1] !== id)
      .sort((a, b) => a.state.dataUpdatedAt - b.state.dataUpdatedAt)[0];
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
