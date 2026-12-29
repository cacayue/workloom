import { DELEGATION_ACTIVE_STATUSES } from "../../shared/ports/delegations.ts";
import type { ProviderAdapter, ProviderSessionEvent } from "@workloom/provider-core";
import { HostStateDb } from "../../persistence/host-state-db.ts";
import { sqliteRuntimeStoresLayer } from "../../persistence/runtime/sqlite-runtime-stores.ts";
import { ProviderRegistry } from "../../providers/provider-registry.ts";
import { runtimePaths } from "../../shared/runtime-paths.ts";
import { makeRuntimeHostLayer, RuntimeHost } from "../runtime-host.ts";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { Deferred, Effect, Fiber, Layer, Queue, Stream } from "effect";
import { it } from "@effect/vitest";
import { expect } from "vitest";
import type { FirstExecutionContext } from "@workloom/contracts";
import { onWriteCommit, openSqliteDatabaseScoped } from "../../persistence/sqlite.ts";
import { createDelegationStore } from "../../persistence/runtime/delegation-store.ts";
import { createWorkspaceStore } from "../../persistence/runtime/workspace-store.ts";
import { createRuntimeExecutionStore } from "../../persistence/runtime/execution-store.ts";
import { createSendCommandStore } from "../../persistence/runtime/runtime-store.ts";
import { createThreadReadStore } from "../../persistence/runtime/thread-read-store.ts";
import { createThreadHistory } from "../../persistence/runtime/thread-history.ts";
import { createOrchestrationFacade } from "../orchestration-facade.ts";
import { createDelegationKernel } from "../delegation-kernel.ts";

const at = "2026-12-13T01:00:00.000Z";
const later = "2026-12-13T01:01:00.000Z";
const migrationsFolder = fileURLToPath(new URL("../../../drizzle/", import.meta.url));
const binding = { projectId: null, worktreeId: null };
const checkedBinding = { binding, project: null, slot: null };

const makeFixture = (writable: boolean) => Effect.gen(function* () {
  const cwd = mkdtempSync(join(tmpdir(), "delegation-race-"));
  yield* Effect.addFinalizer(() => Effect.sync(() => rmSync(cwd, { recursive: true, force: true })));
  const options = { dbPath: join(cwd, "host.db"), migrationsFolder, busyTimeoutMs: 0 };
  const db = yield* openSqliteDatabaseScoped(options);
  const second = yield* openSqliteDatabaseScoped(options);
  const store = createDelegationStore(db);
  const peer = createDelegationStore(second);
  const exec = createRuntimeExecutionStore(db);
  const context: FirstExecutionContext = { ...binding, checkout: null,
    selection: { instanceId: "codex-default", model: "gpt-5.3-codex" },
    policy: { cwd, runtimeMode: "read-only", maxRuntimeMode: "read-only", interactionMode: "default" } };
  const parentContext: FirstExecutionContext = writable ? { ...context, policy: {
    ...context.policy, runtimeMode: "auto", maxRuntimeMode: "auto" } } : context;
  const parentThreadId = "parent";
  const launch = createSendCommandStore(db).acceptLaunch({ at, payloadFingerprint: "parent",
    command: { scope: "local", commandId: "launch", threadId: parentThreadId, binding, prompt: "review" },
    checkedBinding, firstContext: parentContext });
  if (launch.kind !== "accepted" || !launch.receipt.runId) throw new Error("parent launch failed");
  const parentRunId = launch.receipt.runId;
  function start(claim = exec.claimNext(at)!) {
    const { runId, threadId } = claim;
    const attemptId = "attempt-" + runId;
    expect(exec.recordIntent({ threadId, providerSessionId: "session", attempt: { id: attemptId, runId,
      instanceId: context.selection.instanceId, providerThreadId: "native-" + threadId, dispatchedAt: at,
      dispatch: { kind: "possiblyDelivered", loss: null }, native: { kind: "unobserved" } } })).toBe(true);
    exec.recordFact({ runId, attemptId, at, fact: { kind: "identified", turnId: "turn", startedAt: at } });
    return { runId, attemptId };
  }
  const parent = start();
  function admit(requestKey = "request") {
    return store.admit({ parentThreadId, parentRunId, requestKey, payloadHash: requestKey,
      prompt: "read", requestedTarget: context.selection, firstContext: context, at }).delegation;
  }
  function complete(target: typeof parent) {
    exec.recordFact({ ...target, at: later, fact: { kind: "terminal", turnId: "turn", startedAt: at,
      observedAt: later, endedAt: later, outcome: "completed" } });
  }
  const pointers = () => second.$client.prepare("SELECT * FROM thread_inputs WHERE source_kind='delegation_result'").all();
  return { db, second, store, peer, exec, parent, admit, start, complete, pointers, cwd, context, parentContext };
});

const fixture = makeFixture(false);

