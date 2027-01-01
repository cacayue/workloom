import type { ThreadExecutionOutcomes, ThreadSummary, SessionNotice, ThreadLiveSnapshot, ThreadSnapshotWithHistory } from "@workloom/contracts";
import { QueryClient, skipToken, useQuery } from "@tanstack/react-query";
import {
  getExecutionOutcomeWatermarks,
  mergeRunExecutionOutcomes,
  mergeSnapshotExecutionOutcomes,
  recordObservedOutcomeSeq,
  seedExecutionOutcomeWatermarks,
  type ExecutionOutcomeWatermarks,
} from "./execution-outcomes";
import { forgetInterrupt } from "./interrupt-command";
import { forgetResume } from "./resume-command";

export interface View {
  snapshot: ThreadSnapshotWithHistory;
  delegationSeq?: number;
  live?: ThreadLiveSnapshot | null;
  notices?: readonly SessionNotice[];
  settling?: { runId: string; attemptId: string };
  seeded?: boolean;
  outcomeWatermarks?: ExecutionOutcomeWatermarks;
  outcomeEpoch?: number;
}
export const threadViews = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity, structuralSharing: false } } });
const key = (id: string | undefined) => ["thread-view", id] as const;
export function getView(id: string | undefined) {
  return threadViews.getQueryData<View>(key(id));
}
export function useThreadView(id: string | undefined) {
  return useQuery<View>({ queryKey: key(id), queryFn: skipToken }, threadViews).data;
}
// Full snapshots may enrich the same checkpoint; deltas must advance it.
export function acceptsDetail(id: string, previous: View | undefined, owner: string, seq: number, kind: "snapshot" | "delta") {
  const cursor = previous?.snapshot.throughSeq ?? 0;
  return owner === id && (seq > cursor || (kind === "snapshot" && seq === cursor));
}

