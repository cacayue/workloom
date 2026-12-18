import { matchReceipt } from "../shared/send-receipt.ts";
import { executionTargetKey, normalizeDeliveryMode, type AttachmentRef } from "@workloom/contracts";
import { RuntimeError } from "../shared/runtime-errors.ts";
import { createHash } from "node:crypto";
import type { AcceptSendResult, ModelSelection, FirstExecutionContext, IsoDateTime, SendCommandInput, SendCommandPayload, ThreadId } from "@workloom/contracts";
import type { SendCommandStore, WorkspaceBinding, ResolvedExecutionMetadata } from "../shared/ports/runtime-stores.ts";

function executionMentionFingerprintKey(ref: NonNullable<SendCommandPayload["executionMentions"]>[number]) {
  switch (ref.kind) {
    case "preset":
      return `preset:${ref.presetId}`;
    case "crew":
      return ref.expectedPresetIds ? ["crew", ref.crewId, ref.expectedPresetIds] : `crew:${ref.crewId}`;
    case "child_thread":
      return `child_thread:${ref.childThreadId}`;
    case "target":
      return `target:${executionTargetKey(ref.target)}`;
  }
}

function computeSendPayloadFingerprint({ threadId, prompt, promptFragments, selection, policy, deliveryMode, expectedRunId, attachments, references, executionMentions, collaborationEnabled, deliverableRef, responsibilityAuthorization }: SendCommandPayload): string {
  return fingerprintCommand([
    threadId,
    prompt,
    normalizeDeliveryMode(deliveryMode),
    attachments ?? [],
    ...(expectedRunId !== undefined ? [["expectedRunId", expectedRunId]] : []),
    ...(promptFragments?.length ? [["promptFragments", promptFragments]] : []),
    ...(deliverableRef !== undefined ? [["deliverableRef", deliverableRef]] : []),
    ...(responsibilityAuthorization !== undefined ? [["responsibilityAuthorization", responsibilityAuthorization]] : []),
  ], selection, policy, references, collaborationEnabled, executionMentions);
}

export function fingerprintCommand(payload: readonly unknown[], selection: ModelSelection | undefined, policy?: SendCommandPayload["policy"], references?: SendCommandPayload["references"], collaborationEnabled?: boolean, executionMentions?: SendCommandPayload["executionMentions"]): string {
  if (collaborationEnabled !== undefined) payload = [...payload, ["collaborationEnabled", collaborationEnabled]];
  if (references?.length) payload = [...payload, ["references", ...references.map(ref => ref.threadId)]];
  if (executionMentions?.length) payload = [...payload, ["executionMentions", ...executionMentions.map(executionMentionFingerprintKey)]];
  if (policy) payload = [...payload, ["policy", policy.runtimeMode, policy.interactionMode]];
  if (!selection) return createHash("sha256").update(JSON.stringify(payload)).digest("hex");
  const options = selection.options?.map(({ id, value }) => [id, value]) ?? [];
  return createHash("sha256").update(JSON.stringify([...payload, selection.instanceId, selection.model, options])).digest("hex");
}

export function createSendMessageUseCase(deps: {
  deliverSteer?: (inputId: string, runId: string, prompt: string, signal?: AbortSignal, attachments?: SendCommandInput["attachments"]) => Promise<void>;
  hasPendingRequests?: (id: ThreadId) => boolean;
  claim?: (id: string, refs: readonly AttachmentRef[]) => Promise<AttachmentRef[]>;
  authorizeThreadAccess: (scope: string, threadId: ThreadId) => void | Promise<void>;
  prepare: (command: SendCommandInput) => Promise<{ checkedBinding: WorkspaceBinding; firstContext: FirstExecutionContext; resolvedExecution?: ResolvedExecutionMetadata }>;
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
    await deps.authorizeThreadAccess(command.scope, command.threadId);
    const result = deps.store.accept({ command, payloadFingerprint, ...workspace, at: deps.now() });
    if (result.kind !== "accepted") return result;
    if (result.steerRunId) {
      try { await deps.deliverSteer?.(result.receipt.inputId, result.steerRunId, command.prompt, signal, command.attachments); }
      catch (error) {
        if (normalizeDeliveryMode(command.deliveryMode) !== "auto" || !(error instanceof RuntimeError) || error.code !== "Runtime:SteerUnavailable") throw error;
        return { kind: "accepted", receipt: { ...result.receipt, runId: null } };
      }
    }
    return { kind: "accepted", receipt: result.receipt };
  };
}
