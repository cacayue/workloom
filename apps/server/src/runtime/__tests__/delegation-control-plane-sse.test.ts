import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect, Queue, Stream } from "effect";
import { describe, expect, it, vi } from "vitest";
import { serializePromptFragments, type BoardQuote, type BoardSourceQuery, type BoardView, type ServerProvider, type ThreadIndexStreamEvent, type ThreadStreamEvent } from "@workloom/contracts";
import type {
  ProviderAdapter,
  ProviderDriver,
  ProviderOpenSessionInput,
  ProviderSessionEvent,
  ProviderTurnInput,
} from "@workloom/provider-core";
import { ProviderSessionError } from "@workloom/provider-core";
import { createHostProgram } from "../../host-program.ts";
import { runtimePaths } from "../../shared/runtime-paths.ts";
import { readFrames } from "./host-harness.testkit.ts";

function makeDelegationProvider() {
  const steers: string[] = [];
  const steerFailures: ProviderSessionError[] = [];
  const opens: ProviderOpenSessionInput[] = [];
  const started = Effect.runSync(Queue.unbounded<ProviderTurnInput>());
  const eventsByThread = new Map<string, Queue.Queue<ProviderSessionEvent>>();
  const sessionByThread = new Map<string, string>();
  const reportsByThread = new Map<string, { turnId: string; text: string }[]>();
  let sessionCounter = 0;

  function queueFor(key: string) {
    let q = eventsByThread.get(key);
    if (!q) {
      q = Effect.runSync(Queue.unbounded<ProviderSessionEvent>());
      eventsByThread.set(key, q);
    }
    return q;
  }

  const adapter: ProviderAdapter = {
    instanceId: "codex",
    driverKind: "codex",
    getCapabilities: () => Effect.succeed({
      supportsResume: true,
      supportsInterrupt: true,
      supportsSteer: true,
      supportsRollback: false,
      supportsFork: false,
      supportsModelSelection: true,
      supportsUnload: false,
      supportsEventSubscription: true,
      supportedRuntimeModes: ["read-only", "auto"],
      supportsMcpConfig: true,
      mcpToolsReachable: true,
      canEnforceReadOnly: true,
    }),
    openSession: input => Effect.sync(() => {
      opens.push(input);
      const sessionId = `session-${++sessionCounter}`;
      const q = queueFor(input.policy.cwd + ":" + sessionId);
      return {
        instanceId: "codex",
        driverKind: "codex" as const,
        providerSessionId: sessionId,
        subscribeEvents: () => Effect.succeed({ events: Stream.fromQueue(q) }),
        ensureThread: req => Effect.sync(() => {
          eventsByThread.set(req.threadId, q);
          sessionByThread.set(req.threadId, sessionId);
          return "native-" + req.threadId;
        }),
        resumeThread: req => Effect.sync(() => {
          eventsByThread.set(req.threadId, q);
          sessionByThread.set(req.threadId, sessionId);
        }),
        steerTurn: req => Effect.suspend(() => {
          steers.push(req.prompt);
          const failure = steerFailures.shift();
          return failure ? Effect.fail(failure) : Effect.void;
        }),
        startTurn: req => Queue.offer(started, req).pipe(Effect.as("turn-" + req.runId)),
        interruptTurn: req => Queue.offer(queueFor(req.threadId), {
          ...req,
          providerSessionId: sessionId,
          at: new Date().toISOString(),
          type: "turn.terminal",
          status: "interrupted",
        }).pipe(Effect.asVoid),
        respondToRuntimeRequest: () => Effect.void,
        readThreadSnapshot: req => Effect.sync(() => {
          const reports = reportsByThread.get(req.threadId) ?? [];
          const report = reports.at(-1);
          return {
            threadId: req.threadId,
            providerThreadId: req.providerThreadId,
            capturedAt: new Date().toISOString(),
            title: "Thread",
            latestTurn: report ? { providerTurnId: report.turnId, status: "completed" as const } : null,
            messages: reports.map(({ turnId, text }) => ({
              messageId: "msg-" + turnId, providerTurnId: turnId, role: "assistant" as const, text,
            })),
            toolCalls: [],
            pendingRequests: [],
          };
        }),
      };
    }),
  };

  const snapshot = Effect.succeed<ServerProvider>({
    instanceId: "codex",
    driver: "codex",
    installed: true,
    enabled: true,
    version: null,
    status: "ready",
    auth: { status: "authenticated" },
    checkedAt: new Date().toISOString(),
    supportedRuntimeModes: ["auto", "read-only"],
    models: [{ slug: "test", name: "Test", isCustom: false, capabilities: null }],
    skills: [],
    slashCommands: [],
  });

  const driver: ProviderDriver<unknown> = {
    driverKind: "codex",
    metadata: { displayName: "Codex Test", hasDefaultInstance: true },
    defaultConfig: () => ({}),
    create: input => Effect.succeed({
      instanceId: input.instanceId,
      driverKind: "codex",
      enabled: true,
      displayName: "Codex Test",
      adapter,
      continuationIdentity: { driverKind: "codex", continuationKey: "test" },
      snapshot: { getSnapshot: snapshot, refresh: snapshot, streamChanges: Stream.empty, applyUsageLimits: () => Effect.void },
    }),
  };

  async function completeTurn(turn: ProviderTurnInput, reportText?: string) {
    const turnId = "turn-" + turn.runId;
    if (reportText !== undefined) {
      await Effect.runPromise(Queue.offer(queueFor(turn.threadId), {
        ...turn, type: "message.updated", providerTurnId: turnId,
        providerSessionId: sessionByThread.get(turn.threadId) ?? "session", at: new Date().toISOString(),
        message: { messageId: "msg-" + turnId, providerTurnId: turnId, role: "assistant", text: reportText },
      }));
      reportsByThread.set(turn.threadId, [...(reportsByThread.get(turn.threadId) ?? []), { turnId, text: reportText }]);
    }
    await Effect.runPromise(Queue.offer(queueFor(turn.threadId), {
      ...turn,
      type: "turn.terminal",
      providerTurnId: turnId,
      providerSessionId: sessionByThread.get(turn.threadId) ?? "session",
      at: new Date().toISOString(),
      status: "completed",
    }));
  }

  return { driver, opens, started, completeTurn, steers, steerFailures };
}

function withHost<T>(use: (ctx: { url: string; repo: string; provider: ReturnType<typeof makeDelegationProvider> }) => Promise<T>) {
  const root = mkdtempSync(join(tmpdir(), "workloom-f3b-"));
  const repo = join(root, "repo");
  const provider = makeDelegationProvider();
  return Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    mkdirSync(repo);
    execFileSync("git", ["init", "-q", "-b", "main", repo]);
    execFileSync("git", ["-C", repo, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-q", "--allow-empty", "-m", "base"]);
    const paths = runtimePaths({ WORKLOOM_HOME: root }, repo);
    const { url } = yield* createHostProgram(paths, 0, provider.driver);
    return yield* Effect.promise(() => use({ url, repo, provider }));
  }))).finally(() => rmSync(root, { recursive: true, force: true }));
}

async function httpJson<T>(url: string, path: string, init?: RequestInit): Promise<{ status: number; body: T }> {
  const res = await fetch(url + path, {
    ...init,
    headers: { "content-type": "application/json", ...init?.headers },
  });
  return { status: res.status, body: await res.json() as T };
}

async function mcpCall(endpointUrl: string, token: string, name: string, args: Record<string, unknown>) {
  const res = await fetch(endpointUrl, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
  });
  expect(res.status).toBe(200);
  const payload = await res.json() as { result: { isError?: boolean; content: { text: string }[] } };
  return { isError: !!payload.result.isError, data: JSON.parse(payload.result.content[0]!.text) };
}

async function waitFor<T>(fn: () => Promise<T>, predicate: (value: T) => boolean): Promise<T> {
  return vi.waitFor(async () => {
    const value = await fn();
    if (!predicate(value)) throw new Error("condition not met yet");
    return value;
  }, { timeout: 4000, interval: 15 });
}

