import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { get } from "node:http";
import { dirname, join } from "node:path";
import { expect, it } from "vitest";
import { Deferred, Effect, Queue } from "effect";
import { finishTurn, post, projectThread, readFrames, withHost } from "./host-harness.testkit.ts";

it("rejects an untrusted Host and cross-site writes on the loopback listener", () => withHost(async ({ url }) => {
  const invalidHost = await new Promise<{ status?: number | undefined; body: string }>((resolve, reject) => {
    get(url + "/healthz", { headers: { host: "elsewhere.invalid" } }, res => {
      let body = "";
      res.on("data", chunk => { body += chunk; });
      res.on("end", () => resolve({ status: res.statusCode, body }));
    }).on("error", reject);
  });
  expect(invalidHost.status).toBe(403);
  const denied = { error: { code: "Http:ForbiddenCrossSite", message: expect.any(String) } };
  expect(JSON.parse(invalidHost.body)).toEqual(denied);
  for (const headers of [{ "sec-fetch-site": "cross-site" }, { origin: "https://elsewhere.invalid" }] as HeadersInit[]) {
    for (const [method, path] of [["POST", "/api/projects"], ["GET", "/api/filesystem/directories?path=~"]] as const) {
      const res = await fetch(url + path, { method, headers });
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual(denied);
    }
  }
}));

it("flushes pending text before terminal for the remaining subscriber and replays durable frames", () => withHost(async ({ url, provider }) => {
  const launch = await post(url, "/api/threads/launch", { threadId: "t", commandId: "c", prompt: "stream",
    selection: { instanceId: "codex", model: "test" }, policy: { runtimeMode: "auto" }, binding: { projectId: null, worktreeId: null } });
  const turn = await Effect.runPromise(Queue.take(provider.started));
  expect(turn.runId).toBe(launch.receipt.runId);
  const stream = url + "/api/threads/t/stream";
  const initial = await fetch(url + "/api/threads/t").then(res => res.json());
  const a = new AbortController();
  const b = new AbortController();
  try {
    await readFrames(stream + "?afterSeq=" + initial.throughSeq, a.signal);
    const next = await readFrames(stream + "?afterSeq=" + initial.throughSeq, b.signal);
    let frame = await next();
    while (frame.type !== "sync.ready") frame = await next();
    const cursor = frame.throughSeq;
    a.abort();
    await Effect.runPromise(Deferred.succeed(provider.gate, undefined));
    const envelope = { ...turn, providerTurnId: "turn-" + turn.runId, providerSessionId: "session", at: new Date().toISOString() };
    await Effect.runPromise(Queue.offerAll(provider.events, [
      { ...envelope, type: "message.updated", message: { messageId: "m", role: "assistant", text: "delivered", providerTurnId: "turn-" + turn.runId } },
      { ...envelope, type: "turn.terminal", status: "completed" },
    ]));
    const texts: string[] = [];
    do {
      frame = await next();
      if (frame.type === "live.message") texts.push(frame.message.text);
    } while (frame.type !== "live.terminal");
    expect(texts).toContain("delivered");
    const replay = await readFrames(stream + "?afterSeq=" + cursor, b.signal);
    const seqs: number[] = [];
    do {
      frame = await replay();
      if (frame.type === "sync.event") seqs.push(frame.entry.seq);
    } while (frame.type !== "sync.ready");
    expect(frame.throughSeq).toBeGreaterThan(cursor);
    expect(seqs).toEqual(Array.from({ length: frame.throughSeq - cursor }, (_, i) => cursor + i + 1));
  } finally { a.abort(); b.abort(); }
}));

