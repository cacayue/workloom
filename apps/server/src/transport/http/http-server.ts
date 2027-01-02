import { legacyCitationInput } from "./citation-projection.ts";
import { createSessionDiagnosticRecorder } from "../../diagnostics/recorder.ts";
import { createHostStreamDiagnostics } from "../../diagnostics/host-stream.ts";
import { observe } from "../../shared/measurement-context.ts";
import type { TransportMeasurement } from "../../shared/measurement.ts";
import { MCP_PATH } from "../../mcp/mcp-session-registry.ts";
import type { createMcpServer } from "../../mcp/orchestration-mcp-server.ts";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import type { ProviderDriverRegistry } from "../../providers/driver-registry.ts";
import { CITATION_VERSION, desktopMeasurementBatch, sessionDiagnosticIdSchema, THREAD_INDEX_STREAM_PATH, THREAD_STREAM_PATH, type ThreadStreamEvent, type ThreadIndexStreamEvent, type ThreadSummary } from "@workloom/contracts";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { OpenAPIHandler } from "@orpc/openapi/node";
import { ORPCError } from "@orpc/server";
import { Effect } from "effect";
import { SettingsService } from "../../settings/settings-service.ts";
import { ProviderRegistry } from "../../providers/provider-registry.ts";
import { RuntimeHost } from "../../runtime/runtime-host.ts";
import { linkedThread } from "../../runtime/thread-read.ts";
import { errorEnvelope, mapHttpError, runtimeResponse } from "./error-mapper.ts";
import { RuntimeError } from "../../shared/runtime-errors.ts";
import { hostResources } from "../../shared/runtime-paths.ts";
import { integerQuery } from "./query.ts";
import { createRouter } from "./routers.ts";
import { guardLoopbackHost, guardLocalFilesystemRead, guardWrite } from "./write-guard.ts";
import { WorkspacePreviewRegistry, sendPreviewFrameError, serveWorkspaceFile, serveWorkspacePreview } from "./workspace-files.ts";
import { serveAttachment } from "./attachments.ts";

import type { ThreadEventBus } from "../../runtime/thread-event-bus.ts";
import type { ThreadReadStore } from "../../shared/ports/runtime-stores.ts";
import type { QueryRunDetails } from "../../shared/ports/run-details.ts";

/** Maximum replay gap and query size for a reconnecting stream. */
const MAX_REPLAY_EVENTS = 500;
/** Node pending write buffer high-water mark, not a per-frame limit. */
const SSE_MAX_BUFFERED_BYTES = 1024 * 1024;
const threadStreamRoute = new RegExp(`^${THREAD_STREAM_PATH.replace(":threadId", "([^/]+)")}$`);

interface TransportOptions {
  queryRunDetails: QueryRunDetails;
  mcp: ReturnType<typeof createMcpServer>;
  measurement?: TransportMeasurement | undefined;
  diagnosticsStateDir?: string | undefined;
  drivers: ProviderDriverRegistry;
  bus: ThreadEventBus;
  reads: Pick<ThreadReadStore, "changes" | "list" | "records">;
  threadCursor: (id: string) => number | undefined;
  host: string;
  port: number;
  session: string | undefined;
}

