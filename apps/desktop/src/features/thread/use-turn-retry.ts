import { useRef } from "react";
import type { ModelSelection, RuntimeMode, ThreadInput } from "@workloom/contracts";
import { threads, type FollowUpCommand } from "./api";
import { isSendRejected, toThreadFailure, type ThreadFailure } from "./thread-failure";

export function useTurnRetry(selection: ModelSelection | undefined, runtimeMode: RuntimeMode, {
  blocked, setBusy, setFailure, refresh,
}: {
  blocked: boolean; setBusy: (busy: boolean) => void; setFailure: (failure: ThreadFailure | null) => void; refresh: (force: boolean) => void;
}) {
  // An ambiguous receipt must replay the same command, independent of the unsent draft.
  const unconfirmed = useRef(new Map<string, FollowUpCommand>());
  if (blocked || !selection) return undefined;
  return async (input: ThreadInput) => {
    const command = unconfirmed.current.get(input.id) ?? {
      commandId: crypto.randomUUID(), prompt: input.prompt, ...(input.references && { references: [...input.references] }), selection, policy: { runtimeMode }, attachments: [...input.attachments],
    };
    unconfirmed.current.set(input.id, command);
    setBusy(true);
    setFailure(null);
    try {
      const result = await threads.send(input.threadId, command);
      unconfirmed.current.delete(input.id);
      if (result.kind !== "accepted") setFailure({ kind: "sendCommandConflict" });
    } catch (error) {
      const rejected = isSendRejected(error);
      if (rejected) unconfirmed.current.delete(input.id);
      setFailure(toThreadFailure(rejected ? "sendRejected" : "sendUnconfirmed", error));
    } finally {
      refresh(true);
      setBusy(false);
    }
  };
}
