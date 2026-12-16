import { toExecutionMentionRef, type ExecutionMentionMarkerEntry, type ModelSelection, type RuntimeMode, type ThreadInput } from "@workloom/contracts";
import { threads, type FollowUpCommand } from "./api";
import { updateThreadInput, useDraftStore } from "./draft-store";
import { isSendRejected, toThreadFailure, type ThreadFailure } from "./thread-failure";

export type RetryInput = ThreadInput & {
  executionMentions?: readonly ExecutionMentionMarkerEntry[] | undefined;
  delegationTarget?: ModelSelection | undefined;
};

function newRetry(input: RetryInput, selection: ModelSelection, runtimeMode: RuntimeMode): FollowUpCommand {
  const executionMentions = input.executionMentions?.map(entry =>
    entry.kind === "crew" && entry.presetIds
      ? { kind: entry.kind, crewId: entry.crewId, expectedPresetIds: entry.presetIds }
      : toExecutionMentionRef(entry));
  return {
    commandId: crypto.randomUUID(),
    prompt: input.prompt,
    ...(input.promptFragments?.length && { promptFragments: input.promptFragments }),
    ...(input.references && { references: [...input.references] }),
    ...(executionMentions?.length && { executionMentions }),
    ...(input.delegationTarget && { delegationTarget: input.delegationTarget }),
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
    if (!frozen && input.executionMentions?.some(entry => entry.kind === "crew" && !entry.presetIds?.length)) {
      setFailure({ kind: "retryCrewUnknown" });
      return;
    }
    const command = frozen ?? newRetry(input, selection, runtimeMode);
    if (!frozen) updateThreadInput(input.threadId, draft => ({
      ...draft, pendingRetries: { ...draft.pendingRetries, [input.id]: command },
    }));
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
      const result = await threads.send(input.threadId, command, "retry");
      forget();
      if (result.kind !== "accepted") setFailure({ kind: "sendCommandConflict" });
    } catch (error) {
      const rejected = isSendRejected(error);
      if (rejected) forget();
      setFailure(toThreadFailure(rejected ? "sendRejected" : "sendUnconfirmed", error));
    } finally {
      refresh(true);
      setBusy(false);
    }
  };
}
