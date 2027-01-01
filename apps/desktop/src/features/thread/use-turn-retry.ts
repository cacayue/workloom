import { toExecutionMentionRef, type ExecutionMentionMarkerEntry, type ModelSelection, type RuntimeMode, type ThreadInput } from "@workloom/contracts";
import { threads, type FollowUpCommand } from "./api";
import { withSendClick } from "@/api/send-measurement";
import { discardPendingRetry, saveBeforeSend, updateThreadInput, useDraftStore } from "./draft-store";
import { isSendRejected, toThreadFailure, type ThreadFailure } from "./thread-failure";

export type RetryInput = ThreadInput & {
  executionMentions?: readonly ExecutionMentionMarkerEntry[] | undefined;
};

function newRetry(input: RetryInput, commandId: string, selection: ModelSelection, runtimeMode: RuntimeMode): FollowUpCommand {
  const executionMentions = input.executionMentions?.map(entry =>
    entry.kind === "crew" && entry.presetIds
      ? { kind: entry.kind, crewId: entry.crewId, expectedPresetIds: entry.presetIds }
      : toExecutionMentionRef(entry));
  return {
    commandId, retryOfInputId: input.id,
    prompt: input.prompt,
    ...(input.promptFragments?.length && { promptFragments: input.promptFragments }),
    ...(input.references && { references: [...input.references] }),
    ...(executionMentions?.length && { executionMentions }),
    selection, policy: { runtimeMode }, attachments: [...input.attachments],
  };
}

export function settleTurnRetry(threadId: string, inputId: string, commandId: string) {
  discardPendingRetry(threadId, inputId, commandId);
}

export async function checkTurnRetry(threadId: string, inputId: string, commandId: string) {
  const signal = AbortSignal.timeout(10000);
  const page = await threads.runDetails({ by: "command", id: commandId, limit: 500 }, signal);
  if (page === "unavailable" || page.entries.some(row => row.key.startsWith("rejection:"))) return;
  const command = page.entries.find(row => "fact" in row && row.key.startsWith("command:") && row.fact.command_id === commandId);
  if (!command || !("fact" in command) || !command.fact.input_id) return;
  const snapshot = await threads.snapshot(threadId, signal, false, null);
  if (snapshot.thread.id !== threadId || !snapshot.inputs?.some(item => item.threadId === threadId &&
      item.id === command.fact.input_id && item.sourceKind === "user" && item.retryOfInputId === inputId)) return;
  settleTurnRetry(threadId, inputId, commandId);
}

export function useTurnRetry(selection: ModelSelection | undefined, runtimeMode: RuntimeMode, {
  blocked, setBusy, refresh, review,
}: {
  review: (owner: string, key: string) => void; blocked: boolean; setBusy: (busy: boolean) => void; refresh: (force: boolean) => void;
}) {
  if (blocked || !selection) return undefined;
  return async (input: RetryInput, report: (failure: ThreadFailure | null) => void, revision?: {
    body: Omit<FollowUpCommand, "commandId" | "retryOfInputId">;
    accepted: () => void;
  }) => {
    const draft = useDraftStore.getState().threadInputs[input.threadId];
    if (draft?.pendingRetries?.[input.id] || draft?.pendingCommand || draft?.commandId) return;
    const commandId = crypto.randomUUID();
    return withSendClick(input.threadId, commandId, false, async click => {
      if (!revision && input.executionMentions?.some(entry => entry.kind === "crew" && !entry.presetIds?.length)) {
        report({ kind: "retryCrewUnknown" });
        return;
      }
      const command = revision ? { ...revision.body, commandId, retryOfInputId: input.id }
        : newRetry(input, commandId, selection, runtimeMode);
      if (!saveBeforeSend(() => updateThreadInput(input.threadId, draft => ({
        ...draft, pendingRetries: { ...draft.pendingRetries, [input.id]: command },
      })))) return;
      setBusy(true);
      report(null);
      try {
        const result = await threads.send(input.threadId, command, "retry", click);
        settleTurnRetry(input.threadId, input.id, commandId);
        if (result.kind === "accepted") revision?.accepted();
        else report({ kind: "retryConflict" });
      } catch (error) {
        // An unknown result stays on the turn for read-only command inspection.
        if (isSendRejected(error)) {
          settleTurnRetry(input.threadId, input.id, commandId);
          report(toThreadFailure("retryRejected", error));
        } else review(input.threadId, commandId);
      } finally {
        refresh(true);
        setBusy(false);
      }
    });
  };
}