it.live("serializes claimed writers across connections, bypasses them for readers", () =>
  Effect.scoped(Effect.gen(function* () {
    const { store, second, exec, parent, start, complete, context, parentContext, cwd } = yield* makeFixture(true);
    const peer = createRuntimeExecutionStore(second);
    const enqueue = (requestKey: string, runtimeMode: "read-only" | "auto") => store.admit({
      parentThreadId: "parent", parentRunId: parent.runId, requestKey, payloadHash: requestKey, prompt: requestKey,
      requestedTarget: context.selection, firstContext: runtimeMode === "read-only" ? context : parentContext,
      at, maxActiveSlots: 4,
    }).delegation;
    enqueue("write1", "auto");
    enqueue("write2", "auto");
    expect(peer.claimNext(at)).toBeNull();
    const readers = [enqueue("read1", "read-only"), enqueue("read2", "read-only")];
    const a = start();
    const b = start();
    expect(readers.map(row => row.boundRunId)).toEqual(expect.arrayContaining([a.runId, b.runId]));
    complete(parent);
    const writer = start();
    expect(peer.claimNext(at)).toBeNull();
    writeFileSync(join(cwd, "changed.ts"), "export const n = 1;");
    for (const target of [writer, a]) {
      complete(target);
      const row = store.listByParent("parent").find(item => item.boundRunId === target.runId);
      expect(row).toMatchObject({ status: "completed" });
    }
    expect(peer.claimNext(later)?.firstContext.policy.runtimeMode).toBe("auto");
    expect(exec.claimNext(later)).toBeNull();
  })));

it.effect("locks follow-ups to the original write policy and defers parent preflight until release", () => Effect.gen(function* () {
  const { db, store, exec, parent, complete, start, context, parentContext, pointers } = yield* makeFixture(true);
  const child = store.admit({ parentThreadId: "parent", parentRunId: parent.runId, requestKey: "write",
    payloadHash: "write", prompt: "write", requestedTarget: context.selection, firstContext: parentContext,
    at }).delegation;
  complete(parent);
  complete(start());
  expect(pointers()[0]?.prompt).toContain("[auto]");
  const send = (firstContext: FirstExecutionContext) => createSendCommandStore(db).accept({
    command: { scope: "local", commandId: "follow", threadId: child.childThreadId, prompt: "repair" },
    followUp: { parentThreadId: "parent", parentRunId: parent.runId },
    payloadFingerprint: "follow", firstContext, at: later,
  });
  expect(() => send(context)).toThrow("Runtime:PolicyNotAllowed");
  expect(send(parentContext).kind).toBe("accepted");
  expect(store.listByParent("parent").find(row => row.followUpInputId)?.runtimeMode).toBe("auto");
  const follow = start();
  const head = exec.nextInput()!;
  expect(exec.finishPreflight(head, { firstContext: parentContext, binding: checkedBinding }, later)).toBeNull();
  expect(exec.nextInput()).toBeNull();
  expect(exec.claimNext(later)).toBeNull();
  complete(follow);
  expect(exec.claimNext(later)?.inputId).toBe(head.id);
}));

it.effect("cancel wins while a successful terminal callback is held; only audit survives", () => Effect.gen(function* () {
  const { db, peer, store, admit, start, complete, pointers } = yield* fixture;
  const child = admit();
  const target = start();
  const ready = yield* Deferred.make<void>();
  const release = yield* Deferred.make<void>();
  const late = yield* Effect.forkChild(Effect.gen(function* () {
    yield* Deferred.succeed(ready, undefined);
    yield* Deferred.await(release);
    complete(target);
  }));
  yield* Deferred.await(ready);
  expect(peer.cancelDelegationCas(child.id, at)?.cleanupState).toBe("pending");
  yield* Deferred.succeed(release, undefined);
  yield* Fiber.join(late);
  expect(store.getById(child.id)).toMatchObject({ status: "cancelled", resultRefJson: null });
  expect(db.$client.prepare("SELECT event_kind FROM delegation_audit_events").get()?.event_kind).toBe("late_settlement");
  expect(pointers()).toHaveLength(0);
}));

it.effect("all active states release the slot before another connection acquires the cleanup lock", () => Effect.gen(function* () {
  const { db, second, store, peer, admit, pointers } = yield* fixture;
  const kernel = createDelegationKernel(store, () => later, async child => {
    second.$client.exec("BEGIN IMMEDIATE; COMMIT");
    expect(peer.getById(child.id)?.cleanupState).toBe("pending");
    expect(peer.hasActiveDelegations("parent")).toBe(false);
  }, () => {});
  for (const status of DELEGATION_ACTIVE_STATUSES) {
    const child = admit(status);
    db.$client.prepare("UPDATE delegations SET status=? WHERE id=?").run(status, child.id);
    const result = yield* Effect.promise(() => kernel.cancel(child.id));
    expect(result).toMatchObject({ status: "cancelled", cleanupState: "done" });
    expect(db.$client.prepare("SELECT status FROM thread_inputs WHERE thread_id=?").get(child.childThreadId)?.status).toBe("cancelled");
  }
  expect(pointers()).toHaveLength(0);
}));

