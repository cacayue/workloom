import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { it } from "@effect/vitest";
import { type Cause, Effect, Queue, Stream } from "effect";
import { expect } from "vitest";
import type { FirstExecutionContext, ServerProvider } from "@workloom/contracts";
import type { ProviderAdapter, ProviderDriver, ProviderSessionEvent, ProviderTurnInput } from "@workloom/provider-core";
import { createHostProgram } from "../../host-program.ts";
import { runtimePaths } from "../../shared/runtime-paths.ts";
import { openSqliteDatabaseScoped } from "../../persistence/sqlite.ts";
import { createCancellationStore } from "../../persistence/runtime/cancellation-store.ts";
import { createDelegationStore } from "../../persistence/runtime/delegation-store.ts";
import { createRuntimeExecutionStore } from "../../persistence/runtime/execution-store.ts";
import { createThreadReadStore } from "../../persistence/runtime/thread-read-store.ts";
import {
  attempts,
  delegations,
  projects,
  runs,
  threadInputs,
  threads,
} from "../../persistence/runtime/schema.ts";
import { createDelegationKernel } from "../delegation-kernel.ts";
import { createOrchestrationFacade } from "../orchestration-facade.ts";
import { createSendCommandStore } from "../../persistence/runtime/runtime-store.ts";
import { post, readFrames } from "./host-harness.testkit.ts";
import { eq } from "drizzle-orm";

const migrationsFolder = fileURLToPath(new URL("../../../drizzle", import.meta.url));
const AT = "2026-12-18T00:00:00.000Z";
const TEST_SELECTION = { instanceId: "codex", model: "test" };

function makeContext(cwd: string, projectId: string | null = "proj-1", runtimeMode: "auto" | "read-only" = "auto"): FirstExecutionContext {
  return {
    projectId,
    worktreeId: null,
    checkout: null,
    selection: TEST_SELECTION,
    policy: { cwd, runtimeMode, maxRuntimeMode: runtimeMode, interactionMode: "default" },
  };
}

function seedThread(
  db: Parameters<typeof createDelegationStore>[0],
  id: string,
  projectId: string | null,
  opts: { readOnly?: boolean; parentThreadId?: string | null; title?: string; archivedAt?: string | null } = {},
) {
  db.insert(threads).values({
    id,
    title: opts.title ?? id,
    projectId,
    worktreeId: null,
    parentThreadId: opts.parentThreadId ?? null,
    readOnly: opts.readOnly ?? false,
    collaborationEnabled: !opts.readOnly,
    queueState: "active",
    queuePauseReason: null,
    settledAt: null,
    archivedAt: opts.archivedAt ?? null,
    createdAt: AT,
    updatedAt: AT,
  }).run();
}

function seedUserInputAndRun(
  db: Parameters<typeof createDelegationStore>[0],
  input: {
    inputId: string;
    runId: string;
    threadId: string;
    projectId: string | null;
    cwd: string;
    status?: "queued" | "running" | "succeeded";
    inputStatus?: "queued" | "dispatched" | "cancelled";
    references?: readonly { kind: "thread"; threadId: string }[];
  },
) {
  db.insert(threadInputs).values({
    id: input.inputId,
    threadId: input.threadId,
    sourceKind: "user",
    deliveryMode: "queue",
    status: input.inputStatus ?? "dispatched",
    position: 0,
    prompt: "explicit user instruction",
    attachmentsJson: [],
    referencesJson: input.references ? [...input.references] : null,
    expectedBindingJson: { projectId: input.projectId, worktreeId: null },
    selectionJson: TEST_SELECTION,
    policyJson: { runtimeMode: "auto", interactionMode: "default" },
    createdAt: AT,
    updatedAt: AT,
  }).run();
  db.insert(runs).values({
    id: input.runId,
    threadId: input.threadId,
    inputId: input.inputId,
    status: input.status ?? "succeeded",
    firstContextJson: makeContext(input.cwd, input.projectId),
    createdAt: AT,
    startedAt: (input.status ?? "succeeded") === "queued" ? null : AT,
    finishedAt: (input.status ?? "succeeded") === "succeeded" ? AT : null,
  }).run();
}

