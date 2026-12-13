import { THREAD_INDEX_STREAM_PATH, threadIndexStreamEventSchema } from "@workloom/contracts";
import type { Connection } from "./host.mts";

export async function observeTasks(host: Connection, signal: AbortSignal, update: (count: number, finished?: string) => void) {
  const stream = await fetch(host.url + THREAD_INDEX_STREAM_PATH, {
    headers: { authorization: host.authorization }, redirect: "error", signal,
  });
  if (!stream.ok || !stream.body) throw new Error("Missing task stream");
  const active = new Set<string>();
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
        for (const row of event.threads) if (row.activeRun) active.add(row.id);
        update(active.size);
      } else if (event.type === "thread.upserted") {
        const thread = event.thread;
        if (thread.activeRun && !active.has(thread.id)) { active.add(thread.id); update(active.size); }
        else if (!thread.activeRun && active.delete(thread.id)) update(active.size, thread.id);
      }
    }
  }
  if (!signal.aborted) throw new Error("Task stream disconnected");
}
