import type { ThreadStreamEvent, ThreadIndexStreamEvent, ThreadSummary } from "@workloom/contracts";
import { createServer, type ServerResponse } from "node:http";
import { OpenAPIHandler } from "@orpc/openapi/node";
import { ORPCError } from "@orpc/server";
import { Effect, Layer } from "effect";
import { SettingsService } from "../../settings/settings-service.ts";
import { ProviderRegistry } from "../../providers/provider-registry.ts";
import { RuntimeHost } from "../../runtime/runtime-host.ts";
import { errorEnvelope, notFound, runtimeResponse } from "./error-mapper.ts";
import { createRouter } from "./routers.ts";
import { guardLocalFilesystemRead, guardWrite } from "./write-guard.ts";
import { serveAttachment } from "./attachments.ts";

import { HostStateDb } from "../../persistence/host-state-db.ts";
import { ThreadEventBus } from "../../runtime/thread-event-bus.ts";
import { createThreadReadStore } from "../../persistence/runtime/thread-read-store.ts";

export const HttpTransportLive = Layer.effectDiscard(Effect.gen(function* () {
  const db = yield* HostStateDb;
  const bus = yield* Effect.acquireRelease(Effect.sync(() => new ThreadEventBus(db)), bus => Effect.sync(() => bus.close()));
  const reads = createThreadReadStore(db);
  const host = yield* RuntimeHost;
  const registry = yield* ProviderRegistry;
  const handler = new OpenAPIHandler(createRouter(host, registry, yield* SettingsService), {
    customErrorResponseBodyEncoder: errorEnvelope,
  });
  const streams = new Set<ServerResponse>();
  let closing = false;
  yield* Effect.acquireRelease(
    Effect.tryPromise(() => new Promise<ReturnType<typeof createServer>>((resolve, reject) => {
      const server = createServer((req, res) => {
        const controller = new AbortController();
        res.on("close", () => { if (!res.writableEnded) controller.abort(); });
        void (async () => {
          try {
            guardWrite(req);
            guardLocalFilesystemRead(req);
            if (await serveAttachment(req, res, host.attachments, id => runtimeResponse(() => host.workspaceImageRoot(id)))) return;
            const stream = req.method === "GET" && /^\/api\/threads\/([^/?]+)\/stream$/.exec((req.url ?? "").split("?")[0] ?? "");
            const index = req.method === "GET" && req.url?.split("?")[0] === "/api/threads/stream";
            if (index || stream && stream[1]) {
              const id = stream && decodeURIComponent(stream[1]!);
              const cursor = Number(new URL(req.url!, "http://localhost").searchParams.get("afterSeq") ?? 0);
              if (!Number.isSafeInteger(cursor) || cursor < 0) throw new ORPCError("BAD_REQUEST");
              if (id && !db.$client.prepare("SELECT 1 FROM threads WHERE id=?").get(id)) throw notFound();
              if (closing || res.destroyed) { res.end(); return; }
              res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform",
                Connection: "keep-alive", "X-Accel-Buffering": "no" });
              const send = (event: ThreadStreamEvent | ThreadIndexStreamEvent) => {
                if (res.destroyed) return;
                if (res.writableLength > 1024 * 1024) { res.destroy(); return; }
                try { res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`); }
                catch { res.destroy(); }
              };
              let unsubscribe: () => void;
              if (id) {
                const sinks = bus.listeners.get(id) ?? new Set();
                sinks.add(send);
                bus.listeners.set(id, sinks);
                const unbind = () => { sinks.delete(send); if (!sinks.size) bus.listeners.delete(id); };
                const highWater = Number(db.$client.prepare("SELECT coalesce(max(seq),0) AS seq FROM thread_events WHERE thread_id=?").get(id)!.seq);
                const gap = highWater - cursor;
                if (gap < 0 || gap > 500) send({ type: "sync.resync_required", reason: gap < 0 ? "cursor_ahead" : "replay_limit_exceeded" });
                else {
                  const page = reads.changes({ threadId: id, afterSeq: cursor, limit: 500 });
                  const frames = page.resyncRequired ? null : bus.frames(page.events);
                  const unavailable = frames?.find(frame => frame.type === "sync.resync_required");
                  if (!frames || unavailable) send(unavailable ?? { type: "sync.resync_required", reason: "replay_limit_exceeded" });
                  else { for (const frame of frames) send(frame); send({ type: "sync.ready", throughSeq: highWater }); }
                }
                const off = host.subscribeLiveStream(id, send);
                unsubscribe = () => { unbind(); off(); };
              } else {
                const upsert = (thread: ThreadSummary) => send({ type: "thread.upserted", thread });
                bus.index.add(upsert);
                send({ type: "threads.snapshot", threads: reads.list({ limit: Number.MAX_SAFE_INTEGER }) });
                unsubscribe = () => bus.index.delete(upsert);
              }
              if (res.destroyed) { unsubscribe(); return; }
              streams.add(res);
              const heartbeat = setInterval(() => send({ type: id ? "live.heartbeat" : "threads.heartbeat", at: new Date().toISOString() }), 15_000);
              const cleanup = () => { clearInterval(heartbeat); unsubscribe(); streams.delete(res); };
              res.once("close", cleanup);
              return;
            }
            const result = await handler.handle(req, res, { context: { signal: controller.signal } });
            if (!result.matched) throw new ORPCError("NOT_FOUND");
          } catch (cause) {
            if (res.headersSent || res.destroyed) { res.destroy(); return; }
            const error = cause instanceof ORPCError ? cause : new ORPCError("INTERNAL_SERVER_ERROR");
            res.writeHead(error.status, { "content-type": "application/json" });
            res.end(JSON.stringify(errorEnvelope(error)));
          }
        })();
      });
      server.once("error", reject);
      server.listen(Number(process.env.PORT ?? 3775), "127.0.0.1", () => {
        server.off("error", reject);
        resolve(server);
      });
    })),
    server => Effect.promise(() => new Promise<void>((resolve, reject) => {
      closing = true;
      for (const res of streams) res.destroy();
      server.close(error => error ? reject(error) : resolve());
      server.closeIdleConnections?.();
    })),
  );
}));