async function collectUntilReady(url: string, path: string) {
  const abort = new AbortController();
  try {
    const next = await readFrames(url + path, abort.signal);
    const frames: ThreadStreamEvent[] = [];
    while (true) {
      const frame = await next() as ThreadStreamEvent;
      frames.push(frame);
      if (frame.type === "sync.ready" || frame.type === "sync.resync_required") break;
    }
    return frames;
  } finally {
    abort.abort();
  }
}

it("pins member steers across Runs and preserves uncertain delivery after parking is cancelled", () =>
  withHost(async ({ url, repo, provider }) => {
    const post = (path: string, body: object) => httpJson(url, "/api/threads/" + path,
      { method: "POST", body: JSON.stringify(body) });
    const { body: project } = await httpJson<{ id: string }>(url, "/api/projects", {
      method: "POST", body: JSON.stringify({ name: "Demo", workspaceRoot: repo }),
    });
    const target = { instanceId: "codex", model: "test" };
    const take = () => Effect.runPromise(Queue.take(provider.started));
    expect((await post("launch", { threadId: "parent", commandId: "launch", prompt: "Delegate",
      binding: { projectId: project.id, worktreeId: null }, selection: target,
      executionMentions: [{ kind: "target", target }],
      policy: { runtimeMode: "auto" } })).status).toBe(200);
    await take();
    const mount = provider.opens[0]!.orchestrationMcp!;
    const call = (name: string, args: object) => mcpCall(mount.endpointUrl, mount.bearerToken, name, { ...args });
    await waitFor(() => call("agent_spawn", { prompt: "First", requestKey: "spawn", target, runtimeMode: "read-only" }), r => !r.isError);
    const a = await take();
    const childThreadId = a.threadId;
    const path = "/api/threads/" + childThreadId;
    const snapshot = () => httpJson<{ throughSeq: number; inputs: { id: string; prompt: string }[] }>(url, path);
    const send = (body: object) => post("parent/follow-up", { childThreadId, ...body });
    expect((await send({ commandId: "next", prompt: "Second" })).status).toBe(200);
    await provider.completeTurn(a);
    const b = await take();
    expect(b.threadId).toBe(childThreadId);
    expect(b.runId).not.toBe(a.runId);
    await waitFor(() => call("agent_ps", { boundRunId: b.runId }), r => r.data[0]?.status === "running");
    const steer = { commandId: "correction", prompt: "Focus", deliveryMode: "steer", expectedRunId: a.runId };
    const before = (await snapshot()).body.inputs;
    expect(await send(steer)).toMatchObject({ status: 409, body: { error: { code: "Runtime:SteerUnavailable" } } });
    expect((await call("agent_follow_up", { ...steer, childThreadId })).data.code).toBe("Runtime:SteerUnavailable");
    expect((await send({ ...steer, deliveryMode: "queue" })).status).toBe(400);
    expect((await snapshot()).body.inputs).toEqual(before);
    expect(provider.steers).toEqual([]);

    const current = { ...steer, expectedRunId: b.runId };
    const receipt = await send(current);
    expect(receipt.body).toMatchObject({ kind: "accepted", receipt: { runId: b.runId } });
    expect(await send(current)).toEqual(receipt);
    expect((await send(steer)).body).toEqual({ kind: "commandConflict" });
    expect(provider.steers).toEqual(["Focus"]);

    provider.steerFailures.push(new ProviderSessionError({ code: "rejected", message: "Rejected", dispatchDecision: "rejected" }),
      new ProviderSessionError({ code: "lost", message: "Acknowledgement lost" }));
    expect((await send({ ...current, commandId: "rejected", prompt: "Rejected" })).body)
      .toMatchObject({ error: { code: "Runtime:SteerUnavailable" } });
    const uncertain = { ...current, commandId: "unknown", prompt: "Uncertain" };
    expect((await send(uncertain)).body).toMatchObject({ error: { code: "Runtime:OutcomeUnknown" } });
    const parked = (await snapshot()).body;
    const inputId = parked.inputs.find(input => input.prompt === uncertain.prompt)!.id;
    expect(parked).toMatchObject({ thread: { queueState: "paused" } });
    expect((await post(childThreadId + "/inputs/" + inputId, { kind: "cancel" })).status).toBe(200);
    const frames = await collectUntilReady(url, path + "/stream?afterSeq=" + parked.throughSeq);
    const cancelled = { id: inputId, status: "cancelled", targetRunId: b.runId, lastPreflightError: { code: "Runtime:OutcomeUnknown" } };
    const replayedInputs = frames.flatMap(frame => frame.type === "sync.event" && frame.entry.change.kind === "inputUpdated"
      ? [frame.entry.change.input] : []);
    expect(replayedInputs.find(input => input.id === inputId)).toMatchObject(cancelled);
    expect(frames.at(-1)?.type).toBe("sync.ready");
    expect((await snapshot()).body.inputs.find(input => input.id === inputId)).toMatchObject(cancelled);
    expect((await send(uncertain)).body).toMatchObject({ error: { code: "Runtime:OutcomeUnknown" } });
    expect(provider.steers).toEqual(["Focus", "Rejected", "Uncertain"]);
    const read = (query: object) => call("agent_read_thread", { threadId: childThreadId, ...query });
    const round = (await read({ view: "input", inputId })).data;
    expect(round.supplements).toMatchObject([
      { task: "Focus", delivery: "delivered" }, { task: "Rejected", delivery: "rejected" },
      { inputId, delivery: "unknown", deliverySeq: null },
    ]);
    expect((await read({ view: "rounds" })).data.rounds[0].supplements).toEqual(round.supplements);
    expect((await read({})).data.member.corrections).toContainEqual(expect.objectContaining({
      inputId, status: "cancelled", deliveryUnknown: true,
    }));
    const legacy = await send({ commandId: "unpinned", prompt: "Current", deliveryMode: "steer" });
    expect(legacy.body).toMatchObject({ kind: "accepted", receipt: { runId: b.runId } });
    expect(provider.steers).toEqual(["Focus", "Rejected", "Uncertain", "Current"]);
  }));

