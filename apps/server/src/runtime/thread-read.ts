import type { ThreadId, ThreadProviderBinding } from "@workloom/contracts";
import type { ThreadReadStore } from "./runtime-ports.ts";

export function createThreadRead<T>(
  store: ThreadReadStore,
  readHistory?: (binding: ThreadProviderBinding, threadId: ThreadId) => Promise<T | null>,
) {
  return {
    list: store.list,
    changes: store.changes,
    async snapshot(threadId: ThreadId, includeHistory = false) {
      const snapshot = store.snapshot(threadId);
      if (!snapshot) return null;
      if (!includeHistory) return { ...snapshot, history: null };
      const history = await Promise.all(snapshot.bindings.map(async binding => {
        try {
          const value = await readHistory?.(binding, threadId);
          if (value != null) return { binding, status: "available" as const, value };
          return { binding, status: "unavailable" as const, message: "Native history unavailable" };
        } catch (error) {
          return { binding, status: "unavailable" as const, message: error instanceof Error ? error.message : String(error) };
        }
      }));
      return { ...snapshot, history };
    },
  };
}
