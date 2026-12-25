import { ProviderSessionError } from "@workloom/provider-core";
import type { ThreadSnapshot } from "@workloom/contracts";
import { makeProviderSessionManager } from "../session-manager.ts";
import { resolveExecutionPolicy } from "../policy-resolver.ts";
import { fakeProvider } from "./fake-provider.testkit.ts";
import { Deferred, Effect, Fiber, Queue } from "effect";
import { expect, it } from "vitest";
import { finishTurn, post, projectThread, readFrames, withHost } from "./host-harness.testkit.ts";

it("creates the isolated slot only on launch and replays the receipt without a second run", () => withHost(async ({ url, repo, provider }) => {
  const project = await post(url, "/api/projects", { name: "Demo", workspaceRoot: repo });
  const slots = () => fetch(url + "/api/projects/" + project.id + "/worktree-slots").then(res => res.json());
  expect(await slots()).toHaveLength(0);
  const command = { commandId: "launch", threadId: "first", prompt: "First message",
    policy: { runtimeMode: "auto" }, selection: { instanceId: "codex", model: "test" },
    binding: { projectId: project.id, worktreeId: null, isolateWorktree: { baseBranch: "main" } } };
  const launch = await post(url, "/api/threads/launch", command);
  expect(launch.kind).toBe("accepted");
  const turn = await Effect.runPromise(Queue.take(provider.started));
  await Effect.runPromise(Deferred.succeed(provider.gate, undefined));
  expect(turn.runId).toBe(launch.receipt.runId);
  expect(await slots()).toHaveLength(1);
  const initial = await fetch(url + "/api/threads/first").then(r => r.json());
  const abort = new AbortController();
  try {
    const next = await readFrames(url + "/api/threads/first/stream?afterSeq=" + initial.throughSeq, abort.signal);
    const ref = { ...turn, providerSessionId: "session", providerTurnId: "turn-" + turn.runId, at: new Date().toISOString() };
    await Effect.runPromise(Queue.offerAll(provider.events, [
      { ...ref, type: "message.updated", lifecycle: { complete: true, stage: "answer" }, message: { messageId: "answer", role: "assistant", text: "done", providerTurnId: ref.providerTurnId } },
      { ...ref, type: "turn.terminal", status: "completed" },
    ]));
    while ((await next()).type !== "live.terminal") { /* read until the committed terminal */ }
  } finally { abort.abort(); }
  const replay = await post(url, "/api/threads/launch", command);
  expect(replay.receipt).toEqual(launch.receipt);
  const snapshot = await fetch(url + "/api/threads/first").then(res => res.json());
  expect(snapshot.thread.worktreeId).toBe(launch.thread.worktreeId);
  expect(snapshot.runs).toEqual([expect.objectContaining({ id: turn.runId, status: "succeeded" })]);
  expect(snapshot.throughSeq).toBeGreaterThan(initial.throughSeq);
  const changes = await fetch(url + "/api/threads/first/changes?afterSeq=" + initial.throughSeq).then(r => r.json());
  expect(changes.events.map((entry: { seq: number }) => entry.seq)).toEqual(
    Array.from({ length: snapshot.throughSeq - initial.throughSeq }, (_, i) => initial.throughSeq + i + 1));
  const reopened = await fetch(url + "/api/threads/first?includeHistory=true").then(r => r.json());
  const answer = reopened.history[0].value.messages.find((message: { role: string }) => message.role === "assistant");
  expect(answer).toMatchObject({ text: "done", complete: true });
  expect(JSON.parse(answer.messageId)).toEqual([turn.attemptId, "turn-" + turn.runId, "answer"]);
  expect(changes.events).toContainEqual(expect.objectContaining({ change: expect.objectContaining({
    kind: "timelineItemRecorded", item: expect.objectContaining({ refId: answer.messageId }),
  }) }));
}));

