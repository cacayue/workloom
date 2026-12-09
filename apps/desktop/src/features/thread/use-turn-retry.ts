import { useRef } from "react";
import type { ModelSelection, RuntimeMode, ThreadInput } from "@workloom/contracts";
import { ApiClientError } from "@/api/orpc-client";
import { threads } from "./api";
import { toThreadFailure, type ThreadFailure } from "./thread-failure";

export function useTurnRetry(selection: ModelSelection | undefined, runtimeMode: RuntimeMode, {
  blocked, setBusy, setFailure, refresh,
}: {
  blocked: boolean; setBusy: (busy: boolean) => void; setFailure: (failure: ThreadFailure | null) => void; refresh: () => void;
}) {
  // An ambiguous receipt must replay the same command, independent of the unsent draft.
  const unconfirmed = useRef(new Map<string, Parameters<typeof threads.send>>());
  if (blocked || !selection) return undefined;
  return async (input: ThreadInput) => {
    const command: Parameters<typeof threads.send> = unconfirmed.current.get(input.id) ?? [
      input.threadId, crypto.randomUUID(), input.prompt, selection, { runtimeMode }, undefined, [...input.attachments],
    ];
    unconfirmed.current.set(input.id, command);
    setBusy(true);
    setFailure(null);
    try {
      const result = await threads.send(...command);
      unconfirmed.current.delete(input.id);
      if (result.kind !== "accepted") setFailure({ kind: "sendCommandConflict" });
    } catch (error) {
      const rejected = error instanceof ApiClientError && error.status !== undefined && error.status >= 400 && error.status < 500 && error.status !== 408;
      if (rejected) unconfirmed.current.delete(input.id);
      setFailure(toThreadFailure(rejected ? "sendRejected" : "sendUnconfirmed", error));
    } finally {
      refresh();
      setBusy(false);
    }
  };
}
