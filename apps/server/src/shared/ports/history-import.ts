import type { HistoryImportCommand, HistoryImportStatus, ThreadHistoryEntry, ThreadProviderBinding } from "@workloom/contracts";
import type { ProviderThreadSnapshot } from "@workloom/provider-core";

export interface ImportJob extends HistoryImportStatus, ThreadProviderBinding {
  threadId: string;
  projectId: string | null;
}

export interface HistoryImports {
  pending(): readonly ImportJob[];
  external(threadId: string): readonly ThreadHistoryEntry[];
  command(threadId: string, command: HistoryImportCommand): ImportJob;
  claim(job: ImportJob): { cwd?: string } | null;
  fail(job: ImportJob, issue: string): void;
  commit(job: ImportJob, snapshot: ProviderThreadSnapshot): void;
}
