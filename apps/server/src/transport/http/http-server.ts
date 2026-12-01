import type { ThreadLiveStreamEvent } from "@workloom/contracts";
import { createServer, type ServerResponse } from "node:http";
import { OpenAPIHandler } from "@orpc/openapi/node";
import { ORPCError } from "@orpc/server";
import { Effect, Layer } from "effect";
import { ProviderRegistry } from "../../providers/provider-registry.ts";
import { RuntimeHost } from "../../runtime/runtime-host.ts";
import { errorEnvelope, notFound } from "./error-mapper.ts";
import { createRouter } from "./routers.ts";
import { guardWrite } from "./write-guard.ts";

export const HttpTransportLive = Layer.effectDiscard(Effect.gen(function* () {
  const host = yield* RuntimeHost;
  const registry = yield* ProviderRegistry;
  const handler = new OpenAPIHandler(createRouter(host, registry), {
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
            const stream = req.method === "GET" && /^\/api\/threads\/([^/?]+)\/stream$/.exec((req.url ?? "").split("?")[0] ?? "");
            if (stream && stream[1]) {
              const id = decodeURIComponent(stream[1]);
              if (!await host.threadRead.snapshot(id)) throw notFound();
              if (closing || res.destroyed) { res.end(); return; }
              res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform",
                Connection: "keep-alive", "X-Accel-Buffering": "no" });
              streams.add(res);
              const send = (event: ThreadLiveStreamEvent) => {
                if (res.destroyed) return;
                if (res.writableLength > 1024 * 1024) { res.destroy(); return; }
                res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
              };
              const unsubscribe = host.subscribeLiveStream(id, send);
              const heartbeat = setInterval(() => send({ type: "live.heartbeat", at: new Date().toISOString() }), 15_000);
              const cleanup = () => { clearInterval(heartbeat); unsubscribe(); streams.delete(res); };
              req.once("close", cleanup);
              res.once("close", cleanup);
              return;
            }
            const result = await handler.handle(req, res, { context: { signal: controller.signal } });
            if (!result.matched) throw new ORPCError("NOT_FOUND");
          } catch (cause) {
            if (res.headersSent || res.destroyed) return;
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