it.effect("rollback, queue-only delivery during approval, exact reread and successful consumption", () => Effect.gen(function* () {
  const { db, store, peer, exec, parent, admit, start, complete, pointers, context } = yield* fixture;
  const child = admit();
  const target = start();
  const key = { delegationId: child.id, boundRunId: target.runId, boundAttemptId: target.attemptId };
  exec.setAwaitingRequest!({ runId: parent.runId, awaiting: true, at });
  exec.setAwaitingRequest!({ runId: target.runId, awaiting: true, at });
  expect(store.getById(child.id)?.status).toBe("blocked");
  expect(store.hasActiveDelegations("parent")).toBe(true);
  exec.setAwaitingRequest!({ runId: target.runId, awaiting: false, at });
  expect(store.getById(child.id)?.status).toBe("running");
  db.$client.exec("CREATE TRIGGER fail_notice BEFORE INSERT ON thread_inputs BEGIN SELECT RAISE(ABORT, 'stop'); END");
  expect(() => complete(target)).toThrow();
  expect(peer.getById(child.id)?.status).toBe("running");
  expect(pointers()).toHaveLength(0);
  db.$client.exec("DROP TRIGGER fail_notice");
  complete(target);
  expect(pointers()).toMatchObject([{ status: "queued", delivery_mode: "queue", target_run_id: null }]);
  expect(exec.nextInput()).toBeNull();
  expect(() => exec.mutateInput("parent", String(pointers()[0]!.id), { kind: "promote_to_steer" }, parent.runId, later)).toThrow();
  const settled = peer.getById(child.id);
  expect(settled?.status).toBe("completed");
  expect(JSON.parse(settled!.resultRefJson!)).toMatchObject(key);
  expect(store.readDelegationResult({ ...key, boundAttemptId: "different" }, at, parent.runId)).toBeNull();
  expect(store.readDelegationResult({ ...key, boundRunId: parent.runId }, at, parent.runId)).toBeNull();
  expect(store.getById(child.id)?.consumedAt).toBeNull();
  complete(parent);
  expect(store.markDelegationConsumed(key, parent.runId, later)).toBe(false);
  const claim = start(exec.finishPreflight(exec.nextInput()!, { firstContext: context, binding: checkedBinding }, later)!);
  expect(store.readDelegationResult(key, at, claim.runId)).toEqual(peer.readDelegationResult(key, later, claim.runId));
  complete(claim);
  expect(store.getById(child.id)?.consumedByRunId).toBe(claim.runId);
  store.recoverDelegations(later);
  expect(pointers()).toHaveLength(1);
}));

it.effect("unexpected process exit is not cancellation; repair missing pointer only once", () => Effect.gen(function* () {
  const { db, store, exec, admit, start, pointers } = yield* fixture;
  const child = admit();
  exec.recordFact({ ...start(), at: later, fact: { kind: "possiblyDelivered", loss: { at: later, reason: "streamLost" } } });
  expect(store.getById(child.id)).toMatchObject({ status: "child_exited", cleanupState: "none" });
  db.$client.exec("UPDATE delegations SET notified_input_id=NULL; DELETE FROM thread_inputs WHERE source_kind='delegation_result'");
  store.recoverDelegations(later);
  store.recoverDelegations(later);
  expect(pointers()).toHaveLength(1);
}));

it.effect("restart retries pending cleanup only after prior processes exit and never resumes cancelled work", () => Effect.gen(function* () {
  const { store, exec, admit, start, cwd, pointers } = yield* fixture;
  const cancelled = admit("cancelled");
  start();
  store.cancelDelegationCas(cancelled.id, at);
  const active = admit("resume");
  start();
  const skipped = admit("skip");
  start();
  const sources = exec.recoverPreviousProcess(later);
  for (const source of sources) {
    const enabled = source.threadId !== skipped.childThreadId && source.threadId !== "parent";
    const outcome = exec.enqueueRestart(source, "continue", at, 3, enabled);
    expect(outcome).toBe(source.threadId === active.childThreadId ? "queued" : "skipped");
  }
  let cleaned = 0;
  const kernel = createDelegationKernel(store, () => later, async () => { cleaned++; }, () => {});
  yield* Effect.promise(() => kernel.recover(new Set([cwd])));
  expect(cleaned).toBe(0);
  yield* Effect.promise(() => kernel.recover(new Set()));
  yield* Effect.promise(() => kernel.recover(new Set()));
  expect(cleaned).toBe(1);
  expect(store.getById(active.id)?.status).toBe("awaiting_restart_continuation");
  expect(store.getById(skipped.id)?.status).toBe("interrupted");
  expect(pointers()).toHaveLength(1);
  yield* Effect.promise(() => kernel.cancel(active.id));
  expect(exec.nextInput()?.threadId).toBe("parent");
}));

