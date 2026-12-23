import type { Attempt, FirstExecutionContext, Run, ThreadInput, ThreadSnapshot } from "@workloom/contracts";
import { describe, expect, it, vi } from "vitest";
import type { DelegationRecord } from "../../shared/ports/delegations.ts";
import type { ThreadContinuityLedger, ThreadContinuityLedgerInput } from "../../shared/ports/thread-history.ts";
import { buildContinuityPlan, classifyDelegationRecoveryPhase } from "../context-continuity.ts";

function makeContext(instanceId = "codex-a", model = "gpt-5.3-codex"): FirstExecutionContext {
  return {
    projectId: null,
    worktreeId: null,
    checkout: null,
    selection: { instanceId, model },
    policy: { cwd: "/tmp/workloom-c1", runtimeMode: "auto", interactionMode: "default", maxRuntimeMode: "auto" },
  };
}

function makeInput(id: string, prompt: string, overrides: Partial<ThreadInput> = {}): ThreadInput {
  return {
    id,
    threadId: "t1",
    sourceKind: "user",
    continuation: null,
    deliveryMode: "auto",
    status: "dispatched",
    createdAt: "2026-12-18T00:00:00.000Z",
    updatedAt: "2026-12-18T00:00:00.000Z",
    position: 0,
    prompt,
    selection: null,
    policy: null,
    attachments: [],
    targetRunId: null,
    lastPreflightError: null,
    ...overrides,
  } as ThreadInput;
}

function makeRun(id: string, inputId: string, instanceId = "codex-a", status: Run["status"] = "succeeded"): Run {
  const ctx = makeContext(instanceId);
  if (status === "queued") {
    return { id, inputId, threadId: "t1", status, createdAt: "2026-12-18T00:00:00.000Z", firstContext: ctx };
  }
  if (status === "failed") {
    return {
      id,
      inputId,
      threadId: "t1",
      status,
      createdAt: "2026-12-18T00:00:00.000Z",
      startedAt: "2026-12-18T00:00:00.000Z",
      finishedAt: "2026-12-18T00:00:01.000Z",
      error: { code: "ackLost", message: "lost" },
      firstContext: ctx,
    };
  }
  return {
    id,
    inputId,
    threadId: "t1",
    status: "succeeded",
    createdAt: "2026-12-18T00:00:00.000Z",
    startedAt: "2026-12-18T00:00:00.000Z",
    finishedAt: "2026-12-18T00:00:01.000Z",
    result: null,
    firstContext: ctx,
  };
}

function makeAttempt(
  id: string,
  runId: string,
  instanceId = "codex-a",
  providerThreadId = "pt-a",
  confirmed = true,
): Attempt {
  return {
    id,
    runId,
    instanceId,
    providerThreadId,
    dispatchedAt: "2026-12-18T00:00:00.000Z",
    dispatch: confirmed
      ? { kind: "possiblyDelivered", loss: null }
      : { kind: "possiblyDelivered", loss: { at: "2026-12-18T00:00:01.000Z", reason: "ackLost" } },
    native: confirmed
      ? { kind: "terminal", turnId: `turn-${id}`, startedAt: "2026-12-18T00:00:00.000Z", observedAt: "2026-12-18T00:00:01.000Z", endedAt: "2026-12-18T00:00:01.000Z", outcome: "completed" }
      : { kind: "unobserved" },
  };
}

function makeSnapshot(partial: {
  inputs: readonly ThreadInput[];
  runs: readonly Run[];
  attempts: readonly Attempt[];
  systemMarkers?: NonNullable<ThreadSnapshot["systemMarkers"]>;
}): Omit<ThreadSnapshot, "pendingRequests"> {
  return {
    thread: {
      id: "t1",
      projectId: null,
      worktreeId: null,
      parentThreadId: null,
      collaborationEnabled: false,
      readOnly: false,
      title: "continuity-test",
      queueState: "active",
      queuePauseReason: null,
      archivedAt: null,
      settledAt: null,
      createdAt: "2026-12-18T00:00:00.000Z",
      updatedAt: "2026-12-18T00:00:00.000Z",
      latestProvider: "codex-a",
      activeRun: null,
      sidebarMeta: { completedAt: null, failure: null, model: null, branch: null, path: null },
    },
    inputs: [...partial.inputs],
    runs: [...partial.runs],
    attempts: [...partial.attempts],
    bindings: [{ instanceId: "codex-a", providerThreadId: "pt-a" }],
    systemMarkers: partial.systemMarkers ?? [],
    throughSeq: 100,
  };
}

