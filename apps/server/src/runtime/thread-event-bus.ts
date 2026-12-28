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
      this.enqueue(this.deliveries(entries));
    });
  }

  // Advance before invoking a sink: a synchronous nested commit must drain the
  // remaining sinks and frames of this batch before delivering its own.
  private readonly pending: Generator<() => void>[] = [];

  private enqueue(batch: Generator<() => void>) {
    this.pending.push(batch);
    try {
      while (this.pending.length) {
        const next = this.pending[0]!.next();
        if (next.done) this.pending.shift();
        else next.value();
      }
    } catch (error) {
      this.pending.length = 0;
      throw error;
    }
  }

  private *deliveries(entries: readonly ThreadChangeEntry[]) {
    const changed = new Set<string>();
    const byThread = new Map<string, ThreadChangeEntry[]>();
    for (const row of entries) {
      const { change } = row;
      if (this.listeners.get(row.threadId)?.size) {
        const list = byThread.get(row.threadId) ?? [];
        list.push({ threadId: row.threadId, seq: row.seq, at: row.at, change });
        byThread.set(row.threadId, list);
      }
      if (change.kind === "threadUpdated" || change.kind === "runUpdated" || change.kind === "delegationUpdated") changed.add(row.threadId);
    }
    for (const [threadId, entries] of byThread) {
      const sinks = this.listeners.get(threadId);
      if (!sinks?.size) continue;
      for (const frame of this.frames(entries)) {
        for (const send of sinks) yield () => send(frame);
      }
    }
    for (const id of changed) yield* this.summaryDeliveries(id);
  }

  publishSummary(id: string) {
    this.enqueue(this.summaryDeliveries(id));
  }

  private *summaryDeliveries(id: string) {
    if (!this.index.size) return;
    const summary = this.source.summary(id);
    if (!summary || summary.readOnly || summary.parentThreadId) return;
    for (const send of this.index) yield () => send(summary);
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
