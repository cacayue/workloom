import { threadsContract } from "@workloom/contracts";
import { Effect, type Cause } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { RuntimeHost } from "./runtime/runtime-host.ts";

class Invalid extends Error {}
const json = HttpServerResponse.jsonUnsafe;
const apiError = (status: number, code: string, message: string) => json({ error: { code, message } }, { status });

type Procedure<I> = { readonly "~orpc": {
  readonly route: { readonly method?: string; readonly path?: `/${string}` };
  readonly inputSchema?: {
    safeParse(input: unknown):
      | { success: true; data: I }
      | { success: false; error: { issues: readonly { path: readonly PropertyKey[] }[] } };
  };
} };

function route<I>(
  procedure: Procedure<I>,
  handle: (input: I, host: typeof RuntimeHost.Service) => Effect.Effect<HttpServerResponse.HttpServerResponse, Cause.UnknownError>,
) {
  const { route: { method, path }, inputSchema } = procedure["~orpc"];
  if ((method !== "GET" && method !== "POST") || path === undefined || inputSchema === undefined) {
    throw new Error("Thread contract requires an HTTP method, path and input schema");
  }
  const legacyPath = path.replace(/\{([^{}]+)\}/g, ":$1") as `/${string}`;
  return HttpRouter.route(method, legacyPath, Effect.gen(function* () {
    const host = yield* RuntimeHost;
    const req = yield* HttpServerRequest.HttpServerRequest;
    if (method === "POST" && (req.headers["sec-fetch-site"] === "cross-site" ||
        (req.headers.origin && !req.headers["content-type"]?.startsWith("application/json")))) {
      return apiError(403, "Http:ForbiddenCrossSite", "拒绝跨站写入");
    }
    const params = yield* HttpRouter.params;
    const raw = method === "POST" ? yield* req.text.pipe(Effect.catch(() => Effect.succeed("!"))) : "";
    const input = yield* Effect.try(() => {
      const search = new URL(req.url, "http://localhost").searchParams;
      const query = Object.fromEntries(Array.from(search.keys(), key => [key, search.get(key)]));
      const result = inputSchema.safeParse({ params, query, body: raw ? JSON.parse(raw) : {} });
      if (!result.success) throw new Invalid(result.error.issues[0]?.path.at(-1)?.toString() ?? "input");
      return result.data;
    });
    return yield* handle(input, host);
  }).pipe(Effect.catch(({ cause }) => Effect.succeed(
    cause instanceof Invalid || cause instanceof SyntaxError
      ? apiError(400, "Http:InvalidInput", cause.message)
      : apiError(500, "Server:InternalError", cause instanceof Error ? cause.message : "请求失败"),
  ))));
}

const notFound = () => apiError(404, "Thread:NotFound", "Thread 不存在");

export const threadRoutes = [
  route(threadsContract.list, ({ query }, host) => Effect.try(() => json(host.threadRead.list({
    status: query.status ?? "active", limit: Number(query.limit ?? 100),
  })))),
  route(threadsContract.create, ({ body }, host) => Effect.try(() => json(host.createThread(body?.title ?? null)))),
  route(threadsContract.snapshot, ({ params, query }, host) => Effect.suspend(() => {
    const controller = new AbortController();
    const pending = host.threadRead.snapshot(params.threadId, query.includeHistory === "true", controller.signal);
    const read = Effect.tryPromise(() => pending);
    return read.pipe(
      // A Node response closed before completion interrupts the route fiber.
      Effect.onInterrupt(() => Effect.sync(() => controller.abort()).pipe(Effect.andThen(Effect.ignore(read)))),
      Effect.map(snapshot => snapshot ? json(snapshot) : notFound()),
    );
  })),
  route(threadsContract.changes, ({ params, query }, host) => Effect.try(() => json(host.threadRead.changes({
    threadId: params.threadId, afterSeq: Number(query.afterSeq ?? 0), limit: Number(query.limit ?? 100),
  })))),
  route(threadsContract.send, ({ params, body }, host) => Effect.tryPromise(async () => {
    if (!await host.threadRead.snapshot(params.threadId)) return notFound();
    return json(await host.sendMessage({ ...params, ...body, scope: "local" }));
  })),
  route(threadsContract.release, ({ params, body }, host) => Effect.tryPromise(async () => {
    if (!await host.threadRead.snapshot(params.threadId)) return notFound();
    const result = await host.reconciliation.confirmRelease({ ...params, ...body, actorId: "local" });
    if (result.kind === "notFound") return apiError(404, "Attempt:NotFound", "Attempt 不存在");
    if (result.kind === "notPending") return apiError(409, "Attempt:NotPending", "Attempt 不处于待核对状态");
    return json(result);
  })),
];
