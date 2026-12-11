import { LiveStreamHub } from "../live-stream-hub.ts";
import { get } from "node:http";
import { expect, it, vi } from "vitest";
import { Deferred, Effect, Queue } from "effect";
import { post, projectThread, readFrames, withHost } from "./host-harness.testkit.ts";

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

it("asks an out-of-window subscriber to resync and releases its heartbeat and subscription on abort", async () => {
  const released = Deferred.makeUnsafe<void>();
  const original = LiveStreamHub.prototype.subscribe;
  const subscription = vi.spyOn(LiveStreamHub.prototype, "subscribe").mockImplementation(function (this: LiveStreamHub, id, send) {
    const off = original.call(this, id, send);
    return () => { off(); Effect.runSync(Deferred.succeed(released, undefined)); };
  });
  try {
    await withHost(async ({ url, repo }) => {
      await projectThread(url, repo);
      for (let i = 0; i < 501; i++) {
        const res = await fetch(url + "/api/threads/t/title", { method: "PATCH", headers: { "content-type": "application/json" },
          body: JSON.stringify({ title: "revision " + i }) });
        if (!res.ok) throw new Error(await res.text());
        await res.arrayBuffer();
      }
      const timers = vi.spyOn(globalThis, "setInterval");
      const clears = vi.spyOn(globalThis, "clearInterval");
      const abort = new AbortController();
      try {
        const next = await readFrames(url + "/api/threads/t/stream?afterSeq=0", abort.signal);
        expect(await next()).toEqual({ type: "sync.resync_required", reason: "replay_limit_exceeded" });
        const index = timers.mock.calls.findIndex(([, period]) => period === 15_000);
        expect(index).toBeGreaterThanOrEqual(0);
        abort.abort();
        await Effect.runPromise(Deferred.await(released));
        expect(clears).toHaveBeenCalledWith(timers.mock.results[index]!.value);
      } finally { abort.abort(); timers.mockRestore(); clears.mockRestore(); }
    });
  } finally { subscription.mockRestore(); }
});