it("enforces file boundaries and binds claimed image references to the owning thread", () => withHost(async ({ url, repo }) => {
  await projectThread(url, repo);
  const upload = (kind: string, mime: string, body: Uint8Array<ArrayBuffer> | string) => fetch(url + "/api/attachments", {
    method: "POST", headers: { "x-attachment-name": "sample", "x-attachment-kind": kind, "content-type": mime }, body,
  });
  const outside = await fetch(url + "/api/threads/t/workspace-file/download?path=../outside");
  expect(outside.status).toBe(403);
  expect(await outside.json()).toEqual({ code: "OUT_OF_SCOPE", message: expect.any(String) });
  const attachment = await fetch(url + "/api/attachments/..%2Foutside/content");
  expect(attachment.status).toBe(400);
  expect(await attachment.json()).toEqual({ error: { code: "Http:InvalidInput", message: expect.any(String) } });
  for (const [mime, data] of [["image/svg+xml", "<svg/>"], ["image/gif", "not a GIF"]]) {
    expect((await upload("image", mime!, data!)).status).toBe(415);
  }
  expect((await upload("file", "image/svg+xml", "<svg/>")).status).toBe(201);
  const valid = await upload("image", "image/gif", "GIF89a-sample");
  expect(valid.status).toBe(201);
  const ref = await valid.json();
  await post(url, "/api/threads/t/send", { commandId: "file", prompt: "file", attachments: [ref], deliveryMode: "queue" });
  const snap = await fetch(url + "/api/threads/t").then(r => r.json());
  const owned = snap.inputs.find((i: { prompt: string }) => i.prompt === "file").attachments[0];
  expect(owned.id).not.toBe(ref.id);
  const result = await fetch(url + "/api/threads/launch", { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ threadId: "other", commandId: "reuse", binding: { projectId: null, worktreeId: null },
      selection: { instanceId: "codex", model: "test" }, prompt: "reuse", attachments: [owned] }) });
  expect(result.status).toBe(403);
  expect(await result.json()).toMatchObject({ error: { code: expect.any(String) } });
}));

it("asks an out-of-window subscriber to resync and stays healthy after abort", () => withHost(async ({ url, repo }) => {
  await projectThread(url, repo);
  for (let i = 0; i < 501; i++) {
    const res = await fetch(url + "/api/threads/t/title", { method: "PATCH", headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: "revision " + i }) });
    if (!res.ok) throw new Error(await res.text());
    await res.arrayBuffer();
  }
  const abort = new AbortController();
  const freshAbort = new AbortController();
  try {
    const next = await readFrames(url + "/api/threads/t/stream?afterSeq=0", abort.signal);
    expect(await next()).toEqual({ type: "sync.resync_required", reason: "replay_limit_exceeded" });
    abort.abort();
    await expect((async () => {
      for (;;) await next();
    })()).rejects.toThrow(/abort|Unexpected SSE EOF/i);

    const snapBefore = await fetch(url + "/api/threads/t").then(r => r.json());
    const afterAbort = await fetch(url + "/api/threads/t/title", { method: "PATCH", headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: "after-abort" }) });
    expect(afterAbort.status).toBe(200);
    await afterAbort.arrayBuffer();

    const fresh = await readFrames(url + "/api/threads/t/stream?afterSeq=" + snapBefore.throughSeq, freshAbort.signal);
    const frame = await fresh();
    expect(frame.type).toBe("sync.event");
    expect(frame.entry.seq).toBe(snapBefore.throughSeq + 1);
    expect((await fresh()).type).toBe("sync.ready");
  } finally { abort.abort(); freshAbort.abort(); }
}));

