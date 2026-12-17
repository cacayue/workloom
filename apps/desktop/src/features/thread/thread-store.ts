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