it.each([false, true])("serializes three lock owners even when the extra waiter is interrupted: %s", async cancelWaiter => {
  const { adapter } = fakeProvider();
  const open = Deferred.makeUnsafe<void>(), opened = Deferred.makeUnsafe<void>();
  const closing = Deferred.makeUnsafe<void>(), close = Deferred.makeUnsafe<void>();
  const order: string[] = [];
  const gated = (id: string) => ({ ...adapter, openSession: (...args: Parameters<typeof adapter.openSession>) => Effect.gen(function* () {
    order.push("open:" + id);
    yield* Deferred.succeed(opened, undefined);
    yield* Deferred.await(open);
    yield* Effect.addFinalizer(() => Effect.gen(function* () {
      order.push("closing"); yield* Deferred.succeed(closing, undefined);
      yield* Deferred.await(close); order.push("closed");
    }));
    return yield* adapter.openSession(...args);
  }) });
  await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const manager = makeProviderSessionManager({ onEvent: () => Effect.void });
    const acquire = (id: string) => manager.acquireForAttempt({ adapter: gated(id), threadId: "t", runId: id, attemptId: id,
      selection: { instanceId: "codex", model: "test" }, policy: { runtimeMode: "auto", interactionMode: "default", cwd: "/repo" } });
    const first = yield* Effect.forkChild(acquire("first"));
    yield* Deferred.await(opened);
    if (cancelWaiter) {
      const waiting = yield* Effect.forkChild(acquire("cancelled"));
      yield* Effect.yieldNow;
      yield* Fiber.interrupt(waiting);
    }
    const second = yield* Effect.forkChild(manager.closeSession("t"));
    yield* Effect.yieldNow;
    yield* Deferred.succeed(open, undefined);
    yield* Fiber.join(first);
    yield* Deferred.await(closing);
    const third = yield* Effect.forkChild(acquire("third"));
    yield* Effect.yieldNow;
    expect(order).toEqual(["open:first", "closing"]);
    yield* Deferred.succeed(close, undefined);
    yield* Fiber.join(second);
    yield* Fiber.join(third);
    expect(order).toEqual(["open:first", "closing", "closed", "open:third"]);
    yield* manager.closeAll;
  })));
});

it("rejects privilege elevation on a read-only slot and above the Host ceiling", () => {
  const base = { cwd: "/repo", supportedModes: ["read-only", "auto", "full-access"] } as const;
  expect(() => resolveExecutionPolicy({ ...base, requestedMode: "auto", slotReadonly: true })).toThrow("Runtime:PolicyNotAllowed");
  expect(() => resolveExecutionPolicy({ ...base, requestedMode: "full-access", slotReadonly: false, hostCeiling: "auto" })).toThrow("Runtime:PolicyNotAllowed");
  expect(resolveExecutionPolicy({ ...base, requestedMode: "auto", slotReadonly: false, hostCeiling: "auto" }).runtimeMode).toBe("auto");
});

it.each([false, true])("routes omitted and explicit auto identically; steer capability %s", supportsSteer => withHost(async ({ url, repo, provider }) => {
  await projectThread(url, repo);
  const turn = await Effect.runPromise(Queue.take(provider.started));
  const snapshot = () => fetch(url + "/api/threads/t").then(res => res.json());
  const abort = new AbortController();
  try {
    const next = await readFrames(url + "/api/threads/t/stream?afterSeq=" + (await snapshot()).throughSeq, abort.signal);
    const envelope = { ...turn, providerSessionId: "session", providerTurnId: "turn-" + turn.runId, at: new Date().toISOString() };
    await Effect.runPromise(Deferred.succeed(provider.gate, undefined));
    await Effect.runPromise(Queue.offer(provider.events, { ...envelope, type: "turn.started" }));
    let frame;
    do { frame = await next(); } while (frame.type !== "live.phase" && frame.snapshot?.phase !== "thinking");
    for (const [i, mode] of [undefined, "auto"].entries()) {
      const sent = await post(url, "/api/threads/t/send", { commandId: "follow-" + i, prompt: "follow-" + i, deliveryMode: mode, policy: { runtimeMode: "auto" } });
      expect(sent.receipt.runId).toBe(supportsSteer ? turn.runId : null);
    }
    expect(provider.steered).toEqual(supportsSteer ? ["follow-0", "follow-1"] : []);
    await Effect.runPromise(Queue.offer(provider.events, { ...envelope, type: "runtime_request.updated", scope: "turn",
      request: { id: "approval", kind: "approval", status: "pending", providerSessionId: "session",
        providerTurnId: envelope.providerTurnId, prompt: "Approve?", allowedDecisions: ["accept", "decline"] } }));
    do { frame = await next(); } while (frame.type !== "live.request" || !frame.pendingRequests.length);
    await expect(post(url, "/api/threads/t/send", { commandId: "blocked", prompt: "blocked" })).rejects.toThrow("Runtime:PendingRequestBlocksAction");
    expect((await snapshot()).inputs.filter((i: { status: string }) => i.status === "queued")).toHaveLength(supportsSteer ? 0 : 2);
  } finally { abort.abort(); }
}, supportsSteer));

