import { RuntimeError } from "./runtime-errors.ts";
import { createHash } from "node:crypto";
import type { AcceptSendResult, ModelSelection, FirstExecutionContext, IsoDateTime, SendCommandInput, SendCommandPayload, ThreadId } from "@workloom/contracts";
import type { SendCommandStore, WorkspaceBinding } from "./runtime-ports.ts";

function computeSendPayloadFingerprint({ threadId, prompt, selection }: SendCommandPayload): string {
  return fingerprintCommand([threadId, prompt], selection);
}

export function fingerprintCommand(payload: readonly unknown[], selection: ModelSelection | undefined): string {
  if (!selection) return createHash("sha256").update(JSON.stringify(payload)).digest("hex");
  const options = selection.options?.map(({ id, value }) => [id, value]) ?? [];
  return createHash("sha256").update(JSON.stringify([...payload, selection.instanceId, selection.model, options])).digest("hex");
}

export function matchReceipt(stored: NonNullable<ReturnType<SendCommandStore["lookup"]>>, threadId: ThreadId, fingerprint: string): AcceptSendResult {
  return stored.receipt.threadId === threadId && stored.payloadFingerprint === fingerprint
    ? { kind: "accepted", receipt: stored.receipt }
    : { kind: "commandConflict" };
}

export function createSendMessageUseCase(deps: {
  hasPendingRequests?: (id: ThreadId) => boolean;
  authorizeThreadAccess: (scope: string, threadId: ThreadId) => void | Promise<void>;
  resolveFirstExecutionContext: (command: SendCommandInput, checkout?: FirstExecutionContext["checkout"]) => FirstExecutionContext | Promise<FirstExecutionContext>;
  prepareWorkspace?: (threadId: ThreadId) => Promise<{ checkedBinding: WorkspaceBinding; checkout: FirstExecutionContext["checkout"] }>;
  store: Pick<SendCommandStore, "lookup" | "accept">;
  now: () => IsoDateTime;
}) {
  return async (command: SendCommandInput): Promise<AcceptSendResult> => {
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
    let firstContext: FirstExecutionContext;
    let checkedBinding: WorkspaceBinding | undefined;
    try {
      const workspace = await deps.prepareWorkspace?.(command.threadId);
      checkedBinding = workspace?.checkedBinding;
      firstContext = await deps.resolveFirstExecutionContext(command, workspace?.checkout);
      const binding = checkedBinding?.binding;
      if (workspace?.checkout && binding && binding.projectId !== null) {
        firstContext = { ...firstContext, projectId: binding.projectId, worktreeId: binding.worktreeId, checkout: workspace.checkout,
          policy: { ...firstContext.policy, cwd: workspace.checkout.root } };
      }
    } catch (error) {
      const concurrent = replay();
      if (concurrent) return concurrent;
      throw error;
    }
    const concurrent = checkAdmission();
    if (concurrent) return concurrent;
    return deps.store.accept({ command, payloadFingerprint, firstContext, ...(checkedBinding && { checkedBinding }), at: deps.now() });
  };
}