it.live("Host leaves the child running on parent Stop and closes only the explicitly cancelled child's scope", () => Effect.scoped(Effect.gen(function* () {
  const { db, second, store, context, cwd } = yield* fixture;
  const closed: string[] = [];
  const interrupted: string[] = [];
  const adapter: ProviderAdapter = {
    instanceId: context.selection.instanceId, driverKind: "codex",
    getCapabilities: () => Effect.succeed({
      supportsResume: true, supportsInterrupt: true, supportsSteer: false,
      supportsRollback: false, supportsFork: false, supportsModelSelection: false,
      supportsUnload: false, supportsEventSubscription: true, supportedRuntimeModes: ["read-only"], canEnforceReadOnly: true,
    }),
    openSession: input => Effect.gen(function* () {
      expect(input.policy.runtimeMode).toBe("read-only");
      const events = yield* Queue.unbounded<ProviderSessionEvent>();
      let owner = "";
      yield* Effect.addFinalizer(() => Effect.sync(() => {
        second.$client.exec("BEGIN IMMEDIATE; COMMIT");
        closed.push(owner);
      }));
      return {
        instanceId: context.selection.instanceId, driverKind: "codex" as const, providerSessionId: "session",
        subscribeEvents: () => Effect.succeed({ events: Stream.fromQueue(events) }),
        ensureThread: ({ threadId }) => Effect.succeed("native-" + threadId),
        resumeThread: () => Effect.void,
        startTurn: turn => Effect.gen(function* () {
          owner = turn.threadId;
          yield* Queue.offer(events, { ...turn, providerSessionId: "session", providerTurnId: "turn", at, startedAt: at, type: "turn.started" });
          return "turn";
        }),
        interruptTurn: () => Effect.sync(() => { interrupted.push(owner); }),
        respondToRuntimeRequest: () => Effect.void,
        readThreadSnapshot: arg => Effect.succeed({ ...arg, capturedAt: at, title: "Review",
          latestTurn: null, messages: [], toolCalls: [], pendingRequests: [] }),
      };
    }),
  };
  const registry = Layer.succeed(ProviderRegistry, {
    composer: async () => { throw new Error("unexpected composer"); },
    listSnapshots: Effect.succeed([]), refreshOne: () => Effect.succeed([]), refreshAll: Effect.succeed([]),
    resolveAdapter: () => Effect.succeed(adapter),
    resolveModel: async () => ({ selection: context.selection, supportedRuntimeModes: ["read-only"] }),
    readHistory: async () => null,
  });
  const stores = sqliteRuntimeStoresLayer.pipe(Layer.provide(Layer.succeed(HostStateDb, db)));
  const layer = makeRuntimeHostLayer(() => {}, async () => cwd, false, undefined, undefined, undefined,
    runtimePaths({ WORKLOOM_HOME: cwd }, cwd)).pipe(Layer.provide(Layer.merge(stores, registry)));
  const running = yield* Queue.unbounded<string>();
  const seen = new Set<string>();
  const unsubscribe = onWriteCommit(db.$client, () => {
    for (const row of second.$client.prepare("SELECT run_id FROM attempts WHERE native_started_at IS NOT NULL").all()) {
      const id = String(row.run_id);
      if (!seen.has(id)) {
        seen.add(id);
        Queue.offerUnsafe(running, id);
      }
    }
  });
  yield* Effect.addFinalizer(() => Effect.sync(() => { unsubscribe(); }));
  seen.add(String(db.$client.prepare("SELECT id FROM runs").get()!.id));
  yield* Effect.gen(function* () {
    const host = yield* RuntimeHost;
    const parentThreadId = "live-parent";
    yield* Effect.promise(() => host.launchThread({ scope: "local", commandId: "live", threadId: parentThreadId,
      binding, prompt: "review", policy: { runtimeMode: "read-only" } }));
    const parentRunId = yield* Queue.take(running);
    const { delegation } = host.delegationKernel.admit({ parentThreadId, parentRunId, requestKey: "live",
      payloadHash: "live", requestedTarget: context.selection, prompt: "read", firstContext: context, at });
    expect(yield* Queue.take(running)).toBe(delegation.boundRunId);
    yield* Effect.promise(() => host.cancelRun(parentThreadId, parentRunId));
    expect(store.getById(delegation.id)?.status).toBe("running");
    expect(closed).toEqual([]);
    const result = yield* Effect.promise(() => host.delegationKernel.cancel(delegation.id));
    expect(result?.cleanupState).toBe("done");
    expect(interrupted).toEqual([parentThreadId, delegation.childThreadId]);
    expect(closed).toEqual([delegation.childThreadId]);
  }).pipe(Effect.provide(layer));
})));