export function currentThread(snapshot: View["snapshot"] | undefined, initialThread: ThreadSummary | undefined) {
  // A cached pre-archive snapshot can have the same timestamp as the index update.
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
// Bound the retained transcript, not the visible page. Oversized active reads
// remain complete until their last subscriber leaves.
const sizes = new WeakMap<object, number>();
const retainedTextLimit = 8 * 1024 * 1024;
function textSize(view: View) {
  const { history, inputs } = view.snapshot;
  let chars = 0;
  if (history) {
    const known = sizes.get(history);
    if (known !== undefined) chars = known;
    else {
      for (const entry of history) if (entry.status === "available") {
        for (const message of entry.value.messages) chars += message.text.length;
      }
      sizes.set(history, chars);
    }
  }
  for (const input of inputs ?? []) chars += input.prompt.length;
  for (const message of view.live?.streamingMessages ?? []) chars += message.text.length;
  return 2 * chars;
}

function trimViews() {
  const entries = threadViews.getQueryCache().getAll();
  let count = entries.length;
  let bytes = entries.reduce((total, q) => total + (sizes.get(q) ?? 0), 0);
  if (count <= 12 && bytes <= retainedTextLimit) return;
  const unused = entries.filter(q => !q.getObserversCount())
    .sort((a, b) => (viewAccess.get(a) ?? a.state.dataUpdatedAt) - (viewAccess.get(b) ?? b.state.dataUpdatedAt));
  for (const q of unused) {
    if (count <= 12 && bytes <= retainedTextLimit) break;
    count--;
    bytes -= sizes.get(q) ?? 0;
    threadViews.removeQueries({ queryKey: q.queryKey, exact: true });
  }
}
threadViews.getQueryCache().subscribe(event => {
  if (event.type === "observerRemoved") trimViews();
});

export function putView(view: View) {
  const id = view.snapshot.thread.id;
  threadViews.setQueryData(key(id), view);
  const query = threadViews.getQueryCache().find({ queryKey: key(id), exact: true })!;
  viewAccess.set(query, Date.now());
  sizes.set(query, textSize(view));
  trimViews();
}

const outcomeEpochs = new Map<string, number>();

export function getThreadOutcomeEpoch(id: string | undefined): number {
  return id ? (outcomeEpochs.get(id) ?? 0) : 0;
}

export function invalidateThreadOutcomes(id: string | undefined): number {
  if (!id) return 0;
  const next = (outcomeEpochs.get(id) ?? 0) + 1;
  outcomeEpochs.set(id, next);
  const latest = getView(id);
  if (latest) putView({ ...latest, outcomeEpoch: next });
  return next;
}

function viewWatermarks(view: View): ExecutionOutcomeWatermarks | undefined {
  if (view.outcomeWatermarks) return view.outcomeWatermarks;
  return view.snapshot.executionOutcomes
    ? seedExecutionOutcomeWatermarks(view.snapshot.executionOutcomes)
    : undefined;
}

export function recordThreadOutcomeObserved(id: string, runId: string, seq: number): void {
  const latest = getView(id);
  if (!latest?.snapshot.executionOutcomes) return;
  const current = viewWatermarks(latest) ?? seedExecutionOutcomeWatermarks(latest.snapshot.executionOutcomes);
  const next = recordObservedOutcomeSeq(current, runId, seq);
  if (next === current) return;
  putView({ ...latest, outcomeWatermarks: next });
}

export function applyThreadRunExecutionOutcomes(
  id: string,
  incoming: ThreadExecutionOutcomes,
  options?: { minSeq?: number; expectedEpoch?: number; expectedRunId?: string },
): boolean {
  if (options?.expectedEpoch !== undefined && options.expectedEpoch !== getThreadOutcomeEpoch(id)) {
    return false;
  }
  if (options?.expectedRunId !== undefined && incoming.runId !== options.expectedRunId) {
    return false;
  }
  const latest = getView(id);
  if (!latest?.snapshot.executionOutcomes) return false;
  const current = viewWatermarks(latest) ?? seedExecutionOutcomeWatermarks(latest.snapshot.executionOutcomes);
  const nextOutcomes = mergeRunExecutionOutcomes(latest.snapshot.executionOutcomes, incoming, {
    watermarks: current,
    minSeq: options?.minSeq ?? 0,
  });
  if (nextOutcomes === latest.snapshot.executionOutcomes) return false;
  const nextWatermarks = getExecutionOutcomeWatermarks(nextOutcomes) ?? current;
  putView({
    ...latest,
    outcomeWatermarks: nextWatermarks,
    outcomeEpoch: getThreadOutcomeEpoch(id),
    snapshot: {
      ...latest.snapshot,
      executionOutcomes: nextOutcomes,
    },
  });
  return true;
}

export function applyThreadSnapshotExecutionOutcomes(
  previous: View | undefined,
  incomingSnapshot: ThreadSnapshotWithHistory,
): { snapshot: ThreadSnapshotWithHistory; outcomeWatermarks?: ExecutionOutcomeWatermarks; outcomeEpoch: number } {
  const epoch = getThreadOutcomeEpoch(incomingSnapshot.thread.id);
  if (!incomingSnapshot.executionOutcomes) {
    return { snapshot: incomingSnapshot, outcomeEpoch: epoch };
  }
  const prevOutcomes = previous?.snapshot.executionOutcomes;
  const prevWatermarks = previous ? viewWatermarks(previous) : undefined;
  const merged = mergeSnapshotExecutionOutcomes(prevOutcomes, incomingSnapshot.executionOutcomes, prevWatermarks);
  return {
    snapshot: merged.outcomes === incomingSnapshot.executionOutcomes
      ? incomingSnapshot
      : { ...incomingSnapshot, executionOutcomes: merged.outcomes },
    outcomeWatermarks: merged.watermarks,
    outcomeEpoch: epoch,
  };
}

const readers = new Map<string, Set<() => void>>();
export function onViewCleared(id: string, stop: () => void) {
  const listeners = readers.get(id) ?? new Set();
  readers.set(id, listeners);
  listeners.add(stop);
  return () => {
    listeners.delete(stop);
    if (!listeners.size) readers.delete(id);
  };
}
// Reset read caches for retry without dropping in-flight or unresolved recovery/interrupt commands.
export function clearViewCache(id: string | undefined, client: QueryClient) {
  if (!id) return;
  outcomeEpochs.set(id, (outcomeEpochs.get(id) ?? 0) + 1);
  for (const stop of readers.get(id) ?? []) stop();
  const filters = { queryKey: key(id), exact: true };
  void threadViews.resetQueries(filters);
  threadViews.removeQueries(filters);
  client.removeQueries({ predicate: q => q.queryKey.includes(id) });
}

// Revocation or deletion: clear restricted/replayable command state while preserving minimal dedupe guards.
export function clearView(id: string | undefined, client: QueryClient) {
  if (!id) return;
  forgetResume(id);
  forgetInterrupt(id);
  clearViewCache(id, client);
}

export function seedThreadView(thread: ThreadSummary) {
  if (!getView(thread.id)) {
    putView({ seeded: true, snapshot: { thread, throughSeq: 0, history: null, pendingRequests: [], attempts: [], runs: [], bindings: [] } });
  }
}
