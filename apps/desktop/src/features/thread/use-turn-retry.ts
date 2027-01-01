import { toExecutionMentionRef, type ExecutionMentionMarkerEntry, type ModelSelection, type RuntimeMode, type ThreadInput } from "@workloom/contracts";
import { threads, type FollowUpCommand } from "./api";
import { withSendClick } from "@/api/send-measurement";
import { saveBeforeSend, updateThreadInput, useDraftStore } from "./draft-store";
import { hasLegacyFrozenCommand, pruneLegacyFrozenCommand } from "./legacy-draft-migration";
import { facts } from "./run-evidence";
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
  return async (input: RetryInput, revision?: {
    body: Omit<FollowUpCommand, "commandId" | "retryOfInputId">;
    accepted: () => void;
  }) => {
    // Keep a lost receipt independent of the editable composer, even across remounts.
    const storeState = useDraftStore.getState();
    const frozen = storeState.threadInputs[input.threadId]?.pendingRetries?.[input.id];
    if (frozen && hasLegacyFrozenCommand(storeState.legacyFrozenCommands, "thread_pending_retry", `${input.threadId}:${input.id}`, frozen.commandId)) {
      // Legacy frozen full-access retry: verify read-only receipt/snapshot first; never resend automatically.
      setBusy(true);
      setFailure(null);
      try {
        const signal = AbortSignal.timeout(10_000);
        const [snapshot, page] = await Promise.all([
          threads.snapshot(input.threadId, signal, false),
          threads.runDetails({ by: "command", id: frozen.commandId }, signal),
        ]);
        const command = page !== "unavailable" && !facts(page, "rejection").length
          ? facts(page, "command").find(row => row.command_id === frozen.commandId)
          : undefined;
        const inputId = typeof command?.input_id === "string" ? command.input_id : undefined;
        const recorded = inputId ? snapshot.inputs?.find(item => item.threadId === input.threadId && item.id === inputId) : undefined;
        const fact = inputId && page !== "unavailable" ? facts(page, "input").find(row => row.id === inputId) : undefined;
        if (recorded && fact && fact.status === recorded.status && fact.delivery_mode === recorded.deliveryMode) {
          useDraftStore.setState(state => {
            const draft = state.threadInputs[input.threadId];
            if (draft?.pendingRetries?.[input.id]?.commandId !== frozen.commandId) return state;
            const pendingRetries = { ...draft.pendingRetries };
            delete pendingRetries[input.id];
            return {
              threadInputs: { ...state.threadInputs, [input.threadId]: { ...draft, pendingRetries } },
              legacyFrozenCommands: pruneLegacyFrozenCommand(state.legacyFrozenCommands, "thread_pending_retry", `${input.threadId}:${input.id}`, frozen.commandId),
            };
          });
          return;
        }
      } catch {
        // Missing or unknown receipt must not trigger a resend.
      } finally {
        refresh(true);
        setBusy(false);
      }
      setFailure({ kind: "sendUnconfirmed", commandId: frozen.commandId });
      return;
    }
    const commandId = frozen?.commandId ?? crypto.randomUUID();
    return withSendClick(input.threadId, commandId, !!frozen, async click => {
      if (!revision && !frozen && input.executionMentions?.some(entry => entry.kind === "crew" && !entry.presetIds?.length)) {
        setFailure({ kind: "retryCrewUnknown" });
        return;
      }
      const command = frozen ?? (revision
        ? { ...revision.body, commandId, retryOfInputId: input.id }
        : newRetry(input, commandId, selection, runtimeMode));
      if (!frozen && !saveBeforeSend(() => updateThreadInput(input.threadId, draft => ({
        ...draft, pendingRetries: { ...draft.pendingRetries, [input.id]: command },
      })))) return;
      function forget() {
        useDraftStore.setState(state => {
          const draft = state.threadInputs[input.threadId];
          if (draft?.pendingRetries?.[input.id]?.commandId !== command.commandId) return state;
          const pendingRetries = { ...draft.pendingRetries };
          delete pendingRetries[input.id];
          return {
            threadInputs: { ...state.threadInputs, [input.threadId]: { ...draft, pendingRetries } },
            legacyFrozenCommands: pruneLegacyFrozenCommand(state.legacyFrozenCommands, "thread_pending_retry", `${input.threadId}:${input.id}`, command.commandId),
          };
        });
      }
      setBusy(true);
      setFailure(null);
      try {
        const result = await threads.send(input.threadId, command, "retry", click);
        forget();
        if (result.kind === "accepted") revision?.accepted();
        else setFailure({ kind: "sendCommandConflict" });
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
