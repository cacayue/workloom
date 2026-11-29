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
  return { commands: createSendCommandStore(db), execution: createRuntimeExecutionStore(db),
    threads: createThreadReadStore(db), reconciliation: createReconciliationStore(db),
    workspace: createWorkspaceStore(db), cancellation: createCancellationStore(db) };
}));