describe("M1.7 F3-B parent snapshot, readonly child isolation & dual throughSeq SSE", () => {
  it("hides readonly child from sidebar list/index SSE, blocks lifecycle changes with Thread:ReadOnly, and catches up parent/child streams independently", async () => {
    await withHost(async ({ url, repo, provider }) => {
      const { body: project } = await httpJson<{ id: string }>(url, "/api/projects", {
        method: "POST",
        body: JSON.stringify({ name: "Demo", workspaceRoot: repo }),
      });

      const indexAbort = new AbortController();
      const nextIndex = await readFrames(url + "/api/threads/stream", indexAbort.signal);
      const initialIndex = await nextIndex() as ThreadIndexStreamEvent;
      expect(initialIndex.type).toBe("threads.snapshot");

      // Launch root thread with explicit @Agent target.
      const launched = await httpJson(url, "/api/threads/launch", {
        method: "POST",
        body: JSON.stringify({
          threadId: "parent-sse",
          commandId: "cmd-sse-1",
          binding: { projectId: project.id, worktreeId: null },
          prompt: "Delegate review",
          selection: { instanceId: "codex", model: "test" },
          executionMentions: [{ kind: "target", target: { instanceId: "codex", model: "test" } }],
          policy: { runtimeMode: "auto" },
        }),
      });
      expect(launched.status).toBe(200);
      const parentTurn = await Effect.runPromise(Queue.take(provider.started));
      const mcpMount = provider.opens.at(-1)?.orchestrationMcp;
      if (!mcpMount) throw new Error("Expected orchestrationMcp mount");

      // Capture parent throughSeq before spawning delegation.
      const parentSnapBefore = await httpJson<{ throughSeq: number; thread: { readOnly: boolean; parentThreadId: string | null } }>(
        url,
        "/api/threads/parent-sse",
      );
      expect(parentSnapBefore.status).toBe(200);
      expect(parentSnapBefore.body.thread).toMatchObject({ readOnly: false, parentThreadId: null });
      const seqBeforeSpawn = parentSnapBefore.body.throughSeq;

      // Spawn child delegation via MCP.
      const spawned = await waitFor(
        () => mcpCall(mcpMount.endpointUrl, mcpMount.bearerToken, "agent_spawn", {
          target: { instanceId: "codex", model: "test" },
          prompt: "Inspect files read-only", runtimeMode: "read-only",
          requestKey: "rk-sse-1",
        }),
        res => !res.isError || res.data.code !== "caller_not_authorized",
      );
      expect(spawned.isError).toBe(false);
      const childTurn = await Effect.runPromise(Queue.take(provider.started));
      const childThreadId = childTurn.threadId;

      // Capture child thread's throughSeq while running, before completion.
      const childSnapRunning = await waitFor(
        () => httpJson<{ throughSeq: number; thread: { readOnly: boolean; parentThreadId: string | null } }>(
          url,
          `/api/threads/${childThreadId}`,
        ),
        res => res.status === 200 && res.body.throughSeq > 0,
      );
      const childSeqBeforeComplete = childSnapRunning.body.throughSeq;

      // Complete child turn and wait for parent snapshot to reflect completed delegation.
      await provider.completeTurn(childTurn, "Verified clean");
      const parentSnapAfter = await waitFor(
        () => httpJson<{
          throughSeq: number;
          delegations?: { items: { id: string; childThreadId: string; readOnly: boolean; status: string; consumptionState: string | null }[] };
        }>(url, "/api/threads/parent-sse"),
        res => res.body.delegations?.items.some(item => item.id === spawned.data.delegationId && item.status === "completed") === true,
      );
      expect(parentSnapAfter.body.delegations?.items[0]).toMatchObject({
        id: spawned.data.delegationId,
        childThreadId,
        readOnly: true,
        status: "completed",
        consumptionState: "awaiting_read",
      });

      // 1) Sidebar list must hide readonly child thread.
      const listRes = await httpJson<{ id: string; readOnly?: boolean }[]>(url, "/api/threads");
      expect(listRes.status).toBe(200);
      expect(listRes.body.map(t => t.id)).toEqual(["parent-sse"]);
      expect(listRes.body[0]?.readOnly).toBe(false);

      // 2) Child thread snapshot is readable on demand and explicitly marked readOnly: true + parentThreadId.
      const childSnap = await httpJson<{
        throughSeq: number;
        thread: { id: string; readOnly: boolean; parentThreadId: string | null };
        inputs?: { id: string }[];
      }>(url, `/api/threads/${childThreadId}`);
      expect(childSnap.status).toBe(200);
      expect(childSnap.body.thread).toMatchObject({
        id: childThreadId,
        readOnly: true,
        parentThreadId: "parent-sse",
      });

      // 3) Lifecycle mutations still fail with 409 Thread:ReadOnly.
      const writeChecks = [
        httpJson<{ error: { code: string } }>(url, `/api/threads/${childThreadId}/resume`, {
          method: "POST",
          body: JSON.stringify({ commandId: "cmd-child-resume" }),
        }),
        httpJson<{ error: { code: string } }>(url, `/api/threads/${childThreadId}/title`, {
          method: "PATCH",
          body: JSON.stringify({ title: "Renamed" }),
        }),
        httpJson<{ error: { code: string } }>(url, `/api/threads/${childThreadId}/binding`, {
          method: "PATCH",
          body: JSON.stringify({ projectId: null, worktreeId: null }),
        }),
        httpJson<{ error: { code: string } }>(url, `/api/threads/${childThreadId}/settle`, { method: "POST" }),
        httpJson<{ error: { code: string } }>(url, `/api/threads/${childThreadId}/archive`, { method: "POST" }),
        httpJson<{ error: { code: string } }>(url, `/api/threads/${childThreadId}/restore`, { method: "POST" }),
        httpJson<{ error: { code: string } }>(url, `/api/threads/${childThreadId}/runs/${childTurn.runId}/fork`, {
          method: "POST",
          body: JSON.stringify({ targetThreadId: "11111111-1111-4111-8111-111111111111" }),
        }),
      ];
      for (const res of await Promise.all(writeChecks)) {
        expect(res.status).toBe(409);
        expect(res.body.error.code).toBe("Thread:ReadOnly");
      }

      // 4) Parent reconnects from seqBeforeSpawn and catches up delegationUpdated events to parent's throughSeq.
      const parentFrames = await collectUntilReady(url, `/api/threads/parent-sse/stream?afterSeq=${seqBeforeSpawn}`);
      const delegationEvents = parentFrames
        .filter((f): f is Extract<ThreadStreamEvent, { type: "sync.event" }> => f.type === "sync.event" && f.entry.change.kind === "delegationUpdated")
        .map(f => f.entry.change.kind === "delegationUpdated" ? f.entry.change.delegation.status : "");
      expect(delegationEvents).toContain("queued");
      expect(delegationEvents).toContain("completed");
      const parentReady = parentFrames.find((f): f is Extract<ThreadStreamEvent, { type: "sync.ready" }> => f.type === "sync.ready");
      expect(parentReady?.throughSeq).toBeGreaterThanOrEqual(parentSnapAfter.body.throughSeq);

      // 5) Child read-only SSE catches up independently from child's own throughSeq (before completion -> terminal).
      const childFrames = await collectUntilReady(url, `/api/threads/${childThreadId}/stream?afterSeq=${childSeqBeforeComplete}`);
      const childRunTerminal = childFrames.find(
        (f): f is Extract<ThreadStreamEvent, { type: "sync.event" }> => f.type === "sync.event" && f.entry.change.kind === "runUpdated" && f.entry.change.run.status === "succeeded",
      );
      expect(childRunTerminal).toBeDefined();
      const childReady = childFrames.find((f): f is Extract<ThreadStreamEvent, { type: "sync.ready" }> => f.type === "sync.ready");
      expect(childReady?.throughSeq).toBe(childSnap.body.throughSeq);

      // Child read-only /changes endpoint also exposes threadUpdated with readOnly: true.
      const childChanges = await httpJson<{ resyncRequired: boolean; events: { change: { kind: string; thread?: { readOnly?: boolean } } }[] }>(
        url,
        `/api/threads/${childThreadId}/changes?afterSeq=0`,
      );
      expect(childChanges.status).toBe(200);
      expect(childChanges.body.resyncRequired).toBe(false);
      const childThreadUpdated = childChanges.body.events.find(e => e.change.kind === "threadUpdated");
      expect(childThreadUpdated?.change.thread?.readOnly).toBe(true);

      const post = (path: string, body: object) => httpJson(url, "/api/threads/" + path,
        { method: "POST", body: JSON.stringify(body) });
      const childPath = childThreadId + "/send";
      expect(childSnap.body.thread).toMatchObject({ runtimeMode: "read-only", canFollowUp: true });
      expect((await post(childPath, { commandId: "unsafe", prompt: "write", policy: { runtimeMode: "auto" } })).status).toBe(409);
      expect((await post(childPath, { commandId: "idle", prompt: "interrupt", deliveryMode: "steer" })).body)
        .toMatchObject({ error: { code: "Runtime:SteerUnavailable" } });
      expect((await post("unrelated/segment", { threadId: childThreadId })).status).toBe(404);
      const call = (name: string, args: Record<string, unknown>) =>
        mcpCall(mcpMount.endpointUrl, mcpMount.bearerToken, name, args);
      const follow = { childThreadId, prompt: "check again", commandId: "again" };
      const second = await call("agent_follow_up", follow);
      expect(second.data.kind).toBe("accepted");
      expect((await call("agent_follow_up", follow)).data).toEqual(second.data);
      const turn2 = await Effect.runPromise(Queue.take(provider.started));
      expect(turn2.threadId).toBe(childThreadId);
      expect(turn2.runId).not.toBe(childTurn.runId);
      await waitFor(() => call("agent_ps", {}), res => res.data.some((item: { status: string }) => item.status === "running"));
      expect((await post(childPath, { commandId: "steer", prompt: "focus", deliveryMode: "steer" })).status).toBe(200);
      expect(provider.steers).toEqual(["focus"]);
      expect((await post("parent-sse/follow-up", { childThreadId, commandId: "queued", prompt: "finish", deliveryMode: "queue" })).body)
        .toMatchObject({ kind: "accepted", receipt: { runId: null } });
      const spare = await call("agent_follow_up", { childThreadId, commandId: "withdraw", prompt: "withdraw me" });
      const spareId = spare.data.receipt.inputId;
      expect((await post(childThreadId + "/inputs/" + spareId, { kind: "cancel" })).status).toBe(200);
      const withdrawn = await call("agent_read_thread", { threadId: childThreadId, view: "input", inputId: spareId });
      expect(withdrawn.data).toMatchObject({ first: { delivery: "withdrawn" }, tasks: [{ resultAccess: "unavailable" }] });
      const segment = await call("agent_read_thread", { threadId: childThreadId, offset: 0, limit: 1 });
      expect(segment.data).toMatchObject({ nextOffset: 1, runs: [{ runId: childTurn.runId,
        activities: [{ kind: "assistant_message" }],
        messages: [{ role: "user", text: "Inspect files read-only" }, { role: "assistant", text: "Verified clean" }] }] });
      expect((await post("parent-sse/segment", { threadId: childThreadId, offset: 1, limit: 1 })).body)
        .toMatchObject({ nextOffset: null, runs: [{ runId: turn2.runId, messages: [{ text: "check again" }] }] });
      await provider.completeTurn(turn2, "second report");
      const turn3 = await Effect.runPromise(Queue.take(provider.started));
      expect(turn3.threadId).toBe(childThreadId);
      expect(turn3.prompt).toBe("finish");
      await provider.completeTurn(turn3, "final report");
      const tasks = await waitFor(() => call("agent_ps", {}), res =>
        res.data.filter((task: { status: string }) => task.status === "completed").length === 4);
      expect(tasks.data).toHaveLength(5);
      expect(tasks.data).toContainEqual(expect.objectContaining({ followUpInputId: spareId, status: "cancelled", boundRunId: null, consumptionState: null }));
      const bound = tasks.data.map((item: { boundRunId: string | null }) => item.boundRunId).filter(Boolean);
      expect(new Set(bound).size).toBe(4);
      expect(tasks.data).toContainEqual(expect.objectContaining({ handle: spawned.data.handle, boundRunId: childTurn.runId }));
      expect((await call("agent_read_result", { handle: spawned.data.handle, boundRunId: childTurn.runId })).data.body)
        .toBe("Verified clean");
      // 6) Verify index SSE stream never leaked childThreadId on subsequent thread.upserted events.
      await provider.completeTurn(parentTurn);
      indexAbort.abort();
      // Reopening the desktop needs archived roots, but not children or a change to the regular list.
      await waitFor(() => httpJson<{ thread: { activeRun: unknown } }>(url, "/api/threads/parent-sse"),
        res => res.body.thread.activeRun === null);
      expect((await httpJson(url, "/api/threads/parent-sse/archive", { method: "POST" })).status).toBe(200);
      expect((await httpJson(url, "/api/threads")).body).toEqual([]);
      const freshIndexAbort = new AbortController();
      try {
        const freshNext = await readFrames(url + "/api/threads/stream", freshIndexAbort.signal);
        const freshSnap = await freshNext() as Extract<ThreadIndexStreamEvent, { type: "threads.snapshot" }>;
        expect(freshSnap.threads).toMatchObject([{ id: "parent-sse", archivedAt: expect.any(String) }]);
      } finally {
        freshIndexAbort.abort();
      }
    });
  });
});