it.live("enforces writer block in claimNext, accurate writerExitConfirmed on streamLost vs terminal, and settles queued child delegation on cancelQueued", () =>
  Effect.scoped(Effect.gen(function* () {
    const db = yield* openSqliteDatabaseScoped({ dbPath: ":memory:", migrationsFolder });
    const execution = createRuntimeExecutionStore(db);
    const cancellation = createCancellationStore(db);
    const delegationsStore = createDelegationStore(db);
    const readStore = createThreadReadStore(db);
    const cwd = "/workspace/busy";

    seedThread(db, "parent-1", "proj-1");
    seedThread(db, "thread-ro", "proj-1");
    seedThread(db, "child-queued", "proj-1", { readOnly: true, parentThreadId: "parent-1" });
    seedThread(db, "child-lost", "proj-1", { readOnly: true, parentThreadId: "parent-1" });
    seedThread(db, "child-done", "proj-1", { readOnly: true, parentThreadId: "parent-1" });
    db.insert(projects).values({ id: "proj-1", name: "Demo", workspaceRoot: cwd, repositoryIdentity: null, status: "active" }).run();

    seedUserInputAndRun(db, { inputId: "inp-p1", runId: "run-p1", threadId: "parent-1", projectId: "proj-1", cwd });
    // 1. Writer block in claimNext: writable run on blocked cwd MUST be skipped while read-only run on SAME cwd is claimed!
    seedUserInputAndRun(db, { inputId: "inp-cq", runId: "run-cq", threadId: "child-queued", projectId: "proj-1", cwd, status: "queued", inputStatus: "queued" });
    db.insert(delegations).values({
      id: "del-cq", parentThreadId: "parent-1", parentRunId: "run-p1", childThreadId: "child-queued",
      boundRunId: "run-cq", shortHandle: "d1", requestKey: "rk-cq", depth: 1, status: "queued",
      runtimeMode: "auto", requestedTargetJson: JSON.stringify(TEST_SELECTION), payloadHash: "h1", createdAt: AT, updatedAt: AT,
    }).run();
    db.insert(threadInputs).values({
      id: "inp-ro-q", threadId: "thread-ro", sourceKind: "user", deliveryMode: "queue", status: "queued",
      position: 0, prompt: "read only work", attachmentsJson: [], expectedBindingJson: { projectId: "proj-1", worktreeId: null },
      selectionJson: TEST_SELECTION, policyJson: { runtimeMode: "read-only", interactionMode: "default" }, createdAt: AT, updatedAt: AT,
    }).run();
    db.insert(runs).values({
      id: "run-ro-q", threadId: "thread-ro", inputId: "inp-ro-q", status: "queued",
      firstContextJson: makeContext(cwd, "proj-1", "read-only"), createdAt: "2026-12-18T00:00:01.000Z",
    }).run();

    const claimed = execution.claimNext(AT, { isWriterBlockedForCwd: path => path === cwd });
    expect(claimed?.runId).toBe("run-ro-q");
    expect(db.select().from(runs).where(eq(runs.id, "run-cq")).get()?.status).toBe("queued");

    // 2. Item 11: cancelQueued on queued managed child run settles delegation to reusable 'interrupted' + notifies parent!
    expect(cancellation.cancelQueued("child-queued", "run-cq", AT)).toBe(true);
    const settledQueued = db.select().from(delegations).where(eq(delegations.id, "del-cq")).get()!;
    expect(settledQueued.status).toBe("interrupted");
    expect(settledQueued.settledAt).toBe(AT);
    expect(settledQueued.cancelRequestedAt).toBeNull();
    expect(settledQueued.notifiedInputId).toBeTruthy();
    expect(delegationsStore.memberReuse("parent-1", "child-queued").canFollowUp).toBe(true);

    // 3. Item 5: facade.interrupt distinguishes streamLost (writerExitConfirmed: false) from native terminal (true)
    seedUserInputAndRun(db, { inputId: "inp-cl", runId: "run-cl", threadId: "child-lost", projectId: "proj-1", cwd, status: "succeeded" });
    db.update(runs).set({ status: "failed", errorCode: "streamLost", errorMessage: "lost", finishedAt: AT }).where(eq(runs.id, "run-cl")).run();
    db.insert(attempts).values({
      id: "att-cl", runId: "run-cl", instanceId: "codex", providerThreadId: "pt-cl", providerSessionId: "s-cl",
      dispatchKind: "possiblyDelivered", dispatchedAt: AT, lossReason: "streamLost", lostAt: AT,
    }).run();
    db.insert(delegations).values({
      id: "del-cl", parentThreadId: "parent-1", parentRunId: "run-p1", childThreadId: "child-lost",
      boundRunId: "run-cl", boundAttemptId: "att-cl", shortHandle: "d2", requestKey: "rk-cl", depth: 1,
      status: "child_exited", settledAt: AT, runtimeMode: "auto", requestedTargetJson: JSON.stringify(TEST_SELECTION),
      payloadHash: "h2", createdAt: AT, updatedAt: AT,
    }).run();

    seedUserInputAndRun(db, { inputId: "inp-cd", runId: "run-cd", threadId: "child-done", projectId: "proj-1", cwd, status: "succeeded" });
    db.insert(attempts).values({
      id: "att-cd", runId: "run-cd", instanceId: "codex", providerThreadId: "pt-cd", providerSessionId: "s-cd",
      dispatchKind: "possiblyDelivered", dispatchedAt: AT, providerTurnId: "turn-cd",
      nativeOutcome: "completed", nativeTerminalObservedAt: AT, nativeEndedAt: AT,
    }).run();
    db.insert(delegations).values({
      id: "del-cd", parentThreadId: "parent-1", parentRunId: "run-p1", childThreadId: "child-done",
      boundRunId: "run-cd", boundAttemptId: "att-cd", shortHandle: "d3", requestKey: "rk-cd", depth: 1,
      status: "completed", settledAt: AT, runtimeMode: "auto", requestedTargetJson: JSON.stringify(TEST_SELECTION),
      payloadHash: "h3", createdAt: AT, updatedAt: AT,
    }).run();

    const kernel = createDelegationKernel(delegationsStore, () => AT, async () => {}, () => {});
    const facade = createOrchestrationFacade({
      store: delegationsStore,
      kernel,
      readStore,
      authorize: async () => {},
      send: async () => { throw new Error("unused"); },
      segment: async () => { throw new Error("unused"); },
      readBody: async () => undefined,
      providers: {
        resolveModel: async () => { throw new Error("unused"); },
        resolveAdapter: () => { throw new Error("unused"); },
        listSnapshots: Effect.succeed([]),
      },
      now: () => AT,
    });

    yield* Effect.promise(async () => {
      const lostResult = await facade.interrupt("parent-1", { delegationId: "del-cl" }, { expectedRunId: "run-cl" });
      expect(lostResult).toMatchObject({ outcome: "already_ended", writerExitConfirmed: false });

      const doneResult = await facade.interrupt("parent-1", { delegationId: "del-cd" }, { expectedRunId: "run-cd" });
      expect(doneResult).toMatchObject({ outcome: "already_ended", writerExitConfirmed: true });
    });
  })));

