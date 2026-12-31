import { randomUUID } from "node:crypto";
import type { ServerResponse } from "node:http";
import {
  SESSION_DIAGNOSTIC_CONNECTION_QUERY, sessionDiagnosticIdSchema,
  type SessionDiagnosticStreamPoint, type ThreadStreamEvent,
} from "@workloom/contracts";
import type { SessionDiagnosticRecorder } from "./recorder.ts";

type Delivery = Extract<SessionDiagnosticStreamPoint, { kind: "host_delivery" }>;
type Close = Extract<SessionDiagnosticStreamPoint, { kind: "host_close" }>;

export function createHostStreamDiagnostics(recorder: SessionDiagnosticRecorder) {
  const links = new Map<string, { threadId: string; connectionId: string | undefined; expiresAt: number }>();
  const linkTtl = 60 * 60_000;
  return {
    // Internal association evidence only. A consumer must authorize the current
    // principal and target independently before using the returned candidates.
    associationsForThread(threadId: string) {
      const now = performance.now();
      return Array.from(links, ([streamId, link]) => ({ streamId, ...link }))
        .filter(link => link.threadId === threadId && link.expiresAt >= now)
        .map(({ streamId, connectionId }) => ({ streamId, connectionId }));
    },
    open(threadId: string, query: URLSearchParams, afterSeq: number, throughSeq: number, res: ServerResponse) {
      const streamId = randomUUID();
      const values = query.getAll(SESSION_DIAGNOSTIC_CONNECTION_QUERY);
      const connectionId = values.length === 1 ? sessionDiagnosticIdSchema.safeParse(values[0]).data : undefined;
      const identity = { source: "host", streamId, ...(connectionId !== undefined && { connectionId }) } as const;
      if (links.size >= 4096) links.delete(links.keys().next().value!);
      const link = { threadId, connectionId, expiresAt: Number.POSITIVE_INFINITY };
      links.set(streamId, link);
      recorder.record({ ...identity, kind: "host_open", afterSeq, throughSeq });
      let closed = false;
      let resync = false;
      let bucket = Math.floor(performance.now() / 1000);
      let stats: Delivery = { ...identity, kind: "host_delivery", count: 0, bufferedBytesPeak: 0, queuedPeak: 0 };
      function flush() {
        if (stats.count || stats.queuedPeak) recorder.record(stats);
        stats = { ...identity, kind: "host_delivery", count: 0, bufferedBytesPeak: 0, queuedPeak: 0 };
      }
      function sample(queued: number, bufferedBytes: number) {
        const current = Math.floor(performance.now() / 1000);
        if (current !== bucket) { flush(); bucket = current; }
        stats.queuedPeak = Math.max(stats.queuedPeak, queued);
        stats.bufferedBytesPeak = Math.max(stats.bufferedBytesPeak, bufferedBytes);
      }
      return {
        sample,
        replay(frames: number) {
          recorder.record({ ...identity, kind: "host_replay", afterSeq, throughSeq, frames });
        },
        wrote(event: ThreadStreamEvent, queued: number, bufferedBytes: number) {
          sample(queued, bufferedBytes);
          stats.count++;
          if (event.type === "sync.event") {
            stats.sentThroughSeq = event.entry.seq;
            if (event.fromSeq !== undefined) {
              // Keep the last actual merged interval, not a false continuous union.
              stats.combinedFromSeq = event.fromSeq;
              stats.combinedThroughSeq = event.entry.seq;
            }
          } else if (event.type === "sync.ready") {
            recorder.record({ ...identity, kind: "host_ready", throughSeq: event.throughSeq });
          } else if (event.type === "sync.resync_required" && !resync) {
            resync = true;
            flush();
            recorder.record({ ...identity, kind: "host_resync", reason: event.reason }, "fault");
          }
        },
        close(reason: Close["reason"], queued: number, limit?: number, failure?: Close["failure"]) {
          if (closed) return;
          closed = true;
          link.expiresAt = performance.now() + linkTtl;
          flush();
          const point = {
            ...identity, kind: "host_close", reason, queued, bufferedBytes: res.writableLength,
            ...(limit !== undefined && { limit }), ...(failure !== undefined && { failure }),
          } as const;
          const fault = reason === "buffer_limit" || reason === "queue_limit" || reason === "write_failed" || reason === "delivery_failed";
          recorder.record(point, fault ? "fault" : resync ? "finish" : "persist");
        },
      };
    },
  };
}
