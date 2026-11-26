import type { ConfirmReleaseInput, IsoDateTime, ThreadId } from "@workloom/contracts";
import type { ReconciliationStore } from "./runtime-ports.ts";

export function createReconciliationUseCase(deps: {
  authorizeThreadAccess: (actorId: string, threadId: ThreadId) => void | Promise<void>;
  store: ReconciliationStore;
  now: () => IsoDateTime;
}) {
  return {
    recordObservation: (input: Parameters<ReconciliationStore["recordObservation"]>[0]) => deps.store.recordObservation(input),
    async confirmRelease(input: ConfirmReleaseInput & { readonly actorId: string }) {
      await deps.authorizeThreadAccess(input.actorId, input.threadId);
      if (input.confirmed !== true) throw new Error("Explicit confirmation required");
      return deps.store.confirmRelease({ ...input, at: deps.now() });
    },
  };
}
