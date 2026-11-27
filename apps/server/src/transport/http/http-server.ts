import { createServer } from "node:http";
import { OpenAPIHandler } from "@orpc/openapi/node";
import { ORPCError } from "@orpc/server";
import { Effect, Layer } from "effect";
import { ProviderRegistry } from "../../providers/provider-registry.ts";
import { RuntimeHost } from "../../runtime/runtime-host.ts";
import { errorEnvelope } from "./error-mapper.ts";
import { createRouter } from "./routers.ts";
import { guardWrite } from "./write-guard.ts";

export const HttpTransportLive = Layer.effectDiscard(Effect.gen(function* () {
  const host = yield* RuntimeHost;
  const registry = yield* ProviderRegistry;
  const handler = new OpenAPIHandler(createRouter(host, registry), {
    customErrorResponseBodyEncoder: errorEnvelope,
    interceptors: [({ request, next, context }) => next({ context, request: {
      ...request,
      body: async () => {
        const body = await request.body();
        return request.method === "POST" && request.url.pathname === "/api/threads" && body === undefined ? {} : body;
      },
    } })],
  });
  yield* Effect.acquireRelease(
    Effect.tryPromise(() => new Promise<ReturnType<typeof createServer>>((resolve, reject) => {
      const server = createServer((req, res) => {
        const controller = new AbortController();
        res.on("close", () => { if (!res.writableEnded) controller.abort(); });
        void (async () => {
          try {
            guardWrite(req);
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
      server.close(error => error ? reject(error) : resolve());
      server.closeIdleConnections?.();
    })),
  );
}));
