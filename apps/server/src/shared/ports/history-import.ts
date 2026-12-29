import type { ThreadSummary, HistoryImportCommand, HistoryImportStatus, ThreadHistoryEntry, ThreadProviderBinding } from "@workloom/contracts";
import type { ProviderThreadSnapshot } from "@workloom/provider-core";

export interface ImportJob extends HistoryImportStatus, ThreadProviderBinding {
  threadId: string;
  projectId: string | null;
}

export interface HistoryImports {
  projectBatches(projectId: string): (ImportJob & { title: string })[];
  disposition(binding: ThreadProviderBinding): "hidden" | "imported" | "available";
  saveExternal(projectId: string, cwd: string, binding: ThreadProviderBinding, title: string, snapshot: ProviderThreadSnapshot): ThreadSummary;
  pending(): readonly ImportJob[];
  history(threadId: string, includeExternal: boolean): { entries: ThreadHistoryEntry[]; batches: Omit<ImportJob, "threadId" | "projectId">[] };
  command(threadId: string, command: HistoryImportCommand): ImportJob;
  claim(job: ImportJob): { cwd?: string } | null;
  fail(job: ImportJob, issue: string): void;
  commit(job: ImportJob, snapshot: ProviderThreadSnapshot): void;
}
