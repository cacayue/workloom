import { createHandoffStore } from "./handoff-store.ts";
import { createConversationInsightsStore } from "./conversation-insights.ts";
import { authorizeBoard } from "./board-access.ts";
import { createBoardStore } from "./board-store.ts";
import { createDelegationStore } from "./delegation-store.ts";
import { createExecutionPresetsStore } from "./execution-presets-store.ts";
import { createRuntimeExecutionStore } from "./execution-store.ts";
import { createWorkspaceStore } from "./workspace-store.ts";
import { createCancellationStore } from "./cancellation-store.ts";
import { createSendCommandStore } from "./runtime-store.ts";
import { createThreadReadStore } from "./thread-read-store.ts";
import { Effect, Layer } from "effect";
import { HostStateDb } from "../host-state-db.ts";
import { RuntimeStores } from "../../shared/ports/runtime-stores.ts";

export const sqliteRuntimeStoresLayer = Layer.effect(RuntimeStores, Effect.gen(function* () {
  const db = yield* HostStateDb;
  const insights = yield* Effect.acquireRelease(
    Effect.sync(() => createConversationInsightsStore(db.$client)),
    store => Effect.sync(() => store.close()),
  );
  return { insights, handoffs: createHandoffStore(db), board: createBoardStore(db), delegations: createDelegationStore(db), presets: createExecutionPresetsStore(db), commands: createSendCommandStore(db), execution: createRuntimeExecutionStore(db),
    authorizeAgent: caller => authorizeBoard(db, caller),
    threads: createThreadReadStore(db),
    workspace: createWorkspaceStore(db), cancellation: createCancellationStore(db) };
}));
