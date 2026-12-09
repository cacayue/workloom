import type { ThreadChangeEntry, ThreadStreamEvent, ThreadSummary } from "@workloom/contracts";
import type { ThreadEventSource } from "../shared/ports/thread-event-source.ts";

export class ThreadEventBus {
  readonly listeners = new Map<string, Set<(event: ThreadStreamEvent) => void>>();
  readonly index = new Set<(thread: ThreadSummary) => void>();
  readonly close: () => void;
  private readonly source: ThreadEventSource;
  constructor(source: ThreadEventSource) {
    this.source = source;
    this.close = source.subscribe(entries => {
      const changed = new Set<string>();
      const byThread = new Map<string, ThreadChangeEntry[]>();
      for (const row of entries) {
        const { change } = row;
        if (this.listeners.get(row.threadId)?.size) {
          const list = byThread.get(row.threadId) ?? [];
          list.push({ threadId: row.threadId, seq: row.seq, at: row.at, change });
          byThread.set(row.threadId, list);
        }
        if (change.kind === "threadUpdated" || change.kind === "runUpdated") changed.add(row.threadId);
      }
      for (const [threadId, entries] of byThread) {
        const sinks = this.listeners.get(threadId);
        if (!sinks?.size) continue;
        for (const frame of this.frames(entries)) {
          for (const send of sinks) send(frame);
        }
      }
      if (this.index.size) for (const id of changed) {
        const summary = source.summary(id);
        if (summary) for (const send of this.index) send(summary);
      }
    });
  }

  frames(entries: readonly ThreadChangeEntry[]): ThreadStreamEvent[] {
    const latestInputSeq = new Map<string, number>();
    for (const entry of entries) {
      if (entry.change.kind === "inputUpdated") latestInputSeq.set(entry.change.input.id, entry.seq);
    }
    const result: ThreadStreamEvent[] = [];
    for (const entry of entries) {
      if (entry.change.kind === "inputUpdated" && latestInputSeq.get(entry.change.input.id) !== entry.seq) continue;
      const frame = this.frame(entry);
      if (frame.type === "sync.resync_required") return [frame];
      result.push(frame);
    }
    return result;
  }

  frame({ threadId, seq, at, change }: ThreadChangeEntry): ThreadStreamEvent {
    if (change.kind !== "inputUpdated") return { type: "sync.event", entry: { threadId, seq, at, change } };
    const input = this.source.hydrate(threadId, seq, change.input);
    if (!input) return { type: "sync.resync_required", reason: "input_hydration_unavailable" };
    return { type: "sync.event", entry: { threadId, seq, at, change: { kind: "inputUpdated", input } } };
  }
}
