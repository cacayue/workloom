import { expect, it } from "vitest";
import { launchRecovery, matchesLaunchReceipt } from "../thread-promotion.ts";
import type { LaunchThreadResult } from "../thread-contract.ts";

const pending = { threadId: "reserved", commandId: "command" };
const at = "2026-11-30T08:00:00Z";
const accepted = {
  kind: "accepted", receipt: { ...pending, scope: "local", inputId: "input", runId: "run", acceptedAt: at },
  thread: { id: pending.threadId, projectId: null, worktreeId: null, title: "Title", queueState: "active", queuePauseReason: null, settledAt: null,
    createdAt: at, updatedAt: at, latestProvider: null, activeRun: null },
} satisfies LaunchThreadResult;

it("accepts the receipt for this command and reserved thread", () => {
  expect(matchesLaunchReceipt(pending, accepted)).toBe(true);
});
it.each(["scope", "commandId", "threadId"] as const)("rejects a mismatched receipt %s", key => {
  expect(matchesLaunchReceipt(pending, { ...accepted, receipt: { ...accepted.receipt, [key]: "other" } })).toBe(false);
});
it("rejects a receipt returned with another thread", () => {
  expect(matchesLaunchReceipt(pending, { ...accepted, thread: { ...accepted.thread, id: "other" } })).toBe(false);
});
it("replaces the reservation on either form of collision", () => {
  expect(launchRecovery({ kind: "commandConflict" })).toBe("replaceReservation");
  expect(launchRecovery({ kind: "error", code: "Thread:AlreadyExists" })).toBe("replaceReservation");
});
it("retains the reservation for a correctable rejection", () => {
  expect(launchRecovery({ kind: "error", code: "Runtime:ModelUnavailable" })).toBe("edit");
});
it.each(["Server:InternalError", undefined])("replays an unconfirmed launch for %s", code => {
  expect(launchRecovery({ kind: "error", code })).toBe("retryOriginal");
});
