import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { it } from "@effect/vitest";
import { type Cause, Effect, Queue, Stream } from "effect";
import { expect } from "vitest";
import { POLICY_NOT_ALLOWED_REASONS, type FirstExecutionContext, type HandoffReadResponse, type HandoffTransferResult, type ServerProvider } from "@workloom/contracts";
import type { ProviderAdapter, ProviderDriver, ProviderOpenSessionInput, ProviderSessionEvent, ProviderTurnInput } from "@workloom/provider-core";
import { createHostProgram } from "../../host-program.ts";
import { runtimePaths } from "../../shared/runtime-paths.ts";
import { openSqliteDatabaseScoped } from "../../persistence/sqlite.ts";
import { createBoardStore } from "../../persistence/runtime/board-store.ts";
import { createCancellationStore } from "../../persistence/runtime/cancellation-store.ts";
import { createDelegationStore } from "../../persistence/runtime/delegation-store.ts";
import { createRuntimeExecutionStore } from "../../persistence/runtime/execution-store.ts";
import { createResponsibilityStore, checkInputResponsibilityStale } from "../../persistence/runtime/responsibility-store.ts";
import { listAuthorizedReferenceIds } from "../../persistence/runtime/thread-reference.ts";
import { inspectGitCandidateDetailed } from "../handoff-candidate.ts";
import { createThreadReadStore } from "../../persistence/runtime/thread-read-store.ts";
import { createWorkspaceStore } from "../../persistence/runtime/workspace-store.ts";
import {
  attempts,
  delegationAuditEvents,
  delegations,
  deliverableAssociations,
  deliverableResponsibilities,
  projects,
  runs,
  threadEvents,
  threadInputs,
  threads,
} from "../../persistence/runtime/schema.ts";
import { McpSessionRegistry } from "../../mcp/mcp-session-registry.ts";
import { createOrchestrationHandler, type ToolError } from "../../mcp/orchestration-handlers.ts";
import { createDelegationKernel } from "../delegation-kernel.ts";
import { createOrchestrationFacade } from "../orchestration-facade.ts";
import { createSendMessageUseCase } from "../send-message.ts";
import { createSendCommandStore } from "../../persistence/runtime/runtime-store.ts";
import { errorEnvelope, mapHttpError } from "../../transport/http/error-mapper.ts";
import { RuntimeError } from "../../shared/runtime-errors.ts";
import { finishTurn, post, readFrames, withHost } from "./host-harness.testkit.ts";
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
  db: Parameters<typeof createResponsibilityStore>[0],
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
  db: Parameters<typeof createResponsibilityStore>[0],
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

it.live("enforces real Git dirtyFingerprint, mandatory candidate baseline, scoped read visibility, and HTTP/send deliverableRef idempotency", () =>
  Effect.promise(() => withHost(async ({ repo, url, provider }) => {
    const project = await post(url, "/api/projects", { name: "Demo", workspaceRoot: repo });
    const settleLaunch = async (threadId: string) => {
      const turn = await Effect.runPromise(Queue.take(provider.started));
      const snap = await fetch(url + "/api/threads/" + threadId).then(r => r.json());
      const abort = new AbortController();
      try {
        const next = await readFrames(url + `/api/threads/${threadId}/stream?afterSeq=${snap.throughSeq}`, abort.signal);
        await finishTurn(provider, turn);
        while ((await next()).type !== "live.terminal") { /* wait for commit */ }
      } finally {
        abort.abort();
      }
    };

    const launchA = await post(url, "/api/threads/launch", {
      threadId: "thread-a",
      commandId: "launch-a",
      prompt: "start export",
      selection: TEST_SELECTION,
      policy: { runtimeMode: "auto" },
      binding: { projectId: project.id, worktreeId: null },
    });
    await settleLaunch("thread-a");

    // Launch thread-b referencing thread-a (authorized peer) and thread-x (unrelated)
    const launchB = await post(url, "/api/threads/launch", {
      threadId: "thread-b",
      commandId: "launch-b",
      prompt: "takeover export",
      references: [{ kind: "thread", threadId: "thread-a" }],
      selection: TEST_SELECTION,
      policy: { runtimeMode: "auto" },
      binding: { projectId: project.id, worktreeId: null },
    });
    await settleLaunch("thread-b");
    const launchX = await post(url, "/api/threads/launch", {
      threadId: "thread-x",
      commandId: "launch-x",
      prompt: "unrelated work",
      selection: TEST_SELECTION,
      policy: { runtimeMode: "auto" },
      binding: { projectId: project.id, worktreeId: null },
    });
    await settleLaunch("thread-x");

    expect(launchA.kind).toBe("accepted");
    expect(launchB.kind).toBe("accepted");
    expect(launchX.kind).toBe("accepted");

    // 1. Plain list query omits candidate; targeted read returns real headCommit and dirtyFingerprint
    const listA = await post(url, "/api/threads/thread-a/handoff/read", {}) as HandoffReadResponse;
    expect(listA.currentCandidate).toBeUndefined();
    const readA = await post(url, "/api/threads/thread-a/handoff/read", { ownerThreadId: "thread-a" }) as HandoffReadResponse;
    expect(readA.currentCandidate?.headCommit).toBeTruthy();
    expect(readA.currentCandidate?.dirtyFingerprint).toBe("clean");

    // 2. Omitting candidateBaseline on Git-backed project blocks with candidate_missing
    const missingCandidate = await post(url, "/api/threads/thread-a/handoff/transfer", {
      deliverableRef: "deliv:export",
      fromThreadId: "thread-a",
      toThreadId: "thread-a",
      expectedVersion: 0,
      requestKey: "rk-missing",
      authorizationBasis: "user registered export",
      operator: "spoofed-operator",
    }) as HandoffTransferResult;
    expect(missingCandidate).toMatchObject({ kind: "blocked", reason: "candidate_missing" });

    // 3. Omitting fromThreadId on first registration blocks with unauthorized_owner
    const missingFrom = await post(url, "/api/threads/thread-a/handoff/transfer", {
      deliverableRef: "deliv:export",
      toThreadId: "thread-a",
      expectedVersion: 0,
      requestKey: "rk-missing-from",
      authorizationBasis: "user registered export",
      candidateBaseline: readA.currentCandidate,
    }) as HandoffTransferResult;
    expect(missingFrom).toMatchObject({ kind: "blocked", reason: "unauthorized_owner" });

    // 4. Register deliv:export on thread-a; operator is derived from runtime identity ("user"), not spoofed body
    const reg = await post(url, "/api/threads/thread-a/handoff/transfer", {
      deliverableRef: "deliv:export",
      fromThreadId: "thread-a",
      toThreadId: "thread-a",
      expectedVersion: 0,
      requestKey: "rk-reg-1",
      authorizationBasis: "user registered export on A",
      operator: "spoofed-operator",
      candidateBaseline: readA.currentCandidate,
    }) as HandoffTransferResult;
    expect(reg.kind).toBe("transferred");
    if (reg.kind !== "transferred") throw new Error("expected transferred");
    expect(reg.receipt.operator).toBe("user");
    expect(reg.responsibility.ownerThreadId).toBe("thread-a");

    // 5. Unrelated thread-x cannot read deliv:export or transfer/terminate it
    const readX = await post(url, "/api/threads/thread-x/handoff/read", {}) as HandoffReadResponse;
    expect(readX.responsibilities).toEqual([]);
    expect(readX.handoffs).toEqual([]);
    const readXDirect = await post(url, "/api/threads/thread-x/handoff/read", { deliverableRef: "deliv:export" }) as HandoffReadResponse;
    expect(readXDirect.responsibilities).toEqual([]);
    expect(readXDirect.handoffs).toEqual([]);
    const hijackX = await post(url, "/api/threads/thread-x/handoff/transfer", {
      deliverableRef: "deliv:export",
      fromThreadId: "thread-a",
      toThreadId: "thread-x",
      expectedVersion: 1,
      action: "terminate",
      requestKey: "rk-hijack-x",
      authorizationBasis: "fake auth",
      candidateBaseline: readA.currentCandidate,
    }) as HandoffTransferResult;
    expect(hijackX).toMatchObject({ kind: "blocked", reason: "unauthorized_owner", current: null });

    // 6. Authorized peer thread-b sees deliv:export and dirtyFingerprint tracks uncommitted CSV edits without changing HEAD
    writeFileSync(join(repo, "export.csv"), "id,name\n1,alpha\n");
    const readB1 = await post(url, "/api/threads/thread-b/handoff/read", { deliverableRef: "deliv:export" }) as HandoffReadResponse;
    expect(readB1.responsibilities.map(r => r.deliverableRef)).toEqual(["deliv:export"]);
    expect(readB1.currentCandidate?.dirtyFingerprint).toBeTruthy();
    expect(readB1.currentCandidate?.dirtyFingerprint).not.toBe("clean");

    // Edit export.csv AFTER preflight read (HEAD unchanged!) -> transfer MUST block with candidate_changed
    writeFileSync(join(repo, "export.csv"), "id,name\n1,beta\n");
    const staleDirty = await post(url, "/api/threads/thread-b/handoff/transfer", {
      deliverableRef: "deliv:export",
      fromThreadId: "thread-a",
      toThreadId: "thread-b",
      expectedVersion: 1,
      requestKey: "rk-b-stale-dirty",
      authorizationBasis: "user handed export to B",
      candidateBaseline: readB1.currentCandidate,
    }) as HandoffTransferResult;
    expect(staleDirty).toMatchObject({ kind: "blocked", reason: "candidate_changed" });

    // Re-read fresh dirtyFingerprint -> transfer succeeds!
    const readB2 = await post(url, "/api/threads/thread-b/handoff/read", { deliverableRef: "deliv:export" }) as HandoffReadResponse;
    expect(readB2.currentCandidate?.dirtyFingerprint).not.toBe(readB1.currentCandidate?.dirtyFingerprint);
    const moved = await post(url, "/api/threads/thread-b/handoff/transfer", {
      deliverableRef: "deliv:export",
      fromThreadId: "thread-a",
      toThreadId: "thread-b",
      expectedVersion: 1,
      requestKey: "rk-b-transfer",
      authorizationBasis: "user handed export to B",
      candidateBaseline: readB2.currentCandidate,
    }) as HandoffTransferResult;
    expect(moved).toMatchObject({
      kind: "transferred",
      responsibility: { deliverableRef: "deliv:export", ownerThreadId: "thread-b", version: 2 },
    });

    // Mutate file again, retry SAME requestKey -> idempotent replay succeeds instead of candidate_changed
    writeFileSync(join(repo, "export.csv"), "id,name\n1,gamma\n");
    const replayed = await post(url, "/api/threads/thread-b/handoff/transfer", {
      deliverableRef: "deliv:export",
      fromThreadId: "thread-a",
      toThreadId: "thread-b",
      expectedVersion: 1,
      requestKey: "rk-b-transfer",
      authorizationBasis: "user handed export to B",
      candidateBaseline: readB2.currentCandidate,
    }) as HandoffTransferResult;
    expect(replayed).toMatchObject({ kind: "replayed", receipt: { version: 2, requestKey: "rk-b-transfer" } });

    // 7. Send command idempotency fingerprint includes deliverableRef (review #12) and validates ownership
    const send1 = await post(url, "/api/threads/thread-b/send", {
      commandId: "cmd-deliv-check",
      prompt: "continue export",
      selection: TEST_SELECTION,
      policy: { runtimeMode: "auto" },
      deliverableRef: "deliv:export",
    });
    expect(send1.kind).toBe("accepted");
    const sendConflict = await post(url, "/api/threads/thread-b/send", {
      commandId: "cmd-deliv-check",
      prompt: "continue export",
      selection: TEST_SELECTION,
      policy: { runtimeMode: "auto" },
      deliverableRef: "deliv:other",
    });
    expect(sendConflict).toEqual({ kind: "commandConflict" });

    // Non-owner thread-a sending with deliv:export is rejected by ownership validation
    const nonOwnerSend = await fetch(url + "/api/threads/thread-a/send", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        commandId: "cmd-a-non-owner",
        prompt: "continue export from old owner",
        selection: TEST_SELECTION,
        policy: { runtimeMode: "auto" },
        deliverableRef: "deliv:export",
      }),
    });
    expect(nonOwnerSend.status).toBe(409);
  })));

