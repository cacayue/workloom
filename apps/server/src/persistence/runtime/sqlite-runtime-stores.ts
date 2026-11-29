import { randomUUID } from "node:crypto";
import { threads } from "./schema.ts";
import { withWriteTx } from "../sqlite.ts";
import { appendThreadEvent } from "./thread-events.ts";
import { createReconciliationStore } from "./reconciliation-store.ts";
import { createRuntimeExecutionStore } from "./execution-store.ts";
import { createWorkspaceStore } from "./workspace-store.ts";
import { createCancellationStore } from "./cancellation-store.ts";
import { createSendCommandStore } from "./runtime-store.ts";
import { createThreadReadStore } from "./thread-read-store.ts";
import { Effect, Layer } from "effect";
import { HostStateDb } from "../host-state-db.ts";
import { RuntimeStores } from "../../runtime/runtime-ports.ts";

export const sqliteRuntimeStoresLayer = Layer.effect(RuntimeStores, Effect.gen(function* () {
  const db = yield* HostStateDb;
  return { createThread: (title: string | null, at: string) => withWriteTx(db.$client, () => {
    const row = { id: randomUUID(), title, createdAt: at, updatedAt: at, projectId: null, worktreeId: null, status: "active" as const };
    db.insert(threads).values(row).run();
    const thread = { ...row, block: null, latestProvider: null };
    appendThreadEvent(db, row.id, { kind: "threadUpdated", thread }, at);
    return thread;
  }), commands: createSendCommandStore(db), execution: createRuntimeExecutionStore(db),
    threads: createThreadReadStore(db), reconciliation: createReconciliationStore(db),
    workspace: createWorkspaceStore(db), cancellation: createCancellationStore(db) };
}));