it.each(["cancel", "fail", "fork"])("accepts independent follow-up work after %s", action => withHost(async ({ url, repo, provider }) => {
  await projectThread(url, repo);
  const turn = await Effect.runPromise(Queue.take(provider.started));
  const snapshot = () => fetch(url + "/api/threads/t").then(r => r.json());
  const abort = new AbortController();
  try {
    const next = await readFrames(url + "/api/threads/t/stream?afterSeq=" + (await snapshot()).throughSeq, abort.signal);
    const envelope = { ...turn, providerTurnId: "turn-" + turn.runId, providerSessionId: "session", at: new Date().toISOString() };
    await Effect.runPromise(Deferred.succeed(provider.gate, undefined));
    await Effect.runPromise(Queue.offer(provider.events, { ...envelope, type: "message.updated", message: {
      role: "assistant", text: "streaming", messageId: "m", providerTurnId: envelope.providerTurnId } }));
    while ((await next()).type !== "live.message") { /* wait for the first visible text */ }
    if (action === "cancel") {
      const res = await fetch(url + "/api/threads/t/runs/" + turn.runId + "/cancel", { method: "POST" });
      expect(res.ok).toBe(true);
    } else {
      await Effect.runPromise(Queue.offer(provider.events, { ...envelope, type: "turn.terminal", ...(action === "fork"
        ? { status: "completed" as const } : { status: "failed" as const, error: { code: "Runtime:ExecutionFailed", message: "turn failed" } }) }));
    }
    while ((await next()).type !== "live.terminal") { /* wait for the terminal transition */ }
    const before = await snapshot();
    expect(before.runs[0].status).toBe(action === "cancel" ? "cancelled" : action === "fail" ? "failed" : "succeeded");
    let target = "t";
    if (action === "fork") {
      target = "caef8aa8-9825-44de-b421-b1139916ea36";
      const fork = await post(url, "/api/threads/t/runs/" + turn.runId + "/fork", { targetThreadId: target });
      expect(fork.kind).toBe("created");
    }
    await post(url, "/api/threads/" + target + "/send", { commandId: "again", prompt: "again" });
    const following = await Effect.runPromise(Queue.take(provider.started));
    expect(following.threadId).toBe(target);
    if (action === "fork") expect((await snapshot()).runs).toEqual(before.runs);
  } finally { abort.abort(); }
}));

