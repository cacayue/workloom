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
let openView: string | undefined;
export function holdThreadView(id: string) {
  openView = id;
  return () => { if (openView === id) openView = undefined; };
}
export function putView(view: View) {
  useThreadStore.setState(({ views }) => {
    const next = new Map(views);
    next.delete(view.snapshot.thread.id);
    next.set(view.snapshot.thread.id, view);
    if (next.size > 12) {
      for (const id of next.keys()) if (id !== openView) { next.delete(id); break; }
    }
    return { views: next };
  });
}