it("keeps one Board across solo and delegated runs, fences stale decisions and revokes replay safely", async () => {
  await withHost(async ({ url, repo, provider }) => {
    const { body: project } = await httpJson<{ id: string }>(url, "/api/projects", {
      method: "POST", body: JSON.stringify({ name: "Board", workspaceRoot: repo }),
    });
    const path = "/api/threads/board-root";
    const defaults = { selection: { instanceId: "codex", model: "test" }, policy: { runtimeMode: "auto" } };
    const launch = await httpJson(url, "/api/threads/launch", {
      method: "POST", body: JSON.stringify({ ...defaults, threadId: "board-root", commandId: "first",
        collaborationEnabled: false,
        prompt: "Use A", binding: { projectId: project.id, worktreeId: null } }),
    });
    expect(launch.status).toBe(200);
    const take = () => Effect.runPromise(Queue.take(provider.started));
    const send = (prompt: string, collaborationEnabled: boolean) => httpJson<{ receipt: { inputId: string } }>(url, path + "/send", {
      method: "POST", body: JSON.stringify({ ...defaults, commandId: prompt, prompt, collaborationEnabled }),
    });
    const connect = async () => {
      const mount = provider.opens.at(-1)!.orchestrationMcp!;
      const tools = await httpJson<{ result: { tools: { name: string }[] } }>(mount.endpointUrl, "", {
        method: "POST", headers: { authorization: "Bearer " + mount.bearerToken },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      });
      expect(tools.body.result.tools.map(tool => tool.name)).toEqual(mount.tools);
      const call = (name: string, args = {}) => mcpCall(mount.endpointUrl, mount.bearerToken, name, args);
      const directory = await waitFor(() => call("board_read"), r => !r.isError);
      return { call, directory: directory.data, write: async (args: object) => (await call("board_write", args)).data };
    };
    const boardOnly = async (scope: "root" | "board") => {
      const client = await connect();
      const mount = provider.opens.at(-1)!.orchestrationMcp!;
      if (scope === "root") {
        expect(mount.tools).toEqual(["board_read", "board_write", "agent_read_thread", "handoff_read", "handoff_transfer", "agent_query_run_details"]);
        expect(mount.staticInstructions).toContain("handoff_read");
      } else {
        expect(mount.tools).toEqual(["board_read", "board_write", "agent_read_thread", "agent_query_run_details"]);
        expect(mount.staticInstructions).toContain("Never read other threads");
        expect(mount.staticInstructions).not.toContain("handoff_read");
        expect(mount.staticInstructions).not.toContain("handoff_transfer");
        expect((await client.call("handoff_read", {})).data.code).toBe("caller_not_authorized");
      }
      expect(mount.staticInstructions).not.toContain("agent_spawn");
      expect(mount.staticInstructions).toContain("agent_read_thread");
      expect(mount.staticInstructions).toContain("vetoes, key findings and handoffs, not every turn");
      expect(mount.staticInstructions).toContain("Late evidence is a counterexample");
      expect(mount.staticInstructions).toContain("task result");
      expect((await client.call("agent_spawn", { prompt: "forbidden" })).data.code).toBe("caller_not_authorized");
      return client;
    };
    const quote = async (query: BoardSourceQuery, viewer = path) => {
      const response = await fetch(url + viewer + "/board/source", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(query),
      });
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      return { status: response.status, body: await response.json() as BoardQuote };
    };
    const solo = await take();
    const first = await boardOnly("root");
    expect(first.directory).toMatchObject({ cursor: 0, blocks: [] });
    const initial = { kind: "decision", title: "Plan", markdown: "Use A", requestKey: "old",
      sources: [first.directory.currentInput], checkedThrough: [first.directory.currentInput] };
    const original = await first.write(initial);
    expect(original).toMatchObject({ status: "written", revision: 1, cursor: 1 });
    expect((await httpJson(url, path + "/board", { method: "POST", body: JSON.stringify(initial) })).status).not.toBe(200);
    await provider.completeTurn(solo);
    await waitFor(() => httpJson<{ runs: { status: string }[] }>(url, path), r => r.body.runs[0]?.status === "succeeded");
    expect((await send("Reject A because of cost", true)).status).toBe(200);
    await take();
    const parent = await connect();
    expect(parent.directory.blocks[0]).not.toHaveProperty("markdown");
    expect(parent.directory.checkedThrough[0]).toMatchObject(first.directory.currentInput);
    expect(await parent.write(initial)).toEqual(original);
    const stale = { code: "stale_decision" };
    expect(await parent.write({ ...initial, requestKey: "before-denial" })).toEqual(stale);
    expect(await parent.write({ ...initial, requestKey: "unchecked", checkedThrough: [] })).toEqual(stale);
    const mixed = { ...initial, sources: [first.directory.currentInput, parent.directory.currentInput],
      checkedThrough: [parent.directory.currentInput] };
    expect(await parent.write({ ...mixed, requestKey: "mixed" })).toEqual(stale);
    const decision = { ...initial, requestKey: "deny", markdown: "A denied", visibility: "shared",
      sources: [parent.directory.currentInput], checkedThrough: [parent.directory.currentInput],
      supersedes: { blockId: original.blockId, revision: 1 } };
    const current = await parent.write(decision);
    expect(current).toMatchObject({ status: "written", cursor: 2 });
    expect(await parent.write({ ...initial, requestKey: "late" })).toEqual(stale);
    expect(await parent.write({ ...initial, requestKey: "relabel", checkedThrough: decision.checkedThrough })).toEqual(stale);
    expect(await parent.write({ ...mixed, requestKey: "mixed-late", sources: mixed.sources.toReversed() })).toEqual(stale);
    expect(await parent.write(initial)).toEqual(original);
    expect((await parent.call("board_read", { after: 0 })).data.blocks).toMatchObject([
      { blockId: original.blockId, superseded: true }, { blockId: current.blockId, superseded: false },
    ]);
    expect((await parent.call("board_read", { blockId: original.blockId })).data.blocks[0].superseded).toBe(true);
    expect((await parent.call("agent_spawn", { prompt: "Review", runtimeMode: "read-only" })).isError).toBe(false);
    const childTurn = await take();
    const childPath = "/api/threads/" + childTurn.threadId;
    const child = await boardOnly("board");
    expect(child.directory).not.toHaveProperty("latestUserInput");
    expect(child.directory.blocks).toMatchObject([{ blockId: current.blockId, sources: [] }]);
    expect(child.directory.blocks[0]).not.toHaveProperty("supersedes");
    expect((await child.call("board_read", { blockId: original.blockId })).data.code).toBe("not_found");
    const note = { title: "Finding", kind: "counterexample", markdown: "Late A report" };
    expect(await child.write({ ...note, requestKey: "forge", blockId: current.blockId, baseRevision: 1 }))
      .toEqual({ code: "caller_not_authorized" });
    expect(await child.write({ ...initial, requestKey: "decide" })).toEqual({ code: "caller_not_authorized" });
    expect(await child.write({ ...note, requestKey: "source", sources: decision.sources })).toEqual({ code: "caller_not_authorized" });
    expect(await parent.write({ ...note, requestKey: "bad", visibility: "members", memberThreadIds: ["foreign"] }))
      .toEqual({ code: "caller_not_authorized" });

    const [mine, theirs] = await Promise.all([
      parent.write({ ...note, requestKey: "shared-key", visibility: "members", memberThreadIds: [childTurn.threadId] }),
      child.write({ ...note, requestKey: "shared-key", sources: [child.directory.currentInput] }),
    ]);
    expect([mine.status, theirs.status]).toEqual(["written", "written"]);
    const increment = (await parent.call("board_read", { after: current.cursor })).data;
    expect(increment.blocks.map((b: { blockId: string }) => b.blockId).sort()).toEqual([mine.blockId, theirs.blockId].sort());
    const cited = increment.blocks.find((block: BoardView["blocks"][number]) => block.blockId === theirs.blockId);
    const query = { blockId: theirs.blockId, ...cited.sources[0] };
    const childQuote = await quote(query);
    expect(childQuote.status).toBe(200);
    const { body: snapshot } = await httpJson<{ inputs: { id: string; createdAt: string }[] }>(url, childPath);
    const createdAt = snapshot.inputs.find(i => i.id === query.inputId)!.createdAt;
    expect(childQuote.body).toEqual({ ...query, sourceKind: "delegation", supplement: false, prompt: "Review", createdAt });
    for (const patch of [{ blockId: mine.blockId }, { acceptedSeq: query.acceptedSeq + 1 },
      { threadId: path }, { inputId: original.blockId }])
      expect((await quote({ ...query, ...patch })).status).toBe(404);
    const parentSource = increment.checkedThrough.find((source: BoardView["checkedThrough"][number]) => source.threadId === "board-root");
    expect((await quote({ blockId: current.blockId, ...parentSource }, childPath)).status).toBe(404);
    const edit = { ...note, requestKey: "edit", blockId: theirs.blockId, baseRevision: 1, markdown: "Amended" };
    const [a, b] = await Promise.all([child.write(edit), child.write(edit)]);
    expect(a).toEqual(b);
    expect(a).toMatchObject({ status: "written", revision: 2, cursor: 5 });
    expect(await child.write({ ...edit, markdown: "different" })).toEqual({ code: "request_key_conflict" });
    expect(await child.write({ ...edit, requestKey: "stale" })).toMatchObject({
      status: "conflict", current: { revision: 2, markdown: "Amended" },
    });
    const seq = (await httpJson<{ throughSeq: number }>(url, childPath)).body.throughSeq;
    const stream = childPath + "/stream?afterSeq=" + seq;
    const abort = new AbortController();
    try {
      const next = await readFrames(url + stream, abort.signal);
      while ((await next()).type !== "sync.ready") { /* catch up */ }
      const restrict = { ...note, requestKey: "restrict", blockId: mine.blockId, baseRevision: 1,
        visibility: "parent", markdown: "restricted" };
      expect(await parent.write(restrict)).toMatchObject({ status: "written", cursor: 6 });
      let frame;
      do { frame = await next(); } while (frame.type !== "sync.event");
      expect(frame.entry.change).toEqual({ kind: "boardChanged" });
      expect((await child.call("board_read", { after: a.cursor })).data).toMatchObject({ removedBlockIds: [mine.blockId], blocks: [] });
      expect((await child.call("board_read", { blockId: mine.blockId })).data).toEqual({ code: "not_found" });
      expect(await parent.write({ ...restrict, requestKey: "hidden", baseRevision: 2 })).toMatchObject({ cursor: 7 });
    } finally {
      abort.abort();
    }
    const frames = await collectUntilReady(url, stream);
    expect(frames.filter(f => f.type === "sync.event" && f.entry.change.kind === "boardChanged")).toHaveLength(1);
    expect(JSON.stringify(frames)).not.toContain("restricted");
    const memberView = await httpJson<{ blocks: { blockId: string }[] }>(url, childPath + "/board");
    expect(memberView.body.blocks.map(block => block.blockId)).toEqual([current.blockId, theirs.blockId]);
    expect((await httpJson(url, path + "/board")).body).toMatchObject({ cursor: 7, checkedThrough: [parent.directory.currentInput] });
    expect((await httpJson(url, path)).body).toMatchObject({ inputs: [{ prompt: "Use A" }, { prompt: "Reject A because of cost" }] });
    expect(provider.opens).toHaveLength(3);
    expect((await parent.call("board_read", { blockId: theirs.blockId })).data.blocks[0].sources)
      .toMatchObject([child.directory.currentInput]);
    const race = await Promise.all(["left", "right"].map(markdown =>
      child.write({ ...edit, baseRevision: 2, requestKey: markdown, markdown })));
    expect(race.map(r => r.status).sort()).toEqual(["conflict", "written"]);
    const winner = race.findIndex(r => r.status === "written");
    expect(race[1 - winner].current).toMatchObject({ revision: 3, markdown: ["left", "right"][winner] });
    // Only the target changes revision. Its replacement must lose and regain the link in the same delta.
    const before = (await httpJson<BoardView>(url, childPath + "/board")).body;
    const cache = new Map(before.blocks.map(block => [block.blockId, block]));
    const linkSeq = (await httpJson<{ throughSeq: number }>(url, childPath)).body.throughSeq;
    let cursor = before.cursor;
    for (const [index, visibility] of ["shared", "parent", "shared"].entries()) {
      const change = await parent.write({ ...initial, requestKey: "access-" + index,
        blockId: original.blockId, baseRevision: index + 1, visibility });
      expect(change).toMatchObject({ status: "written", revision: index + 2 });
      const delta: BoardView = (await child.call("board_read", { after: cursor })).data;
      expect(delta.cursor).toBe(change.cursor);
      expect(delta.removedBlockIds).toEqual(visibility === "parent" ? [original.blockId] : []);
      for (const id of delta.removedBlockIds) cache.delete(id);
      for (const block of delta.blocks) cache.set(block.blockId, block);
      const full = (await httpJson<BoardView>(url, childPath + "/board")).body;
      expect(cache).toEqual(new Map(full.blocks.map(block => [block.blockId, block])));
      const replacement = cache.get(current.blockId);
      expect(replacement?.revision).toBe(1);
      expect(replacement?.supersedes).toEqual(visibility === "parent" ? undefined : decision.supersedes);
      expect(cache.get(original.blockId)?.superseded).toBe(visibility === "parent" ? undefined : true);
      cursor = delta.cursor;
    }
    const changes = await collectUntilReady(url, childPath + "/stream?afterSeq=" + linkSeq);
    expect(changes.flatMap(f => f.type === "sync.event" ? [f.entry.change] : []))
      .toEqual(Array(3).fill({ kind: "boardChanged" }));
    expect((await parent.call("board_read", { blockId: original.blockId })).data.blocks[0].superseded).toBe(true);
    // A delivered steer changes the input frontier without changing the active Run or its first input.
    const steer = async (prompt: string) => {
      const response = await httpJson<{ receipt: { inputId: string } }>(url, path + "/send", {
        method: "POST", body: JSON.stringify({ ...defaults, commandId: prompt, prompt, deliveryMode: "steer" }),
      });
      expect(response.status).toBe(200);
      const input = { threadId: "board-root", inputId: response.body.receipt.inputId };
      expect((await parent.call("board_read")).data).toMatchObject({
        currentInput: parent.directory.currentInput, latestUserInput: input,
      });
      return input;
    };
    const format = await steer("Export PDF");
    const color = await steer("Use blue");
    const amend = { ...initial, blockId: current.blockId, baseRevision: 1, markdown: "A denied for cost",
      sources: decision.sources, checkedThrough: decision.checkedThrough, requestKey: "amend" };
    expect(await parent.write(amend)).toEqual(stale);
    expect(await parent.write({ ...initial, requestKey: "color", title: "Color", markdown: "Blue",
      sources: [color], checkedThrough: [color] })).toMatchObject({ status: "written" });
    const independent = { ...initial, requestKey: "format", title: "Export", markdown: "PDF", sources: [format] };
    expect(await parent.write({ ...independent, checkedThrough: [] })).toEqual(stale);
    expect(await parent.write({ ...independent, checkedThrough: [color] })).toMatchObject({ status: "written" });
    expect(await parent.write({ ...amend, checkedThrough: [color] })).toMatchObject({ status: "written", revision: 2 });
    const formatBlock = (await parent.call("board_read")).data.blocks.find((block: BoardView["blocks"][number]) => block.title === "Export");
    const supplement = await quote({ blockId: formatBlock.blockId, ...formatBlock.sources[0] });
    expect(supplement.body).toMatchObject({ prompt: "Export PDF", sourceKind: "user", supplement: true });
    expect(supplement.body).not.toHaveProperty("turns");
    expect(await parent.write({ ...initial, requestKey: "reverse", checkedThrough: [color],
      supersedes: { blockId: current.blockId, revision: 2 } })).toEqual(stale);
    const approved = await steer("The discount is enough. Use A after all.");
    expect(await parent.write({ ...initial, blockId: current.blockId, baseRevision: 2, requestKey: "approved",
      sources: [approved], checkedThrough: [approved] })).toMatchObject({ status: "written", revision: 3 });
    expect(await parent.write({ ...initial, markdown: "A denied", requestKey: "revive-denial",
      sources: decision.sources, checkedThrough: [approved] })).toEqual(stale);
    const citation = { ...note, requestKey: "cite", sources: [approved, child.directory.currentInput],
      checkedThrough: [child.directory.currentInput], visibility: "members", memberThreadIds: [childTurn.threadId] };
    const saved = await parent.write(citation);
    const full = async () => (await httpJson<BoardView>(url, path + "/board")).body;
    const enabled = await full();
    const catchUp = async (from: BoardView) => {
      const delta: BoardView = (await parent.call("board_read", { after: from.cursor })).data;
      const merged = new Map(from.blocks.map(block => [block.blockId, block]));
      for (const id of delta.removedBlockIds) merged.delete(id);
      for (const block of delta.blocks) merged.set(block.blockId, block);
      const now = await full();
      expect(merged).toEqual(new Map(now.blocks.map(block => [block.blockId, block])));
      expect(delta.checkedThrough).toEqual(now.checkedThrough);
      expect(delta.cursor).toBe(now.cursor);
      expect((await parent.call("board_read", { after: delta.cursor })).data).toMatchObject({
        cursor: delta.cursor, blocks: [], removedBlockIds: [],
      });
      return now;
    };
    const offlineSeq = (await httpJson<{ throughSeq: number }>(url, path)).body.throughSeq;
    expect((await send("Disable collaboration", false)).status).toBe(200);
    expect((await child.call("board_read")).data).toEqual({ code: "caller_not_authorized" });
    expect(await child.write(edit)).toEqual({ code: "caller_not_authorized" });
    expect((await httpJson(url, childPath + "/board")).status).toBe(404);
    expect((await quote(query)).status).toBe(404);
    expect((await quote(query, childPath)).status).toBe(404);
    const revoked = (await httpJson<BoardView>(url, path + "/board")).body.blocks.find(block => block.blockId === theirs.blockId);
    expect(revoked).toMatchObject({ authorHidden: true, sources: [] });
    expect((await parent.call("board_read", { blockId: theirs.blockId })).data.blocks[0].sources).toEqual([]);
    const disabled = await catchUp(enabled);
    expect(disabled.cursor).toBe(enabled.cursor + 1);
    expect(disabled.blocks.find(b => b.blockId === saved.blockId)).toMatchObject({
      revision: 1, sources: [approved], memberThreadIds: [],
    });
    expect(disabled.checkedThrough).toMatchObject([approved]);
    expect(await parent.write({ ...citation, requestKey: "reuse" })).toEqual({ code: "caller_not_authorized" });
    expect(await parent.write(citation)).toEqual(saved);
    expect((await send("Keep disabled", false)).status).toBe(200);
    expect(await full()).toEqual(disabled);
    expect((await send("Restore", true)).status).toBe(200);
    const restored = await catchUp(disabled);
    expect(restored).toEqual({ ...enabled, cursor: disabled.cursor + 1 });
    expect((await quote(query)).status).toBe(200);
    const queued = await send("Disable again", false);
    const replacement = await parent.write({ ...note, requestKey: "replace", supersedes: {
      blockId: mine.blockId, revision: 3,
    } });
    expect(replacement.cursor).toBe(restored.cursor + 2);
    const offline = await catchUp(enabled);
    expect(offline.blocks.find(b => b.blockId === mine.blockId)?.superseded).toBe(true);
    expect((await quote(query)).status).toBe(404);

    const expectInvalidations = async (afterSeq: number, count: number) => {
      const replay = await collectUntilReady(url, path + "/stream?afterSeq=" + afterSeq);
      expect(replay.at(-1)?.type).toBe("sync.ready");
      expect(replay.flatMap(f => f.type === "sync.event" && f.entry.change.kind === "boardChanged" ? [f.entry.change] : []))
        .toEqual(Array(count).fill({ kind: "boardChanged" }));
    };
    await expectInvalidations(offlineSeq, 4);
    const editSeq = (await httpJson<{ throughSeq: number }>(url, path)).body.throughSeq;
    // Editing a queued input can restore collaboration without sending a new command.
    const preset = await httpJson<{ id: string }>(url, "/api/presets", { method: "PUT", body: JSON.stringify({
      name: "Review", description: "Review", selection: defaults.selection, projectId: project.id,
    }) });
    const edited = await httpJson(url, path + "/inputs/" + queued.body.receipt.inputId, {
      method: "POST", body: JSON.stringify({ kind: "edit", prompt: "@Review",
        promptFragments: [{ kind: "preset", presetId: preset.body.id, label: "Review" }],
        executionMentions: [{ kind: "preset", presetId: preset.body.id }] }),
    });
    expect(edited.status).toBe(200);
    expect((await catchUp(offline)).cursor).toBe(replacement.cursor + 1);
    expect((await quote(query)).status).toBe(200);
    await expectInvalidations(editSeq, 1);
    expect(provider.opens).toHaveLength(3);
  });
});

