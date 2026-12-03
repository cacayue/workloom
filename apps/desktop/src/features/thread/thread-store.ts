import type { SessionNotice, ThreadLiveSnapshot, ThreadSnapshotWithHistory } from "@workloom/contracts";
import { create } from "zustand";

export interface View {
  snapshot: ThreadSnapshotWithHistory;
  live?: ThreadLiveSnapshot | null;
  notices?: readonly SessionNotice[];
  settling?: { runId: string; attemptId: string };
  seeded?: boolean;
}
export const useThreadStore = create(() => ({ views: new Map<string, View>() }));
export function putView(view: View) {
  useThreadStore.setState(({ views }) => {
    const next = new Map(views);
    next.delete(view.snapshot.thread.id);
    next.set(view.snapshot.thread.id, view);
    if (next.size > 12) next.delete(next.keys().next().value!);
    return { views: next };
  });
}
