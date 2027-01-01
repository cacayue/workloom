import { begin, observe } from "../shared/measurement-context.ts";
import { admit, rejectionCode, replayReceipt } from "./send-measurement.ts";
import { matchReceipt } from "../shared/send-receipt.ts";
import type { AttachmentStore } from "./attachment-store.ts";
import { executionTargetKey, normalizeDeliveryMode } from "@workloom/contracts";
import { authorizeReferences } from "./thread-reference.ts";
import { RuntimeError } from "../shared/runtime-errors.ts";
import { createHash } from "node:crypto";
import type { AcceptSendResult, ModelSelection, IsoDateTime, SendCommandInput, SendCommandPayload, ThreadId } from "@workloom/contracts";
import type { CommandPreparation, SendCommandStore } from "../shared/ports/runtime-stores.ts";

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

function computeSendPayloadFingerprint({ intent, threadId, retryOfInputId, prompt, promptFragments, selection, policy, deliveryMode, expectedRunId, expectedRuntimeMode, attachments, references, executionMentions, collaborationEnabled }: SendCommandPayload & Pick<SendCommandInput, "intent">): string {
  return fingerprintCommand([
    threadId,
    prompt,
    normalizeDeliveryMode(deliveryMode),
    attachments ?? [],
    ...(retryOfInputId !== undefined ? [["retryOfInputId", retryOfInputId]] : []),
    ...(expectedRunId !== undefined ? [["expectedRunId", expectedRunId]] : []),
    ...(expectedRuntimeMode !== undefined ? [["expectedRuntimeMode", expectedRuntimeMode]] : []),
    ...(intent === "member-follow-up" ? [["intent", intent]] : []),
    ...(promptFragments?.length ? [["promptFragments", promptFragments]] : []),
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
  deliverSteer?: (inputId: string, runId: string, prompt: string, signal?: AbortSignal, attachments?: SendCommandInput["attachments"], fragments?: SendCommandInput["promptFragments"]) => Promise<void>;
  retryAccepted?: (threadId: ThreadId, inputId: string) => void;
  hasPendingRequests?: (id: ThreadId) => boolean;
  claim?: AttachmentStore["claim"];
  authorizeThreadAccess: (scope: string, threadId: ThreadId) => void | Promise<void>;
  prepare: (command: SendCommandInput) => Promise<CommandPreparation & {
    followUp?: NonNullable<Parameters<SendCommandStore["accept"]>[0]["followUp"]>;
  }>;
  store: Pick<SendCommandStore, "lookup" | "accept">;
  inFlightSteers?: Map<string, Promise<AcceptSendResult>>;
  now: () => IsoDateTime;
}) {
  const inFlightSteers = deps.inFlightSteers ?? new Map<string, Promise<AcceptSendResult>>();
  return (command: SendCommandInput, signal?: AbortSignal): Promise<AcceptSendResult> => admit("send", command, async committed => {
    await deps.authorizeThreadAccess(command.scope, command.threadId);
    const payloadFingerprint = computeSendPayloadFingerprint(command);
    const replay = () => {
      const stored = deps.store.lookup(command);
      if (!stored) return null;
      try {
        const result = matchReceipt(stored, command.threadId, payloadFingerprint);
        if (result.kind === "accepted") {
          committed();
          replayReceipt("send", result.receipt);
          // Receipt proves admission; both callers must observe the same steer delivery outcome.
          return inFlightSteers.get(result.receipt.inputId) ?? result;
        }
        return result;
      } catch (error) {
        // A matching steer receipt can already carry a failed or uncertain delivery.
        if (error instanceof RuntimeError && (error.code === "Runtime:OutcomeUnknown" || error.code === "Runtime:SteerUnavailable")) {
          committed();
          replayReceipt("send", stored.receipt, error.code);
        }
        throw error;
      }
    };
    const checkAdmission = () => {
      const existing = replay();
      if (existing) return existing;
      if (deps.hasPendingRequests?.(command.threadId)) throw new RuntimeError("Runtime:PendingRequestBlocksAction");
    };
    const existing = checkAdmission();
    if (existing) return existing;
    let claimed: Awaited<ReturnType<AttachmentStore["claim"]>> | undefined;
    let workspace: Awaited<ReturnType<typeof deps.prepare>>;
    try {
      workspace = await deps.prepare(command);
      if (command.attachments?.length) claimed = await deps.claim?.(command.threadId, command.attachments);
    } catch (error) {
      const concurrent = replay();
      if (concurrent) return concurrent;
      throw error;
    }
    using batch = claimed;
    if (batch) command = { ...command, attachments: batch.refs };
    const concurrent = checkAdmission();
    if (concurrent) return concurrent;
    await deps.authorizeThreadAccess(command.scope, command.threadId);
    await authorizeReferences(command, deps.authorizeThreadAccess);
    const result = deps.store.accept({ command, payloadFingerprint, ...workspace, at: deps.now() });
    if (result.kind !== "accepted") return result;
    committed();
    if (result.retryHead) deps.retryAccepted?.(command.threadId, result.receipt.inputId);
    const { receipt, steerRunId } = result;
    if (!steerRunId) return inFlightSteers.get(receipt.inputId) ?? { kind: "accepted", receipt };

    const { threadId, commandId, inputId } = receipt;
    const links = { threadId, commandId, inputId, runId: steerRunId };
    const end = begin({ source: "runtime", stage: "steer" }, links);
    const delivery = (async (): Promise<AcceptSendResult> => {
      try { await deps.deliverSteer?.(inputId, steerRunId, command.prompt, signal, command.attachments, command.promptFragments); }
      catch (error) {
        observe({ source: "runtime", stage: "steer_failed" }, { ...links, reason: rejectionCode(error) });
        if (normalizeDeliveryMode(command.deliveryMode) !== "auto" || !(error instanceof RuntimeError) || error.code !== "Runtime:SteerUnavailable") throw error;
        observe({ source: "runtime", stage: "queued" }, { threadId, commandId, inputId });
        return { kind: "accepted", receipt: { ...receipt, runId: null } };
      }
      return { kind: "accepted", receipt };
    })();
    inFlightSteers.set(inputId, delivery);
    try {
      return await delivery;
    } finally {
      inFlightSteers.delete(inputId);
      end();
    }
  });
}