it.live("routes same-instance model or option changes to next turn and syncs stricter callback permissions", () =>
  Effect.scoped(Effect.gen(function* () {
    const db = yield* openSqliteDatabaseScoped({ dbPath: ":memory:", migrationsFolder });
    const sendStore = createSendCommandStore(db);
    const execution = createRuntimeExecutionStore(db);
    const delegationsStore = createDelegationStore(db);
    const cwd = "/workspace/demo";
    const selA = { instanceId: "codex", model: "model-a", options: [{ id: "reasoningEffort", value: "medium" }] };
    const selB = { instanceId: "codex", model: "model-b", options: [{ id: "reasoningEffort", value: "medium" }] };
    const selAHigh = { instanceId: "codex", model: "model-a", options: [{ id: "reasoningEffort", value: "high" }] };

    seedThread(db, "t-steer", null);
    db.insert(threadInputs).values({
      id: "inp-run-a", threadId: "t-steer", sourceKind: "user", deliveryMode: "queue", status: "dispatched",
      position: 0, prompt: "run A", attachmentsJson: [], expectedBindingJson: { projectId: null, worktreeId: null },
      selectionJson: selA, policyJson: { runtimeMode: "auto", interactionMode: "default" }, createdAt: AT, updatedAt: AT,
    }).run();
    db.insert(runs).values({
      id: "run-a", threadId: "t-steer", inputId: "inp-run-a", status: "running",
      firstContextJson: { projectId: null, worktreeId: null, checkout: null, selection: selA, policy: { cwd, runtimeMode: "auto", maxRuntimeMode: "auto", interactionMode: "default" } },
      createdAt: AT, startedAt: AT, finishedAt: null,
    }).run();

    // 1. Item 7: same instance + different model -> queues for next turn (never steers into run-a)
    const diffModelAuto = sendStore.accept({
      steerRunId: "run-a",
      command: { scope: "local", commandId: "c-diff-model", threadId: "t-steer", prompt: "switch model", selection: selB, policy: { runtimeMode: "auto", interactionMode: "default" }, deliveryMode: "auto" },
      payloadFingerprint: "fp-diff-model",
      firstContext: { projectId: null, worktreeId: null, checkout: null, selection: selB, policy: { cwd, runtimeMode: "auto", maxRuntimeMode: "auto", interactionMode: "default" } },
      at: AT,
    });
    expect(diffModelAuto).toMatchObject({ kind: "accepted", receipt: { runId: null } });

    // Same instance + same model + different option -> queues for next turn, and explicit steer throws SteerUnavailable
    const diffOptAuto = sendStore.accept({
      steerRunId: "run-a",
      command: { scope: "local", commandId: "c-diff-opt", threadId: "t-steer", prompt: "higher reasoning", selection: selAHigh, policy: { runtimeMode: "auto", interactionMode: "default" }, deliveryMode: "auto" },
      payloadFingerprint: "fp-diff-opt",
      firstContext: { projectId: null, worktreeId: null, checkout: null, selection: selAHigh, policy: { cwd, runtimeMode: "auto", maxRuntimeMode: "auto", interactionMode: "default" } },
      at: AT,
    });
    expect(diffOptAuto).toMatchObject({ kind: "accepted", receipt: { runId: null } });
    expect(() => sendStore.accept({
      steerRunId: "run-a",
      command: { scope: "local", commandId: "c-diff-opt-steer", threadId: "t-steer", prompt: "must reject", selection: selAHigh, policy: { runtimeMode: "auto", interactionMode: "default" }, deliveryMode: "steer" },
      payloadFingerprint: "fp-diff-opt-steer",
      firstContext: { projectId: null, worktreeId: null, checkout: null, selection: selAHigh, policy: { cwd, runtimeMode: "auto", maxRuntimeMode: "auto", interactionMode: "default" } },
      at: AT,
    })).toThrow(/Runtime:SteerUnavailable/);

    // promote_to_steer on queued diff-option input MUST also throw SteerUnavailable
    if (diffOptAuto.kind !== "accepted") throw new Error("expected accepted");
    expect(() => execution.mutateInput("t-steer", diffOptAuto.receipt.inputId, { kind: "promote_to_steer" }, "run-a", AT))
      .toThrow(/Runtime:SteerUnavailable/);

    // Exact same instance + model + options CAN steer into run-a
    const sameAuto = sendStore.accept({
      steerRunId: "run-a",
      command: { scope: "local", commandId: "c-same", threadId: "t-steer", prompt: "same config steer", selection: selA, policy: { runtimeMode: "auto", interactionMode: "default" }, deliveryMode: "auto" },
      payloadFingerprint: "fp-same",
      firstContext: { projectId: null, worktreeId: null, checkout: null, selection: selA, policy: { cwd, runtimeMode: "auto", maxRuntimeMode: "auto", interactionMode: "default" } },
      at: AT,
    });
    expect(sameAuto).toMatchObject({ kind: "accepted", steerRunId: "run-a", receipt: { runId: "run-a" } });

    // 2. Item 8: delegation callback syncs latest narrower permission AND preserves stricter existing bound
    seedThread(db, "p-perm", null);
    seedThread(db, "c-perm-1", null, { readOnly: true, parentThreadId: "p-perm" });
    seedThread(db, "c-perm-2", null, { readOnly: true, parentThreadId: "p-perm" });
    seedUserInputAndRun(db, { inputId: "inp-p-auto", runId: "run-p-auto", threadId: "p-perm", projectId: null, cwd, status: "succeeded" });
    seedUserInputAndRun(db, { inputId: "inp-c1", runId: "run-c1", threadId: "c-perm-1", projectId: null, cwd, status: "succeeded" });
    seedUserInputAndRun(db, { inputId: "inp-c2", runId: "run-c2", threadId: "c-perm-2", projectId: null, cwd, status: "succeeded" });
    db.insert(delegations).values([
      {
        id: "del-p1", parentThreadId: "p-perm", parentRunId: "run-p-auto", childThreadId: "c-perm-1",
        boundRunId: "run-c1", shortHandle: "d1", requestKey: "rk-p1", depth: 1, status: "running",
        runtimeMode: "auto", requestedTargetJson: JSON.stringify(selA), payloadHash: "hp1", createdAt: AT, updatedAt: AT,
      },
      {
        id: "del-p2", parentThreadId: "p-perm", parentRunId: "run-p-auto", childThreadId: "c-perm-2",
        boundRunId: "run-c2", shortHandle: "d2", requestKey: "rk-p2", depth: 1, status: "running",
        runtimeMode: "auto", requestedTargetJson: JSON.stringify(selA), payloadHash: "hp2", createdAt: AT, updatedAt: AT,
      },
    ]).run();

    // First delegation settles while parent is still writable ("auto") -> queues callback with auto
    expect(delegationsStore.settleDelegationCas(
      { delegationId: "del-p1", boundRunId: "run-c1", boundAttemptId: null },
      { status: "completed", resultBody: "r1" },
      AT,
    )).toBe(true);
    const notif1 = db.select().from(threadInputs).where(eq(threadInputs.threadId, "p-perm")).all()
      .find(i => i.sourceKind === "delegation_result")!;
    expect(notif1.policyJson?.runtimeMode).toBe("auto");

    // User then runs a newer turn on model-b with read-only permission
    db.insert(threadInputs).values({
      id: "inp-p-ro", threadId: "p-perm", sourceKind: "user", deliveryMode: "queue", status: "dispatched",
      position: 0, prompt: "switch to read-only B", attachmentsJson: [], expectedBindingJson: { projectId: null, worktreeId: null },
      selectionJson: selB, policyJson: { runtimeMode: "read-only", interactionMode: "default" },
      createdAt: "2026-12-18T00:02:00.000Z", updatedAt: "2026-12-18T00:02:00.000Z",
    }).run();
    db.insert(runs).values({
      id: "run-p-ro", threadId: "p-perm", inputId: "inp-p-ro", status: "succeeded",
      firstContextJson: { projectId: null, worktreeId: null, checkout: null, selection: selB, policy: { cwd, runtimeMode: "read-only", maxRuntimeMode: "read-only", interactionMode: "default" } },
      createdAt: "2026-12-18T00:02:00.000Z", startedAt: "2026-12-18T00:02:00.000Z", finishedAt: "2026-12-18T00:02:00.000Z",
    }).run();

    // Second delegation settles and merges into queued batch -> updates selection to B AND narrows policy to read-only!
    expect(delegationsStore.settleDelegationCas(
      { delegationId: "del-p2", boundRunId: "run-c2", boundAttemptId: null },
      { status: "completed", resultBody: "r2" },
      "2026-12-18T00:03:00.000Z",
    )).toBe(true);
    const notif2 = db.select().from(threadInputs).where(eq(threadInputs.id, notif1.id)).get()!;
    expect(notif2.selectionJson).toEqual(selB);
    expect(notif2.policyJson?.runtimeMode).toBe("read-only");

    // Even if user later runs an "auto" turn, merging into an already-read-only batch preserves stricter "read-only"!
    db.insert(threadInputs).values({
      id: "inp-p-auto2", threadId: "p-perm", sourceKind: "user", deliveryMode: "queue", status: "dispatched",
      position: 0, prompt: "back to auto", attachmentsJson: [], expectedBindingJson: { projectId: null, worktreeId: null },
      selectionJson: selB, policyJson: { runtimeMode: "auto", interactionMode: "default" },
      createdAt: "2026-12-18T00:04:00.000Z", updatedAt: "2026-12-18T00:04:00.000Z",
    }).run();
    db.insert(runs).values({
      id: "run-p-auto2", threadId: "p-perm", inputId: "inp-p-auto2", status: "succeeded",
      firstContextJson: { projectId: null, worktreeId: null, checkout: null, selection: selB, policy: { cwd, runtimeMode: "auto", maxRuntimeMode: "auto", interactionMode: "default" } },
      createdAt: "2026-12-18T00:04:00.000Z", startedAt: "2026-12-18T00:04:00.000Z", finishedAt: "2026-12-18T00:04:00.000Z",
    }).run();
    seedThread(db, "c-perm-3", null, { readOnly: true, parentThreadId: "p-perm" });
    seedUserInputAndRun(db, { inputId: "inp-c3", runId: "run-c3", threadId: "c-perm-3", projectId: null, cwd, status: "succeeded" });
    db.insert(delegations).values({
      id: "del-p3", parentThreadId: "p-perm", parentRunId: "run-p-auto2", childThreadId: "c-perm-3",
      boundRunId: "run-c3", shortHandle: "d3", requestKey: "rk-p3", depth: 1, status: "running",
      runtimeMode: "auto", requestedTargetJson: JSON.stringify(selB), payloadHash: "hp3", createdAt: AT, updatedAt: AT,
    }).run();
    expect(delegationsStore.settleDelegationCas(
      { delegationId: "del-p3", boundRunId: "run-c3", boundAttemptId: null },
      { status: "completed", resultBody: "r3" },
      "2026-12-18T00:05:00.000Z",
    )).toBe(true);
    const notif3 = db.select().from(threadInputs).where(eq(threadInputs.id, notif1.id)).get()!;
    expect(notif3.policyJson?.runtimeMode).toBe("read-only");
  })));

