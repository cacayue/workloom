import { Effect } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { RuntimeHost } from "./runtime/runtime-host.ts";

class Invalid extends Error {}
function field(value: unknown, name: string) {
  if (typeof value !== "string" || !value.trim()) throw new Invalid(name);
  return value;
}
function route(method: "GET" | "POST", path: `/${string}`, action: "list" | "create" | "snapshot" | "changes" | "send" | "release") {
  return HttpRouter.route(method, path, Effect.gen(function* () {
    const host = yield* RuntimeHost;
    const req = yield* HttpServerRequest.HttpServerRequest;
    const params = yield* HttpRouter.params;
    const id = params.threadId ?? "";
    const json = HttpServerResponse.jsonUnsafe;
    if (method === "POST" && (req.headers["sec-fetch-site"] === "cross-site" ||
        (req.headers.origin && !req.headers["content-type"]?.startsWith("application/json")))) {
      return json({error:"拒绝跨站写入"}, {status:403});
    }
    const raw = method === "POST" ? yield* req.text.pipe(Effect.catch(() => Effect.succeed("!"))) : "";
    return yield* Effect.tryPromise(async () => {
      const q = new URL(req.url, "http://localhost").searchParams;
      const num = (key: string, fallback: number, min: number, max = Number.MAX_SAFE_INTEGER) => {
        const val = q.get(key);
        if (val === null) return fallback;
        const n = Number(val);
        if (!/^\d+$/.test(val) || !Number.isSafeInteger(n) || n < min || n > max) throw new Invalid(key);
        return n;
      };
      const b = raw ? JSON.parse(raw) : {};
      if (!b || typeof b !== "object" || Array.isArray(b)) throw new Invalid("body");
      if (action === "create") return json(host.createThread(b.title == null ? null : field(b.title, "title")));
      if (action === "list") {
        const status = q.get("status") ?? "active";
        if (status !== "active" && status !== "archived") throw new Invalid("status");
        return json(host.threadRead.list({status, limit: num("limit", 100, 1, 500)}));
      }
      if (action === "changes") return json(host.threadRead.changes({threadId:id, afterSeq:num("afterSeq",0,0), limit:num("limit",100,1,500)}));
      if (action === "snapshot" && q.has("includeHistory") && !["true","false"].includes(q.get("includeHistory")!)) throw new Invalid("includeHistory");
      const snapshot = await host.threadRead.snapshot(id, action === "snapshot" && q.get("includeHistory") === "true");
      if (!snapshot) return json({error:"Thread 不存在"}, {status:404});
      if (action === "snapshot") return json(snapshot);
      if (action === "send") {
        if (b.scope !== undefined && b.scope !== "local") throw new Invalid("scope");
        return json(await host.sendMessage({threadId:id, commandId:field(b.commandId,"commandId"), prompt:field(b.prompt,"prompt"), scope:"local"}));
      }
      if (b.confirmed !== true || (b.actorId !== undefined && b.actorId !== "local")) throw new Invalid("confirmed / actorId");
      const result = await host.reconciliation.confirmRelease({threadId:id, attemptId:params.attemptId!, actorId:"local", confirmed:true});
      return json(result,{status:result.kind === "notFound" ? 404 : result.kind === "notPending" ? 409 : 200});
    }).pipe(Effect.catch(e => {
      const cause = e.cause;
      return Effect.succeed(json({error:cause instanceof Error ? cause.message : "请求失败"}, {status:cause instanceof Invalid || cause instanceof SyntaxError ? 400 : 500}));
    }));
  }));
}
const root = "/api/threads";
const thread = "/api/threads/:threadId";
export const threadRoutes = [route("GET",root,"list"),route("POST",root,"create"),route("GET",thread,"snapshot"),route("GET",`${thread}/changes`,"changes"),route("POST",`${thread}/send`,"send"),route("POST",`${thread}/attempts/:attemptId/release`,"release")];
