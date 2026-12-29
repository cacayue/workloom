import { THREAD_INDEX_STREAM_PATH, threadIndexStreamEventSchema, type ThreadSummary } from "@workloom/contracts";
import { heldRunId } from "../src/lib/thread-status.ts";
import type { Connection } from "./host.mts";

type Counts = { running: number; held: number; preparing: number };

function phase(thread: ThreadSummary) {
  return heldRunId(thread) ? "held" : thread.activeRun?.status;
}

export async function observeTasks(host: Connection, signal: AbortSignal, update: (counts: Counts, finished?: string) => void) {
  const stream = await fetch(host.url + THREAD_INDEX_STREAM_PATH, {
    headers: { authorization: host.authorization }, redirect: "error", signal,
  });
  if (!stream.ok || !stream.body) throw new Error("Missing task stream");
  const active = new Map<string, "running" | "queued" | "held">();
  function counts() {
    const result = { running: active.size, held: 0, preparing: 0 };
    for (const status of active.values()) {
      if (status === "held") result.held++;
      if (status === "queued") result.preparing++;
    }
    return result;
  }
  let buffer = "";
  // The Host emits one JSON data line per frame, with blank lines between frames.
  for await (const chunk of stream.body.pipeThrough(new TextDecoderStream())) {
    buffer += chunk;
    let end: number;
    while ((end = buffer.indexOf("\n\n")) >= 0) {
      const data = buffer.slice(0, end).split("\n").find(line => line.startsWith("data:"));
      buffer = buffer.slice(end + 2);
      if (!data) continue;
      const event = threadIndexStreamEventSchema.parse(JSON.parse(data.slice(5)));
      if (signal.aborted) return;
      if (event.type === "threads.snapshot") {
        active.clear();
        for (const row of event.threads) {
          const status = phase(row);
          if (status) active.set(row.id, status);
        }
        update(counts());
      } else if (event.type === "thread.upserted") {
        const thread = event.thread;
        const status = phase(thread);
        if (status && active.get(thread.id) !== status) {
          active.set(thread.id, status);
          update(counts());
        } else if (!status && active.delete(thread.id)) update(counts(), thread.id);
      }
    }
  }
  if (!signal.aborted) throw new Error("Task stream disconnected");
}
