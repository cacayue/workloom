import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { ProviderAdapter, ProviderSessionEvent } from "@workloom/provider-core";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import { afterEach, describe, expect, it } from "vitest";
import { makeHostStateDbLayer } from "../../persistence/host-state-db.ts";
import { sqliteRuntimeStoresLayer } from "../../persistence/runtime/sqlite-runtime-stores.ts";
import { ProviderRegistry } from "../../providers/provider-registry.ts";
import { makeRuntimeHostLayer, RuntimeHost } from "../runtime-host.ts";
import { runtimePaths } from "../../shared/runtime-paths.ts";
import { createRuntimeExecutionStore } from "../../persistence/runtime/execution-store.ts";
import { createSendCommandStore } from "../../persistence/runtime/runtime-store.ts";
import { HostStateDb } from "../../persistence/host-state-db.ts";
import { createThreadReadStore } from "../../persistence/runtime/thread-read-store.ts";

const migrationsFolder = fileURLToPath(new URL("../../../drizzle/", import.meta.url));

const roots: string[] = [];
afterEach(() => { for (const dir of roots.splice(0)) rmSync(dir, { recursive: true, force: true }); });

function fixture() {
  const root = mkdtempSync(join(tmpdir(), "workloom-restart-"));
  roots.push(root);
  const paths = runtimePaths({ WORKLOOM_HOME: root }, root);
  const dbLayer = makeHostStateDbLayer(paths.dbPath, migrationsFolder);
  const turnStarted = Deferred.makeUnsafe<void>();
  const dispatched: string[] = [];
  const eventQueue = Effect.runSync(Queue.unbounded<ProviderSessionEvent>());
  const adapter: ProviderAdapter = {
    instanceId: "codex",
    driverKind: "codex",
    getCapabilities: () => Effect.succeed({
      supportsResume: true, supportsInterrupt: true, supportsSteer: false,
      supportsRollback: false, supportsFork: false, supportsModelSelection: false,
      supportsUnload: false, supportsEventSubscription: true, supportedRuntimeModes: ["auto"],
    }),
    openSession: () => Effect.succeed({
      instanceId: "codex",
      driverKind: "codex",
      providerSessionId: "ps-1",
      subscribeEvents: () => Effect.succeed({ events: Stream.fromQueue(eventQueue) }),
      ensureThread: () => Effect.succeed("pt-1"),
      resumeThread: () => Effect.void,
      startTurn: input => Effect.gen(function* () {
        dispatched.push(input.runId);
        yield* Deferred.succeed(turnStarted, undefined);
        return "turn";
      }),
      interruptTurn: () => Effect.void,
      respondToRuntimeRequest: () => Effect.void,
      readThreadSnapshot: input => Effect.succeed({
        threadId: input.threadId, providerThreadId: input.providerThreadId, capturedAt: new Date().toISOString(),
        title: "T", latestTurn: null, messages: [], toolCalls: [], pendingRequests: [],
      }),
    }),
  };

  const registryLayer = Layer.succeed(ProviderRegistry, {
    composer: async () => { throw new Error("No composer in recovery"); },
    listSnapshots: Effect.succeed([]),
    refreshOne: () => Effect.succeed([]),
    refreshAll: Effect.succeed([]),
    resolveAdapter: () => Effect.succeed(adapter),
    resolveModel: async () => ({
      selection: { instanceId: "codex", model: "gpt-5.4" },
      supportedRuntimeModes: ["auto"],
    }),
    readHistory: async () => null,
  });


  const stores = sqliteRuntimeStoresLayer.pipe(Layer.provide(dbLayer));
  const host = (enabled: boolean) => makeRuntimeHostLayer(() => {}, async () => root, enabled, undefined, undefined, undefined, paths)
    .pipe(Layer.provide(Layer.merge(stores, registryLayer)));
  const read = () => Effect.runPromise(Effect.map(HostStateDb, db => createThreadReadStore(db).snapshot("t")!).pipe(Effect.provide(dbLayer)));
  const command = { scope: "local", commandId: "launch", threadId: "t", binding: { projectId: null, worktreeId: null }, prompt: "work" };
  const crash = (awaiting: boolean, ancestors = 0) => Effect.runPromise(Effect.map(HostStateDb, db => {
    const at = new Date().toISOString();
    const firstContext = { ...command.binding, checkout: null, selection: { instanceId: "codex", model: "gpt-5.4" },
      policy: { cwd: root, runtimeMode: "auto", interactionMode: "default" } } as const;
    const checkedBinding = { binding: command.binding, project: null, slot: null };
    createSendCommandStore(db).acceptLaunch({ command, payloadFingerprint: "launch", firstContext, checkedBinding, at });
    const exec = createRuntimeExecutionStore(db);
    let claim = exec.claimNext(at)!;
    for (let i = 0; i <= ancestors; i++) {
      const attemptId = "a-" + i;
      const runId = claim.runId;
      expect(exec.recordIntent({ threadId: "t", providerSessionId: "ps", attempt: { id: attemptId, runId,
        instanceId: "codex", providerThreadId: "pt-1", dispatchedAt: at,
        dispatch: { kind: "possiblyDelivered", loss: null }, native: { kind: "unobserved" } } })).toBe(true);
      exec.recordFact({ runId, attemptId, at, fact: { kind: "identified", turnId: "turn", startedAt: at } });
      if (i === ancestors) {
        if (awaiting) exec.setAwaitingRequest!({ runId, awaiting: true });
        return runId;
      }
      const [source] = exec.recoverPreviousProcess(at);
      expect(exec.enqueueRestart(source!, "continue", at, 3, true)).toBe("queued");
      claim = exec.finishPreflight(exec.nextInput()!, { firstContext, binding: checkedBinding }, at)!;
    }
    throw Error("No crash run");
  }).pipe(Effect.provide(dbLayer)));
  return { host, crash, read, command, turnStarted, dispatched };
}

