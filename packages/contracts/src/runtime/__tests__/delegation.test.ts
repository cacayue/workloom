import { expect, it } from "vitest";
import { delegationPermissions, delegationResultViewSchema } from "../delegation.ts";
import { threadSchema } from "../thread.ts";
import { threadSegmentQuerySchema } from "../thread-read.ts";
import { followUpBodySchema } from "../thread-contract.ts";

it("defaults legacy results to no write authority independently of conversation access", () => {
  const at = "2026-12-14T00:00:00.000Z";
  expect(delegationPermissions(threadSchema.parse({ id: "observer", title: "Legacy", projectId: null, worktreeId: null,
    createdAt: at, updatedAt: at, queueState: "active", queuePauseReason: null, settledAt: null, readOnly: true })))
    .toMatchObject({ writeScope: "read-only" });
  const old = { delegationId: "review", handle: "d1", readOnly: true, status: "completed", resultReady: true, refs: [] };
  expect(delegationPermissions(delegationResultViewSchema.parse(old))).toMatchObject({ writeScope: "read-only", canFollowUp: false });
  for (const writeScope of ["read-only", "workspace-write"]) {
    const current = { ...old, writeScope, canFollowUp: true, readOnly: writeScope === "read-only" };
    expect(delegationResultViewSchema.parse(current)).toEqual(current);
  }
});

it("bounds context windows and accepts only explicit queue or steer follow-ups", () => {
  for (const query of [{ offset: -1 }, { limit: 0 }, { limit: 51 }, { offset: 1.5 }])
    expect(threadSegmentQuerySchema.safeParse({ threadId: "child", ...query }).success).toBe(false);
  const body = { childThreadId: "child", commandId: "request", prompt: "review" };
  expect(followUpBodySchema.safeParse({ ...body, deliveryMode: "auto" }).success).toBe(false);
  expect(followUpBodySchema.safeParse({ ...body, prompt: " " }).success).toBe(false);
});
