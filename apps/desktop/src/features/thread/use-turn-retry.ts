import { toExecutionMentionRef, type ExecutionMentionMarkerEntry, type ModelSelection, type RuntimeMode, type ThreadInput } from "@workloom/contracts";
import { threads, type FollowUpCommand } from "./api";
import { withSendClick } from "@/api/send-measurement";
import { saveBeforeSend, updateThreadInput, useDraftStore } from "./draft-store";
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

export function useTurnRetry(selection: ModelSelection | undefined, runtimeMode: RuntimeMode, {
  blocked, setBusy, setFailure, refresh,
}: {
  blocked: boolean; setBusy: (busy: boolean) => void; setFailure: (failure: ThreadFailure | null) => void; refresh: (force: boolean) => void;
}) {
  if (blocked || !selection) return undefined;
  return async (input: RetryInput) => {
    // Keep a lost receipt independent of the editable composer, even across remounts.
    const frozen = useDraftStore.getState().threadInputs[input.threadId]?.pendingRetries?.[input.id];
    const commandId = frozen?.commandId ?? crypto.randomUUID();
    return withSendClick(input.threadId, commandId, !!frozen, async click => {
      if (!frozen && input.executionMentions?.some(entry => entry.kind === "crew" && !entry.presetIds?.length)) {
        setFailure({ kind: "retryCrewUnknown" });
        return;
      }
      const command = frozen ?? newRetry(input, commandId, selection, runtimeMode);
      if (!frozen && !saveBeforeSend(() => updateThreadInput(input.threadId, draft => ({
        ...draft, pendingRetries: { ...draft.pendingRetries, [input.id]: command },
      })))) return;
      function forget() {
        updateThreadInput(input.threadId, draft => {
          if (draft.pendingRetries?.[input.id]?.commandId !== command.commandId) return draft;
          const pendingRetries = { ...draft.pendingRetries };
          delete pendingRetries[input.id];
          return { ...draft, pendingRetries };
        });
      }
      setBusy(true);
      setFailure(null);
      try {
        const result = await threads.send(input.threadId, command, "retry", click);
        forget();
        if (result.kind !== "accepted") setFailure({ kind: "sendCommandConflict" });
      } catch (error) {
        const rejected = !frozen && isSendRejected(error);
        if (rejected) forget();
        setFailure({ ...toThreadFailure(rejected ? "sendRejected" : "sendUnconfirmed", error), commandId });
      } finally {
        refresh(true);
        setBusy(false);
      }
    });
  };
}