it.effect("a late result withdraws an unclaimed restart but cannot settle a rebound Run", () => Effect.gen(function* () {
  const { db, store, exec, admit, start, complete, context, pointers } = yield* fixture;
  const first = admit("late");
  const a = start();
  const second = admit("rebound");
  const b = start();
  for (const source of exec.recoverPreviousProcess(later)) {
    if (source.threadId !== "parent") expect(exec.enqueueRestart(source, "continue", at, 3, true)).toBe("queued");
  }
  db.$client.exec("UPDATE threads SET queue_state='paused', queue_pause_reason='user_stop' WHERE id='parent'");
  complete(a);
  expect(store.getById(first.id)?.status).toBe("completed");
  const continuation = exec.nextInput()!;
  expect(continuation.threadId).toBe(second.childThreadId);
  const claim = exec.finishPreflight(continuation, { firstContext: context, binding: checkedBinding }, later)!;
  complete(b);
  expect(store.getById(second.id)).toMatchObject({ status: "recovering", boundRunId: claim.runId, boundAttemptId: null });
  const childThreadId = second.childThreadId;
  const detail = store.projectMemberDetail("parent", childThreadId)!.detail;
  expect(detail.member.corrections).toEqual([]);
  const initial = detail.runs.find(run => run.runId === b.runId)!;
  const history = createThreadHistory(db);
  expect(history.expand(childThreadId, initial.inputId)?.first).toMatchObject({
    sourceKind: "delegation", delegationId: second.id,
  });
  expect(history.expand(childThreadId, continuation.id)?.first.sourceKind).toBe("continuation");
  const correction = createSendCommandStore(db).accept({
    command: { scope: "local", commandId: "fix", threadId: childThreadId, prompt: "change scope", deliveryMode: "queue" },
    followUp: { parentThreadId: "parent", parentRunId: second.parentRunId },
    payloadFingerprint: "fix", firstContext: context, at: later,
  });
  expect(correction.kind).toBe("accepted");
  expect(store.projectMembers({ parentThreadId: "parent", childThreadId })?.directory.members[0]?.corrections)
    .toMatchObject([{ promptSummary: "change scope" }]);
  expect(pointers()).toHaveLength(1);
}));