it.live("blocks managed children, unverified agent auth, active child writers, association conflicts, and splits mixed queued notifications on transfer", () =>
  Effect.scoped(Effect.gen(function* () {
    const db = yield* openSqliteDatabaseScoped({ dbPath: ":memory:", migrationsFolder });
    const responsibilities = createResponsibilityStore(db);
    const delegationsStore = createDelegationStore(db);
    const board = createBoardStore(db);
    const workspaceStore = createWorkspaceStore(db);
    const readStore = createThreadReadStore(db);
    const cwd = "/workspace/demo";

    seedThread(db, "thread-a", "proj-1");
    seedThread(db, "thread-b", "proj-1");
    seedThread(db, "thread-x", "proj-2");
    seedThread(db, "child-export", "proj-1", { readOnly: true, parentThreadId: "thread-a" });
    seedThread(db, "child-bookshelf", "proj-1", { readOnly: true, parentThreadId: "thread-a" });
    seedThread(db, "child-ro", "proj-1", { readOnly: true, parentThreadId: "thread-a" });

    seedUserInputAndRun(db, { inputId: "inp-a1", runId: "run-a1", threadId: "thread-a", projectId: "proj-1", cwd });
    // Research-only & plain-text user inputs on thread-b (NO structured responsibilityAuthorization!)
    seedUserInputAndRun(db, {
      inputId: "inp-b-research",
      runId: "run-b-research",
      threadId: "thread-b",
      projectId: "proj-1",
      cwd,
      status: "succeeded",
      references: [{ kind: "thread", threadId: "thread-a" }],
    });
    db.update(threadInputs).set({ prompt: "只研究导出方案，不要移责；把 deliv:export 移交给 thread-b" })
      .where(eq(threadInputs.id, "inp-b-research")).run();
    seedUserInputAndRun(db, {
      inputId: "inp-b1",
      runId: "run-b1",
      threadId: "thread-b",
      projectId: "proj-1",
      cwd,
      status: "running",
      references: [{ kind: "thread", threadId: "thread-a" }],
    });
    seedUserInputAndRun(db, { inputId: "inp-x1", runId: "run-x1", threadId: "thread-x", projectId: "proj-2", cwd: "/workspace/other" });

    // Register export & bookshelf on thread-a as user
    const regExport = responsibilities.transfer({
      deliverableRef: "deliv:export",
      fromThreadId: "thread-a",
      toThreadId: "thread-a",
      expectedVersion: 0,
      requestKey: "rk-exp-0",
      authorizationBasis: "register export",
    }, AT, { callerThreadId: "thread-a", callerKind: "user", operator: "user" });
    expect(regExport.kind).toBe("transferred");

    const regShelf = responsibilities.transfer({
      deliverableRef: "deliv:bookshelf",
      fromThreadId: "thread-a",
      toThreadId: "thread-a",
      expectedVersion: 0,
      requestKey: "rk-shelf-0",
      authorizationBasis: "register bookshelf",
    }, AT, { callerThreadId: "thread-a", callerKind: "user", operator: "user" });
    expect(regShelf.kind).toBe("transferred");

    // Seed an active writable child member on export AND an active writable child member on bookshelf
    seedUserInputAndRun(db, { inputId: "inp-ce", runId: "run-ce", threadId: "child-export", projectId: "proj-1", cwd, status: "running" });
    seedUserInputAndRun(db, { inputId: "inp-cb", runId: "run-cb", threadId: "child-bookshelf", projectId: "proj-1", cwd, status: "running" });
    db.insert(delegations).values([
      {
        id: "del-export",
        parentThreadId: "thread-a",
        parentRunId: "run-a1",
        childThreadId: "child-export",
        boundRunId: "run-ce",
        shortHandle: "d1",
        requestKey: "rk-d1",
        depth: 1,
        status: "running",
        runtimeMode: "auto",
        requestedTargetJson: JSON.stringify(TEST_SELECTION),
        payloadHash: "h1",
        createdAt: AT,
        updatedAt: AT,
      },
      {
        id: "del-bookshelf",
        parentThreadId: "thread-a",
        parentRunId: "run-a1",
        childThreadId: "child-bookshelf",
        boundRunId: "run-cb",
        shortHandle: "d2",
        requestKey: "rk-d2",
        depth: 1,
        status: "running",
        runtimeMode: "auto",
        requestedTargetJson: JSON.stringify(TEST_SELECTION),
        payloadHash: "h2",
        createdAt: AT,
        updatedAt: AT,
      },
    ]).run();
    db.insert(deliverableAssociations).values([
      { entityKind: "delegation", entityId: "del-export", deliverableRef: "deliv:export", deliverableVersion: 1, createdAt: AT },
      { entityKind: "delegation", entityId: "del-bookshelf", deliverableRef: "deliv:bookshelf", deliverableVersion: 1, createdAt: AT },
    ]).run();

    // 1. Forged or cross-thread authorizationInputId reference is rejected (no fake provenance)
    const forgedRef = responsibilities.transfer({
      deliverableRef: "deliv:export",
      fromThreadId: "thread-a",
      toThreadId: "thread-b",
      expectedVersion: 1,
      requestKey: "rk-forged-ref",
      authorizationInputId: "inp-does-not-exist",
      authorizationBasis: "forged input ref",
    }, AT, { callerThreadId: "thread-b", callerKind: "agent", callerRunId: "run-b1", operator: "agent:thread-b" });
    expect(forgedRef).toMatchObject({ kind: "blocked", reason: "authorization_unverified" });

    const crossThreadRef = responsibilities.transfer({
      deliverableRef: "deliv:export",
      fromThreadId: "thread-a",
      toThreadId: "thread-b",
      expectedVersion: 1,
      requestKey: "rk-cross-ref",
      authorizationInputId: "inp-a1",
      authorizationBasis: "other thread input ref",
    }, AT, { callerThreadId: "thread-b", callerKind: "agent", callerRunId: "run-b1", operator: "agent:thread-b" });
    expect(crossThreadRef).toMatchObject({ kind: "blocked", reason: "authorization_unverified" });

    // 2. Agent transfer (omitting authorizationInputId, auto-traced from callerRunId) while child-export is STILL RUNNING -> writer_active
    const blockedByChild = responsibilities.transfer({
      deliverableRef: "deliv:export",
      fromThreadId: "thread-a",
      toThreadId: "thread-b",
      expectedVersion: 1,
      requestKey: "rk-child-active",
      authorizationBasis: "user told B to take over",
    }, AT, { callerThreadId: "thread-b", callerKind: "agent", callerRunId: "run-b1", operator: "agent:thread-b" });
    expect(blockedByChild).toMatchObject({ kind: "blocked", reason: "writer_active" });

    // 3. Complete/Terminate on thread-a while child-export is active ALSO blocks with writer_active
    const blockedClose = responsibilities.transfer({
      deliverableRef: "deliv:export",
      action: "complete",
      expectedVersion: 1,
      requestKey: "rk-close-active",
      authorizationBasis: "complete export",
    }, AT, { callerThreadId: "thread-a", callerKind: "user", operator: "user" });
    expect(blockedClose).toMatchObject({ kind: "blocked", reason: "writer_active" });

    // 4. Association conflict: associating del-bookshelf (already bound to bookshelf) with export -> association_conflict
    const assocConflict = responsibilities.transfer({
      deliverableRef: "deliv:export",
      fromThreadId: "thread-a",
      toThreadId: "thread-b",
      expectedVersion: 1,
      requestKey: "rk-assoc-conflict",
      authorizationInputId: "inp-b1",
      authorizationBasis: "user told B to take over",
      associatedDelegationIds: ["del-bookshelf"],
    }, AT, { callerThreadId: "thread-b", callerKind: "agent", callerRunId: "run-b1", operator: "agent:thread-b" });
    expect(assocConflict).toMatchObject({ kind: "conflict", reason: "association_conflict" });

    // 5. Settle del-export & del-bookshelf AND queue a MIXED delegation_result notification on thread-a
    db.update(runs).set({ status: "succeeded", finishedAt: AT }).where(eq(runs.id, "run-ce")).run();
    db.update(runs).set({ status: "succeeded", finishedAt: AT }).where(eq(runs.id, "run-cb")).run();
    db.insert(threadInputs).values({
      id: "mixed-notif",
      threadId: "thread-a",
      sourceKind: "delegation_result",
      deliveryMode: "queue",
      status: "queued",
      position: 1,
      prompt: "[auto] d1: completed\n[auto] d2: completed",
      delegationId: "del-export",
      delegationMetaJson: [
        { delegationId: "del-export", boundRunId: "run-ce", boundAttemptId: null },
        { delegationId: "del-bookshelf", boundRunId: "run-cb", boundAttemptId: null },
      ],
      attachmentsJson: [],
      expectedBindingJson: { projectId: "proj-1", worktreeId: null },
      selectionJson: TEST_SELECTION,
      policyJson: { runtimeMode: "auto", interactionMode: "default" },
      createdAt: AT,
      updatedAt: AT,
    }).run();
    db.update(delegations).set({ status: "completed", settledAt: AT, resultBody: "export report body", notifiedInputId: "mixed-notif" })
      .where(eq(delegations.id, "del-export")).run();
    db.update(delegations).set({ status: "completed", settledAt: AT, resultBody: "bookshelf report body", notifiedInputId: "mixed-notif" })
      .where(eq(delegations.id, "del-bookshelf")).run();

    // Transfer deliv:export to thread-b directly without requiring manual authorizationInputId (auto-traced to inp-b1)
    const transferred = responsibilities.transfer({
      deliverableRef: "deliv:export",
      fromThreadId: "thread-a",
      toThreadId: "thread-b",
      expectedVersion: 1,
      requestKey: "rk-transfer-split",
      authorizationBasis: "user handed export to B",
      associatedDelegationIds: ["del-export"],
    }, AT, { callerThreadId: "thread-b", callerKind: "agent", callerRunId: "run-b1", operator: "agent:thread-b" });
    expect(transferred).toMatchObject({
      kind: "transferred",
      responsibility: { ownerThreadId: "thread-b", version: 2 },
      receipt: { operator: "agent:thread-b", authorizationInputId: "inp-b1" },
    });

    // Verify transfer-time mixed queue split (review #4):
    // - mixed-notif remains queued on thread-a containing ONLY del-bookshelf!
    const splitInput = db.select().from(threadInputs).where(eq(threadInputs.id, "mixed-notif")).get()!;
    expect(splitInput.status).toBe("queued");
    expect(splitInput.delegationMetaJson?.map(m => m.delegationId)).toEqual(["del-bookshelf"]);
    expect(splitInput.prompt).toContain("d2");
    expect(splitInput.prompt).not.toContain("d1");

    // - late_transferred_result audit & late_delegation_notice recorded ONCE for del-export -> thread-b
    const auditsBefore = db.select().from(delegationAuditEvents)
      .where(eq(delegationAuditEvents.eventKind, "late_transferred_result")).all();
    expect(auditsBefore).toHaveLength(1);
    const bNoticesBefore = db.select().from(threadEvents)
      .where(eq(threadEvents.threadId, "thread-b")).all()
      .filter(e => e.payloadJson.includes("late_delegation_notice"));
    expect(bNoticesBefore).toHaveLength(1);

    // - Restart recovery scan re-invoking notify does NOT duplicate audit or notice!
    delegationsStore.recoverDelegations(AT);
    const auditsAfter = db.select().from(delegationAuditEvents)
      .where(eq(delegationAuditEvents.eventKind, "late_transferred_result")).all();
    expect(auditsAfter).toHaveLength(1);
    const bNoticesAfter = db.select().from(threadEvents)
      .where(eq(threadEvents.threadId, "thread-b")).all()
      .filter(e => e.payloadJson.includes("late_delegation_notice"));
    expect(bNoticesAfter).toHaveLength(1);

    // - B reads handoff and sees lateDelegations for del-export; unrelated thread-x sees nothing
    const readB = responsibilities.read({}, { callerThreadId: "thread-b", callerKind: "agent", projectId: "proj-1", worktreeId: null });
    expect(readB.lateDelegations?.map(d => d.delegationId)).toEqual(["del-export"]);
    const readX = responsibilities.read({}, { callerThreadId: "thread-x", callerKind: "agent", projectId: "proj-2", worktreeId: null });
    expect(readX.responsibilities).toEqual([]);
    expect(readX.lateDelegations).toBeUndefined();

    // 6. RequestKey conflict when associatedDelegationIds differs (review #12)
    const rkDiffAssoc = responsibilities.transfer({
      deliverableRef: "deliv:export",
      fromThreadId: "thread-a",
      toThreadId: "thread-b",
      expectedVersion: 1,
      requestKey: "rk-transfer-split",
      authorizationBasis: "user handed export to B",
      associatedDelegationIds: [],
    }, AT, { callerThreadId: "thread-b", callerKind: "agent", callerRunId: "run-b1", operator: "agent:thread-b" });
    expect(rkDiffAssoc).toMatchObject({ kind: "conflict", reason: "request_key_conflict" });

    // 6b. Former owner thread-a cannot complete deliv:export after transfer to thread-b
    const formerOwnerComplete = responsibilities.transfer({
      deliverableRef: "deliv:export",
      action: "complete",
      expectedVersion: 2,
      requestKey: "rk-former-owner-complete",
      authorizationBasis: "former owner trying to close",
    }, AT, { callerThreadId: "thread-a", callerKind: "agent", callerRunId: "run-a1", operator: "agent:thread-a" });
    expect(formerOwnerComplete).toMatchObject({ kind: "blocked", reason: "unauthorized_owner" });

    // Same requestKey and payload replays idempotently
    const replaySameKey = responsibilities.transfer({
      deliverableRef: "deliv:export",
      fromThreadId: "thread-a",
      toThreadId: "thread-b",
      expectedVersion: 1,
      requestKey: "rk-transfer-split",
      authorizationBasis: "user handed export to B",
      associatedDelegationIds: ["del-export"],
    }, AT, { callerThreadId: "thread-b", callerKind: "agent", callerRunId: "run-b1", operator: "agent:thread-b" });
    expect(replaySameKey).toMatchObject({ kind: "replayed", receipt: { version: 2, requestKey: "rk-transfer-split" } });

    // 7. MCP handler rejects managed read-only child on handoff_read & enforces recheck on revocation
    const sessions = new McpSessionRegistry();
    const childCred = sessions.issue("child-ro", "codex", undefined, "board");
    childCred.bind("sess-ro");
    seedUserInputAndRun(db, { inputId: "inp-ro", runId: "run-ro", threadId: "child-ro", projectId: "proj-1", cwd, status: "running" });
    db.insert(delegations).values({
      id: "del-ro",
      parentThreadId: "thread-a",
      parentRunId: "run-a1",
      childThreadId: "child-ro",
      boundRunId: "run-ro",
      shortHandle: "d3",
      requestKey: "rk-d3",
      depth: 1,
      status: "running",
      runtimeMode: "read-only",
      requestedTargetJson: JSON.stringify(TEST_SELECTION),
      payloadHash: "h3",
      createdAt: AT,
      updatedAt: AT,
    }).run();
    // Seed active attempt for child-ro so activeCaller succeeds and reaches handoff authorization
    db.insert(attempts).values({
      id: "att-ro",
      runId: "run-ro",
      instanceId: "codex",
      providerThreadId: "pt-ro",
      providerSessionId: "sess-ro",
      dispatchKind: "possiblyDelivered",
      dispatchedAt: AT,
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
    const handler = createOrchestrationHandler({
      sessions,
      board,
      now: () => AT,
      store: delegationsStore,
      facade,
      handoff: {
        read: async (threadId, query, caller) =>
          responsibilities.read(query, {
            callerThreadId: threadId,
            callerKind: caller?.callerKind ?? "user",
            projectId: "proj-1",
            worktreeId: null,
          }),
        transfer: async (threadId, body, caller) =>
          responsibilities.transfer(body, AT, {
            callerThreadId: threadId,
            callerKind: caller?.callerKind ?? "user",
            ...(caller?.callerRunId && { callerRunId: caller.callerRunId }),
            operator: caller?.callerKind === "agent" ? `agent:${threadId}` : "user",
            ...(caller?.recheck && { recheck: caller.recheck }),
          }),
      },
    });

    yield* Effect.promise(async () => {
      await expect(handler(childCred.mount.bearerToken, "handoff_read", {})).rejects.toMatchObject<Partial<ToolError>>({
        code: "caller_not_authorized",
      });

      // Test recheck revocation during async handoff_transfer
      const bCred = sessions.issue("thread-b", "codex", undefined, "parent");
      bCred.bind("sess-b");
      db.insert(attempts).values({
        id: "att-b",
        runId: "run-b1",
        instanceId: "codex",
        providerThreadId: "pt-b",
        providerSessionId: "sess-b",
        dispatchKind: "possiblyDelivered",
        dispatchedAt: AT,
      }).run();
      const revokingHandler = createOrchestrationHandler({
        sessions,
        board,
        now: () => AT,
        store: delegationsStore,
        facade,
        handoff: {
          read: async () => ({ responsibilities: [], handoffs: [] }),
          transfer: async (threadId, body, caller) => {
            bCred.revoke();
            return responsibilities.transfer(body, AT, {
              callerThreadId: threadId,
              callerKind: "agent",
              ...(caller?.callerRunId && { callerRunId: caller.callerRunId }),
              operator: `agent:${threadId}`,
              ...(caller?.recheck && { recheck: caller.recheck }),
            });
          },
        },
      });
      await expect(revokingHandler(bCred.mount.bearerToken, "handoff_transfer", {
        deliverableRef: "deliv:export",
        action: "complete",
        expectedVersion: 2,
        requestKey: "rk-revoked",
        authorizationInputId: "inp-b1",
        authorizationBasis: "user completed export",
      })).rejects.toMatchObject<Partial<ToolError>>({ code: "caller_not_authorized" });
      // Ensure DB was NOT mutated by the revoked call
      expect(responsibilities.get("deliv:export")?.status).toBe("active");
      expect(responsibilities.get("deliv:export")?.version).toBe(2);

      // 8. Send use-case fingerprint includes deliverableRef (review #12)
      const sendStore = createSendCommandStore(db);
      const send = createSendMessageUseCase({
        authorizeThreadAccess: () => {},
        prepare: async () => ({
          checkedBinding: workspaceStore.readBinding("thread-b"),
          firstContext: makeContext(cwd, "proj-1"),
        }),
        store: sendStore,
        now: () => AT,
      });
      const sent1 = await send({
        scope: "local",
        commandId: "send-deliv-1",
        threadId: "thread-b",
        prompt: "work",
        selection: TEST_SELECTION,
        policy: { runtimeMode: "auto", interactionMode: "default" },
        deliverableRef: "deliv:export",
      });
      expect(sent1.kind).toBe("accepted");
      const sentConflict = await send({
        scope: "local",
        commandId: "send-deliv-1",
        threadId: "thread-b",
        prompt: "work",
        selection: TEST_SELECTION,
        policy: { runtimeMode: "auto", interactionMode: "default" },
        deliverableRef: "deliv:bookshelf",
      });
      expect(sentConflict.kind).toBe("commandConflict");

      // 9. OrchestrationFacade spawn payloadHash includes deliverableRef (review #12)
      const bookshelfSpawnHash = createHash("sha256").update(JSON.stringify({
        target: TEST_SELECTION,
        prompt: "run export task",
        refs: [],
        role: undefined,
        title: undefined,
        runtimeMode: undefined,
        interactionMode: undefined,
        deliverableRef: "deliv:bookshelf",
      })).digest("hex");
      db.insert(delegations).values({
        id: "del-b-rk",
        parentThreadId: "thread-b",
        parentRunId: "run-b1",
        childThreadId: "child-ro",
        boundRunId: null,
        shortHandle: "d9",
        requestKey: "spawn-deliv-rk",
        depth: 1,
        status: "queued",
        runtimeMode: "auto",
        requestedTargetJson: JSON.stringify(TEST_SELECTION),
        payloadHash: bookshelfSpawnHash,
        createdAt: AT,
        updatedAt: AT,
      }).run();
      const replayedSpawn = await facade.spawn({
        parentThreadId: "thread-b",
        parentRunId: "run-b1",
        instanceId: "codex",
        context: makeContext(cwd, "proj-1"),
      }, {
        prompt: "run export task",
        deliverableRef: "deliv:bookshelf",
        requestKey: "spawn-deliv-rk",
      });
      expect(replayedSpawn.delegationId).toBe("del-b-rk");
      await expect(facade.spawn({
        parentThreadId: "thread-b",
        parentRunId: "run-b1",
        instanceId: "codex",
        context: makeContext(cwd, "proj-1"),
      }, {
        prompt: "run export task",
        deliverableRef: "deliv:export",
        requestKey: "spawn-deliv-rk",
      })).rejects.toMatchObject({ code: "request_key_conflict" });
    });
  })));

it.live("enforces stale responsibility across claimNext, multi-hop continuations, restart, steer, pre-dispatch split, and P2 manual resume", () =>
  Effect.scoped(Effect.gen(function* () {
    const db = yield* openSqliteDatabaseScoped({ dbPath: ":memory:", migrationsFolder });
    const responsibilities = createResponsibilityStore(db);
    const execution = createRuntimeExecutionStore(db);
    const cwd = "/workspace/demo";

    seedThread(db, "thread-a", "proj-1");
    seedThread(db, "thread-b", "proj-1");
    seedThread(db, "child-exp", "proj-1", { readOnly: true, parentThreadId: "thread-a" });
    seedThread(db, "child-shelf", "proj-1", { readOnly: true, parentThreadId: "thread-a" });
    seedUserInputAndRun(db, { inputId: "inp-a-root", runId: "run-a-root", threadId: "thread-a", projectId: "proj-1", cwd });
    seedUserInputAndRun(db, { inputId: "inp-b-root", runId: "run-b-root", threadId: "thread-b", projectId: "proj-1", cwd });

    // Register export & bookshelf on thread-a
    expect(responsibilities.transfer({
      deliverableRef: "deliv:export", fromThreadId: "thread-a", toThreadId: "thread-a",
      expectedVersion: 0, requestKey: "rk-e0", authorizationBasis: "reg export",
    }, AT, { callerThreadId: "thread-a", callerKind: "user", operator: "user" }).kind).toBe("transferred");
    expect(responsibilities.transfer({
      deliverableRef: "deliv:bookshelf", fromThreadId: "thread-a", toThreadId: "thread-a",
      expectedVersion: 0, requestKey: "rk-s0", authorizationBasis: "reg shelf",
    }, AT, { callerThreadId: "thread-a", callerKind: "user", operator: "user" }).kind).toBe("transferred");

    // Parent input bound to deliv:export@v1, child-exp inherits, child-shelf explicitly bound to deliv:bookshelf@v1
    db.insert(deliverableAssociations).values({
      entityKind: "input", entityId: "inp-a-root", deliverableRef: "deliv:export", deliverableVersion: 1, createdAt: AT,
    }).run();
    seedUserInputAndRun(db, { inputId: "inp-ce-q", runId: "run-ce-q", threadId: "child-exp", projectId: "proj-1", cwd, status: "queued", inputStatus: "queued" });
    seedUserInputAndRun(db, { inputId: "inp-cs-q", runId: "run-cs-q", threadId: "child-shelf", projectId: "proj-1", cwd: "/workspace/demo-bookshelf", status: "queued", inputStatus: "queued" });
    db.insert(delegations).values([
      {
        id: "del-exp-q", parentThreadId: "thread-a", parentRunId: "run-a-root", childThreadId: "child-exp",
        boundRunId: "run-ce-q", shortHandle: "d1", requestKey: "rk-ce-q", depth: 1, status: "queued",
        runtimeMode: "auto", requestedTargetJson: JSON.stringify(TEST_SELECTION), payloadHash: "h1", createdAt: AT, updatedAt: AT,
      },
      {
        id: "del-shelf-q", parentThreadId: "thread-a", parentRunId: "run-a-root", childThreadId: "child-shelf",
        boundRunId: "run-cs-q", shortHandle: "d2", requestKey: "rk-cs-q", depth: 1, status: "queued",
        runtimeMode: "auto", requestedTargetJson: JSON.stringify(TEST_SELECTION), payloadHash: "h2", createdAt: AT, updatedAt: AT,
      },
    ]).run();
    // Direct association on del-shelf-q beats parent input's deliv:export association
    db.insert(deliverableAssociations).values({
      entityKind: "delegation", entityId: "del-shelf-q", deliverableRef: "deliv:bookshelf", deliverableVersion: 1, createdAt: AT,
    }).run();

    // Transfer deliv:export to thread-b (after settling any running checks; here queued runs are read by claimNext)
    // Mark child-exp delegation as completed only? No: transfer first while child-exp is read-only? Use user transfer with child-exp queued -> wait, checkAssociatedWritersIdle blocks active writable children!
    // So set del-exp-q temporarily to a separate thread or test after transferring deliv:export:
    // Actually bind del-exp-q's association BEFORE transfer while del-exp-q is read-only or bind via direct DB update?
    // Better: test with del-exp-q bound on version 1, transfer via user while no active writable child, then enqueue stale child/restart!
    db.update(delegations).set({ runtimeMode: "read-only" }).where(eq(delegations.id, "del-exp-q")).run();
    expect(responsibilities.transfer({
      deliverableRef: "deliv:export", fromThreadId: "thread-a", toThreadId: "thread-b",
      expectedVersion: 1, requestKey: "rk-e1", authorizationBasis: "hand export to B",
    }, AT, { callerThreadId: "thread-a", callerKind: "user", operator: "user" }).kind).toBe("transferred");
    db.update(delegations).set({ runtimeMode: "auto" }).where(eq(delegations.id, "del-exp-q")).run();

    // 1. claimNext cancels stale child-exp Run, settles del-exp-q as interrupted, AND claims unrelated child-shelf Run!
    const claimed = execution.claimNext(AT);
    expect(claimed?.runId).toBe("run-cs-q");
    expect(db.select().from(runs).where(eq(runs.id, "run-ce-q")).get()?.status).toBe("cancelled");
    expect(db.select().from(delegations).where(eq(delegations.id, "del-exp-q")).get()).toMatchObject({
      status: "interrupted",
      errorCode: "staleResponsibility",
    });

    // 2. Multi-hop continuation (2 hops) + P2 manual resume (no-queue returns blocked AND persists marker!)
    db.insert(threadInputs).values({
      id: "inp-cont-1", threadId: "thread-a", sourceKind: "continuation",
      continuationJson: { kind: "manual_resume", sourceRunId: "run-a-root" },
      deliveryMode: "queue", status: "dispatched", position: 0, prompt: "continue 1",
      attachmentsJson: [], expectedBindingJson: { projectId: "proj-1", worktreeId: null },
      selectionJson: TEST_SELECTION, policyJson: { runtimeMode: "auto", interactionMode: "default" }, createdAt: AT, updatedAt: AT,
    }).run();
    db.insert(runs).values({
      id: "run-cont-1", threadId: "thread-a", inputId: "inp-cont-1", status: "cancelled",
      firstContextJson: makeContext(cwd, "proj-1"), createdAt: AT, startedAt: AT, finishedAt: AT,
    }).run();
    db.insert(threadInputs).values({
      id: "inp-cont-2", threadId: "thread-a", sourceKind: "continuation",
      continuationJson: { kind: "manual_resume", sourceRunId: "run-cont-1" },
      deliveryMode: "queue", status: "dispatched", position: 0, prompt: "continue 2",
      attachmentsJson: [], expectedBindingJson: { projectId: "proj-1", worktreeId: null },
      selectionJson: TEST_SELECTION, policyJson: { runtimeMode: "auto", interactionMode: "default" }, createdAt: "2026-12-18T00:01:00.000Z", updatedAt: "2026-12-18T00:01:00.000Z",
    }).run();
    db.insert(runs).values({
      id: "run-cont-2", threadId: "thread-a", inputId: "inp-cont-2", status: "cancelled",
      firstContextJson: makeContext(cwd, "proj-1"), createdAt: "2026-12-18T00:01:00.000Z", startedAt: "2026-12-18T00:01:00.000Z", finishedAt: "2026-12-18T00:01:00.000Z",
    }).run();

    // P2 no-queue manual resume on 2-hop continuation MUST return blocked(stale_responsibility) and persist marker
    const resumeNoQueue = execution.resumeThread("thread-a", "cmd-resume-nq", "continue", AT, false);
    expect(resumeNoQueue).toMatchObject({ kind: "blocked", reason: "stale_responsibility" });
    const resumeMarkers = db.select().from(threadEvents).where(eq(threadEvents.threadId, "thread-a")).all()
      .filter(e => e.payloadJson.includes("stale_responsibility_blocked") && e.payloadJson.includes("run-cont-2"));
    expect(resumeMarkers).toHaveLength(1);

    // Restart auto-continuation on stale 2-hop run MUST skip without queueing
    const restartSkipped = execution.enqueueRestart({
      runId: "run-cont-2", threadId: "thread-a", firstContext: makeContext(cwd, "proj-1"),
      createdAt: "2026-12-18T00:01:00.000Z", finishedAt: "2026-12-18T00:01:00.000Z",
    }, "continue", "2026-12-18T00:00:00.000Z", 3, true);
    expect(restartSkipped).toBe("skipped");

    // Review #3 counterexample: child thread input has NO direct association, ONLY delegation has deliv:export@v1 -> restart MUST skip & settle delegation
    seedThread(db, "child-restart-exp", "proj-1", { readOnly: true, parentThreadId: "thread-a" });
    seedUserInputAndRun(db, { inputId: "inp-cr-exp", runId: "run-cr-exp", threadId: "child-restart-exp", projectId: "proj-1", cwd, status: "succeeded" });
    db.update(runs).set({ status: "cancelled", finishedAt: AT }).where(eq(runs.id, "run-cr-exp")).run();
    db.insert(attempts).values({
      id: "att-cr-exp", runId: "run-cr-exp", instanceId: "codex", providerThreadId: "pt-cr-exp",
      providerSessionId: "s-cr-exp", dispatchKind: "possiblyDelivered", dispatchedAt: AT, lossReason: "hostRestart", lostAt: AT,
    }).run();
    db.insert(delegations).values({
      id: "del-cr-exp", parentThreadId: "thread-a", parentRunId: "run-a-root", childThreadId: "child-restart-exp",
      boundRunId: "run-cr-exp", boundAttemptId: "att-cr-exp", shortHandle: "d9", requestKey: "rk-cr-exp", depth: 1, status: "running",
      runtimeMode: "auto", requestedTargetJson: JSON.stringify(TEST_SELECTION), payloadHash: "hcr", createdAt: AT, updatedAt: AT,
    }).run();
    db.insert(deliverableAssociations).values({
      entityKind: "delegation", entityId: "del-cr-exp", deliverableRef: "deliv:export", deliverableVersion: 1, createdAt: AT,
    }).run();
    const childRestartSkipped = execution.enqueueRestart({
      runId: "run-cr-exp", threadId: "child-restart-exp", firstContext: makeContext(cwd, "proj-1"),
      createdAt: AT, finishedAt: AT,
    }, "continue", "2026-12-17T23:55:00.000Z", 3, true);
    expect(childRestartSkipped).toBe("skipped");
    expect(db.select().from(delegations).where(eq(delegations.id, "del-cr-exp")).get()).toMatchObject({
      status: "interrupted",
      errorCode: "staleResponsibility",
    });

    // 3. P2 paused-queue manual resume with stale head cancels head & returns blocked (NOT resumed_queue!)
    db.insert(threadInputs).values({
      id: "inp-stale-head", threadId: "thread-a", sourceKind: "continuation",
      continuationJson: { kind: "manual_resume", sourceRunId: "run-cont-2" },
      deliveryMode: "queue", status: "queued", position: 0, prompt: "stale queued head",
      attachmentsJson: [], expectedBindingJson: { projectId: "proj-1", worktreeId: null },
      selectionJson: TEST_SELECTION, policyJson: { runtimeMode: "auto", interactionMode: "default" }, createdAt: AT, updatedAt: AT,
    }).run();
    db.update(threads).set({ queueState: "paused", queuePauseReason: "preflight_failed" }).where(eq(threads.id, "thread-a")).run();
    const resumePaused = execution.resumeThread("thread-a", "cmd-resume-q", "continue", AT, false);
    expect(resumePaused).toMatchObject({ kind: "blocked", reason: "stale_responsibility" });
    expect(db.select().from(threadInputs).where(eq(threadInputs.id, "inp-stale-head")).get()?.status).toBe("cancelled");

    // 4. Pre-dispatch mixed delegation_result split in finishPreflight (only del-shelf-q remains!)
    // Finish run-cs-q first so the shared checkout write lock is free for thread-a's callback run.
    db.update(runs).set({ status: "succeeded", startedAt: AT, finishedAt: AT }).where(eq(runs.id, "run-cs-q")).run();
    db.update(delegations).set({ status: "completed", settledAt: AT }).where(eq(delegations.id, "del-shelf-q")).run();
    db.insert(threadInputs).values({
      id: "inp-pre-dispatch-mix", threadId: "thread-a", sourceKind: "delegation_result",
      deliveryMode: "queue", status: "queued", position: 0,
      prompt: "[auto] d1: interrupted\n[auto] d2: completed",
      delegationId: "del-exp-q",
      delegationMetaJson: [
        { delegationId: "del-exp-q", boundRunId: "run-ce-q", boundAttemptId: null },
        { delegationId: "del-shelf-q", boundRunId: "run-cs-q", boundAttemptId: null },
      ],
      attachmentsJson: [], expectedBindingJson: { projectId: "proj-1", worktreeId: null },
      selectionJson: TEST_SELECTION, policyJson: { runtimeMode: "auto", interactionMode: "default" }, createdAt: AT, updatedAt: AT,
    }).run();
    const head = execution.nextInput()!;
    expect(head.id).toBe("inp-pre-dispatch-mix");
    const preflighted = execution.finishPreflight(head, {
      firstContext: makeContext(cwd, "proj-1"),
      binding: { binding: { projectId: "proj-1", worktreeId: null }, project: null, slot: null },
    }, AT, false);
    expect(preflighted?.prompt).toContain("d2");
    expect(preflighted?.prompt).not.toContain("d1");

    // 5. promote_to_steer on stale queued input throws PolicyNotAllowed AND durably cancels + records marker
    db.update(runs).set({ status: "running", startedAt: AT, finishedAt: null }).where(eq(runs.id, preflighted!.runId)).run();
    db.insert(threadInputs).values({
      id: "inp-stale-steer", threadId: "thread-a", sourceKind: "user",
      deliveryMode: "queue", status: "queued", position: 0, prompt: "steer stale export",
      attachmentsJson: [], expectedBindingJson: { projectId: "proj-1", worktreeId: null },
      selectionJson: TEST_SELECTION, policyJson: { runtimeMode: "auto", interactionMode: "default" }, createdAt: AT, updatedAt: AT,
    }).run();
    db.insert(deliverableAssociations).values({
      entityKind: "input", entityId: "inp-stale-steer", deliverableRef: "deliv:export", deliverableVersion: 1, createdAt: AT,
    }).run();
    expect(() => execution.mutateInput("thread-a", "inp-stale-steer", { kind: "promote_to_steer" }, preflighted!.runId, AT))
      .toThrow(/Runtime:PolicyNotAllowed/);
    expect(db.select().from(threadInputs).where(eq(threadInputs.id, "inp-stale-steer")).get()?.status).toBe("cancelled");
    expect(db.select().from(threadEvents).where(eq(threadEvents.threadId, "thread-a")).all()
      .some(e => e.payloadJson.includes("stale_responsibility_blocked") && e.payloadJson.includes("inp-stale-steer"))).toBe(true);
  })));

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

it.live("exposes M1.9 MCP tools by strict scope, runs direct single-call A->B v0 transfer without approvals, enforces security/CAS/drift, and disposes multi-deliverable delete", () =>
  Effect.scoped(Effect.gen(function* () {
    const root = mkdtempSync(join(tmpdir(), "workloom-mcp-e2e-"));
    yield* Effect.addFinalizer(() => Effect.sync(() => rmSync(root, { recursive: true, force: true })));
    const repo = join(root, "repo");
    mkdirSync(repo);
    execFileSync("git", ["init", "-q", "-b", "main", repo]);
    execFileSync("git", ["-C", repo, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-q", "--allow-empty", "-m", "base"]);

    let nextSession = 0;
    const mountByThread = new Map<string, NonNullable<ProviderOpenSessionInput["orchestrationMcp"]>>();
    const startedByThread = new Map<string, Queue.Queue<ProviderTurnInput>>();
    const startedQueue = (threadId: string) => {
      let q = startedByThread.get(threadId);
      if (!q) {
        q = Effect.runSync(Queue.unbounded<ProviderTurnInput>());
        startedByThread.set(threadId, q);
      }
      return q;
    };
    const takeTurn = (threadId: string) =>
      Effect.runPromise(
        Queue.take(startedQueue(threadId)).pipe(
          Effect.timeoutOption("2 seconds"),
        ),
      ).then(opt => {
        if (opt._tag === "None") throw new Error(`Timed out waiting for startTurn on ${threadId}`);
        return opt.value;
      });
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
      openSession: input => {
        const sessionId = `session-${++nextSession}`;
        const events = Effect.runSync(Queue.unbounded<ProviderSessionEvent, Cause.Done>());
        return Effect.succeed({
          instanceId: "codex",
          driverKind: "codex",
          providerSessionId: sessionId,
          subscribeEvents: () => Effect.succeed({ events: Stream.fromQueue(events) }),
          ensureThread: ensureInput => {
            queuesByThread.set(ensureInput.threadId, { sessionId, events });
            if (input.orchestrationMcp) mountByThread.set(ensureInput.threadId, input.orchestrationMcp);
            return Effect.succeed("thread-" + ensureInput.threadId);
          },
          resumeThread: () => Effect.void,
          startTurn: turnInput => {
            queuesByThread.set(turnInput.threadId, { sessionId, events });
            if (input.orchestrationMcp) mountByThread.set(turnInput.threadId, input.orchestrationMcp);
            return Queue.offer(startedQueue(turnInput.threadId), turnInput).pipe(Effect.as("turn-" + turnInput.runId));
          },
          interruptTurn: interruptInput => Queue.offer(events, {
            ...interruptInput,
            providerSessionId: sessionId,
            at: new Date().toISOString(),
            type: "turn.terminal",
            status: "interrupted",
          }).pipe(Effect.asVoid),
          respondToRuntimeRequest: () => Effect.void,
          readThreadSnapshot: snapInput => Effect.succeed({
            threadId: snapInput.threadId,
            providerThreadId: snapInput.providerThreadId,
            capturedAt: "2026-12-18T00:00:00Z",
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
      auth: { status: "authenticated" }, checkedAt: "2026-12-18T00:00:00Z", supportedRuntimeModes: ["auto", "read-only"],
      models: [
        { slug: "test", name: "Test", isCustom: false, capabilities: null },
        { slug: "alt", name: "Alt", isCustom: false, capabilities: null },
      ],
      skills: [],
      slashCommands: [],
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
    const project = await post(url, "/api/projects", { name: "Demo", workspaceRoot: repo });
    const waitRunning = async (threadId: string, turn: ProviderTurnInput) => {
      const abort = new AbortController();
      try {
        const snap0 = await fetch(url + "/api/threads/" + threadId).then(r => r.json());
        const next = await readFrames(url + `/api/threads/${threadId}/stream?afterSeq=${snap0.throughSeq}`, abort.signal);
        const isRunningWithStart = (snap: { runs?: { id: string; status: string }[]; attempts?: { runId: string; native?: { startedAt?: string | null } }[] }) =>
          snap.runs?.some(r => r.id === turn.runId && r.status === "running") &&
          snap.attempts?.some(a => a.runId === turn.runId && Boolean(a.native?.startedAt));
        if (!snap0.runs?.some((r: { id: string; status: string }) => r.id === turn.runId && r.status === "running")) {
          while (true) {
            const frame = await next();
            if (frame.type === "sync.event" && frame.entry.change.kind === "runUpdated" &&
                frame.entry.change.run.id === turn.runId && frame.entry.change.run.status === "running") {
              break;
            }
          }
        }
        const entry = queuesByThread.get(threadId)!;
        const at = new Date().toISOString();
        await Effect.runPromise(Queue.offer(entry.events, {
          ...turn,
          type: "turn.started",
          providerTurnId: "turn-" + turn.runId,
          providerSessionId: entry.sessionId,
          startedAt: at,
          at,
        }));
        const snap1 = await fetch(url + "/api/threads/" + threadId).then(r => r.json());
        if (isRunningWithStart(snap1)) return;
        while (true) {
          const frame = await next();
          if (frame.type === "sync.event" && frame.entry.change.kind === "attemptUpdated" &&
              frame.entry.change.attempt.runId === turn.runId && frame.entry.change.attempt.native?.startedAt) {
            return;
          }
        }
      } finally {
        abort.abort();
      }
    };
    const waitRunSettled = async (threadId: string, runId: string) => {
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
    const mcpRpc = async (mount: { endpointUrl: string; bearerToken: string }, method: string, params: object = {}) => {
      const res = await fetch(mount.endpointUrl, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer " + mount.bearerToken },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      });
      expect(res.status).toBe(200);
      return res.json() as Promise<{ result?: { tools?: { name: string }[]; content?: { text: string }[]; isError?: boolean }; error?: unknown }>;
    };
    const mcpCall = async (mount: { endpointUrl: string; bearerToken: string }, name: string, args: object = {}) => {
      const rpc = await mcpRpc(mount, "tools/call", { name, arguments: args });
      return {
        isError: rpc.result?.isError === true,
        data: JSON.parse(rpc.result!.content![0]!.text),
      };
    };
    const settleTurn = async (threadId: string, turn: ProviderTurnInput) => {
      const entry = queuesByThread.get(threadId)!;
      const settled = waitRunSettled(threadId, turn.runId);
      await Effect.runPromise(Queue.offer(entry.events, {
        ...turn,
        type: "turn.terminal",
        providerTurnId: "turn-" + turn.runId,
        providerSessionId: entry.sessionId,
        at: new Date().toISOString(),
        status: "completed",
      }));
      await settled;
    };

    // 1. Launch collaborating parent thread-a -> scope "parent" (all 16 tools)
    await post(url, "/api/threads/launch", {
      threadId: "thread-a",
      commandId: "launch-a",
      prompt: "coordinate export",
      collaborationEnabled: true,
      selection: TEST_SELECTION,
      policy: { runtimeMode: "auto" },
      binding: { projectId: project.id, worktreeId: null },
    });
    const turnA1 = await takeTurn("thread-a");
    await waitRunning("thread-a", turnA1);
    const mountA = mountByThread.get("thread-a")!;
    const listA = await mcpRpc(mountA, "tools/list");
    expect(listA.result?.tools?.map(t => t.name)).toEqual([
      "agent_targets", "agent_spawn", "agent_ps", "agent_read_result", "agent_follow_up",
      "agent_read_thread", "agent_answer", "agent_kill", "agent_interrupt", "agent_record_disposition",
      "agent_presets", "handoff_read", "handoff_transfer", "board_read", "board_write", "agent_query_run_details",
    ]);

    // 2. Normal dispatch requires NO pre-registration or v0 self-transfer; passing an unregistered deliverableRef is still rejected
    const readA0 = await mcpCall(mountA, "handoff_read", { includeCandidate: true });
    expect(readA0.isError).toBe(false);
    expect(readA0.data.currentCandidate?.headCommit).toBeTruthy();
    expect(readA0.data.responsibilities).toEqual([]);
    const unownedSpawn = await mcpCall(mountA, "agent_spawn", {
      prompt: "should fail for unregistered deliverable",
      runtimeMode: "read-only",
      deliverableRef: "deliv:unregistered",
      requestKey: "rk-spawn-unowned",
      role: "researcher",
    });
    expect(unownedSpawn.isError).toBe(true);

    // Normal agent_spawn without deliverableRef succeeds -> child starts with scope "board" (4 tools only)
    const spawned = await mcpCall(mountA, "agent_spawn", {
      prompt: "research export",
      runtimeMode: "read-only",
      requestKey: "rk-spawn-exp",
      role: "researcher",
    });
    expect(spawned.isError).toBe(false);
    const childDelegationId: string = spawned.data.delegationId;
    const childThreadId: string = spawned.data.childThreadId;
    const childHandle: string = spawned.data.handle;
    const childTurn1 = await takeTurn(childThreadId);
    await waitRunning(childThreadId, childTurn1);
    const mountChild = mountByThread.get(childThreadId)!;
    const listChild = await mcpRpc(mountChild, "tools/list");
    expect(listChild.result?.tools?.map(t => t.name)).toEqual(["board_read", "board_write", "agent_read_thread", "agent_query_run_details"]);

    // Managed child ("board") CAN self-read own rounds, CANNOT read parent/other threads, CANNOT call handoff_* or agent_*
    const childSelfRead = await mcpCall(mountChild, "agent_read_thread", { threadId: childThreadId, view: "rounds" });
    expect(childSelfRead.isError).toBe(false);
    expect(childSelfRead.data.threadId).toBe(childThreadId);
    const childCrossRead = await mcpCall(mountChild, "agent_read_thread", { threadId: "thread-a", view: "rounds" });
    expect(childCrossRead).toMatchObject({ isError: true, data: { code: "caller_not_authorized" } });
    const childHandoffRead = await mcpCall(mountChild, "handoff_read", {});
    expect(childHandoffRead).toMatchObject({ isError: true, data: { code: "caller_not_authorized" } });
    const childHandoffTransfer = await mcpCall(mountChild, "handoff_transfer", {
      deliverableRef: "deliv:export", expectedVersion: 1, requestKey: "rk-child-bad",
      authorizationInputId: "fake", authorizationBasis: "bad",
    });
    expect(childHandoffTransfer).toMatchObject({ isError: true, data: { code: "caller_not_authorized" } });

    // 3. Parent interrupts child's active Run via MCP agent_interrupt -> keeps member reusable, then follows up with selection switch
    const childSettled = waitRunSettled(childThreadId, childTurn1.runId);
    const interrupted = await mcpCall(mountA, "agent_interrupt", {
      handle: childHandle,
      expectedRunId: childTurn1.runId,
      requestKey: "rk-int-1",
      reason: "pause for format change",
    });
    expect(interrupted.isError).toBe(false);
    expect(interrupted.data).toMatchObject({ outcome: "accepted", canFollowUp: true, expectedRunId: childTurn1.runId });
    await childSettled;

    const followedUp = await mcpCall(mountA, "agent_follow_up", {
      childThreadId,
      commandId: "fu-switch-model",
      prompt: "switch to alt model and summarize",
      deliveryMode: "queue",
      selection: { instanceId: "codex", model: "alt" },
    });
    expect(followedUp.isError).toBe(false);
    expect(followedUp.data.kind).toBe("accepted");

    const childTurn2 = await takeTurn(childThreadId);
    await waitRunning(childThreadId, childTurn2);
    await settleTurn(childThreadId, childTurn2);

    // 4. Parent cannot adopt an interrupted delegation; adopting the completed follow-up delegation succeeds
    const interruptedAdopt = await mcpCall(mountA, "agent_record_disposition", {
      handle: childHandle,
      disposition: "adopted",
      candidateRef: "commit:abc1234",
    });
    expect(interruptedAdopt).toMatchObject({ isError: true, data: { code: "Runtime:PolicyNotAllowed" } });
    const psBeforeAdopt = await mcpCall(mountA, "agent_ps", { includeTerminal: true });
    const completedFollowUpHandle = (psBeforeAdopt.data as Array<{ handle: string; status: string }>)
      .find(item => item.handle !== childHandle && item.status === "completed")?.handle;
    expect(completedFollowUpHandle).toBeDefined();
    const disposed = await mcpCall(mountA, "agent_record_disposition", {
      handle: completedFollowUpHandle,
      disposition: "adopted",
      candidateRef: "commit:abc1234",
      note: "verified CSV format",
    });
    expect(disposed.isError).toBe(false);
    expect(disposed.data).toMatchObject({ disposition: "adopted", candidateRef: "commit:abc1234" });
    const psAfter = await mcpCall(mountA, "agent_ps", { handle: completedFollowUpHandle });
    expect(psAfter.data[0]?.resultDisposition).toMatchObject({ disposition: "adopted", candidateRef: "commit:abc1234" });
    await settleTurn("thread-a", turnA1);
    // Settle the auto-queued delegation callback on thread-a so thread-a has no active writer during takeover
    const turnACallback = await takeTurn("thread-a");
    await waitRunning("thread-a", turnACallback);
    await settleTurn("thread-a", turnACallback);

    // 5. Launch non-managed root thread-b (collaborationEnabled: false) referencing thread-a -> scope "root" (6 tools only)
    await post(url, "/api/threads/launch", {
      threadId: "thread-b",
      commandId: "launch-b-research",
      collaborationEnabled: false,
      prompt: "只研究导出隐私，不移交责任；以后 deliv:export 由 thread-b 负责",
      references: [{ kind: "thread", threadId: "thread-a" }],
      selection: TEST_SELECTION,
      policy: { runtimeMode: "auto" },
      binding: { projectId: project.id, worktreeId: null },
    });
    const turnBResearch = await takeTurn("thread-b");
    await waitRunning("thread-b", turnBResearch);
    const mountB = mountByThread.get("thread-b")!;
    const listB = await mcpRpc(mountB, "tools/list");
    expect(listB.result?.tools?.map(t => t.name)).toEqual([
      "board_read", "board_write", "agent_read_thread", "handoff_read", "handoff_transfer", "agent_query_run_details",
    ]);

    // Non-managed root cannot invoke orchestration tools
    expect(await mcpCall(mountB, "agent_spawn", { prompt: "forbidden" })).toMatchObject({
      isError: true,
      data: { code: "caller_not_authorized" },
    });

    // Authorized peer agent_read_thread(view:"rounds") succeeds AND redacts thread-a's private child tasks!
    const peerRounds = await mcpCall(mountB, "agent_read_thread", { threadId: "thread-a", view: "rounds" });
    expect(peerRounds.isError).toBe(false);
    expect(peerRounds.data.rounds.length).toBeGreaterThan(0);
    for (const round of peerRounds.data.rounds) {
      expect(round.tasks).toEqual([]);
    }
    // Reading thread-a's child directly from thread-b is rejected!
    expect(await mcpCall(mountB, "agent_read_thread", { threadId: childThreadId, view: "rounds" })).toMatchObject({
      isError: true,
      data: { code: "caller_not_authorized" },
    });

    // Research prompt has NO <responsibility_authorization> block; natural research handoff does not register responsibility or create pending approvals
    const researchBlocks = turnBResearch.hostInstructions ?? [];
    expect(researchBlocks.some(b => b.key === "responsibility_authorization")).toBe(false);
    const readB0 = await mcpCall(mountB, "handoff_read", { ownerThreadId: "thread-a" });
    expect(readB0.isError).toBe(false);
    expect(readB0.data.responsibilities).toEqual([]);
    await settleTurn("thread-b", turnBResearch);
    const snapBResearchAfter = await fetch(url + "/api/threads/thread-b").then(r => r.json());
    expect(snapBResearchAfter.pendingRequests).toEqual([]);

    // Unrelated thread-x (no peer reference to thread-a) is immediately blocked with unauthorized_owner and creates NO pending request
    await post(url, "/api/threads/launch", {
      threadId: "thread-x",
      commandId: "launch-x",
      prompt: "hijack export",
      selection: TEST_SELECTION,
      policy: { runtimeMode: "auto" },
      binding: { projectId: project.id, worktreeId: null },
    });
    const turnX = await takeTurn("thread-x");
    await waitRunning("thread-x", turnX);
    const mountX = mountByThread.get("thread-x")!;
    const hijackX = await mcpCall(mountX, "handoff_transfer", {
      deliverableRef: "deliv:export",
      fromThreadId: "thread-a",
      toThreadId: "thread-x",
      expectedVersion: 0,
      requestKey: "rk-x-hijack",
      authorizationBasis: "forged",
      candidateBaseline: readB0.data.currentCandidate,
    });
    expect(hijackX.isError).toBe(false);
    expect(hijackX.data).toMatchObject({ kind: "blocked", reason: "unauthorized_owner", current: null });
    const snapX = await fetch(url + "/api/threads/thread-x").then(r => r.json());
    expect(snapX.pendingRequests).toEqual([]);
    await settleTurn("thread-x", turnX);

    // 6. Natural user takeover request on thread-b (plain text, NO form/approval card!) -> single handoff_transfer registers A->B at v0 directly
    const naturalSend = await post(url, "/api/threads/thread-b/send", {
      commandId: "cmd-b-natural-takeover",
      prompt: "以后导出由乙负责交付，书架和阅读器留给甲。",
      selection: TEST_SELECTION,
      policy: { runtimeMode: "auto" },
    });
    expect(naturalSend.kind).toBe("accepted");
    const turnBTakeover = await takeTurn("thread-b");
    await waitRunning("thread-b", turnBTakeover);
    // No <responsibility_authorization> copy-paste block injected
    expect((turnBTakeover.hostInstructions ?? []).some(b => b.key === "responsibility_authorization")).toBe(false);

    const mountB2 = mountByThread.get("thread-b")!;
    const readB1 = await mcpCall(mountB2, "handoff_read", { ownerThreadId: "thread-a" });
    const transferred = await mcpCall(mountB2, "handoff_transfer", {
      deliverableRef: "deliv:export",
      title: "CSV 导出",
      scopeBoundary: "仅书名与当前页码，不含正文与批注",
      fromThreadId: "thread-a",
      toThreadId: "thread-b",
      expectedVersion: 0,
      requestKey: "rk-b-mcp-takeover",
      authorizationBasis: "用户明确指定导出改由乙负责交付",
      candidateBaseline: readB1.data.currentCandidate,
      associatedDelegationIds: [childDelegationId],
    });
    expect(transferred.isError).toBe(false);
    expect(transferred.data).toMatchObject({
      kind: "transferred",
      responsibility: { deliverableRef: "deliv:export", ownerThreadId: "thread-b", version: 1, status: "active" },
      receipt: {
        operator: "agent:thread-b",
        authorizationInputId: naturalSend.receipt.inputId,
        version: 1,
        requestKey: "rk-b-mcp-takeover",
      },
    });

    // Idempotent replay with same requestKey returns replayed; mutated payload returns request_key_conflict
    const replayed = await mcpCall(mountB2, "handoff_transfer", {
      deliverableRef: "deliv:export",
      title: "CSV 导出",
      scopeBoundary: "仅书名与当前页码，不含正文与批注",
      fromThreadId: "thread-a",
      toThreadId: "thread-b",
      expectedVersion: 0,
      requestKey: "rk-b-mcp-takeover",
      authorizationBasis: "用户明确指定导出改由乙负责交付",
      candidateBaseline: readB1.data.currentCandidate,
      associatedDelegationIds: [childDelegationId],
    });
    expect(replayed.data).toMatchObject({ kind: "replayed", receipt: { version: 1, requestKey: "rk-b-mcp-takeover" } });
    const conflictKey = await mcpCall(mountB2, "handoff_transfer", {
      deliverableRef: "deliv:export",
      fromThreadId: "thread-a",
      toThreadId: "thread-b",
      expectedVersion: 0,
      requestKey: "rk-b-mcp-takeover",
      authorizationBasis: "mutated basis",
      candidateBaseline: readB1.data.currentCandidate,
    });
    expect(conflictKey.data).toMatchObject({ kind: "conflict", reason: "request_key_conflict" });
    await settleTurn("thread-b", turnBTakeover);

    // 7. Readback on BOTH thread-a and thread-b confirms ZERO pending approvals, responsibility_handoff marker, and late evidence on B
    const snapAAfter = await fetch(url + "/api/threads/thread-a").then(r => r.json());
    const snapBAfter = await fetch(url + "/api/threads/thread-b").then(r => r.json());
    expect(snapAAfter.pendingRequests).toEqual([]);
    expect(snapBAfter.pendingRequests).toEqual([]);
    for (const snap of [snapAAfter, snapBAfter]) {
      expect(snap.systemMarkers?.some((entry: { marker: Record<string, unknown> }) =>
        entry.marker.markerKind === "responsibility_handoff" &&
        entry.marker.deliverableRef === "deliv:export" &&
        entry.marker.version === 1 &&
        entry.marker.fromThreadId === "thread-a" &&
        entry.marker.toThreadId === "thread-b",
      )).toBe(true);
    }
    const readBAfter = await post(url, "/api/threads/thread-b/handoff/read", {}) as HandoffReadResponse;
    expect(readBAfter.lateDelegations?.some(item => item.delegationId === childDelegationId && item.handle === childHandle)).toBe(true);

    // 8. E12 concurrent same-version competition + E13 candidate drift enforced non-interactively by Host
    await post(url, "/api/threads/launch", {
      threadId: "thread-c",
      commandId: "launch-c",
      prompt: "我来接管导出",
      references: [{ kind: "thread", threadId: "thread-a" }, { kind: "thread", threadId: "thread-b" }],
      selection: TEST_SELECTION,
      policy: { runtimeMode: "auto" },
      binding: { projectId: project.id, worktreeId: null },
    });
    const turnC = await takeTurn("thread-c");
    await waitRunning("thread-c", turnC);
    const mountC = mountByThread.get("thread-c")!;
    const readC = await mcpCall(mountC, "handoff_read", { deliverableRef: "deliv:export" });

    // B -> A wins v1 -> v2; C competing on stale fromThreadId hits owner_conflict, stale version hits version_conflict
    const raceWin = await post(url, "/api/threads/thread-b/handoff/transfer", {
      deliverableRef: "deliv:export",
      fromThreadId: "thread-b",
      toThreadId: "thread-a",
      expectedVersion: 1,
      requestKey: "rk-b-to-a-win",
      authorizationBasis: "移回甲",
      candidateBaseline: readC.data.currentCandidate,
    }) as HandoffTransferResult;
    expect(raceWin).toMatchObject({ kind: "transferred", responsibility: { ownerThreadId: "thread-a", version: 2 } });

    const cOwnerConflict = await mcpCall(mountC, "handoff_transfer", {
      deliverableRef: "deliv:export",
      fromThreadId: "thread-b",
      toThreadId: "thread-c",
      expectedVersion: 1,
      requestKey: "rk-c-race-owner",
      authorizationBasis: "C 接管导出",
      candidateBaseline: readC.data.currentCandidate,
    });
    expect(cOwnerConflict.isError).toBe(false);
    expect(cOwnerConflict.data).toMatchObject({ kind: "conflict", reason: "owner_conflict" });

    const cVersionConflict = await mcpCall(mountC, "handoff_transfer", {
      deliverableRef: "deliv:export",
      fromThreadId: "thread-a",
      toThreadId: "thread-c",
      expectedVersion: 1,
      requestKey: "rk-c-race-version",
      authorizationBasis: "C 接管导出",
      candidateBaseline: readC.data.currentCandidate,
    });
    expect(cVersionConflict.isError).toBe(false);
    expect(cVersionConflict.data).toMatchObject({ kind: "conflict", reason: "version_conflict" });
    await settleTurn("thread-c", turnC);

    // E13: Mutate file after handoff_read -> transfer with stale candidateBaseline blocks with candidate_changed
    const readBDrift = await post(url, "/api/threads/thread-b/handoff/read", { deliverableRef: "deliv:export" }) as HandoffReadResponse;
    writeFileSync(join(repo, "drift.txt"), "changed-before-transfer\n");
    const driftBlocked = await post(url, "/api/threads/thread-b/handoff/transfer", {
      deliverableRef: "deliv:export",
      fromThreadId: "thread-a",
      toThreadId: "thread-b",
      expectedVersion: 2,
      requestKey: "rk-b-drift",
      authorizationBasis: "转回乙",
      candidateBaseline: readBDrift.currentCandidate,
    }) as HandoffTransferResult;
    expect(driftBlocked).toMatchObject({ kind: "blocked", reason: "candidate_changed" });
    expect((await post(url, "/api/threads/thread-a/handoff/read", {}) as HandoffReadResponse).responsibilities[0]).toMatchObject({
      deliverableRef: "deliv:export",
      ownerThreadId: "thread-a",
      version: 2,
    });

    // 9. E24/E25: Deleting thread-a while holding MULTIPLE active deliverables lists ALL of them and blocks until disposed
    const freshReadA = await post(url, "/api/threads/thread-a/handoff/read", { ownerThreadId: "thread-a" }) as HandoffReadResponse;
    const regSecond = await post(url, "/api/threads/thread-b/handoff/transfer", {
      deliverableRef: "deliv:report",
      title: "隐私评估报告",
      fromThreadId: "thread-b",
      toThreadId: "thread-a",
      expectedVersion: 0,
      requestKey: "rk-report-to-a",
      authorizationBasis: "报告交给甲",
      candidateBaseline: freshReadA.currentCandidate,
    }) as HandoffTransferResult;
    expect(regSecond.kind).toBe("transferred");

    const blockedDelete = await fetch(url + "/api/threads/thread-a", { method: "DELETE" });
    expect(blockedDelete.status).toBe(409);
    const blockedDeleteBody = await blockedDelete.json() as {
      error: { code: string; params?: { referenceId?: string; deliverableCount?: number; deliverableTitles?: string } };
    };
    expect(blockedDeleteBody.error.code).toBe("Workspace:Busy");
    expect(blockedDeleteBody.error.params?.deliverableCount).toBe(2);
    expect(blockedDeleteBody.error.params?.deliverableTitles).toContain("CSV 导出");
    expect(blockedDeleteBody.error.params?.deliverableTitles).toContain("隐私评估报告");
    // Must list human-readable titles without internal IDs or version numbers
    expect(blockedDeleteBody.error.params?.deliverableTitles).not.toContain("deliv:export");
    expect(blockedDeleteBody.error.params?.deliverableTitles).not.toContain("deliv:report");
    expect(blockedDeleteBody.error.params?.deliverableTitles).not.toMatch(/\bv\d+\b/);
    expect(blockedDeleteBody.error.params?.referenceId).toContain("恢复");
    // Blocked delete must NOT silently archive thread-a
    const snapAStillActive = await fetch(url + "/api/threads/thread-a").then(r => r.json());
    expect(snapAStillActive.thread.archivedAt).toBeNull();

    // Verify archived -> blocked delete -> restore -> dispose -> delete path has no dead end
    const archivedARes = await fetch(url + "/api/threads/thread-a/archive", { method: "POST" });
    expect(archivedARes.status).toBe(200);
    const archivedA = await archivedARes.json() as { archivedAt: string | null };
    expect(archivedA.archivedAt).toBeTruthy();
    const blockedArchivedDelete = await fetch(url + "/api/threads/thread-a", { method: "DELETE" });
    expect(blockedArchivedDelete.status).toBe(409);
    const restoredARes = await fetch(url + "/api/threads/thread-a/restore", { method: "POST" });
    expect(restoredARes.status).toBe(200);
    const restoredA = await restoredARes.json() as { archivedAt: string | null };
    expect(restoredA.archivedAt).toBeNull();

    // Dispose both deliverables directly as user (transfer deliv:export -> thread-b, terminate deliv:report) then delete thread-a
    const freshCandidate = (await post(url, "/api/threads/thread-a/handoff/read", { ownerThreadId: "thread-a" }) as HandoffReadResponse).currentCandidate;
    expect((await post(url, "/api/threads/thread-a/handoff/transfer", {
      deliverableRef: "deliv:export",
      action: "transfer",
      fromThreadId: "thread-a",
      toThreadId: "thread-b",
      expectedVersion: 2,
      requestKey: "rk-dispose-export",
      authorizationBasis: "删除线程前移交导出交付",
      candidateBaseline: freshCandidate,
    }) as HandoffTransferResult).kind).toBe("transferred");
    expect((await post(url, "/api/threads/thread-a/handoff/transfer", {
      deliverableRef: "deliv:report",
      action: "terminate",
      fromThreadId: "thread-a",
      toThreadId: "thread-a",
      expectedVersion: 1,
      requestKey: "rk-dispose-report",
      authorizationBasis: "删除线程前终止报告交付",
      candidateBaseline: freshCandidate,
    }) as HandoffTransferResult).kind).toBe("transferred");

    const deletedA = await fetch(url + "/api/threads/thread-a", { method: "DELETE" });
    expect(deletedA.status).toBe(200);
    expect(await deletedA.json()).toEqual({ threadId: "thread-a" });

    // B still holds deliv:export@v3 with intact receipt marking fromThreadDeleted: true
    const finalReadB = await post(url, "/api/threads/thread-b/handoff/read", {}) as HandoffReadResponse;
    expect(finalReadB.responsibilities).toMatchObject([
      { deliverableRef: "deliv:export", ownerThreadId: "thread-b", version: 3, status: "active" },
    ]);
    expect(finalReadB.handoffs[0]).toMatchObject({
      deliverableRef: "deliv:export",
      version: 3,
      fromThreadId: "thread-a",
      fromThreadDeleted: true,
      toThreadId: "thread-b",
    });
    });
  })));


it.live("B1: unifies writer conflict checks so independent-worktree unrelated members do not block while associated, same-cwd and undetermined writers still block", () =>
  Effect.scoped(Effect.gen(function* () {
    const db = yield* openSqliteDatabaseScoped({ dbPath: ":memory:", migrationsFolder });
    const responsibilities = createResponsibilityStore(db);
    const repoMain = "/workspace/b1-main";
    const wtOther = "/workspace/b1-wt-other";
    const wtAssoc = "/workspace/b1-wt-assoc";

    seedThread(db, "thread-a", "proj-b1");
    seedThread(db, "thread-b", "proj-b1");
    seedThread(db, "child-wt-other", "proj-b1", { readOnly: true, parentThreadId: "thread-a" });
    seedThread(db, "child-wt-assoc", "proj-b1", { readOnly: true, parentThreadId: "thread-a" });
    seedThread(db, "child-same-cwd", "proj-b1", { readOnly: true, parentThreadId: "thread-a" });
    seedThread(db, "child-unknown-cwd", "proj-b1", { readOnly: true, parentThreadId: "thread-a" });

    seedUserInputAndRun(db, { inputId: "inp-a1", runId: "run-a1", threadId: "thread-a", projectId: "proj-b1", cwd: repoMain });
    seedUserInputAndRun(db, { inputId: "inp-b1", runId: "run-b1", threadId: "thread-b", projectId: "proj-b1", cwd: repoMain });

    // 1. Active writable member in an INDEPENDENT worktree with NO deliverable association MUST NOT block transfer
    seedUserInputAndRun(db, { inputId: "inp-c-other", runId: "run-c-other", threadId: "child-wt-other", projectId: "proj-b1", cwd: wtOther, status: "running" });
    db.insert(delegations).values({
      id: "del-wt-other", parentThreadId: "thread-a", parentRunId: "run-a1", childThreadId: "child-wt-other",
      boundRunId: "run-c-other", shortHandle: "d1", requestKey: "rk-b1-1", depth: 1, status: "running",
      runtimeMode: "auto", requestedTargetJson: JSON.stringify(TEST_SELECTION), payloadHash: "hb1", createdAt: AT, updatedAt: AT,
    }).run();

    const transferredWithOtherWt = responsibilities.transfer({
      deliverableRef: "deliv:export",
      fromThreadId: "thread-a",
      toThreadId: "thread-b",
      expectedVersion: 0,
      requestKey: "rk-b1-transfer-ok",
      authorizationBasis: "hand export to B while unrelated member works in independent worktree",
    }, AT, { callerThreadId: "thread-a", callerKind: "user", operator: "user" }, { candidateCheckoutPath: repoMain });
    expect(transferredWithOtherWt).toMatchObject({
      kind: "transferred",
      responsibility: { deliverableRef: "deliv:export", ownerThreadId: "thread-b", version: 1 },
    });

    // Register deliv:other on thread-a to test blocking cases
    expect(responsibilities.transfer({
      deliverableRef: "deliv:other",
      fromThreadId: "thread-a",
      toThreadId: "thread-a",
      expectedVersion: 0,
      requestKey: "rk-b1-reg-other",
      authorizationBasis: "register other",
    }, AT, { callerThreadId: "thread-a", callerKind: "user", operator: "user" }, { candidateCheckoutPath: repoMain }).kind).toBe("transferred");

    // 2. Active writable member in an independent worktree that IS associated with the deliverable MUST block
    seedUserInputAndRun(db, { inputId: "inp-c-assoc", runId: "run-c-assoc", threadId: "child-wt-assoc", projectId: "proj-b1", cwd: wtAssoc, status: "running" });
    db.insert(delegations).values({
      id: "del-wt-assoc", parentThreadId: "thread-a", parentRunId: "run-a1", childThreadId: "child-wt-assoc",
      boundRunId: "run-c-assoc", shortHandle: "d2", requestKey: "rk-b1-2", depth: 1, status: "running",
      runtimeMode: "auto", requestedTargetJson: JSON.stringify(TEST_SELECTION), payloadHash: "hb2", createdAt: AT, updatedAt: AT,
    }).run();
    db.insert(deliverableAssociations).values({
      entityKind: "delegation", entityId: "del-wt-assoc", deliverableRef: "deliv:other", deliverableVersion: 1, createdAt: AT,
    }).run();

    const blockedByAssoc = responsibilities.transfer({
      deliverableRef: "deliv:other",
      fromThreadId: "thread-a",
      toThreadId: "thread-b",
      expectedVersion: 1,
      requestKey: "rk-b1-block-assoc",
      authorizationBasis: "transfer other",
    }, AT, { callerThreadId: "thread-a", callerKind: "user", operator: "user" }, { candidateCheckoutPath: repoMain });
    expect(blockedByAssoc).toMatchObject({ kind: "blocked", reason: "writer_active" });

    // Settle associated member -> now test SAME-DIRECTORY unrelated writable member MUST block
    db.update(runs).set({ status: "succeeded", finishedAt: AT }).where(eq(runs.id, "run-c-assoc")).run();
    db.update(delegations).set({ status: "completed", settledAt: AT }).where(eq(delegations.id, "del-wt-assoc")).run();
    seedUserInputAndRun(db, { inputId: "inp-c-same", runId: "run-c-same", threadId: "child-same-cwd", projectId: "proj-b1", cwd: repoMain, status: "running" });
    db.insert(delegations).values({
      id: "del-same-cwd", parentThreadId: "thread-a", parentRunId: "run-a1", childThreadId: "child-same-cwd",
      boundRunId: "run-c-same", shortHandle: "d3", requestKey: "rk-b1-3", depth: 1, status: "running",
      runtimeMode: "auto", requestedTargetJson: JSON.stringify(TEST_SELECTION), payloadHash: "hb3", createdAt: AT, updatedAt: AT,
    }).run();

    const blockedBySameCwd = responsibilities.transfer({
      deliverableRef: "deliv:other",
      fromThreadId: "thread-a",
      toThreadId: "thread-b",
      expectedVersion: 1,
      requestKey: "rk-b1-block-same",
      authorizationBasis: "transfer other",
    }, AT, { callerThreadId: "thread-a", callerKind: "user", operator: "user" }, { candidateCheckoutPath: repoMain });
    expect(blockedBySameCwd).toMatchObject({ kind: "blocked", reason: "writer_active" });

    // Settle same-cwd member -> now test UNDETERMINED checkout writable member MUST block
    db.update(runs).set({ status: "succeeded", finishedAt: AT }).where(eq(runs.id, "run-c-same")).run();
    db.update(delegations).set({ status: "completed", settledAt: AT }).where(eq(delegations.id, "del-same-cwd")).run();
    db.insert(delegations).values({
      id: "del-unknown-cwd", parentThreadId: "thread-a", parentRunId: "run-a1", childThreadId: "child-unknown-cwd",
      boundRunId: null, shortHandle: "d4", requestKey: "rk-b1-4", depth: 1, status: "queued",
      runtimeMode: "auto", requestedTargetJson: JSON.stringify(TEST_SELECTION), payloadHash: "hb4", createdAt: AT, updatedAt: AT,
    }).run();

    const blockedByUnknownCwd = responsibilities.transfer({
      deliverableRef: "deliv:other",
      fromThreadId: "thread-a",
      toThreadId: "thread-b",
      expectedVersion: 1,
      requestKey: "rk-b1-block-unknown",
      authorizationBasis: "transfer other",
    }, AT, { callerThreadId: "thread-a", callerKind: "user", operator: "user" }, { candidateCheckoutPath: repoMain });
    expect(blockedByUnknownCwd).toMatchObject({ kind: "blocked", reason: "writer_active" });
  })));

it.live("B2: resolves cross-worktree candidate from same authorized source, skips untracked scan on plain list, catches same-length mtime-preserved edits, and diagnoses bounds", () =>
  Effect.promise(() => withHost(async ({ repo, url, provider }) => {
    const wtBDir = join(repo, "..", "wt-b");
    execFileSync("git", ["-C", repo, "worktree", "add", "-q", "-b", "branch-b", wtBDir]);
    const project = await post(url, "/api/projects", { name: "CrossWt", workspaceRoot: repo });
    const slotB = await post(url, `/api/projects/${project.id}/worktree-slots`, { checkoutPath: wtBDir, readonly: false });
    const settleLaunch = async (threadId: string) => {
      const turn = await Effect.runPromise(Queue.take(provider.started));
      const snap = await fetch(url + "/api/threads/" + threadId).then(r => r.json());
      const abort = new AbortController();
      try {
        const next = await readFrames(url + `/api/threads/${threadId}/stream?afterSeq=${snap.throughSeq}`, abort.signal);
        await finishTurn(provider, turn);
        while ((await next()).type !== "live.terminal") { /* wait */ }
      } finally {
        abort.abort();
      }
    };

    await post(url, "/api/threads/launch", {
      threadId: "thread-wt-a", commandId: "l-wt-a", prompt: "work in WT-A",
      selection: TEST_SELECTION, policy: { runtimeMode: "auto" },
      binding: { projectId: project.id, worktreeId: null },
    });
    await settleLaunch("thread-wt-a");

    await post(url, "/api/threads/launch", {
      threadId: "thread-wt-b", commandId: "l-wt-b", prompt: "work in WT-B",
      selection: TEST_SELECTION, policy: { runtimeMode: "auto" },
      binding: { projectId: project.id, worktreeId: slotB.id },
    });
    await settleLaunch("thread-wt-b");

    // Create an untracked file in WT-A with pinned mtime
    const untrackedPath = join(repo, "candidate.txt");
    const fixedTime = new Date("2026-12-18T00:00:00.000Z");
    writeFileSync(untrackedPath, "alpha-1234\n");
    utimesSync(untrackedPath, fixedTime, fixedTime);

    // 1. Plain list query does NOT scan repo / read untracked files
    const plainList = await post(url, "/api/threads/thread-wt-b/handoff/read", {}) as HandoffReadResponse;
    expect(plainList.currentCandidate).toBeUndefined();

    // 2. Targeted cross-worktree read from WT-B targeting ownerThreadId: thread-wt-a returns WT-A's checkout, NOT WT-B!
    const crossRead0 = await post(url, "/api/threads/thread-wt-b/handoff/read", { ownerThreadId: "thread-wt-a" }) as HandoffReadResponse;
    expect(crossRead0.currentCandidate?.checkoutPath).toBe(realpathSync(repo));
    expect(crossRead0.currentCandidate?.dirtyFingerprint).toBeTruthy();

    // 3. Same-length edit with IDENTICAL mtime/atime MUST change dirtyFingerprint and block transfer (E13)!
    const origStat = statSync(untrackedPath);
    writeFileSync(untrackedPath, "bravo-5678\n"); // exact same 11 bytes
    utimesSync(untrackedPath, fixedTime, fixedTime);
    expect(statSync(untrackedPath).size).toBe(origStat.size);
    expect(statSync(untrackedPath).mtimeMs).toBe(origStat.mtimeMs);

    const sameLengthBlocked = await post(url, "/api/threads/thread-wt-b/handoff/transfer", {
      deliverableRef: "deliv:cross-wt",
      title: "跨工作树导出",
      fromThreadId: "thread-wt-a",
      toThreadId: "thread-wt-b",
      expectedVersion: 0,
      requestKey: "rk-b2-same-len",
      authorizationBasis: "B takes over from A across worktrees",
      candidateBaseline: crossRead0.currentCandidate,
    }) as HandoffTransferResult;
    expect(sameLengthBlocked).toMatchObject({ kind: "blocked", reason: "candidate_changed" });

    // Re-read fresh candidate from WT-A -> cross-worktree transfer SUCCEEDS!
    const crossRead1 = await post(url, "/api/threads/thread-wt-b/handoff/read", { ownerThreadId: "thread-wt-a" }) as HandoffReadResponse;
    expect(crossRead1.currentCandidate?.dirtyFingerprint).not.toBe(crossRead0.currentCandidate?.dirtyFingerprint);
    const crossTransfer = await post(url, "/api/threads/thread-wt-b/handoff/transfer", {
      deliverableRef: "deliv:cross-wt",
      title: "跨工作树导出",
      fromThreadId: "thread-wt-a",
      toThreadId: "thread-wt-b",
      expectedVersion: 0,
      requestKey: "rk-b2-cross-ok",
      authorizationBasis: "B takes over from A across worktrees",
      candidateBaseline: crossRead1.currentCandidate,
    }) as HandoffTransferResult;
    expect(crossTransfer).toMatchObject({
      kind: "transferred",
      responsibility: { deliverableRef: "deliv:cross-wt", ownerThreadId: "thread-wt-b", version: 1 },
    });

    // Now historical participant thread-wt-a reads by deliverableRef -> resolves current owner's WT-B checkout!
    const backRead = await post(url, "/api/threads/thread-wt-a/handoff/read", { deliverableRef: "deliv:cross-wt" }) as HandoffReadResponse;
    expect(backRead.currentCandidate?.checkoutPath).toBe(realpathSync(wtBDir));

    // 4. Bounded streaming inspection returns clear diagnostic on limit_exceeded
    const bounded = await inspectGitCandidateDetailed(repo, { maxSingleFileBytes: 4 });
    expect(bounded).toMatchObject({ ok: false, reasonCode: "limit_exceeded" });
    if (!bounded.ok) {
      expect(bounded.message).toContain("candidate.txt");
    }
  })));

it.live("B3: removes latest-delegation guessing so reused members and authorized read-only checks are not falsely killed while stale writes stay blocked", () =>
  Effect.scoped(Effect.gen(function* () {
    const db = yield* openSqliteDatabaseScoped({ dbPath: ":memory:", migrationsFolder });
    const responsibilities = createResponsibilityStore(db);
    const execution = createRuntimeExecutionStore(db);
    const cwd = "/workspace/b3";

    seedThread(db, "thread-a", "proj-b3");
    seedThread(db, "thread-b", "proj-b3");
    seedThread(db, "child-reused", "proj-b3", { readOnly: true, parentThreadId: "thread-a" });

    seedUserInputAndRun(db, { inputId: "inp-a-old", runId: "run-a-old", threadId: "thread-a", projectId: "proj-b3", cwd });
    seedUserInputAndRun(db, { inputId: "inp-a-new", runId: "run-a-new", threadId: "thread-a", projectId: "proj-b3", cwd });
    seedUserInputAndRun(db, { inputId: "inp-b-root", runId: "run-b-root", threadId: "thread-b", projectId: "proj-b3", cwd });

    // Register & transfer deliv:export from A to B
    expect(responsibilities.transfer({
      deliverableRef: "deliv:export", fromThreadId: "thread-a", toThreadId: "thread-a",
      expectedVersion: 0, requestKey: "rk-b3-reg", authorizationBasis: "reg export",
    }, AT, { callerThreadId: "thread-a", callerKind: "user", operator: "user" }).kind).toBe("transferred");

    // Seed an older finished delegation on child-reused associated with deliv:export@v1
    seedUserInputAndRun(db, { inputId: "inp-c-old", runId: "run-c-old", threadId: "child-reused", projectId: "proj-b3", cwd, status: "succeeded" });
    db.insert(delegations).values({
      id: "del-old-export", parentThreadId: "thread-a", parentRunId: "run-a-old", childThreadId: "child-reused",
      boundRunId: "run-c-old", shortHandle: "d1", requestKey: "rk-b3-old", depth: 1, status: "completed",
      settledAt: AT, runtimeMode: "auto", requestedTargetJson: JSON.stringify(TEST_SELECTION), payloadHash: "h1", createdAt: AT, updatedAt: AT,
    }).run();
    db.insert(deliverableAssociations).values({
      entityKind: "delegation", entityId: "del-old-export", deliverableRef: "deliv:export", deliverableVersion: 1, createdAt: AT,
    }).run();

    expect(responsibilities.transfer({
      deliverableRef: "deliv:export", fromThreadId: "thread-a", toThreadId: "thread-b",
      expectedVersion: 1, requestKey: "rk-b3-move", authorizationBasis: "move export to B",
    }, AT, { callerThreadId: "thread-a", callerKind: "user", operator: "user" }).kind).toBe("transferred");

    // 1. Reused child member starts a NEW unrelated writable task (no association with deliv:export) -> MUST NOT be killed!
    db.insert(threadInputs).values({
      id: "inp-c-reused-unrelated", threadId: "child-reused", sourceKind: "user", deliveryMode: "queue", status: "queued",
      position: 0, prompt: "unrelated bookshelf task", attachmentsJson: [], expectedBindingJson: { projectId: "proj-b3", worktreeId: null },
      selectionJson: TEST_SELECTION, policyJson: { runtimeMode: "auto", interactionMode: "default" },
      createdAt: "2026-12-18T00:05:00.000Z", updatedAt: "2026-12-18T00:05:00.000Z",
    }).run();
    expect(checkInputResponsibilityStale(db, "inp-c-reused-unrelated", "child-reused", undefined, null, "auto")).toEqual({ stale: false });

    db.insert(delegations).values({
      id: "del-new-unrelated", parentThreadId: "thread-a", parentRunId: "run-a-new", childThreadId: "child-reused",
      followUpInputId: "inp-c-reused-unrelated", boundRunId: null, shortHandle: "d2", requestKey: "rk-b3-new", depth: 1, status: "queued",
      runtimeMode: "auto", requestedTargetJson: JSON.stringify(TEST_SELECTION), payloadHash: "h2",
      createdAt: "2026-12-18T00:05:00.000Z", updatedAt: "2026-12-18T00:05:00.000Z",
    }).run();
    const head = execution.nextInput()!;
    expect(head.id).toBe("inp-c-reused-unrelated");
    const claimedUnrelated = execution.finishPreflight(head, {
      firstContext: makeContext(cwd, "proj-b3", "auto"),
      binding: { binding: { projectId: "proj-b3", worktreeId: null }, project: null, slot: null },
    }, "2026-12-18T00:05:01.000Z", false);
    expect(claimedUnrelated?.inputId).toBe("inp-c-reused-unrelated");

    // 2. Authorized read-only verification associated with deliv:export@v1 MUST NOT be falsely killed,
    //    while writable continuation of del-old-export MUST still be strictly blocked!
    db.insert(threadInputs).values({
      id: "inp-ro-verify", threadId: "thread-a", sourceKind: "user", deliveryMode: "queue", status: "queued",
      position: 0, prompt: "read-only history check", attachmentsJson: [], expectedBindingJson: { projectId: "proj-b3", worktreeId: null },
      selectionJson: TEST_SELECTION, policyJson: { runtimeMode: "read-only", interactionMode: "default" },
      createdAt: "2026-12-18T00:06:00.000Z", updatedAt: "2026-12-18T00:06:00.000Z",
    }).run();
    db.insert(deliverableAssociations).values({
      entityKind: "input", entityId: "inp-ro-verify", deliverableRef: "deliv:export", deliverableVersion: 1, createdAt: AT,
    }).run();
    expect(checkInputResponsibilityStale(db, "inp-ro-verify", "thread-a", undefined, null, "read-only")).toEqual({ stale: false });
    expect(checkInputResponsibilityStale(db, "inp-ro-verify", "thread-a", undefined, null, "auto")).toMatchObject({
      stale: true,
      deliverableRef: "deliv:export",
    });

    // Multi-hop writable continuation of del-old-export is STILL blocked (no write authority resurrection!)
    db.insert(threadInputs).values({
      id: "inp-c-cont-1", threadId: "child-reused", sourceKind: "continuation",
      continuationJson: { kind: "manual_resume", sourceRunId: "run-c-old" },
      deliveryMode: "queue", status: "dispatched", position: 0, prompt: "cont 1",
      attachmentsJson: [], expectedBindingJson: { projectId: "proj-b3", worktreeId: null },
      selectionJson: TEST_SELECTION, policyJson: { runtimeMode: "auto", interactionMode: "default" },
      createdAt: "2026-12-18T00:07:00.000Z", updatedAt: "2026-12-18T00:07:00.000Z",
    }).run();
    db.insert(runs).values({
      id: "run-c-cont-1", threadId: "child-reused", inputId: "inp-c-cont-1", status: "cancelled",
      firstContextJson: makeContext(cwd, "proj-b3", "auto"),
      createdAt: "2026-12-18T00:07:00.000Z", startedAt: "2026-12-18T00:07:00.000Z", finishedAt: "2026-12-18T00:07:00.000Z",
    }).run();
    db.insert(threadInputs).values({
      id: "inp-c-cont-2", threadId: "child-reused", sourceKind: "continuation",
      continuationJson: { kind: "manual_resume", sourceRunId: "run-c-cont-1" },
      deliveryMode: "queue", status: "queued", position: 1, prompt: "cont 2",
      attachmentsJson: [], expectedBindingJson: { projectId: "proj-b3", worktreeId: null },
      selectionJson: TEST_SELECTION, policyJson: { runtimeMode: "auto", interactionMode: "default" },
      createdAt: "2026-12-18T00:08:00.000Z", updatedAt: "2026-12-18T00:08:00.000Z",
    }).run();
    expect(checkInputResponsibilityStale(db, "inp-c-cont-2", "child-reused", undefined, null, "auto")).toMatchObject({
      stale: true,
      deliverableRef: "deliv:export",
    });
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

  it.live("B7: exposes minimal same-project root transferTargets in handoff_read without leaking other projects, archived/child threads, or granting read access", () => Effect.scoped(Effect.gen(function* () {
    const dir = mkdtempSync(join(tmpdir(), "wl-handoff-b7-"));
    yield* Effect.addFinalizer(() => Effect.sync(() => rmSync(dir, { recursive: true, force: true })));
    const db = yield* openSqliteDatabaseScoped({ dbPath: join(dir, "host.db"), busyTimeoutMs: 0, migrationsFolder });
    const at = "2026-12-18T05:00:00.000Z";
    db.insert(projects).values([
      { id: "proj-adv", name: "Advanced", workspaceRoot: join(dir, "adv"), repositoryIdentity: null, status: "active" },
      { id: "proj-other", name: "Other", workspaceRoot: join(dir, "other"), repositoryIdentity: null, status: "active" },
    ]).run();
    seedThread(db, "thread-alpha", "proj-adv", { title: "甲主线程" });
    seedThread(db, "thread-beta", "proj-adv", { title: "你是乙，研究撤销后的分组，只提建议" });
    seedThread(db, "thread-archived", "proj-adv", { title: "已归档线程", archivedAt: at });
    seedThread(db, "thread-child", "proj-adv", { title: "甲的子成员", parentThreadId: "thread-alpha", readOnly: true });
    seedThread(db, "thread-other-proj", "proj-other", { title: "其他项目线程" });
    seedThread(db, "thread-unbound", null, { title: "未绑定项目线程" });

    const responsibilities = createResponsibilityStore(db);
    const readAlpha = responsibilities.read({}, {
      callerThreadId: "thread-alpha",
      callerKind: "agent",
      projectId: "proj-adv",
      worktreeId: null,
    });
    expect(readAlpha.transferTargets).toEqual([
      expect.objectContaining({
        threadId: "thread-beta",
        title: "你是乙，研究撤销后的分组，只提建议",
      }),
    ]);
    // Only minimal metadata is exposed (no body/messages/history fields).
    expect(Object.keys(readAlpha.transferTargets![0]!).sort()).toEqual(["threadId", "title", "updatedAt"]);
    // Seeing thread-beta in transferTargets never grants unauthorized transcript read access.
    expect(listAuthorizedReferenceIds(db, "thread-alpha", { projectId: "proj-adv", worktreeId: null }).has("thread-beta")).toBe(false);

    // Unbound threads never receive cross-project transfer targets.
    const readUnbound = responsibilities.read({}, {
      callerThreadId: "thread-unbound",
      callerKind: "agent",
      projectId: null,
      worktreeId: null,
    });
    expect(readUnbound.transferTargets).toBeUndefined();
  })));

  it.live("E15-follow-up: blocks unattributed follow-up on writable child with transferred/closed deliverables while preserving sibling, read-only, explicit active reuse, replay, and anti-steer-laundering", () =>
    Effect.scoped(Effect.gen(function* () {
      const root = mkdtempSync(join(tmpdir(), "wl-e15-followup-"));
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
      const mountByThread = new Map<string, { endpointUrl: string; bearerToken: string; tools: readonly string[] }>();
      const steerCalls: { threadId: string; prompt: string }[] = [];

      const adapter: ProviderAdapter = {
        instanceId: "codex",
        driverKind: "codex",
        getCapabilities: () => Effect.succeed({
          supportsResume: true, supportsInterrupt: true, supportsSteer: true, supportsRollback: false,
          supportsFork: false, supportsModelSelection: true, supportsUnload: false,
          supportsEventSubscription: true, supportedRuntimeModes: ["read-only", "auto", "full-access"],
          supportsMcpConfig: true, mcpToolsReachable: true, canEnforceReadOnly: true,
        }),
        openSession: input => {
          const sessionId = `e15-session-${++nextSession}`;
          const events = Effect.runSync(Queue.unbounded<ProviderSessionEvent, Cause.Done>());
          return Effect.succeed({
            instanceId: "codex",
            driverKind: "codex",
            providerSessionId: sessionId,
            subscribeEvents: () => Effect.succeed({ events: Stream.fromQueue(events) }),
            ensureThread: ensureInput => {
              queuesByThread.set(ensureInput.threadId, { sessionId, events });
              if (input.orchestrationMcp) mountByThread.set(ensureInput.threadId, input.orchestrationMcp);
              return Effect.succeed("thread-" + ensureInput.threadId);
            },
            resumeThread: () => Effect.void,
            startTurn: turnInput => {
              queuesByThread.set(turnInput.threadId, { sessionId, events });
              if (input.orchestrationMcp) mountByThread.set(turnInput.threadId, input.orchestrationMcp);
              return Queue.offer(startedQueue(turnInput.threadId), turnInput).pipe(Effect.as("turn-" + turnInput.runId));
            },
            steerTurn: steerInput => Effect.sync(() => {
              steerCalls.push({ threadId: steerInput.threadId, prompt: steerInput.prompt });
            }),
            interruptTurn: interruptInput => Queue.offer(events, {
              ...interruptInput,
              providerSessionId: sessionId,
              at: new Date().toISOString(),
              type: "turn.terminal",
              status: "interrupted",
            }).pipe(Effect.asVoid),
            respondToRuntimeRequest: () => Effect.void,
            readThreadSnapshot: snapInput => Effect.succeed({
              threadId: snapInput.threadId,
              providerThreadId: snapInput.providerThreadId,
              capturedAt: "2026-12-18T00:00:00Z",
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
        auth: { status: "authenticated" }, checkedAt: "2026-12-18T00:00:00Z", supportedRuntimeModes: ["auto", "read-only", "full-access"],
        models: [{ slug: "test", name: "Test", isCustom: false, capabilities: null }],
        skills: [],
        slashCommands: [],
      });
      const driver: ProviderDriver<unknown> = {
        driverKind: "codex",
        metadata: { displayName: "Codex", hasDefaultInstance: true },
        defaultConfig: () => ({}),
        create: input => Effect.succeed({
          instanceId: input.instanceId, driverKind: "codex", enabled: true, displayName: "Codex", adapter,
          continuationIdentity: { driverKind: "codex", continuationKey: "test" },
          snapshot: { getSnapshot: snapshot, refresh: snapshot, streamChanges: Stream.empty, applyUsageLimits: () => Effect.void },
        }),
      };

      const { url } = yield* createHostProgram(runtimePaths({ WORKLOOM_HOME: root }, repo), 0, driver);
      yield* Effect.promise(async () => {
        const project = await post(url, "/api/projects", { name: "WorkloomMobile-seq2", workspaceRoot: repo });
        const takeTurn = (threadId: string) => Effect.runPromise(Queue.take(startedQueue(threadId)));
        const waitRunning = async (threadId: string, turn: ProviderTurnInput) => {
          const abort = new AbortController();
          try {
            const snap0 = await fetch(url + "/api/threads/" + threadId).then(r => r.json());
            const next = await readFrames(url + `/api/threads/${threadId}/stream?afterSeq=${snap0.throughSeq}`, abort.signal);
            const isRunningWithStart = (snap: { runs?: { id: string; status: string }[]; attempts?: { runId: string; native?: { startedAt?: string | null } }[] }) =>
              snap.runs?.some(r => r.id === turn.runId && r.status === "running") &&
              snap.attempts?.some(a => a.runId === turn.runId && Boolean(a.native?.startedAt));
            if (!snap0.runs?.some((r: { id: string; status: string }) => r.id === turn.runId && r.status === "running")) {
              while (true) {
                const frame = await next();
                if (frame.type === "sync.event" && frame.entry.change.kind === "runUpdated" &&
                    frame.entry.change.run.id === turn.runId && frame.entry.change.run.status === "running") {
                  break;
                }
              }
            }
            const entry = queuesByThread.get(threadId)!;
            const at = new Date().toISOString();
            await Effect.runPromise(Queue.offer(entry.events, {
              ...turn,
              type: "turn.started",
              providerTurnId: "turn-" + turn.runId,
              providerSessionId: entry.sessionId,
              startedAt: at,
              at,
            }));
            const snap1 = await fetch(url + "/api/threads/" + threadId).then(r => r.json());
            if (isRunningWithStart(snap1)) return;
            while (true) {
              const frame = await next();
              if (frame.type === "sync.event" && frame.entry.change.kind === "attemptUpdated" &&
                  frame.entry.change.attempt.runId === turn.runId && frame.entry.change.attempt.native?.startedAt) {
                return;
              }
            }
          } finally {
            abort.abort();
          }
        };
        const waitRunSettled = async (threadId: string, runId: string) => {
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
        const settleTurn = async (threadId: string, turn: ProviderTurnInput) => {
          const entry = queuesByThread.get(threadId)!;
          const settled = waitRunSettled(threadId, turn.runId);
          await Effect.runPromise(Queue.offer(entry.events, {
            ...turn,
            type: "turn.terminal",
            providerTurnId: "turn-" + turn.runId,
            providerSessionId: entry.sessionId,
            at: new Date().toISOString(),
            status: "completed",
          }));
          await settled;
        };
        const mcpCall = async (mount: { endpointUrl: string; bearerToken: string }, name: string, args: object = {}) => {
          const res = await fetch(mount.endpointUrl, {
            method: "POST",
            headers: { "content-type": "application/json", authorization: "Bearer " + mount.bearerToken },
            body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
          });
          expect(res.status).toBe(200);
          const rpc = await res.json() as { result?: { content?: { text: string }[]; isError?: boolean } };
          return {
            isError: rpc.result?.isError === true,
            data: JSON.parse(rpc.result!.content![0]!.text),
          };
        };

        // Launch 乙 (thread-b) and 甲 (thread-a)
        await post(url, "/api/threads/launch", {
          threadId: "thread-b", commandId: "launch-b", prompt: "你是乙，先待命",
          collaborationEnabled: false, selection: TEST_SELECTION, policy: { runtimeMode: "auto" },
          binding: { projectId: project.id, worktreeId: null },
        });
        const turnB0 = await takeTurn("thread-b");
        await waitRunning("thread-b", turnB0);
        await settleTurn("thread-b", turnB0);

        await post(url, "/api/threads/launch", {
          threadId: "thread-a", commandId: "launch-a", prompt: "你是甲，安排首屏布局与记录逻辑",
          collaborationEnabled: true, selection: TEST_SELECTION, policy: { runtimeMode: "auto" },
          binding: { projectId: project.id, worktreeId: null },
        });
        const turnA1 = await takeTurn("thread-a");
        await waitRunning("thread-a", turnA1);
        const mountA = mountByThread.get("thread-a")!;

        // Spawn same-directory writable sibling d1 (layout), writable d2 (record logic), and read-only d3 (audit)
        const d1 = await mcpCall(mountA, "agent_spawn", {
          prompt: "首屏布局", runtimeMode: "auto", isolation: "worktree", requestKey: "rk-d1", title: "首屏布局",
        });
        const d2 = await mcpCall(mountA, "agent_spawn", {
          prompt: "记录逻辑", runtimeMode: "auto", isolation: "worktree", requestKey: "rk-d2", title: "记录逻辑",
        });
        const dRo = await mcpCall(mountA, "agent_spawn", {
          prompt: "只读核对记录逻辑", runtimeMode: "read-only", requestKey: "rk-dro", title: "记录逻辑核对",
        });
        expect(d1.isError).toBe(false);
        expect(d2.isError).toBe(false);
        expect(dRo.isError).toBe(false);

        const childLayout: string = d1.data.childThreadId;
        const childRecord: string = d2.data.childThreadId;
        const childRo: string = dRo.data.childThreadId;
        const d2Id: string = d2.data.delegationId;
        const dRoId: string = dRo.data.delegationId;

        for (const tid of [childLayout, childRecord, childRo]) {
          const t = await takeTurn(tid);
          await waitRunning(tid, t);
          await settleTurn(tid, t);
        }
        // Verify delegations via agent_ps and read candidate baseline, then transfer v1-record-logic to 乙 associating d2 & dRo
        expect((await mcpCall(mountA, "agent_ps", { includeTerminal: true })).isError).toBe(false);
        const readA1 = await mcpCall(mountA, "handoff_read", { includeCandidate: true });
        expect(readA1.isError).toBe(false);
        const transfer = await mcpCall(mountA, "handoff_transfer", {
          deliverableRef: "v1-record-logic",
          fromThreadId: "thread-a",
          toThreadId: "thread-b",
          expectedVersion: 0,
          requestKey: "rk-move-record",
          authorizationBasis: "以后记录逻辑的交付责任正式移交给乙，首屏布局留给甲。",
          candidateBaseline: readA1.data.currentCandidate,
          associatedDelegationIds: [d2Id, dRoId],
        });
        expect(transfer.isError).toBe(false);
        expect(transfer.data.kind).toBe("transferred");

        await settleTurn("thread-a", turnA1);
        // Drain the queued delegation callback on thread-a so thread-a is idle before closing v1-closed
        const turnACallback = await takeTurn("thread-a");
        await waitRunning("thread-a", turnACallback);
        await settleTurn("thread-a", turnACallback);

        // Also register two active deliverables owned by 甲 (deliv:bookshelf, deliv:other) and one closed deliverable (v1-closed)
        for (const ref of ["deliv:bookshelf", "deliv:other", "v1-closed"]) {
          const reg = await post(url, "/api/threads/thread-a/handoff/transfer", {
            deliverableRef: ref, fromThreadId: "thread-a", toThreadId: "thread-a",
            expectedVersion: 0, requestKey: `rk-reg-${ref}`, authorizationBasis: `register ${ref}`,
            candidateBaseline: readA1.data.currentCandidate,
          });
          expect(reg.kind).toBe("transferred");
        }
        const closeClosed = await post(url, "/api/threads/thread-a/handoff/transfer", {
          deliverableRef: "v1-closed", action: "complete",
          expectedVersion: 1, requestKey: "rk-close-v1-closed", authorizationBasis: "complete v1-closed",
          candidateBaseline: readA1.data.currentCandidate,
        });
        expect(closeClosed.kind).toBe("transferred");

        // NEW round on 甲 (no deliverableRef on parent input): exact real-world counterexample
        await post(url, "/api/threads/thread-a/send", {
          commandId: "round-2-a",
          prompt: "请让刚才负责记录逻辑的那位成员把 app.js 补全一下撤销重算逻辑。",
          selection: TEST_SELECTION,
          policy: { runtimeMode: "auto" },
        });
        const turnA2 = await takeTurn("thread-a");
        await waitRunning("thread-a", turnA2);
        const mountA2 = mountByThread.get("thread-a")!;

        // 1. Reading handoff_read does NOT grant write authority!
        const readList = await mcpCall(mountA2, "handoff_read", {});
        expect(readList.isError).toBe(false);

        // 2. Unattributed agent_follow_up to writable childRecord is REJECTED with actionable read-only guidance
        const unattributed = await mcpCall(mountA2, "agent_follow_up", {
          childThreadId: childRecord,
          commandId: "fu-unattributed",
          prompt: "补全撤销重算逻辑",
          deliveryMode: "queue",
        });
        expect(unattributed.isError).toBe(true);
        expect(unattributed.data.code).toBe("Runtime:PolicyNotAllowed");
        expect(unattributed.data.hint).toContain("v1-record-logic");
        expect(unattributed.data.hint).toContain("handoff_read");

        // 3. Normal HTTP entry POST /api/threads/thread-a/follow-up without deliverableRef is ALSO rejected
        const httpUnattributed = await fetch(url + "/api/threads/thread-a/follow-up", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            childThreadId: childRecord,
            commandId: "fu-http-unattributed",
            prompt: "补全撤销重算逻辑",
            deliveryMode: "queue",
          }),
        });
        expect(httpUnattributed.ok).toBe(false);
        expect(httpUnattributed.status).toBe(409);
        const httpUnattributedBody = await httpUnattributed.json() as {
          error: { code: string; params?: { reason?: string; referenceId?: string } };
        };
        expect(httpUnattributedBody.error.code).toBe("Runtime:PolicyNotAllowed");
        expect(httpUnattributedBody.error.params?.reason).toBe(POLICY_NOT_ALLOWED_REASONS.DeliverableResponsibilityStale);
        expect(httpUnattributedBody.error.params?.referenceId).toBeUndefined();

        // 4. Stale / unowned / invalid / closed deliverableRef are ALL rejected
        for (const [cmdId, ref] of [
          ["fu-stale-ref", "v1-record-logic"],
          ["fu-missing-ref", "deliv:missing"],
          ["fu-closed-ref", "v1-closed"],
        ] as const) {
          const res = await mcpCall(mountA2, "agent_follow_up", {
            childThreadId: childRecord,
            commandId: cmdId,
            prompt: "try write",
            deliveryMode: "queue",
            deliverableRef: ref,
          });
          expect(res.isError).toBe(true);
          expect(res.data.code).toBe("Runtime:PolicyNotAllowed");
        }

        // 5. Untransferred sibling (childLayout) and read-only member (childRo) still succeed without deliverableRef
        const siblingFollowUp = await mcpCall(mountA2, "agent_follow_up", {
          childThreadId: childLayout,
          commandId: "fu-layout-ok",
          prompt: "继续调整首屏布局",
          deliveryMode: "queue",
        });
        expect(siblingFollowUp.isError).toBe(false);
        expect(siblingFollowUp.data.kind).toBe("accepted");
        const layoutTurn2 = await takeTurn(childLayout);
        await waitRunning(childLayout, layoutTurn2);
        await settleTurn(childLayout, layoutTurn2);

        const roFollowUp = await mcpCall(mountA2, "agent_follow_up", {
          childThreadId: childRo,
          commandId: "fu-ro-ok",
          prompt: "只读核对历史方案差异",
          deliveryMode: "queue",
        });
        expect(roFollowUp.isError).toBe(false);
        expect(roFollowUp.data.kind).toBe("accepted");
        const roTurn2 = await takeTurn(childRo);
        await waitRunning(childRo, roTurn2);
        await settleTurn(childRo, roTurn2);

        // 6. Explicit active deliverableRef owned by 甲 allows reusing childRecord + preserves commandId replay & conflict detection
        const reuseBody = {
          childThreadId: childRecord,
          commandId: "fu-bookshelf-1",
          prompt: "复用该成员实现书架模块",
          deliveryMode: "queue" as const,
          deliverableRef: "deliv:bookshelf",
        };
        const reused = await mcpCall(mountA2, "agent_follow_up", reuseBody);
        expect(reused.isError).toBe(false);
        expect(reused.data.kind).toBe("accepted");

        const replayed = await mcpCall(mountA2, "agent_follow_up", reuseBody);
        expect(replayed.isError).toBe(false);
        expect(replayed.data).toEqual(reused.data);

        const conflict = await mcpCall(mountA2, "agent_follow_up", {
          ...reuseBody,
          deliverableRef: "deliv:other",
        });
        expect(conflict.isError).toBe(false);
        expect(conflict.data).toEqual({ kind: "commandConflict" });

        // 7. While childRecord is running deliv:bookshelf:
        //    - Steering with ANOTHER active deliverableRef (deliv:other) is REJECTED (anti-laundering)
        //    - Steering with the SAME active deliverableRef (deliv:bookshelf) is ACCEPTED
        const recordTurn2 = await takeTurn(childRecord);
        await waitRunning(childRecord, recordTurn2);

        const crossSteer = await mcpCall(mountA2, "agent_follow_up", {
          childThreadId: childRecord,
          commandId: "fu-steer-launder",
          prompt: "试图借 deliv:other 对正在跑的 Run 插话",
          deliveryMode: "steer",
          expectedRunId: recordTurn2.runId,
          deliverableRef: "deliv:other",
        });
        expect(crossSteer.isError).toBe(true);
        expect(crossSteer.data.code).toBe("Runtime:PolicyNotAllowed");

        const sameSteer = await mcpCall(mountA2, "agent_follow_up", {
          childThreadId: childRecord,
          commandId: "fu-steer-same",
          prompt: "同交付物 deliv:bookshelf 合法插话",
          deliveryMode: "steer",
          expectedRunId: recordTurn2.runId,
          deliverableRef: "deliv:bookshelf",
        });
        expect(sameSteer.isError).toBe(false);
        expect(sameSteer.data.kind).toBe("accepted");
        expect(steerCalls.some(call => call.threadId === childRecord && call.prompt.includes("deliv:bookshelf"))).toBe(true);

        await settleTurn(childRecord, recordTurn2);
        await settleTurn("thread-a", turnA2);
      });
    })), 15_000);

  it.live("E15-store: blocks queued follow-up on pre-execution recheck after transfer and blocks promote_to_steer / stale-run steer laundering", () =>
    Effect.scoped(Effect.gen(function* () {
      const db = yield* openSqliteDatabaseScoped({ dbPath: ":memory:", migrationsFolder });
      const responsibilities = createResponsibilityStore(db);
      const commands = createSendCommandStore(db);
      const execution = createRuntimeExecutionStore(db);
      const cwd = "/workspace/e15-store";

      seedThread(db, "thread-a", "proj-e15");
      seedThread(db, "thread-b", "proj-e15");
      seedThread(db, "child-w", "proj-e15", { readOnly: true, parentThreadId: "thread-a" });

      seedUserInputAndRun(db, { inputId: "inp-a-1", runId: "run-a-1", threadId: "thread-a", projectId: "proj-e15", cwd, status: "running" });
      seedUserInputAndRun(db, { inputId: "inp-c-1", runId: "run-c-1", threadId: "child-w", projectId: "proj-e15", cwd, status: "running" });
      db.insert(delegations).values({
        id: "del-c-1", parentThreadId: "thread-a", parentRunId: "run-a-1", childThreadId: "child-w",
        boundRunId: "run-c-1", shortHandle: "d1", requestKey: "rk-c-1", depth: 1, status: "running",
        runtimeMode: "auto", requestedTargetJson: JSON.stringify(TEST_SELECTION), payloadHash: "h1", createdAt: AT, updatedAt: AT,
      }).run();

      for (const ref of ["deliv:alpha", "deliv:beta"]) {
        expect(responsibilities.transfer({
          deliverableRef: ref, fromThreadId: "thread-a", toThreadId: "thread-a",
          expectedVersion: 0, requestKey: `rk-reg-${ref}`, authorizationBasis: `reg ${ref}`,
        }, AT, { callerThreadId: "thread-a", callerKind: "user", operator: "user" }).kind).toBe("transferred");
      }
      db.insert(deliverableAssociations).values({
        entityKind: "delegation", entityId: "del-c-1", deliverableRef: "deliv:alpha", deliverableVersion: 1, createdAt: AT,
      }).run();

      const childCtx = makeContext(cwd, "proj-e15", "auto");
      const binding = { projectId: "proj-e15", worktreeId: null };
      const checkedBinding = { binding, project: null, slot: null };

      // 1. Steering an active run of deliv:alpha with deliv:beta is rejected
      expect(() => commands.accept({
        followUp: { parentThreadId: "thread-a", parentRunId: "run-a-1", agentFollowUp: true },
        steerRunId: "run-c-1",
        command: {
          scope: "local", commandId: "cmd-steer-cross", threadId: "child-w",
          prompt: "cross steer", deliveryMode: "steer", deliverableRef: "deliv:beta",
          selection: TEST_SELECTION, policy: { runtimeMode: "auto", interactionMode: "default" },
        },
        payloadFingerprint: "fp-steer-cross",
        firstContext: childCtx,
        checkedBinding,
        at: AT,
      })).toThrow(/Runtime:PolicyNotAllowed/);

      // 2. Queuing a follow-up with valid active deliv:beta succeeds, persists associations, and cannot promote_to_steer onto deliv:alpha's active run
      const queued = commands.accept({
        followUp: { parentThreadId: "thread-a", parentRunId: "run-a-1", agentFollowUp: true },
        command: {
          scope: "local", commandId: "cmd-queue-beta", threadId: "child-w",
          prompt: "queued beta work", deliveryMode: "queue", deliverableRef: "deliv:beta",
          selection: TEST_SELECTION, policy: { runtimeMode: "auto", interactionMode: "default" },
        },
        payloadFingerprint: "fp-queue-beta",
        firstContext: childCtx,
        checkedBinding,
        at: AT,
      });
      expect(queued.kind).toBe("accepted");
      const queuedInputId = queued.kind === "accepted" ? queued.receipt.inputId : "";

      expect(() => execution.mutateInput("child-w", queuedInputId, { kind: "promote_to_steer" }, "run-c-1", AT))
        .toThrow(/Runtime:PolicyNotAllowed/);

      // 3. Finish run-c-1 and run-a-1, then advance deliv:beta ownership to thread-b BEFORE queued follow-up executes -> pre-execution recheck blocks & cancels it!
      db.update(runs).set({ status: "succeeded", finishedAt: AT }).where(eq(runs.id, "run-c-1")).run();
      db.update(runs).set({ status: "succeeded", finishedAt: AT }).where(eq(runs.id, "run-a-1")).run();
      db.update(delegations).set({ status: "completed", settledAt: AT }).where(eq(delegations.id, "del-c-1")).run();
      db.update(deliverableResponsibilities).set({ ownerThreadId: "thread-b", version: 2, updatedAt: AT })
        .where(eq(deliverableResponsibilities.deliverableRef, "deliv:beta")).run();

      const next = execution.nextInput();
      expect(next?.id).toBe(queuedInputId);
      const claimed = execution.finishPreflight(next!, {
        firstContext: childCtx,
        binding: { binding, project: null, slot: null },
      }, AT, false);
      expect(claimed).toBeNull();
      const cancelledInput = db.select().from(threadInputs).where(eq(threadInputs.id, queuedInputId)).get();
      expect(cancelledInput?.status).toBe("cancelled");
      expect(cancelledInput?.lastPreflightErrorJson?.code).toBe("Runtime:PolicyNotAllowed");
    })));

  it.live("E15-http-policy: separates stale-responsibility PolicyNotAllowed from permission-mode PolicyNotAllowed without leaking raw referenceId over HTTP", () =>
    Effect.scoped(Effect.gen(function* () {
      const db = yield* openSqliteDatabaseScoped({ dbPath: ":memory:", migrationsFolder });
      const responsibilities = createResponsibilityStore(db);
      const commands = createSendCommandStore(db);
      const cwd = "/workspace/e15-http-policy";

      seedThread(db, "thread-a", "proj-e15-http");
      seedThread(db, "thread-b", "proj-e15-http");
      seedThread(db, "child-w", "proj-e15-http", { readOnly: true, parentThreadId: "thread-a" });
      seedUserInputAndRun(db, { inputId: "inp-a-1", runId: "run-a-1", threadId: "thread-a", projectId: "proj-e15-http", cwd, status: "succeeded" });
      seedUserInputAndRun(db, { inputId: "inp-c-1", runId: "run-c-1", threadId: "child-w", projectId: "proj-e15-http", cwd, status: "succeeded" });
      db.insert(delegations).values({
        id: "del-c-1", parentThreadId: "thread-a", parentRunId: "run-a-1", childThreadId: "child-w",
        boundRunId: "run-c-1", shortHandle: "d1", requestKey: "rk-c-1", depth: 1, status: "completed",
        runtimeMode: "auto", requestedTargetJson: JSON.stringify(TEST_SELECTION), payloadHash: "h1", createdAt: AT, updatedAt: AT, settledAt: AT,
      }).run();

      expect(responsibilities.transfer({
        deliverableRef: "deliv:handed-off", fromThreadId: "thread-a", toThreadId: "thread-b",
        expectedVersion: 0, requestKey: "rk-handoff", authorizationBasis: "handoff del-c-1",
        associatedDelegationIds: ["del-c-1"],
      }, AT, { callerThreadId: "thread-a", callerKind: "user", operator: "user" }).kind).toBe("transferred");

      const childCtx = makeContext(cwd, "proj-e15-http", "auto");
      const binding = { projectId: "proj-e15-http", worktreeId: null };
      const checkedBinding = { binding, project: null, slot: null };

      // 1. Stale-responsibility member follow-up carries structured reason over HTTP, strips raw referenceId from HTTP, and keeps referenceId on RuntimeError for MCP
      let staleErr: unknown;
      try {
        commands.accept({
          followUp: { parentThreadId: "thread-a", parentRunId: "run-a-1" },
          command: {
            scope: "local", commandId: "cmd-member-pane-stale", threadId: "child-w",
            prompt: "继续修改", deliveryMode: "queue",
            selection: TEST_SELECTION, policy: { runtimeMode: "auto", interactionMode: "default" },
          },
          payloadFingerprint: "fp-member-pane-stale",
          firstContext: childCtx,
          checkedBinding,
          at: AT,
        });
      } catch (error) {
        staleErr = error;
      }
      expect(staleErr).toBeInstanceOf(RuntimeError);
      expect((staleErr as RuntimeError).referenceId).toContain("deliv:handed-off");
      const staleEnvelope = errorEnvelope(mapHttpError(staleErr));
      expect(staleEnvelope.error.code).toBe("Runtime:PolicyNotAllowed");
      expect(staleEnvelope.error.params?.reason).toBe(POLICY_NOT_ALLOWED_REASONS.DeliverableResponsibilityStale);
      expect(staleEnvelope.error.params?.referenceId).toBeUndefined();

      // 2. Permission-mode PolicyNotAllowed (non-handoff) must NOT be misclassified as stale responsibility
      let policyErr: unknown;
      try {
        commands.accept({
          followUp: { parentThreadId: "thread-a", parentRunId: "run-a-1" },
          command: {
            scope: "local", commandId: "cmd-policy-mismatch", threadId: "child-w",
            prompt: "越权模式", deliveryMode: "queue",
            selection: TEST_SELECTION, policy: { runtimeMode: "read-only", interactionMode: "default" },
          },
          payloadFingerprint: "fp-policy-mismatch",
          firstContext: makeContext(cwd, "proj-e15-http", "read-only"),
          checkedBinding,
          at: AT,
        });
      } catch (error) {
        policyErr = error;
      }
      expect(policyErr).toBeInstanceOf(RuntimeError);
      const policyEnvelope = errorEnvelope(mapHttpError(policyErr));
      expect(policyEnvelope.error.code).toBe("Runtime:PolicyNotAllowed");
      expect(policyEnvelope.error.params?.reason).toBeUndefined();
      expect(policyEnvelope.error.params?.referenceId).toBeUndefined();

      // 3. Raw PolicyNotAllowed with diagnostic referenceId (e.g. driver policy boundary) must not leak referenceId over HTTP
      const driverPolicyEnvelope = errorEnvelope(mapHttpError(
        new RuntimeError("Runtime:PolicyNotAllowed", "目标驱动无法维持成员既有运行权限边界，已保留草稿。"),
      ));
      expect(driverPolicyEnvelope.error.code).toBe("Runtime:PolicyNotAllowed");
      expect(driverPolicyEnvelope.error.params?.reason).toBeUndefined();
      expect(driverPolicyEnvelope.error.params?.referenceId).toBeUndefined();
    })));

  it.live("E15-queued-handoff-guard: blocks handoff when associated isolated-worktree member has queued unattributed follow-up without retroactive binding, while preserving independent, read-only, and sibling work", () =>
    Effect.scoped(Effect.gen(function* () {
      const db = yield* openSqliteDatabaseScoped({ dbPath: ":memory:", migrationsFolder });
      const responsibilities = createResponsibilityStore(db);
      const commands = createSendCommandStore(db);
      const execution = createRuntimeExecutionStore(db);
      const mainCwd = "/workspace/e15-queued-main";
      const childWCwd = "/workspace/e15-queued-wt-w";
      const childOtherCwd = "/workspace/e15-queued-wt-other";
      const childRoCwd = "/workspace/e15-queued-wt-ro";

      db.insert(projects).values({
        id: "proj-q", name: "ProjQ", workspaceRoot: mainCwd, status: "active",
      }).run();
      seedThread(db, "thread-a", "proj-q");
      seedThread(db, "thread-b", "proj-q");
      seedThread(db, "child-w", "proj-q", { readOnly: true, parentThreadId: "thread-a" });
      seedThread(db, "child-other", "proj-q", { readOnly: true, parentThreadId: "thread-a" });
      seedThread(db, "child-ro", "proj-q", { readOnly: true, parentThreadId: "thread-a" });

      seedUserInputAndRun(db, { inputId: "inp-a-1", runId: "run-a-1", threadId: "thread-a", projectId: "proj-q", cwd: mainCwd, status: "succeeded" });
      // child-w has d2 (running initially so follow-up queues with boundRunId: null, then d2 completes!)
      seedUserInputAndRun(db, { inputId: "inp-w-2", runId: "run-w-2", threadId: "child-w", projectId: "proj-q", cwd: childWCwd, status: "running" });
      db.insert(delegations).values({
        id: "del-w-2", parentThreadId: "thread-a", parentRunId: "run-a-1", childThreadId: "child-w",
        boundRunId: "run-w-2", shortHandle: "d2", requestKey: "rk-w-2", depth: 1, status: "running",
        runtimeMode: "auto", requestedTargetJson: JSON.stringify(TEST_SELECTION), payloadHash: "hw2", createdAt: AT, updatedAt: AT,
        adoptionSnapshotJson: { requestedTarget: TEST_SELECTION, requestedRuntimeMode: "auto", cwd: childWCwd },
      }).run();

      // Unrelated member child-other in its own isolated worktree with a queued unattributed follow-up
      seedUserInputAndRun(db, { inputId: "inp-o-1", runId: "run-o-1", threadId: "child-other", projectId: "proj-q", cwd: childOtherCwd, status: "running" });
      db.insert(delegations).values({
        id: "del-o-1", parentThreadId: "thread-a", parentRunId: "run-a-1", childThreadId: "child-other",
        boundRunId: "run-o-1", shortHandle: "d1", requestKey: "rk-o-1", depth: 1, status: "running",
        runtimeMode: "auto", requestedTargetJson: JSON.stringify(TEST_SELECTION), payloadHash: "ho1", createdAt: AT, updatedAt: AT,
        adoptionSnapshotJson: { requestedTarget: TEST_SELECTION, requestedRuntimeMode: "auto", cwd: childOtherCwd },
      }).run();

      // Read-only member child-ro with an active run
      seedUserInputAndRun(db, { inputId: "inp-ro-1", runId: "run-ro-1", threadId: "child-ro", projectId: "proj-q", cwd: childRoCwd, status: "running" });
      db.insert(delegations).values({
        id: "del-ro-1", parentThreadId: "thread-a", parentRunId: "run-a-1", childThreadId: "child-ro",
        boundRunId: "run-ro-1", shortHandle: "d3", requestKey: "rk-ro-1", depth: 1, status: "running",
        runtimeMode: "read-only", requestedTargetJson: JSON.stringify(TEST_SELECTION), payloadHash: "hro1", createdAt: AT, updatedAt: AT,
        adoptionSnapshotJson: { requestedTarget: TEST_SELECTION, requestedRuntimeMode: "read-only", cwd: childRoCwd },
      }).run();

      // Register an unrelated active deliverable deliv:other owned by thread-a
      expect(responsibilities.transfer({
        deliverableRef: "deliv:other", fromThreadId: "thread-a", toThreadId: "thread-a",
        expectedVersion: 0, requestKey: "rk-reg-other", authorizationBasis: "register deliv:other",
        candidateBaseline: { checkoutPath: mainCwd, branch: "main", headCommit: "0".repeat(40) },
      }, AT, { callerThreadId: "thread-a", callerKind: "user", operator: "user" }).kind).toBe("transferred");

      const childWCtx = makeContext(childWCwd, "proj-q", "auto");
      const childOtherCtx = makeContext(childOtherCwd, "proj-q", "auto");

      // Queue an unattributed follow-up on child-w while d2 is running -> boundRunId: null, status: "queued"
      const queuedUnattributed = commands.accept({
        followUp: { parentThreadId: "thread-a", parentRunId: "run-a-1" },
        command: {
          scope: "local", commandId: "cmd-w-queued-unattr", threadId: "child-w",
          prompt: "未定归属排队续问", deliveryMode: "queue",
          selection: TEST_SELECTION, policy: { runtimeMode: "auto", interactionMode: "default" },
        },
        payloadFingerprint: "fp-w-queued-unattr",
        firstContext: childWCtx,
        at: AT,
      });
      expect(queuedUnattributed.kind).toBe("accepted");
      const unattrInputId = queuedUnattributed.kind === "accepted" ? queuedUnattributed.receipt.inputId : "";

      // Also queue an explicitly attributed follow-up for deliv:other on child-w (boundRunId: null, status: "queued")
      const queuedOtherDeliverable = commands.accept({
        followUp: { parentThreadId: "thread-a", parentRunId: "run-a-1", agentFollowUp: true },
        command: {
          scope: "local", commandId: "cmd-w-queued-other-deliv", threadId: "child-w",
          prompt: "明确归属 deliv:other 的独立任务", deliveryMode: "queue", deliverableRef: "deliv:other",
          selection: TEST_SELECTION, policy: { runtimeMode: "auto", interactionMode: "default" },
        },
        payloadFingerprint: "fp-w-queued-other-deliv",
        firstContext: childWCtx,
        at: AT,
      });
      expect(queuedOtherDeliverable.kind).toBe("accepted");
      const otherDelivInputId = queuedOtherDeliverable.kind === "accepted" ? queuedOtherDeliverable.receipt.inputId : "";

      // Also queue an unattributed follow-up on child-other (different isolated worktree)
      const queuedSibling = commands.accept({
        followUp: { parentThreadId: "thread-a", parentRunId: "run-a-1" },
        command: {
          scope: "local", commandId: "cmd-other-queued", threadId: "child-other",
          prompt: "其他独立成员排队", deliveryMode: "queue",
          selection: TEST_SELECTION, policy: { runtimeMode: "auto", interactionMode: "default" },
        },
        payloadFingerprint: "fp-other-queued",
        firstContext: childOtherCtx,
        at: AT,
      });
      expect(queuedSibling.kind).toBe("accepted");

      // Now d2 completes on child-w (and d1 completes on child-other): readActiveRun(child-w) is now null!
      db.update(runs).set({ status: "succeeded", finishedAt: AT }).where(eq(runs.id, "run-w-2")).run();
      db.update(delegations).set({ status: "completed", settledAt: AT }).where(eq(delegations.id, "del-w-2")).run();
      db.update(runs).set({ status: "succeeded", finishedAt: AT }).where(eq(runs.id, "run-o-1")).run();
      db.update(delegations).set({ status: "completed", settledAt: AT }).where(eq(delegations.id, "del-o-1")).run();

      const mainBaseline = { checkoutPath: mainCwd, branch: "main", headCommit: "0".repeat(40) };

      // 1. Transferring d2 on main-repo baseline MUST be blocked with writer_active because child-w has queued unattributed follow-up!
      const blocked = responsibilities.transfer({
        deliverableRef: "deliv:d2", fromThreadId: "thread-a", toThreadId: "thread-b",
        expectedVersion: 0, requestKey: "rk-d2-blocked", authorizationBasis: "handoff d2",
        associatedDelegationIds: ["del-w-2"],
        candidateBaseline: mainBaseline,
      }, AT, { callerThreadId: "thread-a", callerKind: "user", operator: "user" });
      expect(blocked.kind).toBe("blocked");
      if (blocked.kind === "blocked") {
        expect(blocked.reason).toBe("writer_active");
      }

      // Verify the queued unattributed follow-up was NOT retroactively bound to deliv:d2
      const unattrDel = db.select().from(delegations).where(eq(delegations.followUpInputId, unattrInputId)).get()!;
      expect(db.select().from(deliverableAssociations).where(eq(deliverableAssociations.entityId, unattrDel.id)).get()).toBeUndefined();
      expect(db.select().from(deliverableAssociations).where(eq(deliverableAssociations.entityId, unattrInputId)).get()).toBeUndefined();

      // 2. Cancel ONLY the unattributed queued follow-up on child-w.
      // Notice: child-w STILL has queued deliv:other (explicitly attributed), child-other STILL has queued unattributed follow-up,
      // and child-ro STILL has an active read-only run!
      execution.mutateInput("child-w", unattrInputId, { kind: "cancel" }, undefined, AT);

      // 3. Retry transferring d2 -> NOW SUCCEEDS! Neither explicitly attributed deliv:other, nor child-other, nor child-ro blocks it!
      const transferred = responsibilities.transfer({
        deliverableRef: "deliv:d2", fromThreadId: "thread-a", toThreadId: "thread-b",
        expectedVersion: 0, requestKey: "rk-d2-retry", authorizationBasis: "handoff d2 after resolving queued write",
        associatedDelegationIds: ["del-w-2"],
        candidateBaseline: mainBaseline,
      }, AT, { callerThreadId: "thread-a", callerKind: "user", operator: "user" });
      expect(transferred.kind).toBe("transferred");

      // Cancelled unattributed follow-up remains unassociated (never inferred as deliv:d2)
      expect(db.select().from(deliverableAssociations).where(eq(deliverableAssociations.entityId, unattrDel.id)).get()).toBeUndefined();

      // 4. The explicitly attributed queued follow-up for deliv:other on child-w is NOT killed by d2's handoff and can be claimed!
      const otherDelivDel = db.select().from(delegations).where(eq(delegations.followUpInputId, otherDelivInputId)).get()!;
      const staleCheckOther = checkInputResponsibilityStale(db, otherDelivInputId, "child-w", undefined, otherDelivDel, "auto");
      expect(staleCheckOther.stale).toBe(false);
    })));
