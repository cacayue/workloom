import type { ThreadToolCall } from "@workloom/contracts";

type FileChange = NonNullable<NonNullable<ThreadToolCall["detail"]>["files"]>[number];
export function sum(values: readonly (number | undefined)[]) {
  return values.reduce<number | undefined>((a, b) => a === undefined || b === undefined ? undefined : a + b, 0);
}
export function aggregateChanges(runId: string, entries: readonly { runId: string; call: ThreadToolCall }[]) {
  const seen = new Set<string>();
  const files = new Map<string, FileChange>();
  let incomplete = false;
  for (const entry of entries) {
    const { call } = entry;
    if (entry.runId !== runId || call.status !== "completed" || call.actionKind !== "edit" || seen.has(call.toolCallId)) continue;
    seen.add(call.toolCallId);
    if (!call.detail?.files?.length) incomplete = true;
    for (const file of call.detail?.files ?? []) {
      const previous = files.get(file.path);
      if (!previous) files.set(file.path, file);
      else files.set(file.path, {
        path: file.path,
        ...(previous.additions !== undefined && file.additions !== undefined && { additions: previous.additions + file.additions }),
        ...(previous.deletions !== undefined && file.deletions !== undefined && { deletions: previous.deletions + file.deletions }),
      });
    }
  }
  return { files: [...files.values()], incomplete };
}
