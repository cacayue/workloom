import type { ProviderAdapter, ProviderSessionEvent } from "@workloom/provider-core";
import { HostStateDb } from "../../persistence/host-state-db.ts";
import { sqliteRuntimeStoresLayer } from "../../persistence/runtime/sqlite-runtime-stores.ts";
import { ProviderRegistry } from "../../providers/provider-registry.ts";
import { runtimePaths } from "../../shared/runtime-paths.ts";
import { makeRuntimeHostLayer, RuntimeHost } from "../runtime-host.ts";
import { execFileSync } from "node:child_process";
import { captureWorktreeFingerprint } from "../worktree-fingerprint.ts";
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
import { DELEGATION_ACTIVE_STATUSES } from "../../shared/ports/delegations.ts";
import { verifyDelegation } from "../attempt-state.ts";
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
  function complete(target: typeof parent, verification?: Awaited<ReturnType<typeof verifyDelegation>>) {
    exec.recordFact({ ...target, ...(verification && { verification }), at: later, fact: { kind: "terminal", turnId: "turn", startedAt: at,
      observedAt: later, endedAt: later, outcome: "completed" } });
  }
  const pointers = () => second.$client.prepare("SELECT * FROM thread_inputs WHERE source_kind='delegation_result'").all();
  return { db, second, store, peer, exec, parent, admit, start, complete, pointers, cwd, context, parentContext };
});

const fixture = makeFixture(false);

it.live("serializes claimed writers across connections, bypasses them for readers and verifies by scope", () =>
  Effect.scoped(Effect.gen(function* () {
    const { store, second, exec, parent, start, complete, context, parentContext, cwd } = yield* makeFixture(true);
    const peer = createRuntimeExecutionStore(second);
    execFileSync("git", ["init", "-q", cwd]);
    writeFileSync(join(cwd, ".gitignore"), "host.db*\n");
    const before = yield* Effect.promise(() => captureWorktreeFingerprint(cwd));
    if (before.kind !== "captured") throw new Error(before.reason);
    const enqueue = (requestKey: string, writeScope: "read-only" | "workspace-write") => store.admit({
      parentThreadId: "parent", parentRunId: parent.runId, requestKey, payloadHash: requestKey, prompt: requestKey,
      requestedTarget: context.selection, firstContext: writeScope === "read-only" ? context : parentContext,
      beforeFingerprint: before.fingerprint, writeScope, at, maxActiveSlots: 4,
    }).delegation;
    enqueue("write1", "workspace-write");
    enqueue("write2", "workspace-write");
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
      const verification = yield* Effect.promise(() => verifyDelegation(store, target.runId));
      complete(target, verification);
      const row = store.listByParent("parent").find(item => item.boundRunId === target.runId);
      expect(row).toMatchObject({ status: "completed", beforeFingerprint: before.fingerprint,
        readonlyVerification: target === writer ? null : "violation" });
      expect(row?.afterFingerprint).toEqual(expect.any(String));
      expect(row?.afterFingerprint).not.toBe(before.fingerprint);
    }
    expect(peer.claimNext(later)?.firstContext.policy.runtimeMode).toBe("auto");
    expect(exec.claimNext(later)).toBeNull();
  })));

it.effect("locks follow-ups to the original write policy and defers parent preflight until release", () => Effect.gen(function* () {
  const { db, store, exec, parent, complete, start, context, parentContext, pointers } = yield* makeFixture(true);
  const child = store.admit({ parentThreadId: "parent", parentRunId: parent.runId, requestKey: "write",
    payloadHash: "write", prompt: "write", requestedTarget: context.selection, firstContext: parentContext,
    writeScope: "workspace-write", at }).delegation;
  complete(parent);
  complete(start());
  expect(pointers()[0]?.prompt).toContain("开发任务");
  const send = (firstContext: FirstExecutionContext) => createSendCommandStore(db).accept({
    command: { scope: "local", commandId: "follow", threadId: child.childThreadId, prompt: "repair" },
    followUp: { parentThreadId: "parent", parentRunId: parent.runId, beforeFingerprint: null },
    payloadFingerprint: "follow", firstContext, at: later,
  });
  expect(() => send(context)).toThrow("Runtime:PolicyNotAllowed");
  expect(send(parentContext).kind).toBe("accepted");
  expect(store.listByParent("parent").find(row => row.followUpInputId)?.writeScope).toBe("workspace-write");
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
  expect(yield* Effect.promise(() => verifyDelegation(store, target.runId))).toMatchObject({ readonlyVerification: "unverifiable" });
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
