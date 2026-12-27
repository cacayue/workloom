import type { HistoryImportCommand } from "@workloom/contracts";
import type { ProviderRegistry } from "../providers/provider-registry.ts";
import type { HistoryImports, ImportJob } from "../shared/ports/history-import.ts";
import { RuntimeError } from "../shared/runtime-errors.ts";

type Reader = (typeof ProviderRegistry.Service)["readHistory"];

export function createHistoryImporter(store: HistoryImports, read: Reader, enabled: (id: string) => boolean,
  authorize: (threadId: string) => Promise<void>) {
  const active = new Map<string, AbortController>();
  async function run(job: ImportJob) {
    if (active.has(job.id)) return;
    const controller = new AbortController();
    const { signal } = controller;
    active.set(job.id, controller);
    let issue = "access_denied";
    try {
      await authorize(job.threadId);
      if (signal.aborted) return;
      issue = "binding_unverified";
      const claim = store.claim(job);
      if (!claim) return;
      if (!enabled(job.instanceId)) { store.fail(job, "provider_disabled"); return; }
      issue = "history_unavailable";
      const snapshot = await read({ instanceId: job.instanceId, providerThreadId: job.providerThreadId },
        job.threadId, signal, claim.cwd);
      if (!snapshot) { if (!signal.aborted) store.fail(job, issue); return; }
      issue = "access_denied";
      await authorize(job.threadId);
      if (signal.aborted) return;
      if (!enabled(job.instanceId)) { store.fail(job, "provider_disabled"); return; }
      issue = "binding_unverified";
      if (snapshot.threadId !== job.threadId || snapshot.providerThreadId !== job.providerThreadId)
        throw new RuntimeError("Thread:NotFound");
      issue = "import_failed";
      store.commit(job, snapshot);
    } catch {
      if (!signal.aborted) store.fail(job, issue);
    } finally {
      if (active.get(job.id) === controller) active.delete(job.id);
    }
  }
  function stop(id: string) {
    active.get(id)?.abort();
    active.delete(id);
  }
  return {
    async resume(signal: AbortSignal) {
      for (const job of store.pending()) {
        if (signal.aborted) return;
        await run(job);
      }
    },
    close() { for (const id of active.keys()) stop(id); },
    async command(threadId: string, command: HistoryImportCommand) {
      await authorize(threadId);
      const job = store.command(threadId, command);
      if (command.action === "rollback" || command.action === "pause") stop(job.id);
      if (job.state !== "pending" || command.action === "status") return job;
      await run(job);
      await authorize(threadId);
      return store.command(threadId, { ...command, action: "status", batchId: job.id });
    },
  };
}
