import { createHash } from "node:crypto";
import type { AcceptSendResult, FirstExecutionContext, IsoDateTime, SendCommandInput, SendCommandPayload, ThreadId } from "@workloom/contracts";
import type { SendCommandStore } from "./runtime-ports.ts";

export function computeSendPayloadFingerprint({ threadId, prompt }: SendCommandPayload): string {
  return createHash("sha256").update(JSON.stringify([threadId, prompt])).digest("hex");
}

export function matchReceipt(stored: NonNullable<ReturnType<SendCommandStore["lookup"]>>, threadId: ThreadId, fingerprint: string): AcceptSendResult {
  return stored.receipt.threadId === threadId && stored.payloadFingerprint === fingerprint
    ? { kind: "accepted", receipt: stored.receipt }
    : { kind: "commandConflict" };
}

export function createSendMessageUseCase(deps: {
  authorizeThreadAccess: (scope: string, threadId: ThreadId) => void | Promise<void>;
  resolveFirstExecutionContext: (command: SendCommandInput) => FirstExecutionContext | Promise<FirstExecutionContext>;
  store: SendCommandStore;
  now: () => IsoDateTime;
}) {
  return async (command: SendCommandInput): Promise<AcceptSendResult> => {
    await deps.authorizeThreadAccess(command.scope, command.threadId);
    const payloadFingerprint = computeSendPayloadFingerprint(command);
    const replay = () => {
      const stored = deps.store.lookup(command);
      return stored && matchReceipt(stored, command.threadId, payloadFingerprint);
    };
    const existing = replay();
    if (existing) return existing;
    let firstContext: FirstExecutionContext;
    try {
      firstContext = await deps.resolveFirstExecutionContext(command);
    } catch (error) {
      const concurrent = replay();
      if (concurrent) return concurrent;
      throw error;
    }
    return deps.store.accept({ command, payloadFingerprint, firstContext, at: deps.now() });
  };
}
