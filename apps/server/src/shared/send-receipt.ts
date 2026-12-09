import type { AcceptSendResult, ThreadId } from "@workloom/contracts";
import type { SendCommandStore } from "./ports/runtime-stores.ts";
import { RuntimeError } from "./runtime-errors.ts";

export function matchReceipt(stored: NonNullable<ReturnType<SendCommandStore["lookup"]>>, threadId: ThreadId, fingerprint: string): AcceptSendResult {
  if (stored.receipt.threadId !== threadId || stored.payloadFingerprint !== fingerprint) return { kind: "commandConflict" };
  if (stored.steerFailed) throw new RuntimeError("Runtime:SteerUnavailable");
  return { kind: "accepted", receipt: stored.receipt };
}