it("serves unified preset catalog and resolves preset targets from Host DB with readonly slot enforcement", () =>
  withHost(async ({ url, repo }) => {
      const otherRepo = mkdtempSync(join(tmpdir(), "workloom-other-"));
      const roBase = mkdtempSync(join(tmpdir(), "workloom-ro-slot-"));
      const roWorktree = join(roBase, "ro");
      try {
        const { body: project } = await httpJson<{ id: string }>(url, "/api/projects", {
          method: "POST", body: JSON.stringify({ name: "Demo", workspaceRoot: repo }),
        });
        const { body: other } = await httpJson<{ id: string }>(url, "/api/projects", {
          method: "POST", body: JSON.stringify({ name: "Other", workspaceRoot: otherRepo }),
        });
        execFileSync("git", ["-C", repo, "worktree", "add", "-b", "ro-slot", roWorktree], { stdio: "ignore" });
        const slotRes = await httpJson<{ id: string; checkoutPath: string; readonly: boolean }>(
          url, `/api/projects/${project.id}/worktree-slots`,
          { method: "POST", body: JSON.stringify({ checkoutPath: roWorktree, readonly: true }) },
        );
        expect(slotRes.status).toBe(200);
        expect(slotRes.body.readonly).toBe(true);

        const globalPreset = await httpJson<{ id: string; updatedAt: string }>(url, "/api/presets", {
          method: "PUT",
          body: JSON.stringify({
            name: "Reviewer",
            description: "Global reviewer",
            selection: { instanceId: "codex", model: "test" },
            projectId: null,
          }),
        });
        expect(globalPreset.status).toBe(200);
        const privatePreset = await httpJson<{ id: string }>(url, "/api/presets", {
          method: "PUT",
          body: JSON.stringify({
            name: "OtherPrivate",
            description: "Other project only",
            selection: { instanceId: "codex", model: "test" },
            projectId: other.id,
          }),
        });
        expect(privatePreset.status).toBe(200);
        const crew = await httpJson<{ id: string }>(url, "/api/crews", {
          method: "PUT",
          body: JSON.stringify({
            name: "Release",
            description: "Release check",
            presetIds: [globalPreset.body.id],
            projectId: project.id,
          }),
        });
        expect(crew.status).toBe(200);

        const catalog = await httpJson<{
          presets: { id: string }[];
          presetSummaries: { id: string; available: boolean }[];
          crews: { id: string; presetCount: number }[];
        }>(url, `/api/presets/catalog?projectId=${encodeURIComponent(project.id)}`);
        expect(catalog.status).toBe(200);
        expect(catalog.body.presets.map(p => p.id)).toEqual([globalPreset.body.id]);
        expect(catalog.body.presetSummaries).toEqual([expect.objectContaining({ id: globalPreset.body.id, available: true })]);
        expect(catalog.body.crews).toEqual([expect.objectContaining({ id: crew.body.id, presetCount: 1 })]);

        // Update preset name in DB, then send a stale client-side `preset` payload (which must be stripped by contract).
        const renamed = await httpJson<{ id: string; name: string; updatedAt: string }>(url, "/api/presets", {
          method: "PUT",
          body: JSON.stringify({
            id: globalPreset.body.id,
            name: "Reviewer v2",
            description: "Updated in DB",
            selection: { instanceId: "codex", model: "test" },
            projectId: null,
          }),
        });
        expect(renamed.status).toBe(200);

        // Readonly worktree slot: requesting read-only succeeds with resolvedPolicy.runtimeMode === "read-only" and fresh DB preset name.
        const roReady = await httpJson<{
          status: string;
          presetSource?: { presetName: string };
          resolvedPolicy?: { runtimeMode: string };
        }>(url, "/api/presets/resolve-target", {
          method: "POST",
          body: JSON.stringify({
            presetId: globalPreset.body.id,
            preset: {
              id: globalPreset.body.id,
              name: "Stale Client Snapshot",
              updatedAt: globalPreset.body.updatedAt,
              selection: { instanceId: "codex", model: "nonexistent-model" },
            },
            explicit: { runtimeMode: "read-only" },
            inherited: { selection: { instanceId: "codex", model: "test" }, runtimeMode: "auto", interactionMode: "default" },
            targetCwd: slotRes.body.checkoutPath,
            projectId: project.id,
            callerKind: "user_mention",
          }),
        });
        expect(roReady.status).toBe(200);
        expect(roReady.body.status).toBe("ready");
        expect(roReady.body.presetSource?.presetName).toBe("Reviewer v2");
        expect(roReady.body.resolvedPolicy?.runtimeMode).toBe("read-only");

        // Readonly worktree slot: requesting non-read-only mode is blocked with scope_not_enforceable.
        const roBlocked = await httpJson<{ status: string; issues: { code: string }[] }>(url, "/api/presets/resolve-target", {
          method: "POST",
          body: JSON.stringify({
            presetId: globalPreset.body.id,
            inherited: { selection: { instanceId: "codex", model: "test" }, runtimeMode: "auto", interactionMode: "default" },
            targetCwd: slotRes.body.checkoutPath,
            projectId: project.id,
            callerKind: "user_mention",
          }),
        });
        expect(roBlocked.status).toBe(200);
        expect(roBlocked.body.status).toBe("blocked");
        expect(roBlocked.body.issues.map(i => i.code)).toContain("scope_not_enforceable");
      } finally {
        rmSync(otherRepo, { recursive: true, force: true });
        rmSync(roBase, { recursive: true, force: true });
      }
    }));

