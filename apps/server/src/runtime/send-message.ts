import type { AttachmentRef } from "@workloom/contracts";
import { RuntimeError } from "./runtime-errors.ts";
import { createHash } from "node:crypto";
import type { AcceptSendResult, ModelSelection, FirstExecutionContext, IsoDateTime, SendCommandInput, SendCommandPayload, ThreadId } from "@workloom/contracts";
import type { SendCommandStore, WorkspaceBinding } from "./runtime-ports.ts";

function computeSendPayloadFingerprint({ threadId, prompt, selection, policy, deliveryMode, attachments }: SendCommandPayload): string {
  return fingerprintCommand([threadId, prompt, deliveryMode ?? "auto", attachments ?? []], selection, policy);
}

export function fingerprintCommand(payload: readonly unknown[], selection: ModelSelection | undefined, policy?: SendCommandPayload["policy"]): string {
  if (policy) payload = [...payload, ["policy", policy.runtimeMode, policy.interactionMode]];
  if (!selection) return createHash("sha256").update(JSON.stringify(payload)).digest("hex");
  const options = selection.options?.map(({ id, value }) => [id, value]) ?? [];
  return createHash("sha256").update(JSON.stringify([...payload, selection.instanceId, selection.model, options])).digest("hex");
}

export function matchReceipt(stored: NonNullable<ReturnType<SendCommandStore["lookup"]>>, threadId: ThreadId, fingerprint: string): AcceptSendResult {
  if (stored.receipt.threadId !== threadId || stored.payloadFingerprint !== fingerprint) return { kind: "commandConflict" };
  if (stored.steerFailed) throw new RuntimeError("Runtime:SteerUnavailable");
  return { kind: "accepted", receipt: stored.receipt };
}

export function createSendMessageUseCase(deps: {
  deliverSteer?: (inputId: string, runId: string, prompt: string, signal?: AbortSignal, attachments?: SendCommandInput["attachments"]) => Promise<void>;
  hasPendingRequests?: (id: ThreadId) => boolean;
  claim?: (id: string, refs: readonly AttachmentRef[]) => Promise<AttachmentRef[]>;
  authorizeThreadAccess: (scope: string, threadId: ThreadId) => void | Promise<void>;
  prepare: (command: SendCommandInput) => Promise<{ checkedBinding: WorkspaceBinding; firstContext: FirstExecutionContext }>;
  store: Pick<SendCommandStore, "lookup" | "accept">;
  now: () => IsoDateTime;
}) {
  return async (command: SendCommandInput, signal?: AbortSignal): Promise<AcceptSendResult> => {
    await deps.authorizeThreadAccess(command.scope, command.threadId);
    const payloadFingerprint = computeSendPayloadFingerprint(command);
    const replay = () => {
      const stored = deps.store.lookup(command);
      return stored && matchReceipt(stored, command.threadId, payloadFingerprint);
    };
    const checkAdmission = () => {
      const existing = replay();
      if (existing) return existing;
      if (deps.hasPendingRequests?.(command.threadId)) throw new RuntimeError("Runtime:PendingRequestBlocksAction");
    };
    const existing = checkAdmission();
    if (existing) return existing;
    let workspace: Awaited<ReturnType<typeof deps.prepare>>;
    try {
      workspace = await deps.prepare(command);
      if (command.attachments?.length && deps.claim) command = { ...command, attachments: await deps.claim(command.threadId, command.attachments) };
    } catch (error) {
      const concurrent = replay();
      if (concurrent) return concurrent;
      throw error;
    }
    const concurrent = checkAdmission();
    if (concurrent) return concurrent;
    const result = deps.store.accept({ command, payloadFingerprint, ...workspace, at: deps.now() });
    if (result.kind !== "accepted") return result;
    if (result.steerRunId) await deps.deliverSteer?.(result.receipt.inputId, result.steerRunId, command.prompt, signal, command.attachments);
    return { kind: "accepted", receipt: result.receipt };
  };
}