it.live("B4: keeps unconfirmed writer locked until credible session/process exit without timeout unlock and without pausing unrelated queues", () =>
  Effect.scoped(Effect.gen(function* () {
    const root = mkdtempSync(join(tmpdir(), "workloom-b4-"));
    yield* Effect.addFinalizer(() => Effect.sync(() => rmSync(root, { recursive: true, force: true })));
    const repo = join(root, "repo");
    mkdirSync(repo);
    execFileSync("git", ["init", "-q", "-b", "main", repo]);
    execFileSync("git", ["-C", repo, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-q", "--allow-empty", "-m", "base"]);

    let nextSession = 0;
    const startedByThread = new Map<string, Queue.Queue<ProviderTurnInput>>();
    const startedQueue = (threadId: string) => {
      let q = startedByThread.get(threadId);
      if (!q) {
        q = Effect.runSync(Queue.unbounded<ProviderTurnInput>());
        startedByThread.set(threadId, q);
      }
      return q;
    };
    const queuesByThread = new Map<string, { sessionId: string; events: Queue.Queue<ProviderSessionEvent, Cause.Done> }>();

    const adapter: ProviderAdapter = {
      instanceId: "codex",
      driverKind: "codex",
      getCapabilities: () => Effect.succeed({
        supportsResume: true, supportsInterrupt: true, supportsSteer: false, supportsRollback: false,
        supportsFork: false, supportsModelSelection: false, supportsUnload: false,
        supportsEventSubscription: true, supportedRuntimeModes: ["read-only", "auto"],
        supportsMcpConfig: true, mcpToolsReachable: true, canEnforceReadOnly: true,
      }),
      openSession: () => {
        const sessionId = `b4-session-${++nextSession}`;
        const events = Effect.runSync(Queue.unbounded<ProviderSessionEvent, Cause.Done>());
        return Effect.succeed({
          instanceId: "codex",
          driverKind: "codex",
          providerSessionId: sessionId,
          subscribeEvents: () => Effect.succeed({ events: Stream.fromQueue(events) }),
          ensureThread: ensureInput => {
            queuesByThread.set(ensureInput.threadId, { sessionId, events });
            return Effect.succeed("pt-" + ensureInput.threadId);
          },
          resumeThread: resumeInput => {
            queuesByThread.set(resumeInput.threadId, { sessionId, events });
            return Effect.void;
          },
          startTurn: turnInput => {
            queuesByThread.set(turnInput.threadId, { sessionId, events });
            return Queue.offer(startedQueue(turnInput.threadId), turnInput).pipe(Effect.as("turn-" + turnInput.runId));
          },
          // Simulate unconfirmed interrupt failure on thread-a
          interruptTurn: () => Effect.fail({ code: "SessionBroken", message: "interrupt unconfirmed" } as never),
          respondToRuntimeRequest: () => Effect.void,
          readThreadSnapshot: snapInput => Effect.succeed({
            threadId: snapInput.threadId,
            providerThreadId: snapInput.providerThreadId,
            capturedAt: AT,
            title: "Thread",
            latestTurn: null,
            messages: [],
            toolCalls: [],
            pendingRequests: [],
          }),
        });
      },
    };
    const snapshot = Effect.succeed<ServerProvider>({
      instanceId: "codex", driver: "codex", installed: true, enabled: true, version: null, status: "ready",
      auth: { status: "authenticated" }, checkedAt: AT, supportedRuntimeModes: ["auto", "read-only"],
      models: [{ slug: "test", name: "Test", isCustom: false, capabilities: null }],
      skills: [], slashCommands: [],
    });
    const driver: ProviderDriver<unknown> = {
      driverKind: "codex",
      metadata: { displayName: "Test", hasDefaultInstance: true },
      defaultConfig: () => ({}),
      create: input => Effect.succeed({
        instanceId: input.instanceId, driverKind: "codex", enabled: true, displayName: "Test", adapter,
        continuationIdentity: { driverKind: "codex", continuationKey: "test" },
        snapshot: { getSnapshot: snapshot, refresh: snapshot, streamChanges: Stream.empty, applyUsageLimits: () => Effect.void },
      }),
    };

    const { url } = yield* createHostProgram(runtimePaths({ WORKLOOM_HOME: root }, repo), 0, driver);
    yield* Effect.promise(async () => {
      const waitAttemptStarted = async (threadId: string, runId: string) => {
        const abort = new AbortController();
        try {
          const snap0 = await fetch(url + "/api/threads/" + threadId).then(r => r.json());
          if (snap0.attempts?.some((a: { runId: string; native?: { startedAt?: string | null } }) => a.runId === runId && Boolean(a.native?.startedAt))) return;
          const next = await readFrames(url + `/api/threads/${threadId}/stream?afterSeq=${snap0.throughSeq}`, abort.signal);
          while (true) {
            const frame = await next();
            if (frame.type === "sync.event" && frame.entry.change.kind === "attemptUpdated" &&
                frame.entry.change.attempt.runId === runId && frame.entry.change.attempt.native?.startedAt) {
              return;
            }
          }
        } finally {
          abort.abort();
        }
      };
      const waitRunFinished = async (threadId: string, runId: string) => {
        const abort = new AbortController();
        try {
          const snap0 = await fetch(url + "/api/threads/" + threadId).then(r => r.json());
          if (snap0.runs?.some((r: { id: string; finishedAt?: string }) => r.id === runId && Boolean(r.finishedAt))) return;
          const next = await readFrames(url + `/api/threads/${threadId}/stream?afterSeq=${snap0.throughSeq}`, abort.signal);
          while (true) {
            const frame = await next();
            if (frame.type === "sync.event" && frame.entry.change.kind === "runUpdated" &&
                frame.entry.change.run.id === runId && "finishedAt" in frame.entry.change.run) {
              return;
            }
          }
        } finally {
          abort.abort();
        }
      };

      const project = await post(url, "/api/projects", { name: "B4", workspaceRoot: repo });

      // Launch root thread-a (writable in repo) and confirm running
      await post(url, "/api/threads/launch", {
        threadId: "thread-a", commandId: "b4-a", prompt: "write files",
        selection: TEST_SELECTION, policy: { runtimeMode: "auto" },
        binding: { projectId: project.id, worktreeId: null },
      });
      const turnA = await Effect.runPromise(Queue.take(startedQueue("thread-a")));
      const entryA = queuesByThread.get("thread-a")!;
      const waitAStarted = waitAttemptStarted("thread-a", turnA.runId);
      await Effect.runPromise(Queue.offer(entryA.events, {
        ...turnA, type: "turn.started", providerTurnId: "turn-" + turnA.runId,
        providerSessionId: entryA.sessionId, startedAt: AT, at: AT,
      }));
      await waitAStarted;

      // Trigger unconfirmed cancel on thread-a -> returns 409 Runtime:CancelUnconfirmed and locks repo
      const cancelRes = await fetch(url + `/api/threads/thread-a/runs/${turnA.runId}/cancel`, { method: "POST" });
      expect(cancelRes.status).toBe(409);
      const cancelBody = await cancelRes.json() as { error: { code: string } };
      expect(cancelBody.error.code).toBe("Runtime:CancelUnconfirmed");

      // While thread-a's session is STILL open:
      // 1. Launch writable thread-b on SAME repo -> must stay queued with queueState: "active" (NEVER paused!)
      await post(url, "/api/threads/launch", {
        threadId: "thread-b", commandId: "b4-b", prompt: "wait for repo writer",
        selection: TEST_SELECTION, policy: { runtimeMode: "auto" },
        binding: { projectId: project.id, worktreeId: null },
      });
      // 2. Launch read-only thread-ro on SAME repo -> must run immediately without being blocked!
      await post(url, "/api/threads/launch", {
        threadId: "thread-ro", commandId: "b4-ro", prompt: "inspect repo readonly",
        selection: TEST_SELECTION, policy: { runtimeMode: "read-only" },
        binding: { projectId: project.id, worktreeId: null },
      });
      const turnRo = await Effect.runPromise(Queue.take(startedQueue("thread-ro")).pipe(Effect.timeoutOption("2 seconds")));
      expect(turnRo._tag).toBe("Some");

      // Confirm NO timeout releases thread-b while thread-a's session is still open
      const bBeforeExit = await Effect.runPromise(Queue.take(startedQueue("thread-b")).pipe(Effect.timeoutOption("150 millis")));
      expect(bBeforeExit._tag).toBe("None");
      const snapBBefore = await fetch(url + "/api/threads/thread-b").then(r => r.json());
      expect(snapBBefore.thread.queueState).toBe("active");

      // 3. Credible process/session exit on thread-a (stream EOF closes thread-a's session scope) ->
      //    automatically clears unconfirmedWriteCwds and wakes thread-b WITHOUT manual resume or deleting thread-a!
      const waitAFinished = waitRunFinished("thread-a", turnA.runId);
      await Effect.runPromise(Queue.end(entryA.events));
      const bAfterExit = await Effect.runPromise(Queue.take(startedQueue("thread-b")).pipe(Effect.timeoutOption("2 seconds")));
      expect(bAfterExit._tag).toBe("Some");
      await waitAFinished;

      // Complete thread-b so thread-a can manually resume cleanly (NOT permanently stuck on historical unconfirmed cancel!)
      if (bAfterExit._tag === "Some") {
        const entryB = queuesByThread.get("thread-b")!;
        const waitBFinished = waitRunFinished("thread-b", bAfterExit.value.runId);
        await Effect.runPromise(Queue.offer(entryB.events, {
          ...bAfterExit.value, type: "turn.terminal", providerTurnId: "turn-" + bAfterExit.value.runId,
          providerSessionId: entryB.sessionId, at: AT, status: "completed",
        }));
        await waitBFinished;
      }
      const resumeA = await post(url, "/api/threads/thread-a/resume", { commandId: "b4-resume-a" });
      expect(resumeA.kind).toBe("manual_resume");
    });
  })));
