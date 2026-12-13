import type { DelegationRecord, DelegationStore } from "../shared/ports/delegations.ts";
import { captureWorktreeFingerprint, verifyReadonlyFingerprint } from "./worktree-fingerprint.ts";

export async function verifyDelegation(store: DelegationStore, runId: string) {
  const target = store.fingerprintTarget(runId);
  if (!target) return;
  const result = target.before && await captureWorktreeFingerprint(target.cwd);
  const afterFingerprint = result && result.kind === "captured" ? result.fingerprint : null;
  return { afterFingerprint, readonlyVerification: verifyReadonlyFingerprint(target.before, afterFingerprint) };
}

export function createDelegationKernel(store: DelegationStore, now: () => string,
  cleanup: (child: DelegationRecord) => Promise<void>, wake: () => void) {
  async function reclaim(child: DelegationRecord) {
    await cleanup(child);
    store.finishCleanup(child.id, now());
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