it("enforces Crew CRUD invariants (min 1 preset, 403 scope, 404 not found, DELETE isolation)", () =>
  withHost(async ({ url, repo, provider }) => {
    const otherRepo = mkdtempSync(join(tmpdir(), "workloom-crew-other-"));
    try {
      const { body: project } = await httpJson<{ id: string }>(url, "/api/projects", {
        method: "POST", body: JSON.stringify({ name: "Demo", workspaceRoot: repo }),
      });
      const { body: other } = await httpJson<{ id: string }>(url, "/api/projects", {
        method: "POST", body: JSON.stringify({ name: "Other", workspaceRoot: otherRepo }),
      });
      const target = { instanceId: "codex", model: "test" };
      const p1 = await httpJson<{ id: string }>(url, "/api/presets", {
        method: "PUT",
        body: JSON.stringify({ name: "Arch", description: "Arch", selection: target, projectId: project.id }),
      });
      const p2 = await httpJson<{ id: string }>(url, "/api/presets", {
        method: "PUT",
        body: JSON.stringify({ name: "QA", description: "QA", selection: target, projectId: null }),
      });
      const otherPreset = await httpJson<{ id: string }>(url, "/api/presets", {
        method: "PUT",
        body: JSON.stringify({ name: "Private", description: "Other", selection: target, projectId: other.id }),
      });
      expect(p1.status).toBe(200);
      expect(p2.status).toBe(200);
      expect(otherPreset.status).toBe(200);

      // Empty presetIds rejected by contract (.min(1)).
      const emptyCrew = await httpJson(url, "/api/crews", {
        method: "PUT",
        body: JSON.stringify({ name: "Empty", description: "", presetIds: [], projectId: project.id }),
      });
      expect(emptyCrew.status).toBe(400);

      // Cross-project preset scope rejected with 403 Crew:ForbiddenPresetScope.
      const forbiddenCrew = await httpJson<{ error: { code: string } }>(url, "/api/crews", {
        method: "PUT",
        body: JSON.stringify({ name: "Forbidden", description: "", presetIds: [otherPreset.body.id], projectId: project.id }),
      });
      expect(forbiddenCrew.status).toBe(403);
      expect(forbiddenCrew.body.error.code).toBe("Crew:ForbiddenPresetScope");

      // Updating a non-existent crew rejected with 404 Crew:NotFound.
      const missingUpdate = await httpJson<{ error: { code: string } }>(url, "/api/crews", {
        method: "PUT",
        body: JSON.stringify({ id: "crew-does-not-exist", name: "Ghost", description: "", presetIds: [p1.body.id], projectId: project.id }),
      });
      expect(missingUpdate.status).toBe(404);
      expect(missingUpdate.body.error.code).toBe("Crew:NotFound");

      // Create & update Crew preserving createdAt.
      const created = await httpJson<{ id: string; name: string; presetIds: string[]; createdAt: string }>(url, "/api/crews", {
        method: "PUT",
        body: JSON.stringify({ name: "Release v1", description: "Initial", presetIds: [p1.body.id], projectId: project.id }),
      });
      expect(created.status).toBe(200);
      const updated = await httpJson<{ id: string; name: string; presetIds: string[]; createdAt: string }>(url, "/api/crews", {
        method: "PUT",
        body: JSON.stringify({ id: created.body.id, name: "Release v2", description: "Updated", presetIds: [p1.body.id, p2.body.id], projectId: project.id }),
      });
      expect(updated.status).toBe(200);
      expect(updated.body.name).toBe("Release v2");
      expect(updated.body.presetIds).toEqual([p1.body.id, p2.body.id]);
      expect(updated.body.createdAt).toBe(created.body.createdAt);

      // Launch a thread referencing this Crew so an in-flight Run / accepted input exists.
      const launch = await httpJson(url, "/api/threads/launch", {
        method: "POST",
        body: JSON.stringify({
          threadId: "crew-delete-parent",
          commandId: "launch-crew",
          prompt: "@Release v2 check",
          promptFragments: [{ kind: "crew", crewId: created.body.id, label: "Release v2" }, { kind: "text", text: " check" }],
          executionMentions: [{ kind: "crew", crewId: created.body.id }],
          binding: { projectId: project.id, worktreeId: null },
          selection: target,
          policy: { runtimeMode: "auto" },
        }),
      });
      expect(launch.status).toBe(200);
      await Effect.runPromise(Queue.take(provider.started));

      // DELETE Crew succeeds and removes it from catalog/getCrew, while repeat DELETE returns 404 Crew:NotFound.
      const deleted = await httpJson<{ crewId: string }>(url, `/api/crews/${created.body.id}`, { method: "DELETE" });
      expect(deleted.status).toBe(200);
      expect(deleted.body.crewId).toBe(created.body.id);

      const deletedAgain = await httpJson<{ error: { code: string } }>(url, `/api/crews/${created.body.id}`, { method: "DELETE" });
      expect(deletedAgain.status).toBe(404);
      expect(deletedAgain.body.error.code).toBe("Crew:NotFound");

      const getDeleted = await httpJson<{ error: { code: string } }>(url, `/api/crews/${created.body.id}?projectId=${encodeURIComponent(project.id)}`);
      expect(getDeleted.status).toBe(404);
      expect(getDeleted.body.error.code).toBe("Crew:NotFound");

      const catalogAfterDelete = await httpJson<{ crews: { id: string }[] }>(url, `/api/presets/catalog?projectId=${encodeURIComponent(project.id)}`);
      expect(catalogAfterDelete.status).toBe(200);
      expect(catalogAfterDelete.body.crews.map(c => c.id)).not.toContain(created.body.id);

      // Already-launched Run & accepted input stay intact; new sends referencing deleted Crew are rejected cleanly.
      const snap = await httpJson<{ thread: { activeRun: { status: string } | null }; inputs: { id: string }[] }>(url, "/api/threads/crew-delete-parent");
      expect(snap.status).toBe(200);
      expect(snap.body.thread.activeRun?.status).toBe("running");
      expect(snap.body.inputs).toHaveLength(1);

      const sendAfterDelete = await httpJson<{ error: { code: string } }>(url, "/api/threads/crew-delete-parent/send", {
        method: "POST",
        body: JSON.stringify({
          commandId: "send-after-delete",
          prompt: "@Release v2 again",
          promptFragments: [{ kind: "crew", crewId: created.body.id, label: "Release v2" }, { kind: "text", text: " again" }],
          executionMentions: [{ kind: "crew", crewId: created.body.id }],
          selection: target,
          policy: { runtimeMode: "auto" },
        }),
      });
      expect(sendAfterDelete.status).toBe(404);
      expect(sendAfterDelete.body.error.code).toBe("Crew:NotFound");
    } finally {
      rmSync(otherRepo, { recursive: true, force: true });
    }
  }));

  it("allows steering with @file and $skill promptFragments on steer-capable runs while keeping @thread references queued", () => withHost(async ({ url, repo, provider }) => {
    const project = await httpJson<{ id: string }>(url, "/api/projects", {
      method: "POST",
      body: JSON.stringify({ name: "SteerFragments", workspaceRoot: repo }),
    });
    expect(project.status).toBe(200);
    const target = { instanceId: "codex", model: "test" };
    expect((await httpJson(url, "/api/threads/launch", {
      method: "POST",
      body: JSON.stringify({
        threadId: "ref-source",
        commandId: "launch-ref",
        prompt: "Reference source",
        binding: { projectId: project.body.id, worktreeId: null },
        selection: target,
        policy: { runtimeMode: "auto" },
      }),
    })).status).toBe(200);
    const refTurn = await Effect.runPromise(Queue.take(provider.started));
    await provider.completeTurn(refTurn, "ref done");

    expect((await httpJson(url, "/api/threads/launch", {
      method: "POST",
      body: JSON.stringify({
        threadId: "steer-main",
        commandId: "launch-main",
        prompt: "Initial work",
        binding: { projectId: project.body.id, worktreeId: null },
        selection: target,
        policy: { runtimeMode: "auto" },
      }),
    })).status).toBe(200);
    const mainTurn = await Effect.runPromise(Queue.take(provider.started));

    // Wait until the active run transitions to running.
    await waitFor(
      () => httpJson<{ thread: { activeRun: { status: string; runId: string } | null } }>(url, "/api/threads/steer-main"),
      res => res.body.thread.activeRun?.status === "running",
    );

    // @file + $skill promptFragments MUST be eligible to steer an active compatible Run.
    const steerFileSkill = await httpJson<{ kind: string; receipt: { runId: string | null } }>(url, "/api/threads/steer-main/send", {
      method: "POST",
      body: JSON.stringify({
        commandId: "steer-file-skill",
        prompt: "Check @src/index.ts with $review",
        promptFragments: [
          { kind: "text", text: "Check " },
          { kind: "file", path: "src/index.ts", label: "index.ts" },
          { kind: "text", text: " with " },
          { kind: "skill", name: "review" },
        ],
        selection: target,
        policy: { runtimeMode: "auto" },
        deliveryMode: "steer",
      }),
    });
    expect(steerFileSkill.status).toBe(200);
    expect(steerFileSkill.body).toMatchObject({ kind: "accepted", receipt: { runId: mainTurn.runId } });
    expect(provider.steers).toContain("Check @src/index.ts with $review");

    // @thread reference still cannot steer (must queue on auto, reject explicit steer).
    const threadRefFragments = [
      { kind: "text" as const, text: "Read " },
      { kind: "thread" as const, threadId: "ref-source", label: "Reference source" },
    ];
    const threadRefPrompt = serializePromptFragments(threadRefFragments);
    const steerThreadRef = await httpJson<{ error: { code: string } }>(url, "/api/threads/steer-main/send", {
      method: "POST",
      body: JSON.stringify({
        commandId: "steer-thread-ref",
        prompt: threadRefPrompt,
        promptFragments: threadRefFragments,
        selection: target,
        policy: { runtimeMode: "auto" },
        deliveryMode: "steer",
      }),
    });
    expect(steerThreadRef.status).toBe(409);
    expect(steerThreadRef.body.error.code).toBe("Runtime:SteerUnavailable");

    const queueThreadRef = await httpJson<{ kind: string; receipt: { runId: string | null } }>(url, "/api/threads/steer-main/send", {
      method: "POST",
      body: JSON.stringify({
        commandId: "queue-thread-ref",
        prompt: threadRefPrompt,
        promptFragments: threadRefFragments,
        selection: target,
        policy: { runtimeMode: "auto" },
        deliveryMode: "auto",
      }),
    });
    expect(queueThreadRef.status).toBe(200);
    expect(queueThreadRef.body).toMatchObject({ kind: "accepted", receipt: { runId: null } });

    await provider.completeTurn(mainTurn, "done");
  }));