describe("RuntimeHost restart from committed SQLite state", () => {
  it("settles during normal shutdown before the next host opens the file", async () => {
    const f = fixture();
    await Effect.runPromise(Effect.gen(function* () {
      const host = yield* RuntimeHost;
      yield* Effect.promise(() => host.launchThread({ ...f.command, policy: { runtimeMode: "auto" } }));
      yield* Deferred.await(f.turnStarted);
    }).pipe(Effect.provide(f.host(false))));
    const closed = await f.read();
    expect(closed.runs).toMatchObject([{ status: "cancelled" }]);
    await Effect.runPromise(Effect.gen(function* () {
      const host = yield* RuntimeHost;
      const reopened = yield* Effect.promise(() => host.threadRead.snapshot("t"));
      expect(reopened?.runs).toEqual(closed.runs);
      expect(reopened?.inputs).toEqual(closed.inputs);
    }).pipe(Effect.provide(f.host(true))));
    expect(f.dispatched).toHaveLength(1);
  });

  it.each([
    { enabled: false, awaiting: false, ancestors: 0, action: "stop" },
    { enabled: true, awaiting: false, ancestors: 2, action: "restart_auto" },
    { enabled: true, awaiting: false, ancestors: 3, action: "limit" },
    { enabled: true, awaiting: true, ancestors: 0, action: "manual_resume" },
  ])("recovers an unfinished run: $action", async ({ enabled, awaiting, ancestors, action }) => {
    const f = fixture();
    const sourceRunId = await f.crash(awaiting, ancestors);
    expect((await f.read()).runs.find(run => run.id === sourceRunId)?.status).toBe("running");
    await Effect.runPromise(Effect.gen(function* () {
      const host = yield* RuntimeHost;
      const read = () => Effect.promise(f.read);
      const recovered = yield* read();
      expect(recovered.runs.find(run => run.id === sourceRunId)?.status).toBe("cancelled");
      const children = (snap: typeof recovered) => snap.inputs?.filter(i => i.continuation?.sourceRunId === sourceRunId);
      if (action !== "restart_auto") expect(children(recovered)).toEqual([]);
      if (action === "manual_resume") {
        expect(yield* Effect.promise(() => host.resumeThread("t", "manual"))).toMatchObject({ kind: "manual_resume" });
      }
      if (action === "restart_auto" || action === "manual_resume") {
        yield* Deferred.await(f.turnStarted);
        const snap = yield* read();
        expect(children(snap)).toMatchObject([{ continuation: { kind: action } }]);
        expect(f.dispatched).toEqual([snap.runs.find(r => r.inputId === children(snap)![0]!.id)?.id]);
      } else expect(f.dispatched).toEqual([]);
    }).pipe(Effect.provide(f.host(enabled))));
  });
});
