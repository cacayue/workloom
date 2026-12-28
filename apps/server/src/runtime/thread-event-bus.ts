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
      if (!entries.length) return;
      const hasIndex = this.index.size > 0;
      const hasListeners = this.listeners.size > 0;
      if (!hasIndex && !hasListeners) return;

      let changedSingle: string | null = null;
      let changedSet: Set<string> | undefined;
      let singleThreadId: string | null = null;
      let singleEntries: ThreadChangeEntry[] | undefined;
      let byThread: Map<string, ThreadChangeEntry[]> | undefined;

      for (let i = 0; i < entries.length; i++) {
        const row = entries[i]!;
        const { threadId, change } = row;
        if (hasListeners && this.listeners.get(threadId)?.size) {
          if (byThread) {
            let list = byThread.get(threadId);
            if (!list) { list = []; byThread.set(threadId, list); }
            list.push(row);
          } else if (singleThreadId === null) {
            singleThreadId = threadId;
            singleEntries = [row];
          } else if (singleThreadId === threadId) {
            singleEntries!.push(row);
          } else {
            byThread = new Map([[singleThreadId, singleEntries!], [threadId, [row]]]);
            singleThreadId = null;
            singleEntries = undefined;
          }
        }
        if (hasIndex && (change.kind === "threadUpdated" || change.kind === "runUpdated" || change.kind === "delegationUpdated")) {
          if (changedSet) changedSet.add(threadId);
          else if (changedSingle === null) changedSingle = threadId;
          else if (changedSingle !== threadId) {
            changedSet = new Set([changedSingle, threadId]);
            changedSingle = null;
          }
        }
      }

      if (singleThreadId !== null && singleEntries) {
        const sinks = this.listeners.get(singleThreadId);
        if (sinks?.size) {
          for (const frame of this.frames(singleEntries)) {
            for (const send of sinks) send(frame);
          }
        }
      } else if (byThread) {
        for (const [threadId, list] of byThread) {
          const sinks = this.listeners.get(threadId);
          if (!sinks?.size) continue;
          for (const frame of this.frames(list)) {
            for (const send of sinks) send(frame);
          }
        }
      }

      if (changedSingle !== null) this.publishSummary(changedSingle);
      else if (changedSet) for (const id of changedSet) this.publishSummary(id);
    });
  }

  publishSummary(id: string) {
    if (!this.index.size) return;
    const summary = this.source.indexSummary ? this.source.indexSummary(id) : this.source.summary(id);
    if (!summary || summary.readOnly || summary.parentThreadId) return;
    for (const send of this.index) send(summary);
  }

  frames(entries: readonly ThreadChangeEntry[]): ThreadStreamEvent[] {
    const result: ThreadStreamEvent[] = [];
    for (let i = 0; i < entries.length; i++) {
      const first = entries[i]!;
      let last = first;
      if (first.change.kind === "inputUpdated") {
        let next = entries[i + 1];
        while (next?.change.kind === "inputUpdated" && next.change.input.id === first.change.input.id &&
          next.threadId === first.threadId && next.seq === last.seq + 1) {
          last = next;
          i++;
          next = entries[i + 1];
        }
      }
      const frame = this.frame(last);
      if (frame.type === "sync.resync_required") return [frame];
      result.push(last === first ? frame : { ...frame, fromSeq: first.seq });
    }
    return result;
  }

  frame({ threadId, seq, at, change }: ThreadChangeEntry): Extract<ThreadStreamEvent, { type: "sync.event" | "sync.resync_required" }> {
    if (change.kind !== "inputUpdated") return { type: "sync.event", entry: { threadId, seq, at, change } };
    const input = this.source.hydrate(threadId, seq, change.input);
    if (!input) return { type: "sync.resync_required", reason: "input_hydration_unavailable" };
    return { type: "sync.event", entry: { threadId, seq, at, change: { kind: "inputUpdated", input } } };
  }
}