async function pauseSteer(url: string, repo: string, provider: ReturnType<typeof fakeProvider>, signal: AbortSignal) {
  await projectThread(url, repo);
  const turn = await Effect.runPromise(Queue.take(provider.started));
  const path = "/api/threads/t";
  const snapshot = (): Promise<ThreadSnapshot> => fetch(url + path).then(res => res.json());
  const next = await readFrames(url + path + "/stream?afterSeq=" + (await snapshot()).throughSeq, signal);
  await Effect.runPromise(Deferred.succeed(provider.gate, undefined));
  await Effect.runPromise(Queue.offer(provider.events, { ...turn, type: "turn.started", providerSessionId: "session",
    providerTurnId: "turn-" + turn.runId, at: new Date().toISOString() }));
  let frame;
  do { frame = await next(); } while (frame.type !== "live.phase" && frame.snapshot?.phase !== "thinking");
  const common = { prompt: "same", policy: { runtimeMode: "auto" } };
  const head = await post(url, path + "/send", { ...common, commandId: "head", deliveryMode: "queue" });
  const steer = { ...common, commandId: "steer", deliveryMode: "steer" };
  provider.steerFailures.push(new ProviderSessionError({ code: "lost", message: "Acknowledgement lost" }));
  await expect(post(url, path + "/send", steer)).rejects.toThrow("Runtime:OutcomeUnknown");
  const resume = () => post(url, path + "/resume", { commandId: "resume" });
  expect(await resume()).toEqual({ kind: "blocked", reason: "busy" });
  await finishTurn(provider, turn);
  while ((await next()).type !== "live.terminal") { /* wait for the original Run */ }
  const paused = await snapshot();
  const item = paused.inputs!.find(row => row.lastPreflightError?.code === "Runtime:OutcomeUnknown")!;
  expect(item).toMatchObject({ status: "queued", targetRunId: turn.runId });
  expect(paused.thread.queueState).toBe("paused");
  expect(paused.runs).toHaveLength(1);
  const marker = { markerKind: "steer_released", inputId: item.id, commandId: steer.commandId };
  expect(paused.systemMarkers?.map(entry => entry.marker)).not.toContainEqual(marker);
  async function resumeQueue() {
    const result = await resume();
    expect(result).toEqual({ kind: "resumed_queue", inputId: head.receipt.inputId });
    expect(await resume()).toEqual(result);
    const first = await Effect.runPromise(Queue.take(provider.started));
    const resumed = await snapshot();
    expect(resumed.runs.find(run => run.id === first.runId)?.inputId).toBe(head.receipt.inputId);
    return { first, resumed };
  }
  return { path, snapshot, turn, steer, item, marker, resumeQueue, next };
}

it("identifies the released steer behind an identical queue head in the snapshot and stream", () => withHost(async ({ url, repo, provider }) => {
  const abort = new AbortController();
  try {
    const { path, snapshot, turn, steer, item, marker, resumeQueue, next } = await pauseSteer(url, repo, provider, abort.signal);
    const { first, resumed } = await resumeQueue();
    expect(resumed.systemMarkers?.map(entry => entry.marker).filter(m => m.markerKind === "steer_released")).toEqual([marker]);
    let frame;
    do { frame = await next(); } while (frame.entry?.change?.marker?.markerKind !== "steer_released");
    expect(frame.entry.change.marker).toEqual(marker);
    expect(await post(url, path + "/send", steer)).toMatchObject({ kind: "accepted", receipt: { inputId: item.id, runId: turn.runId } });
    await finishTurn(provider, first);
    const second = await Effect.runPromise(Queue.take(provider.started));
    const after = await snapshot();
    expect(after.runs.find(run => run.id === second.runId)?.inputId).toBe(item.id);
    expect(after.inputs).toHaveLength(3);
    expect(provider.steered).toEqual(["same"]);
  } finally { abort.abort(); }
}, true));

it("does not release a cancelled uncertain steer when resuming the other inputs", () => withHost(async ({ url, repo, provider }) => {
  const abort = new AbortController();
  try {
    const { path, item, steer, resumeQueue } = await pauseSteer(url, repo, provider, abort.signal);
    await post(url, path + "/inputs/" + item.id, { kind: "cancel" });
    const { resumed } = await resumeQueue();
    expect(resumed.systemMarkers?.some(entry => entry.marker.markerKind === "steer_released")).toBe(false);
    expect(resumed.inputs?.find(row => row.id === item.id)?.status).toBe("cancelled");
    await expect(post(url, path + "/send", steer)).rejects.toThrow("Runtime:OutcomeUnknown");
    expect(provider.steered).toEqual(["same"]);
  } finally { abort.abort(); }
}, true));