it("serves sandboxed HTML previews with sibling workspace assets while enforcing isolation and path boundaries", () => withHost(async ({ url, repo, provider }) => {
  await projectThread(url, repo);
  const firstTurn = await Effect.runPromise(Queue.take(provider.started));
  const abort = new AbortController();
  try {
    const next = await readFrames(url + "/api/threads/t/stream?afterSeq=0", abort.signal);
    await finishTurn(provider, firstTurn);
    let frame = await next();
    while (frame.type !== "live.terminal") frame = await next();
  } finally { abort.abort(); }

  writeFileSync(join(repo, "index.html"), '<!doctype html><html><body><script src="./app.js"></script></body></html>');
  writeFileSync(join(repo, "app.js"), "window.__clicks = 1;");
  writeFileSync(join(repo, ".env"), "SECRET=1");
  writeFileSync(join(dirname(repo), "outside.js"), "evil()");
  symlinkSync(join(dirname(repo), "outside.js"), join(repo, "escape.js"));
  mkdirSync(join(repo, ".visual-answer", "demo"), { recursive: true });
  writeFileSync(join(repo, ".visual-answer", "demo", "index.html"), "<!doctype html><p>visual</p>");

  const jsFile = await fetch(url + "/api/threads/t/workspace-file?path=app.js").then(r => r.json());
  expect(jsFile.previewUrl).toBeUndefined();

  const htmlFile = await fetch(url + "/api/threads/t/workspace-file?path=index.html").then(r => r.json());
  expect(htmlFile.mimeType).toBe("text/html");
  expect(htmlFile.previewUrl).toMatch(/^\/api\/workspace-preview\/[A-Za-z0-9_-]{32,}\/index\.html\?v=/);
  // Repeated reads of an unchanged HTML file reuse the exact same token and version query.
  const htmlFileRepeat = await fetch(url + "/api/threads/t/workspace-file?path=index.html").then(r => r.json());
  expect(htmlFileRepeat.previewUrl).toBe(htmlFile.previewUrl);

  const previewHtml = await fetch(url + htmlFile.previewUrl);
  expect(previewHtml.status).toBe(200);
  expect(previewHtml.headers.get("content-type")).toBe("text/html; charset=utf-8");
  expect(previewHtml.headers.get("x-content-type-options")).toBe("nosniff");
  expect(previewHtml.headers.get("cache-control")).toBe("private, no-store");
  const csp = previewHtml.headers.get("content-security-policy") ?? "";
  expect(csp).toContain("sandbox allow-scripts");
  expect(csp).toContain("default-src 'none'");
  expect(csp).toContain("frame-ancestors 'self'");
  expect(csp).toContain("base-uri 'none'");
  expect(csp).toContain("form-action 'none'");
  const basePrefix = htmlFile.previewUrl.slice(0, htmlFile.previewUrl.lastIndexOf("/") + 1);
  expect(csp).toContain(basePrefix);

  const siblingJs = await fetch(url + basePrefix + "app.js", {
    headers: { "sec-fetch-site": "cross-site", origin: "null" },
  });
  expect(siblingJs.status).toBe(200);
  expect(siblingJs.headers.get("content-type")).toBe("text/javascript; charset=utf-8");
  expect(siblingJs.headers.get("access-control-allow-origin")).toBe("null");
  expect(await siblingJs.text()).toBe("window.__clicks = 1;");

  const visualAnswerHtml = await fetch(url + basePrefix + ".visual-answer/demo/index.html", {
    headers: { "sec-fetch-site": "cross-site" },
  });
  expect(visualAnswerHtml.status).toBe(200);

  // External origins, traversal, symlinks, .git and non-asset secrets are blocked.
  expect((await fetch(url + basePrefix + "app.js", { headers: { origin: "https://evil.invalid" } })).status).toBe(403);
  const rawTraversal = await new Promise<number | undefined>((resolve, reject) => {
    const target = new URL(url);
    get({ hostname: target.hostname, port: target.port, path: basePrefix + "%2e%2e/outside.js" }, res => {
      res.resume();
      res.on("end", () => resolve(res.statusCode));
    }).on("error", reject);
  });
  expect(rawTraversal).toBe(403);
  expect((await fetch(url + basePrefix + "escape.js")).status).toBe(403);
  expect((await fetch(url + basePrefix + ".env")).status).toBe(403);
  expect((await fetch(url + basePrefix + ".git/config")).status).toBe(403);
  expect((await fetch(url + "/api/workspace-preview/" + "a".repeat(43) + "/app.js")).status).toBe(404);
  // Non-preview Host APIs still deny cross-site/null-origin reads.
  expect((await fetch(url + "/api/threads/t", { headers: { "sec-fetch-site": "cross-site", origin: "null" } })).status).toBe(403);

  // Real file updates preserve the scoped token while advancing the ?v= version stamp.
  writeFileSync(join(repo, "index.html"), '<!doctype html><html><body><p>v2</p><script src="./app.js"></script></body></html>');
  const htmlFileUpdated = await fetch(url + "/api/threads/t/workspace-file?path=index.html").then(r => r.json());
  expect(htmlFileUpdated.previewUrl.startsWith(basePrefix + "index.html?v=")).toBe(true);
  expect(htmlFileUpdated.previewUrl).not.toBe(htmlFile.previewUrl);

  // Deleting the owning thread invalidates old preview tokens immediately.
  const deleted = await fetch(url + "/api/threads/t", { method: "DELETE" });
  expect(deleted.ok).toBe(true);
  expect((await fetch(url + basePrefix + "app.js")).status).toBe(404);
}));
