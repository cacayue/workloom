import type { DelegationRecord, DelegationStore } from "../shared/ports/delegations.ts";

export function createDelegationKernel(store: DelegationStore, now: () => string,
  cleanup: (child: DelegationRecord) => Promise<void>, wake: () => void) {
  async function reclaim(child: DelegationRecord) {
    await cleanup(child);
    store.finishCleanup(child.id, now());
    wake();
  }

  return {
    admit(input: Parameters<DelegationStore["admit"]>[0]) {
      const result = store.admit(input);
      if (result.kind === "admitted") wake();
      return result;
    },
    getByHandle: store.getByHandle,
    listByParent: store.listByParent,
    readDelegationResult: store.readDelegationResult,
    async cancelForThread(threadId: string, deleting: boolean) {
      const pending = store.cancelForThread(threadId, now(), deleting);
      for (const child of pending) await reclaim(child);
    },
    async cancel(id: string) {
      const child = store.cancelDelegationCas(id, now());
      if (child?.cleanupState !== "pending") return child;
      await reclaim(child);
      return store.getById(id);
    },
    async recover(blockedWorkspaces: ReadonlySet<string | undefined>) {
      // The process registry runs before Host creation. An unresolved tree must stay pending.
      for (const { delegation, cwd } of store.pendingCleanup()) {
        if (!blockedWorkspaces.has(undefined) && !blockedWorkspaces.has(cwd)) await reclaim(delegation);
      }
      store.recoverDelegations(now());
    },
  };
}
