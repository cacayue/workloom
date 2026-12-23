import { expect, it } from "vitest";
import { sendCommandBodySchema } from "../send-command.ts";
import { delegationSummarySchema, delegationPermissions, delegationResultViewSchema } from "../delegation.ts";
import { threadSchema } from "../thread.ts";
import { threadSnapshotWithHistorySchema, threadSegmentQuerySchema } from "../thread-read.ts";
import { followUpBodySchema, threadsContract } from "../thread-contract.ts";

it("keeps collaboration opt-in independent of a named target", () => {
  const body = { commandId: "enable", prompt: "Implement" };
  expect(sendCommandBodySchema.parse(body)).toEqual(body);
  for (const collaborationEnabled of [true, false])
    expect(sendCommandBodySchema.parse({ ...body, collaborationEnabled })).toEqual({ ...body, collaborationEnabled });
});

it("preserves delegation role and title", () => {
  const labels = delegationSummarySchema.pick({ role: true, title: true });
  expect(labels.parse({ role: "builder", title: "Fix" })).toEqual({ role: "builder", title: "Fix" });
  expect(labels.safeParse({ role: " " }).success).toBe(false);
});

it("defaults legacy results to no write authority independently of conversation access", () => {
  const at = "2026-12-14T00:00:00.000Z";
  expect(delegationPermissions(threadSchema.parse({ id: "observer", title: "Legacy", projectId: null, worktreeId: null,
    createdAt: at, updatedAt: at, queueState: "active", queuePauseReason: null, settledAt: null, readOnly: true })))
    .toMatchObject({ runtimeMode: "read-only" });
  const old = { delegationId: "review", handle: "d1", readOnly: true, status: "completed", resultReady: true, refs: [] };
  expect(delegationPermissions(delegationResultViewSchema.parse(old))).toMatchObject({ runtimeMode: "read-only", canFollowUp: false });
  for (const runtimeMode of ["read-only", "approval-required", "auto", "full-access"]) {
    const current = { ...old, runtimeMode, canFollowUp: true, readOnly: runtimeMode === "read-only" };
    expect(delegationResultViewSchema.parse(current)).toEqual(current);
  }
});

it("bounds context windows and separates rounds from offsets", () => {
  const rounds = { threadId: "child", view: "rounds", limit: 50 };
  expect(threadSegmentQuerySchema.parse(rounds)).toEqual(rounds);
  expect(threadSegmentQuerySchema.safeParse({ ...rounds, offset: 1 }).success).toBe(false);
  for (const query of [{ offset: -1 }, { limit: 0 }, { limit: 51 }, { offset: 1.5 }])
    expect(threadSegmentQuerySchema.safeParse({ threadId: "child", ...query }).success).toBe(false);
});

it("accepts queue and steer follow-ups without legacy fields", () => {
  const body = { childThreadId: "child", commandId: "request", prompt: "review" };
  for (const deliveryMode of ["queue", "steer"])
    expect(followUpBodySchema.parse({ ...body, deliveryMode })).toEqual({ ...body, deliveryMode });
  expect(followUpBodySchema.parse(body)).toEqual(body);
  expect(followUpBodySchema.safeParse({ ...body, deliverableRef: "deliv:bookshelf" }).success).toBe(false);
  expect(followUpBodySchema.safeParse({ ...body, deliveryMode: "auto" }).success).toBe(false);
  expect(followUpBodySchema.safeParse({ ...body, prompt: " " }).success).toBe(false);
});

it("transports each bound identity in a wakeup", () => {
  const inputs = threadSnapshotWithHistorySchema.shape.inputs.unwrap();
  const keys = ["one", "two"].map(id => ({ delegationId: id, boundRunId: "run-" + id, boundAttemptId: null }));
  const at = "2026-12-14T00:00:00.000Z";
  const row = { id: "notice", threadId: "parent", sourceKind: "delegation_result", continuation: null,
    status: "queued", deliveryMode: "queue", position: 0, targetRunId: null, createdAt: at, updatedAt: at,
    prompt: "results", attachments: [], selection: null, policy: null, lastPreflightError: null,
    delegationResult: keys[0], delegationResults: keys };
  expect(inputs.parse([row])).toEqual([row]);
  const second = { ...keys[1], boundAttemptId: "attempt-two" };
  const wakeup = { ...row, delegationResults: [keys[0], second] };
  expect(inputs.parse([wakeup])).toEqual([wakeup]);
  for (const field of ["delegationId", "boundRunId", "boundAttemptId"]) {
    const invalid = { ...second, [field]: "" };
    expect(inputs.safeParse([{ ...row, delegationResults: [keys[0], invalid] }]).success, field).toBe(false);
  }
  expect(inputs.safeParse([{ ...row, delegationResults: [] }]).success).toBe(false);
});

it("deletes by thread ID", () => {
  expect(threadsContract.deleteThread["~orpc"].route).toMatchObject({ method: "DELETE", path: "/api/threads/{threadId}" });
});