function makeLedger(
  entries: readonly Omit<ThreadContinuityLedgerInput, "ledgerOrdinal">[],
  dispatchSeqs: readonly [string, number][],
): ThreadContinuityLedger {
  return {
    inputs: entries.map((entry, idx) => ({ ...entry, ledgerOrdinal: idx + 1 })),
    attemptDispatchSeq: new Map(dispatchSeqs),
  };
}

function parseBlockPayload(text: string): Record<string, unknown> {
  const match = /^<context_continuity>(.*)<\/context_continuity>$/su.exec(text);
  expect(match).not.toBeNull();
  return JSON.parse(match![1]!) as Record<string, unknown>;
}

describe("context-continuity C1 invariants", () => {
  it("keeps continue and skips lazy material loading when an undelivered queued input is withdrawn", () => {
    const i1 = makeInput("i1", "first delivered");
    const i2 = makeInput("i2", "queued then withdrawn", { status: "cancelled", deliveryMode: "queue" });
    const i3 = makeInput("i3", "current turn");
    const r1 = makeRun("r1", "i1");
    const r3 = makeRun("r3", "i3", "codex-a", "queued");
    const a1 = makeAttempt("a1", "r1");
    const loadMaterial = vi.fn(() => ({ board: null }));

    const plan = buildContinuityPlan({
      snapshot: makeSnapshot({ inputs: [i1, i2, i3], runs: [r1, r3], attempts: [a1] }),
      ledger: makeLedger(
        [
          { input: i1, sourceKind: "user", acceptedSeq: 1, lastEventSeq: 2, steerDeliverySeq: null },
          { input: i2, sourceKind: "user", acceptedSeq: 3, lastEventSeq: 4, steerDeliverySeq: null },
          { input: i3, sourceKind: "user", acceptedSeq: 5, lastEventSeq: 5, steerDeliverySeq: null },
        ],
        [["a1", 2]],
      ),
      currentRunId: "r3",
      currentInputId: "i3",
      context: makeContext("codex-a"),
      targetProviderThreadId: "pt-a",
      loadMaterial,
    });

    expect(plan?.continuity.materialMode).toBe("continue");
    expect(plan?.continuity.coveredThroughInputId).toBe("i1");
    expect(plan?.block).toBeUndefined();
    expect(loadMaterial).not.toHaveBeenCalled();
  });

  it("never skips real unknown deliveries (OutcomeUnknown steer or ackLost attempt)", () => {
    const i1 = makeInput("i1", "first delivered");
    const i2 = makeInput("i2", "uncertain steer", {
      status: "cancelled",
      deliveryMode: "steer",
      targetRunId: "r1",
      lastPreflightError: { code: "Runtime:OutcomeUnknown", message: "delivery unconfirmed" },
    });
    const i3 = makeInput("i3", "next turn");
    const r1 = makeRun("r1", "i1");
    const r3 = makeRun("r3", "i3", "codex-a", "queued");
    const a1 = makeAttempt("a1", "r1");

    const plan = buildContinuityPlan({
      snapshot: makeSnapshot({ inputs: [i1, i2, i3], runs: [r1, r3], attempts: [a1] }),
      ledger: makeLedger(
        [
          { input: i1, sourceKind: "user", acceptedSeq: 1, lastEventSeq: 2, steerDeliverySeq: null },
          { input: i2, sourceKind: "user", acceptedSeq: 3, lastEventSeq: 4, steerDeliverySeq: null },
          { input: i3, sourceKind: "user", acceptedSeq: 5, lastEventSeq: 5, steerDeliverySeq: null },
        ],
        [["a1", 2]],
      ),
      currentRunId: "r3",
      currentInputId: "i3",
      context: makeContext("codex-a"),
      targetProviderThreadId: "pt-a",
    });

    expect(plan?.continuity.materialMode).toBe("delta");
    expect(plan?.continuity.coveredThroughInputId).toBe("i1");
    expect(plan?.continuity.gapSummary).toContain("earlier_input_delivery_outcome_unknown");
    const payload = parseBlockPayload(plan!.block!.text);
    expect(payload.recentChanges).toEqual([
      expect.objectContaining({ inputId: "i2", delivery: "unknown" }),
    ]);
  });

  it("injects delta once on A->B->A return and returns to lazy continue on subsequent A turns, but retries delta if sync attempt was unobserved", () => {
    const i1 = makeInput("i1", "turn 1 on A");
    const i2 = makeInput("i2", "turn 2 on B");
    const i3 = makeInput("i3", "turn 3 back on A");
    const i4 = makeInput("i4", "turn 4 stays on A");
    const r1 = makeRun("r1", "i1", "codex-a");
    const r2 = makeRun("r2", "i2", "pi-b");
    const r3 = makeRun("r3", "i3", "codex-a");
    const r4 = makeRun("r4", "i4", "codex-a", "queued");
    const a1 = makeAttempt("a1", "r1", "codex-a", "pt-a", true);
    const a2 = makeAttempt("a2", "r2", "pi-b", "pt-b", true);
    const a3Confirmed = makeAttempt("a3", "r3", "codex-a", "pt-a", true);
    const a3Unobserved = makeAttempt("a3", "r3", "codex-a", "pt-a", false);

    // Turn 3 (first return A->B->A): must be delta covering i2.
    const plan3 = buildContinuityPlan({
      snapshot: makeSnapshot({ inputs: [i1, i2, i3], runs: [r1, r2, r3], attempts: [a1, a2] }),
      ledger: makeLedger(
        [
          { input: i1, sourceKind: "user", acceptedSeq: 1, lastEventSeq: 2, steerDeliverySeq: null },
          { input: i2, sourceKind: "user", acceptedSeq: 3, lastEventSeq: 4, steerDeliverySeq: null },
          { input: i3, sourceKind: "user", acceptedSeq: 5, lastEventSeq: 5, steerDeliverySeq: null },
        ],
        [["a1", 2], ["a2", 4]],
      ),
      currentRunId: "r3",
      currentInputId: "i3",
      context: makeContext("codex-a"),
      targetProviderThreadId: "pt-a",
    });
    expect(plan3?.continuity.materialMode).toBe("delta");
    expect(plan3?.continuity.coveredThroughInputId).toBe("i1");

    const handoffMarker: NonNullable<ThreadSnapshot["systemMarkers"]>[number] = {
      seq: 6,
      marker: {
        markerKind: "context_handoff",
        runId: "r3",
        attemptId: "a3",
        instanceId: "codex-a",
        providerThreadId: "pt-a",
        materialMode: "delta",
        sessionReused: true,
        coveredThroughInputId: "i1",
      },
    };

    // Turn 4 (after confirmed delta sync on r3): must return to lazy continue, NOT repeat delta.
    const loadMaterial = vi.fn(() => ({ board: null }));
    const plan4 = buildContinuityPlan({
      snapshot: makeSnapshot({
        inputs: [i1, i2, i3, i4],
        runs: [r1, r2, r3, r4],
        attempts: [a1, a2, a3Confirmed],
        systemMarkers: [handoffMarker],
      }),
      ledger: makeLedger(
        [
          { input: i1, sourceKind: "user", acceptedSeq: 1, lastEventSeq: 2, steerDeliverySeq: null },
          { input: i2, sourceKind: "user", acceptedSeq: 3, lastEventSeq: 4, steerDeliverySeq: null },
          { input: i3, sourceKind: "user", acceptedSeq: 5, lastEventSeq: 6, steerDeliverySeq: null },
          { input: i4, sourceKind: "user", acceptedSeq: 7, lastEventSeq: 7, steerDeliverySeq: null },
        ],
        [["a1", 2], ["a2", 4], ["a3", 6]],
      ),
      currentRunId: "r4",
      currentInputId: "i4",
      context: makeContext("codex-a"),
      targetProviderThreadId: "pt-a",
      loadMaterial,
    });
    expect(plan4?.continuity.materialMode).toBe("continue");
    expect(plan4?.continuity.coveredThroughInputId).toBe("i1");
    expect(plan4?.block).toBeUndefined();
    expect(loadMaterial).not.toHaveBeenCalled();

    // If Turn 3's attempt was unobserved (failed before confirmation), Turn 4 MUST still delta both i2 and i3.
    const plan4Unconfirmed = buildContinuityPlan({
      snapshot: makeSnapshot({
        inputs: [i1, i2, i3, i4],
        runs: [r1, r2, makeRun("r3", "i3", "codex-a", "failed"), r4],
        attempts: [a1, a2, a3Unobserved],
        systemMarkers: [handoffMarker],
      }),
      ledger: makeLedger(
        [
          { input: i1, sourceKind: "user", acceptedSeq: 1, lastEventSeq: 2, steerDeliverySeq: null },
          { input: i2, sourceKind: "user", acceptedSeq: 3, lastEventSeq: 4, steerDeliverySeq: null },
          { input: i3, sourceKind: "user", acceptedSeq: 5, lastEventSeq: 6, steerDeliverySeq: null },
          { input: i4, sourceKind: "user", acceptedSeq: 7, lastEventSeq: 7, steerDeliverySeq: null },
        ],
        [["a1", 2], ["a2", 4], ["a3", 6]],
      ),
      currentRunId: "r4",
      currentInputId: "i4",
      context: makeContext("codex-a"),
      targetProviderThreadId: "pt-a",
    });
    expect(plan4Unconfirmed?.continuity.materialMode).toBe("delta");
    const payload = parseBlockPayload(plan4Unconfirmed!.block!.text);
    expect(payload.recentChanges).toEqual([
      expect.objectContaining({ inputId: "i2", delivery: "delivered" }),
      expect.objectContaining({ inputId: "i3", delivery: "unknown" }),
    ]);
  });

  it("maintains a persistent compaction breakpoint without repeating rebuild after a confirmed post-compaction rebuild", () => {
    const i1 = makeInput("i1", "pre-compaction turn");
    const i2 = makeInput("i2", "post-compaction rebuild turn");
    const i3 = makeInput("i3", "stay on A after rebuild");
    const i4 = makeInput("i4", "switch to B");
    const i5 = makeInput("i5", "return to A");
    const r1 = makeRun("r1", "i1", "codex-a");
    const r2 = makeRun("r2", "i2", "codex-a");
    const r3 = makeRun("r3", "i3", "codex-a");
    const r4 = makeRun("r4", "i4", "pi-b");
    const r5 = makeRun("r5", "i5", "codex-a", "queued");
    const a1 = makeAttempt("a1", "r1", "codex-a", "pt-a", true);
    const a2 = makeAttempt("a2", "r2", "codex-a", "pt-a", true);
    const a3 = makeAttempt("a3", "r3", "codex-a", "pt-a", true);
    const a4 = makeAttempt("a4", "r4", "pi-b", "pt-b", true);

    const compactionMarker: NonNullable<ThreadSnapshot["systemMarkers"]>[number] = {
      seq: 5,
      marker: {
        markerKind: "context_compaction",
        instanceId: "codex-a",
        providerThreadId: "pt-a",
        runId: "r1",
        attemptId: "a1",
        phase: "completed",
        capability: "post_notification",
      },
    };
    const rebuildMarker: NonNullable<ThreadSnapshot["systemMarkers"]>[number] = {
      seq: 8,
      marker: {
        markerKind: "context_handoff",
        runId: "r2",
        attemptId: "a2",
        instanceId: "codex-a",
        providerThreadId: "pt-a",
        materialMode: "rebuild",
        sessionReused: true,
        coveredThroughInputId: null,
      },
    };

    // R2 right after compaction -> rebuild, coveredThroughInputId = null.
    const plan2 = buildContinuityPlan({
      snapshot: makeSnapshot({
        inputs: [i1, i2],
        runs: [r1, makeRun("r2", "i2", "codex-a", "queued")],
        attempts: [a1],
        systemMarkers: [compactionMarker],
      }),
      ledger: makeLedger(
        [
          { input: i1, sourceKind: "user", acceptedSeq: 1, lastEventSeq: 2, steerDeliverySeq: null },
          { input: i2, sourceKind: "user", acceptedSeq: 6, lastEventSeq: 6, steerDeliverySeq: null },
        ],
        [["a1", 2]],
      ),
      currentRunId: "r2",
      currentInputId: "i2",
      context: makeContext("codex-a"),
      targetProviderThreadId: "pt-a",
    });
    expect(plan2?.continuity.materialMode).toBe("rebuild");
    expect(plan2?.continuity.coveredThroughInputId).toBeNull();
    expect(plan2?.continuity.gapSummary).toContain("target_session_compacted_window_unverified");

    // R3 after confirmed rebuild on R2 -> continue (no wasted rebuild), but coveredThroughInputId MUST stay null!
    const plan3 = buildContinuityPlan({
      snapshot: makeSnapshot({
        inputs: [i1, i2, i3],
        runs: [r1, r2, makeRun("r3", "i3", "codex-a", "queued")],
        attempts: [a1, a2],
        systemMarkers: [compactionMarker, rebuildMarker],
      }),
      ledger: makeLedger(
        [
          { input: i1, sourceKind: "user", acceptedSeq: 1, lastEventSeq: 2, steerDeliverySeq: null },
          { input: i2, sourceKind: "user", acceptedSeq: 6, lastEventSeq: 8, steerDeliverySeq: null },
          { input: i3, sourceKind: "user", acceptedSeq: 9, lastEventSeq: 9, steerDeliverySeq: null },
        ],
        [["a1", 2], ["a2", 7]],
      ),
      currentRunId: "r3",
      currentInputId: "i3",
      context: makeContext("codex-a"),
      targetProviderThreadId: "pt-a",
    });
    expect(plan3?.continuity.materialMode).toBe("continue");
    expect(plan3?.continuity.coveredThroughInputId).toBeNull();
    expect(plan3?.block).toBeUndefined();

    // R5 after R4 ran on B -> delta covering ONLY i4 (not full rebuild from i1, and coveredThroughInputId stays null).
    const plan5 = buildContinuityPlan({
      snapshot: makeSnapshot({
        inputs: [i1, i2, i3, i4, i5],
        runs: [r1, r2, r3, r4, r5],
        attempts: [a1, a2, a3, a4],
        systemMarkers: [compactionMarker, rebuildMarker],
      }),
      ledger: makeLedger(
        [
          { input: i1, sourceKind: "user", acceptedSeq: 1, lastEventSeq: 2, steerDeliverySeq: null },
          { input: i2, sourceKind: "user", acceptedSeq: 6, lastEventSeq: 8, steerDeliverySeq: null },
          { input: i3, sourceKind: "user", acceptedSeq: 9, lastEventSeq: 10, steerDeliverySeq: null },
          { input: i4, sourceKind: "user", acceptedSeq: 11, lastEventSeq: 12, steerDeliverySeq: null },
          { input: i5, sourceKind: "user", acceptedSeq: 13, lastEventSeq: 13, steerDeliverySeq: null },
        ],
        [["a1", 2], ["a2", 7], ["a3", 10], ["a4", 12]],
      ),
      currentRunId: "r5",
      currentInputId: "i5",
      context: makeContext("codex-a"),
      targetProviderThreadId: "pt-a",
    });
    expect(plan5?.continuity.materialMode).toBe("delta");
    expect(plan5?.continuity.coveredThroughInputId).toBeNull();
    const payload5 = parseBlockPayload(plan5!.block!.text);
    expect(payload5.recentChanges).toEqual([expect.objectContaining({ inputId: "i4", delivery: "delivered" })]);
    expect(payload5.postCompactionNativeThroughInputId).toBe("i3");
  });

  it("restores delegation sourceKind, settled member steer delivery, and ledger order over timestamps", () => {
    const i1 = makeInput("z-first", "parent delegated task", { createdAt: "2026-12-18T00:05:00.000Z" });
    // Settled member steer has a materialized terminal Run (r-steer) with NO own Attempt; shared Attempt lives on r1.
    const i2 = makeInput("a-steer", "parent follow-up steer", {
      deliveryMode: "steer",
      targetRunId: "r1",
      createdAt: "2026-12-18T00:01:00.000Z",
    });
    const i3 = makeInput("i3", "next turn on new provider");
    const r1 = makeRun("r1", "z-first", "codex-a");
    const rSteer = makeRun("r-steer", "a-steer", "codex-a");
    const r3 = makeRun("r3", "i3", "pi-b", "queued");
    const a1 = makeAttempt("a1", "r1", "codex-a", "pt-a", true);

    const ledger = makeLedger(
      [
        { input: i1, sourceKind: "delegation", delegationId: "d1", acceptedSeq: 1, lastEventSeq: 2, steerDeliverySeq: null },
        { input: i2, sourceKind: "delegation_follow_up", delegationId: "d2", acceptedSeq: 3, lastEventSeq: 4, steerDeliverySeq: 4 },
        { input: i3, sourceKind: "delegation_follow_up", delegationId: "d3", acceptedSeq: 5, lastEventSeq: 5, steerDeliverySeq: null },
      ],
      [["a1", 2]],
    );

    // Same session stays continue because materialized steer resolves via r1's confirmed Attempt.
    const sameSession = buildContinuityPlan({
      snapshot: makeSnapshot({ inputs: [i2, i1, i3], runs: [r1, rSteer, r3], attempts: [a1] }),
      ledger,
      currentRunId: "r3",
      currentInputId: "i3",
      context: makeContext("codex-a"),
      targetProviderThreadId: "pt-a",
    });
    expect(sameSession?.continuity.materialMode).toBe("continue");
    expect(sameSession?.continuity.coveredThroughInputId).toBe("a-steer");

    // Switching to a new session rebuilds in ledger order with restored delegation sourceKind & delivered steer (never notSent).
    const rebuild = buildContinuityPlan({
      snapshot: makeSnapshot({ inputs: [i2, i1, i3], runs: [r1, rSteer, r3], attempts: [a1] }),
      ledger,
      currentRunId: "r3",
      currentInputId: "i3",
      context: makeContext("pi-b"),
    });
    expect(rebuild?.continuity.materialMode).toBe("rebuild");
    const payload = parseBlockPayload(rebuild!.block!.text);
    expect(payload.originalTask).toEqual(expect.objectContaining({ inputId: "z-first", sourceKind: "delegation" }));
    expect(payload.recentChanges).toEqual([
      expect.objectContaining({ inputId: "z-first", sourceKind: "delegation", delivery: "delivered" }),
      expect.objectContaining({ inputId: "a-steer", sourceKind: "delegation_follow_up", delivery: "delivered" }),
    ]);
  });

  it("enforces the unified 12,000-char budget with explicit truncation and projects read/consumed/disposition independently", () => {
    expect(classifyDelegationRecoveryPhase({ status: "completed", settledAt: "2026-12-18T00:00:01.000Z", boundRunId: "r1", readAt: null, consumedAt: null })).toBe("completed_unread");
    expect(classifyDelegationRecoveryPhase({ status: "completed", settledAt: "2026-12-18T00:00:01.000Z", boundRunId: "r1", readAt: "2026-12-18T00:00:02.000Z", consumedAt: null })).toBe("completed_rereadable");
    expect(classifyDelegationRecoveryPhase({ status: "completed", settledAt: "2026-12-18T00:00:01.000Z", boundRunId: "r1", readAt: "2026-12-18T00:00:02.000Z", consumedAt: "2026-12-18T00:00:03.000Z" })).toBe("technically_consumed");

    const hugePrompt = "X".repeat(6000);
    const i1 = makeInput("i1", hugePrompt);
    const i2 = makeInput("i2", "switch");
    const r1 = makeRun("r1", "i1", "codex-a");
    const r2 = makeRun("r2", "i2", "pi-b", "queued");
    const a1 = makeAttempt("a1", "r1", "codex-a", "pt-a", true);

    const delegations: DelegationRecord[] = Array.from({ length: 40 }, (_, idx) => ({
      id: `del-${idx}`,
      parentThreadId: "t1",
      parentRunId: "r1",
      shortHandle: `d${idx + 1}`,
      requestKey: `rk-${idx}`,
      payloadHash: "hash",
      depth: 1,
      role: "researcher",
      title: `Task ${idx + 1} ${"detail ".repeat(20)}`,
      requestedTarget: { instanceId: "codex-a", model: "gpt-5.3-codex" },
      actualTarget: { instanceId: "codex-a", model: "gpt-5.3-codex" },
      runtimeMode: "read-only",
      childThreadId: `child-${idx}`,
      followUpInputId: null,
      boundRunId: `cr-${idx}`,
      boundAttemptId: `ca-${idx}`,
      status: "completed",
      resultBody: null,
      readByRunId: idx === 0 ? "r1" : null,
      resultRefJson: null,
      errorCode: null,
      errorMessage: null,
      cancelRequestedAt: null,
      cleanupState: "none",
      notifiedInputId: null,
      readAt: idx === 0 ? "2026-12-18T00:00:02.000Z" : null,
      consumedByRunId: null,
      consumedAt: null,
      ...(idx === 0 && {
        resultDisposition: { disposition: "adopted" as const, candidateRef: "commit:1234", recordedAt: "2026-12-18T00:00:03.000Z" },
      }),
      createdAt: "2026-12-18T00:00:00.000Z",
      updatedAt: "2026-12-18T00:00:02.000Z",
      settledAt: "2026-12-18T00:00:01.000Z",
    }));

    const plan = buildContinuityPlan({
      snapshot: makeSnapshot({ inputs: [i1, i2], runs: [r1, r2], attempts: [a1] }),
      currentRunId: "r2",
      currentInputId: "i2",
      context: makeContext("pi-b"),
      loadMaterial: () => ({
        collaborationRecords: delegations,
        listPendingRequests: () => [],
      }),
    });

    expect(plan?.block).toBeDefined();
    expect(plan!.block!.text.length).toBeLessThanOrEqual(12_000);
    const payload = parseBlockPayload(plan!.block!.text);
    const collab = payload.collaboration as Record<string, unknown>;
    expect(collab.truncated).toBe(true);
    expect(Number(collab.omittedDelegations)).toBeGreaterThan(0);
    expect(collab.paginationHint).toContain("agent_ps");

    // Verify independent projection of rereadable + disposition + historical reference on smaller set.
    const smallPlan = buildContinuityPlan({
      snapshot: makeSnapshot({ inputs: [i1, i2], runs: [r1, r2], attempts: [a1] }),
      currentRunId: "r2",
      currentInputId: "i2",
      context: makeContext("pi-b"),
      loadMaterial: () => ({
        collaborationRecords: delegations.slice(0, 2),
        listPendingRequests: () => [],
      }),
    });
    const smallCollab = parseBlockPayload(smallPlan!.block!.text).collaboration as Record<string, unknown>;
    expect(smallCollab.completedRereadable).toEqual([
      expect.objectContaining({
        handle: "d1",
        readState: expect.objectContaining({ read: true, consumptionState: "interrupted_rereadable" }),
        technicalConsumption: expect.objectContaining({ consumed: false }),
        businessDisposition: "adopted",
        resultDisposition: expect.objectContaining({ candidateRef: "commit:1234" }),
      }),
    ]);
    expect(smallCollab.completedUnread).toEqual([
      expect.objectContaining({
        handle: "d2",
        readState: expect.objectContaining({ read: false, consumptionState: "awaiting_read" }),
        businessDisposition: "pending_review",
      }),
    ]);
  });
});