it.effect("coalesces results across connections, withdraws only one member and confirms only this Run's reads", () => Effect.gen(function* () {
  const { db, store, peer, exec, parent, admit, start, complete, pointers, context } = yield* fixture;
  const tasks = ["one", "two", "three"].map(name => {
    const child = admit(name);
    const attempt = start();
    complete(attempt);
    return { delegationId: child.id, boundRunId: attempt.runId, boundAttemptId: attempt.attemptId };
  });
  expect(pointers()).toHaveLength(1);
  expect(JSON.parse(String(pointers()[0]!.delegation_meta_json))).toEqual(expect.arrayContaining(tasks));
  peer.cancelDelegationCas(tasks[1]!.delegationId, later);
  expect(pointers()[0]).toMatchObject({ status: "queued" });
  expect(pointers()[0]!.prompt).not.toContain("d2");
  complete(parent);
  const input = exec.nextInput()!;
  expect(input).toMatchObject({ delegationResults: expect.arrayContaining([tasks[0], tasks[2]]) });
  const reader = start(exec.finishPreflight(input, { firstContext: context, binding: checkedBinding }, later)!);
  const { runId } = reader;
  store.readDelegationResult(tasks[0]!, later, runId);
  complete(reader);
  expect(peer.getById(tasks[0]!.delegationId)?.consumedByRunId).toBe(runId);
  expect(peer.getById(tasks[2]!.delegationId)?.consumedAt).toBeNull();
  expect(store.markDelegationConsumed(tasks[2]!, runId, later)).toBe(false);
  expect(db.$client.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
}));

it.effect("an interrupted reader must reread on a later Run before it can confirm", () => Effect.gen(function* () {
  const { db, store, exec, parent, admit, start, complete, context } = yield* fixture;
  const child = admit();
  const target = start();
  complete(target);
  const key = { delegationId: child.id, boundRunId: target.runId, boundAttemptId: target.attemptId };
  store.readDelegationResult(key, later, parent.runId);
  exec.recordFact({ ...parent, at: later, fact: { kind: "terminal", turnId: "turn", startedAt: at,
    observedAt: later, endedAt: later, outcome: "interrupted" } });
  expect(store.getById(child.id)?.consumedAt).toBeNull();
  const input = exec.nextInput()!;
  expect(db.$client.prepare("SELECT json_extract(payload_json, '$.delegation.consumptionState') AS state FROM thread_events WHERE event_type='delegationUpdated' ORDER BY seq DESC LIMIT 1").get()?.state)
    .toBe("interrupted_rereadable");
  complete(start(exec.finishPreflight(input, { firstContext: context, binding: checkedBinding }, later)!));
  expect(store.getById(child.id)?.consumedAt).toBeNull();
  const next = admit("next");
  complete(start());
  expect(store.getById(next.id)?.notifiedInputId).not.toBe(input.id);
  const reader = start(exec.finishPreflight(exec.nextInput()!, { firstContext: context, binding: checkedBinding }, later)!);
  store.readDelegationResult(key, later, reader.runId);
  complete(reader);
  expect(store.getById(child.id)?.consumedByRunId).toBe(reader.runId);
}));

it.effect("deletes a batch member independently, archives active work and removes the entire tree without FK leaks", () => Effect.gen(function* () {
  const { db, store, parent, admit, start, complete, pointers } = yield* fixture;
  const workspace = createWorkspaceStore(db);
  const cleaned: string[] = [];
  const kernel = createDelegationKernel(store, () => later, async task => { cleaned.push(task.id); }, () => {});
  const first = admit("one");
  complete(start());
  const second = admit("two");
  complete(start());
  const third = admit("three");
  start();
  const remove = (id: string) => Effect.promise(async () => {
    workspace.prepareDelete(id, later);
    await kernel.cancelForThread(id, true);
    workspace.deleteThread(id);
    expect(db.$client.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
  });
  yield* remove(first.childThreadId);
  expect(store.getById(first.id)).toBeNull();
  expect(JSON.parse(String(pointers()[0]!.delegation_meta_json))).toMatchObject([{ delegationId: second.id }]);
  expect(pointers()[0]!.status).toBe("queued");
  expect(store.getById(third.id)?.status).toBe("running");
  yield* remove(second.childThreadId);
  expect(pointers()[0]!.status).toBe("cancelled");
  complete(parent);
  workspace.archive("parent", later);
  yield* Effect.promise(() => kernel.cancelForThread("parent", false));
  expect(cleaned).toEqual([third.id]);
  expect(store.getById(third.id)).toMatchObject({ status: "cancelled", cleanupState: "done" });
  expect(db.$client.prepare("SELECT id FROM attempts WHERE native_outcome IS NULL AND lost_at IS NULL").all()).toEqual([]);
  expect(db.$client.prepare("SELECT id FROM runs WHERE status IN ('queued','running')").all()).toEqual([]);
  expect(db.$client.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
  workspace.restore("parent", later);
  const last = admit("last");
  start();
  yield* remove("parent");
  expect(cleaned).toEqual([third.id, last.id]);
  for (const table of ["threads", "delegations", "delegation_audit_events", "thread_inputs", "runs", "attempts",
    "thread_events", "thread_provider_bindings", "command_receipts"])
    expect(db.$client.prepare("SELECT * FROM " + table).all()).toEqual([]);
}));

it.effect("drops a redundant queued wake when the current parent already delivered the result", () => Effect.gen(function* () {
  const { store, exec, parent, admit, start, complete, pointers } = yield* fixture;
  const child = admit();
  const target = start();
  complete(target);
  store.readDelegationResult({ delegationId: child.id, boundRunId: target.runId,
    boundAttemptId: target.attemptId }, later, parent.runId);
  complete(parent);
  expect(store.getById(child.id)?.consumedByRunId).toBe(parent.runId);
  expect(pointers()[0]!.status).toBe("cancelled");
  expect(exec.nextInput()).toBeNull();
}));

const attemptScenarios = ["notSent", "ackLost", "historical failure", "confirmed success", "CAS loser"] as const;
const checkActualTarget = (scenario: typeof attemptScenarios[number]) => Effect.gen(function* () {
  const { db, store, peer, exec, parent, context } = yield* fixture;
  const readStore = createThreadReadStore(db);
  const history = createThreadHistory(db);
  const kernel = createDelegationKernel(store, () => later, async () => {}, () => {});
  const facade = createOrchestrationFacade({
    kernel,
    store,
    readStore,
    authorize: async () => {},
    providers: {
      listSnapshots: Effect.succeed([]),
      resolveAdapter: () => Effect.die("unused"),
      resolveModel: async () => ({ selection: context.selection, supportedRuntimeModes: ["read-only"] }),
    },
    readBody: async () => "verified report",
    now: () => later,
  });

  const presetSource = { presetId: "preset-amber", presetName: "Amber", presetUpdatedAt: at };
  const admitWithPreset = (requestKey: string) => store.admit({
    parentThreadId: "parent",
    parentRunId: parent.runId,
    requestKey,
    payloadHash: requestKey,
    prompt: "inspect $method-skill",
    requestedTarget: context.selection,
    requestedRuntimeMode: "read-only",
    presetId: presetSource.presetId,
    presetSource,
    selectedSkills: [{ name: "method-skill", source: "preset" }],
    firstContext: context,
    at,
    maxActiveSlots: 6,
  }).delegation;

  if (scenario === "notSent") {
    // 1) notSent before start (Attempt unobserved): actualTarget/actualRuntimeMode must remain absent while requested fields stay intact.
    const notSentChild = admitWithPreset("not-sent");
    const notSentClaim = exec.claimNext(at)!;
    const notSentAttemptId = "attempt-notsent";
    expect(exec.recordIntent({
      threadId: notSentChild.childThreadId,
      providerSessionId: "ps-1",
      attempt: {
        id: notSentAttemptId,
        runId: notSentClaim.runId,
        instanceId: context.selection.instanceId,
        providerThreadId: "native-" + notSentChild.childThreadId,
        dispatchedAt: at,
        dispatch: { kind: "possiblyDelivered", loss: null },
        native: { kind: "unobserved" },
      },
    })).toBe(true);
    // While only possiblyDelivered & unobserved, actualTarget must NOT be claimed yet.
    expect(store.getById(notSentChild.id)).toMatchObject({
      actualTarget: null,
      adoption: { requestedTarget: context.selection, actualTarget: null, requestedRuntimeMode: "read-only" },
    });
    expect(store.getById(notSentChild.id)?.adoption?.actualRuntimeMode).toBeUndefined();

    exec.recordFact({
      runId: notSentClaim.runId,
      attemptId: notSentAttemptId,
      at: later,
      fact: { kind: "notSent", at: later, error: { code: "Runtime:DispatchFailed:codex.session_error", message: "before start" } },
    });

    const settledNotSent = store.getById(notSentChild.id)!;
    expect(settledNotSent).toMatchObject({
      status: "failed",
      actualTarget: null,
      errorCode: "Runtime:DispatchFailed:codex.session_error",
      adoption: {
        requestedTarget: context.selection,
        actualTarget: null,
        requestedRuntimeMode: "read-only",
        presetSource,
        skills: [{ name: "method-skill", selected: true, source: "preset", status: "unknown" }],
      },
    });
    expect(settledNotSent.adoption?.actualRuntimeMode).toBeUndefined();

    const notSentRead = yield* Effect.promise(() => facade.readResult("parent", { handle: settledNotSent.shortHandle }, "readonly_view"));
    expect(notSentRead.adoption?.actualTarget).toBeNull();
    expect(notSentRead.adoption?.actualRuntimeMode).toBeUndefined();
    expect(notSentRead.adoption?.requestedTarget).toEqual(context.selection);
    expect(notSentRead.adoption?.requestedRuntimeMode).toBe("read-only");

    const parentSnap = readStore.snapshot("parent")!;
    expect(parentSnap.delegations?.items.find(i => i.id === notSentChild.id)).toMatchObject({
      actualTarget: null,
      adoption: { requestedTarget: context.selection, actualTarget: null, requestedRuntimeMode: "read-only" },
    });
    const childSnap = readStore.snapshot(notSentChild.childThreadId)!;
    expect(childSnap.runs[0]).toMatchObject({ status: "failed" });
    expect(childSnap.systemMarkers?.some(m => m.marker.markerKind === "delegation_adoption_settled")).toBe(false);
    expect(store.getById(notSentChild.id)?.adoption).toMatchObject({
      requestedTarget: context.selection,
      actualTarget: null,
      requestedRuntimeMode: "read-only",
    });
    const childRound = history.expand(notSentChild.childThreadId, childSnap.inputs![0]!.id)!;
    expect(childRound.first.delivery).toBe("notSent");
    expect(childRound.adoption).toBeUndefined();

    return;
  }
  if (scenario === "ackLost") {
    // 2) Unobserved ackLost (possiblyDelivered with loss, native unobserved) must NOT claim actual adoption.
    const ackLostChild = admitWithPreset("ack-lost");
    const ackLostClaim = exec.claimNext(at)!;
    const ackLostAttemptId = "attempt-acklost";
    expect(exec.recordIntent({
      threadId: ackLostChild.childThreadId,
      providerSessionId: "ps-2",
      attempt: {
        id: ackLostAttemptId,
        runId: ackLostClaim.runId,
        instanceId: context.selection.instanceId,
        providerThreadId: "native-" + ackLostChild.childThreadId,
        dispatchedAt: at,
        dispatch: { kind: "possiblyDelivered", loss: null },
        native: { kind: "unobserved" },
      },
    })).toBe(true);
    exec.recordFact({
      runId: ackLostClaim.runId,
      attemptId: ackLostAttemptId,
      at: later,
      fact: { kind: "possiblyDelivered", loss: { at: later, reason: "ackLost" } },
    });
    const settledAckLost = store.getById(ackLostChild.id)!;
    expect(settledAckLost.actualTarget).toBeNull();
    expect(settledAckLost.adoption?.actualTarget).toBeNull();
    expect(settledAckLost.adoption?.actualRuntimeMode).toBeUndefined();

    return;
  }
  if (scenario === "historical failure") {
    // 3) Multiple attempts on the same Run: an older possiblyDelivered attempt must not poison a current notSent attempt,
    //    and an older notSent attempt must not block a confirmed completed current attempt.
    const multiFailChild = admitWithPreset("multi-fail");
    const multiFailClaim = exec.claimNext(at)!;
    expect(exec.recordIntent({
      threadId: multiFailChild.childThreadId,
      providerSessionId: "ps-old",
      attempt: {
        id: "attempt-old-pd",
        runId: multiFailClaim.runId,
        instanceId: context.selection.instanceId,
        providerThreadId: "native-" + multiFailChild.childThreadId,
        dispatchedAt: "2026-12-13T00:59:00.000Z",
        dispatch: { kind: "possiblyDelivered", loss: null },
        native: { kind: "unobserved" },
      },
    })).toBe(true);
    db.$client.prepare(`INSERT INTO attempts (id, run_id, instance_id, dispatched_at, dispatch_kind, provider_thread_id, provider_session_id)
      VALUES (?, ?, ?, ?, 'possiblyDelivered', ?, 'ps-new')`)
      .run("attempt-new-notsent", multiFailClaim.runId, context.selection.instanceId, at, "native-" + multiFailChild.childThreadId);
    db.$client.prepare("UPDATE delegations SET bound_attempt_id = ? WHERE id = ?").run("attempt-new-notsent", multiFailChild.id);
    exec.recordFact({
      runId: multiFailClaim.runId,
      attemptId: "attempt-new-notsent",
      at: later,
      fact: { kind: "notSent", at: later, error: { code: "Runtime:DispatchFailed:before_start", message: "before start" } },
    });
    expect(store.getById(multiFailChild.id)?.adoption?.actualTarget).toBeNull();
    expect(store.getById(multiFailChild.id)?.adoption?.actualRuntimeMode).toBeUndefined();

    return;
  }
  if (scenario === "confirmed success") {
    const successChild = admitWithPreset("confirmed-success");
    const successClaim = exec.claimNext(at)!;
    db.$client.prepare(`INSERT INTO attempts (id, run_id, instance_id, dispatched_at, dispatch_kind, dispatch_decided_at, dispatch_error_code, dispatch_error_message, provider_thread_id, provider_session_id)
      VALUES (?, ?, ?, ?, 'notSent', ?, 'Runtime:DispatchFailed', 'old fail', ?, 'ps-old')`)
      .run("attempt-old-ns", successClaim.runId, context.selection.instanceId, "2026-12-13T00:59:00.000Z", "2026-12-13T00:59:01.000Z", "native-" + successChild.childThreadId);
    db.$client.prepare(`INSERT INTO attempts (id, run_id, instance_id, dispatched_at, dispatch_kind, provider_thread_id, provider_session_id)
      VALUES (?, ?, ?, ?, 'possiblyDelivered', ?, 'ps-ok')`)
      .run("attempt-ok", successClaim.runId, context.selection.instanceId, at, "native-" + successChild.childThreadId);
    db.$client.prepare("UPDATE delegations SET status = 'starting', bound_attempt_id = ? WHERE id = ?").run("attempt-ok", successChild.id);
    exec.recordFact({ runId: successClaim.runId, attemptId: "attempt-ok", at, fact: { kind: "identified", turnId: "turn-ok", startedAt: at } });
    expect(store.getById(successChild.id)?.actualTarget).toEqual(context.selection);
    exec.recordFact({
      runId: successClaim.runId,
      attemptId: "attempt-ok",
      at: later,
      fact: { kind: "terminal", turnId: "turn-ok", startedAt: at, observedAt: later, endedAt: later, outcome: "completed", adoptedSkills: ["method-skill"] },
    });
    const settledSuccess = store.getById(successChild.id)!;
    expect(settledSuccess.adoption).toMatchObject({
      requestedTarget: context.selection,
      actualTarget: context.selection,
      requestedRuntimeMode: "read-only",
      actualRuntimeMode: "read-only",
      skills: [{ name: "method-skill", selected: true, source: "preset", status: "adopted" }],
    });
    const successRead = yield* Effect.promise(() => facade.readResult("parent", { handle: settledSuccess.shortHandle }, "readonly_view"));
    expect(successRead.adoption).toEqual(settledSuccess.adoption);

    return;
  }
  // 4) CAS loser writes NOTHING (no attempt row update, no run update, no delegation_adoption_settled, no actualTargetJson overwrite).
  const casLoserChild = admitWithPreset("cas-loser");
  const casLoserClaim = exec.claimNext(at)!;
  const casLoserAttemptId = "attempt-cas-loser";
  expect(exec.recordIntent({
    threadId: casLoserChild.childThreadId,
    providerSessionId: "ps-cas",
    attempt: {
      id: casLoserAttemptId,
      runId: casLoserClaim.runId,
      instanceId: context.selection.instanceId,
      providerThreadId: "native-" + casLoserChild.childThreadId,
      dispatchedAt: at,
      dispatch: { kind: "possiblyDelivered", loss: null },
      native: { kind: "unobserved" },
    },
  })).toBe(true);
  expect(peer.cancelDelegationCas(casLoserChild.id, at)?.status).toBe("cancelled");
  const winner = peer.getById(casLoserChild.id)!;
  const beforeLoserMarkers = db.$client.prepare("SELECT count(*) AS c FROM thread_events WHERE thread_id = ?").get(casLoserChild.childThreadId)?.c;
  exec.recordFact({
    runId: casLoserClaim.runId,
    attemptId: casLoserAttemptId,
    at: later,
    fact: { kind: "terminal", turnId: "turn-late", startedAt: at, observedAt: later, endedAt: later, outcome: "completed", adoptedSkills: ["method-skill"] },
  });
  expect(db.$client.prepare("SELECT count(*) AS c FROM thread_events WHERE thread_id = ?").get(casLoserChild.childThreadId)?.c).toBe(beforeLoserMarkers);
  expect(db.$client.prepare("SELECT dispatch_kind, provider_turn_id FROM attempts WHERE id = ?").get(casLoserAttemptId)).toEqual({
    dispatch_kind: "possiblyDelivered",
    provider_turn_id: null,
  });
  expect(store.getById(casLoserChild.id)?.actualTarget).toEqual(winner.actualTarget);
  expect(store.getById(casLoserChild.id)).toMatchObject({ status: "cancelled", actualTarget: null });
});

for (const scenario of attemptScenarios) {
  it.effect("projects actualTarget for " + scenario, () => {
    expect.hasAssertions();
    return checkActualTarget(scenario);
  });
}
