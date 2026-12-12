import { LOCAL_COMMAND_SCOPE, type ThreadReferenceResult, type SendCommandInput } from "@workloom/contracts";
import { isDeepStrictEqual } from "node:util";
import type { ThreadReadStore, WorkspaceStore } from "../shared/ports/runtime-stores.ts";
import type { createThreadRead } from "./thread-read.ts";
import { RuntimeError } from "../shared/runtime-errors.ts";
import type { createWorkspace } from "./workspace.ts";

type Authorize = (scope: string, threadId: string) => void | Promise<void>;

export async function authorizeReferences(command: SendCommandInput, authorize: Authorize) {
  for (const { threadId } of command.references ?? []) {
    try { await authorize(command.scope, threadId); }
    catch { throw new RuntimeError("Thread:NotFound"); }
  }
}

export function createReferenceReader(
  authorize: Authorize, store: ThreadReadStore, workspace: WorkspaceStore,
  prepare: ReturnType<typeof createWorkspace>["prepare"], read: ReturnType<typeof createThreadRead>,
) {
  return async (targetId: string, sourceId: string, inputId?: string, signal?: AbortSignal): Promise<ThreadReferenceResult> => {
    const unavailable = { status: "unavailable" } as const;
    if (sourceId === targetId) return unavailable;
    async function verifyScope() {
      await authorize(LOCAL_COMMAND_SCOPE, targetId);
      await authorize(LOCAL_COMMAND_SCOPE, sourceId);
    }
    try {
      await verifyScope();
      const target = workspace.readBinding(targetId);
      const current = () => {
        if (signal?.aborted || !isDeepStrictEqual(target, workspace.readBinding(targetId))) return null;
        if (inputId && !store.hasReference(targetId, inputId, sourceId, target.binding)) return null;
        return store.referenceSource(sourceId, target.binding);
      };
      await prepare(target, "read-only");
      const source = current();
      if (!source) return unavailable;
      const summary = {
        status: source.archivedAt ? "archived" : source.settledAt ? "settled" : "active",
        threadId: sourceId, title: source.title,
      } as const;
      if (!inputId) return summary;
      const snapshot = await read.snapshot(sourceId, true, signal);
      await verifyScope();
      if (!snapshot?.history || !isDeepStrictEqual(source, current())) return unavailable;
      const messages = snapshot.history.flatMap(entry => entry.status === "available"
        ? entry.value.messages.map(({ role, text }) => ({ role, text })) : []);
      if (!messages.length) {
        for (const input of snapshot.inputs ?? []) {
          if (input.sourceKind === "user" && input.status === "dispatched") messages.push({ role: "user", text: input.prompt });
        }
      }
      return { ...summary, messages };
    } catch { return unavailable; }
  };
}