export const createHttpTransportServer = ({ queryRunDetails, mcp, measurement, diagnosticsStateDir, drivers, bus, reads, threadCursor, host: hostname, port, session }: TransportOptions) => Effect.gen(function* () {
  const host = yield* RuntimeHost;
  const unsubscribePending = host.subscribePendingRequestChanges(id => bus.publishSummary(id));
  yield* Effect.addFinalizer(() => Effect.sync(unsubscribePending));
  const enrich = (thread: ThreadSummary) => ({ ...thread, ...host.threadCounts(thread.id) });
  const registry = yield* ProviderRegistry;
  const previews = new WorkspacePreviewRegistry();
  const handler = new OpenAPIHandler(createRouter(drivers, host, registry, yield* SettingsService, queryRunDetails, measurement, previews), {
    customErrorResponseBodyEncoder: errorEnvelope,
  });
  const instance = randomUUID();
  const manifest = new URL("version.json", hostResources);
  const product = existsSync(manifest) ? JSON.parse(readFileSync(manifest, "utf8")) : undefined;
  const stamp = new URL("build-id", hostResources);
  const buildId = import.meta.filename.endsWith(".ts") ? "dev-" + instance :
    existsSync(stamp) ? readFileSync(stamp, "utf8").trim() : null;
  const launch = process.env.WORKLOOM_DEV_LAUNCH;
  const stopPreviews = host.subscribeReadInvalidations(ids => previews.invalidate(ids));
  yield* Effect.addFinalizer(() => Effect.sync(stopPreviews));
  const diagnosticBuild = sessionDiagnosticIdSchema.safeParse(buildId);
  const recorder = diagnosticsStateDir === undefined ? undefined : yield* Effect.acquireRelease(
    Effect.sync(() => createSessionDiagnosticRecorder({
      stateDir: diagnosticsStateDir, source: "host",
      build: import.meta.filename.endsWith(".ts") ? { kind: "development" } :
        diagnosticBuild.success ? { kind: "release", id: diagnosticBuild.data } : { kind: "unknown" },
    })),
    recorder => Effect.promise(recorder.stop),
  );
  const diagnostics = recorder && createHostStreamDiagnostics(recorder);
  const streams = new Map<ServerResponse, () => void>();
  let closing: Promise<void> | undefined;
  const server = yield* Effect.acquireRelease(
    Effect.tryPromise(() => new Promise<ReturnType<typeof createServer>>((resolve, reject) => {
      const handle = (req: IncomingMessage, res: ServerResponse, connected?: () => void, excludeQuery?: () => void) => {
        const entered = import.meta.filename.endsWith(".ts") ? performance.now() : undefined;
        const controller = new AbortController();
        res.on("close", () => { if (!res.writableEnded) controller.abort(); });
        let onStreamFailure: (() => void) | undefined;
        void (async () => {
          try {
            guardLoopbackHost(req);
            if (req.url === MCP_PATH) {
              guardWrite(req);
              await mcp(req, res, excludeQuery);
              return;
            }
            if (session !== undefined && req.headers.authorization !== "Bearer " + session) throw new ORPCError("UNAUTHORIZED");
            if (req.method === "GET" && req.url === "/healthz") {
              res.setHeader("x-workloom-instance", instance);
              if (product) res.setHeader("x-workloom-version", product.version);
              if (buildId) res.setHeader("x-workloom-build", buildId);
              if (launch) res.setHeader("x-workloom-launch", launch);
              res.setHeader("cache-control", "no-store");
            }
            guardWrite(req);
            const threadPath = /^\/api\/threads\/([^/?]+)/.exec(req.url ?? "");
            if (threadPath && threadPath[1] !== "launch" && reads.records?.blocked(decodeURIComponent(threadPath[1]!)))
              throw new RuntimeError("Thread:NotFound");
            if (measurement && req.method === "POST" && req.url === "/api/measurements/desktop") {
              const chunks: Buffer[] = [];
              let size = 0;
              for await (const chunk of req) {
                size += chunk.length;
                if (size > 32768) throw new ORPCError("PAYLOAD_TOO_LARGE");
                chunks.push(chunk);
              }
              let body: unknown;
              try { body = JSON.parse(Buffer.concat(chunks).toString()); }
              catch { throw new ORPCError("BAD_REQUEST"); }
              const batch = desktopMeasurementBatch.safeParse(body);
              if (!batch.success) throw new ORPCError("BAD_REQUEST");
              measurement.desktop(batch.data);
              res.writeHead(204).end();
              return;
            }
            if (session === undefined && await serveWorkspacePreview(req, res, previews, (id, root) => runtimeResponse(() => host.workspaceImageRoot(id, root)))) return;
            guardLocalFilesystemRead(req);
            const privateReads = /^\/api\/threads\/[^/]+\/(?:history-import|jobs)(?:\?|$)/.test(req.url ?? "") || ["/api/run-details/query", "/api/run-details/insights", "/api/usage", "/api/usage/trace"].includes(req.url?.split("?")[0] ?? "");
            // An MCP credential never authenticates a local-user request.
            if (privateReads && session === undefined && req.headers.authorization !== undefined)
              throw new ORPCError("UNAUTHORIZED");
            if (privateReads || /^\/api\/threads\/[^/]+\/(?:segment|board(?:\/source)?)(?:\?|$)/.test(req.url ?? ""))
              res.setHeader("cache-control", "private, no-store");
            if (req.method === "GET" && /^\/api\/threads\/[^/?]+(?:\/changes)?(?:\?|$)/.test(req.url ?? ""))
              res.setHeader("cache-control", "private, no-store");
            if (await serveWorkspaceFile(req, res, id => runtimeResponse(() => host.workspaceImageRoot(id)), session !== undefined, previews)) return;
            if (await serveAttachment(req, res, host.attachments, id => runtimeResponse(() => host.workspaceImageRoot(id)))) return;
            const stream = req.method === "GET" && threadStreamRoute.exec((req.url ?? "").split("?")[0] ?? "");
            const index = req.method === "GET" && req.url?.split("?")[0] === THREAD_INDEX_STREAM_PATH;
            if (index || stream && stream[1]) {
              const id = stream && decodeURIComponent(stream[1]!);
              const query = new URL(req.url!, "http://localhost").searchParams;
              const cursor = integerQuery(query.get("afterSeq") ?? undefined, 0);
              const includeCitations = query.get("citationVersion") === String(CITATION_VERSION);
              const beforeAccess = entered === undefined ? undefined : performance.now();
              if (id) await host.threadRead.authorizeLocalRead(id);
              const afterAccess = entered === undefined ? undefined : performance.now();
              const cursorForThread = id ? threadCursor(id) : undefined;
              if (id && entered !== undefined && beforeAccess !== undefined && afterAccess !== undefined) {
                res.setHeader("Server-Timing", [
                  "entry;dur=" + (beforeAccess - entered).toFixed(2) + ";desc=" + Math.round(performance.timeOrigin + entered),
                  "access;dur=" + (afterAccess - beforeAccess).toFixed(2),
                  "cursor;dur=" + (performance.now() - afterAccess).toFixed(2),
                ].join(", "));
              }
              if (id && cursorForThread === undefined) throw new RuntimeError("Thread:NotFound");
              if (closing || res.destroyed) { res.end(); return; }
              res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform",
                Connection: "keep-alive", "X-Accel-Buffering": "no" });
              let queued = 0;
              const telemetry = id ? diagnostics?.open(id, query, cursor, cursorForThread!, res) : undefined;
              if (telemetry) {
                res.once("close", () => telemetry.close("peer_closed", queued));
                res.on("error", () => telemetry.close("write_failed", queued, undefined, "response_error"));
                onStreamFailure = () => telemetry.close("delivery_failed", queued);
              }
              const write = (event: ThreadStreamEvent | ThreadIndexStreamEvent) => {
                if (res.destroyed || res.writableEnded) return;
                const buffered = res.writableLength;
                if (buffered > SSE_MAX_BUFFERED_BYTES) {
                  telemetry?.close("buffer_limit", queued, SSE_MAX_BUFFERED_BYTES);
                  res.destroy(); return;
                }
                try { res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`); }
                catch {
                  telemetry?.close("write_failed", queued, undefined, "sync_throw");
                  res.destroy(); return;
                }
                if (telemetry && event.type !== "threads.snapshot" && event.type !== "thread.upserted" && event.type !== "threads.heartbeat")
                  telemetry.wrote(event, queued, buffered);
              };
              // Serialize authorization with delivery so asynchronous policies cannot reorder replay and live frames.
              let delivery = Promise.resolve();
              const send = (event: ThreadStreamEvent | ThreadIndexStreamEvent) => {
                if (res.destroyed || res.writableEnded) return;
                if (++queued > MAX_REPLAY_EVENTS + 2) {
                  telemetry?.close("queue_limit", queued, MAX_REPLAY_EVENTS + 2);
                  res.destroy(); return;
                }
                telemetry?.sample(queued, res.writableLength);
                delivery = delivery.then(async () => {
                  queued--;
                  if (res.destroyed || res.writableEnded) return;
                  if (event.type === "threads.snapshot") {
                    const allowed = await host.threadRead.readableIds(event.threads.map(thread => thread.id));
                    const threads = event.threads.filter(thread => allowed.has(thread.id));
                    const invalidated = event.invalidated?.filter(id => allowed.has(id));
                    return write({ type: event.type, threads, ...(invalidated?.length && { invalidated }) });
                  }
                  if (event.type === "thread.upserted") {
                    if ((await host.threadRead.readableIds([event.thread.id])).size) write(event);
                    return;
                  }
                  if (id) {
                    try {
                      const peer = event.type === "sync.event" ? linkedThread(event.entry.change) : undefined;
                      const allowed = peer === undefined || (await host.threadRead.readableIds([peer])).has(peer);
                      await host.threadRead.authorizeLocalRead(id);
                      if (event.type === "sync.event" && peer !== undefined && (!allowed || !host.threadRead.currentLocalRead(peer)))
                        event = { ...event, entry: { ...event.entry, change: { kind: "historyChanged" } } };
                    }
                    catch (error) {
                      if (error instanceof RuntimeError && error.code === "Thread:NotFound") telemetry?.close("access_revoked", queued);
                      throw error;
                    }
                  }
                  if (!includeCitations && event.type === "sync.event") {
                    const { entry } = event;
                    const { change } = entry;
                    if (change.kind === "inputUpdated")
                      event = { ...event, entry: { ...entry, change: { ...change, input: legacyCitationInput(change.input) } } };
                  }
                  write(event);
                }).catch(() => { onStreamFailure?.(); res.end(); });
              };
              let unsubscribe: () => void;
              if (id) {
                const sinks = bus.listeners.get(id) ?? new Set();
                sinks.add(send);
                bus.listeners.set(id, sinks);
                const unbind = () => { sinks.delete(send); if (!sinks.size) bus.listeners.delete(id); };
                const highWater = cursorForThread!;
                const gap = highWater - cursor;
                if (gap < 0 || gap > MAX_REPLAY_EVENTS) send({ type: "sync.resync_required", reason: gap < 0 ? "cursor_ahead" : "replay_limit_exceeded" });
                else {
                  const page = reads.changes({ threadId: id, afterSeq: cursor, limit: MAX_REPLAY_EVENTS });
                  const frames = page.resyncRequired ? null : bus.frames(page.events);
                  const unavailable = frames?.find(frame => frame.type === "sync.resync_required");
                  if (!frames || unavailable) send(unavailable ?? { type: "sync.resync_required", reason: "replay_limit_exceeded" });
                  else { telemetry?.replay(frames.length); for (const frame of frames) send(frame); send({ type: "sync.ready", throughSeq: highWater }); }
                }
                const off = host.subscribeLiveStream(id, send);
                const onInvalidation = host.subscribeReadInvalidations(ids => {
                  if (ids.includes(id)) {
                    telemetry?.close("read_invalidated", queued);
                    res.end();
                  }
                });
                unsubscribe = () => { unbind(); off(); onInvalidation(); };
              } else {
                const upsert = (thread: ThreadSummary) => send({ type: "thread.upserted", thread: enrich(thread) });
                bus.index.add(upsert);
                const snapshot = (invalidated?: readonly string[]) => {
                  const rows = reads.list({ limit: Number.MAX_SAFE_INTEGER, includeArchived: true });
                  const counts = host.threadCountsBatch ? host.threadCountsBatch(rows.map(thread => thread.id)) : null;
                  const threads = rows.map(thread => ({ ...thread, ...(counts ? counts.get(thread.id) : host.threadCounts(thread.id)) }));
                  send({ type: "threads.snapshot", threads, ...(invalidated && { invalidated }) });
                };
                snapshot();
                const onInvalidation = host.subscribeReadInvalidations(ids => snapshot(host.readPanelOwners(ids)));
                unsubscribe = () => { bus.index.delete(upsert); onInvalidation(); };
              }
              if (res.destroyed) { unsubscribe(); return; }
              connected?.();
              streams.set(res, () => telemetry?.close("shutdown", queued));
              const heartbeat = setInterval(() => send({ type: id ? "live.heartbeat" : "threads.heartbeat", at: new Date().toISOString() }), 15_000);
              const cleanup = () => { clearInterval(heartbeat); unsubscribe(); streams.delete(res); };
              res.once("close", cleanup);
              return;
            }
            const send = measurement && req.method === "POST" && /^\/api\/threads\/(launch|[^/]+\/(?:send|follow-up))(?:\?|$)/.test(req.url ?? "");
            let validation = send ? measurement.start({ source: "host", stage: "validation" }) : undefined;
            const validated = validation && (() => { validation?.(); validation = undefined; });
            const result = await handler.handle(req, res, { context: { signal: controller.signal, validated } });
            if (validation) {
              validation();
              if (res.statusCode === 400) observe({ source: "runtime", stage: "invalid_input" });
            }
            if (!result.matched) throw new ORPCError("NOT_FOUND");
          } catch (cause) {
            if (res.headersSent || res.destroyed) { onStreamFailure?.(); res.destroy(); return; }
            const error = mapHttpError(cause);
            if (sendPreviewFrameError(req, res, error.status)) return;
            res.writeHead(error.status, { "content-type": "application/json" });
            res.end(JSON.stringify(errorEnvelope(error)));
          }
        })();
      };
      const server = createServer(measurement ? (req, res) => {
        const path = req.url?.split("?")[0] ?? "";
        if (path === "/api/measurements/desktop" || path === "/api/run-details/query") return handle(req, res);
        measurement.request(() => {
          if (path === MCP_PATH) {
            const record = measurement.prepareMcp();
            res.once("finish", record);
            return handle(req, res, undefined, () => res.off("finish", record));
          }
          const reconnect = threadStreamRoute.test(path) || path === THREAD_INDEX_STREAM_PATH;
          const stage = reconnect ? "reconnect" : "request";
          const end = measurement.start({ source: "host", stage });
          if (!reconnect) res.once("finish", end);
          handle(req, res, reconnect ? end : undefined);
        }, req.headers["x-workloom-request-id"]);
      } : handle);
      server.once("error", reject);
      server.listen(port, hostname, () => {
        console.log("Host build:", buildId ?? "unknown", "instance:", instance);
        server.off("error", reject);
        resolve(server);
      });
    })),
    server => Effect.promise(() => close(server)),
  );
  function close(server: ReturnType<typeof createServer>) {
    return closing ??= new Promise<void>((resolve, reject) => {
      for (const [res, noteShutdown] of streams) { noteShutdown(); res.destroy(); }
      server.close(error => error ? reject(error) : resolve());
      server.closeIdleConnections?.();
    });
  }
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Expected TCP listener");
  return { server, port: address.port, instance, buildId, url: `http://${hostname}:${address.port}`, diagnosticAssociationsForThread: diagnostics?.associationsForThread,
    diagnosticStatus: recorder?.status, close: () => close(server) };
});
