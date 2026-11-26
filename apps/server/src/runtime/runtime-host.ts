import { createReconciliationStore } from "../persistence/runtime/reconciliation-store.ts";
import { createReconciliationUseCase } from "./reconciliation.ts";
import { Effect, Queue, type Scope } from "effect";
import { openRuntimeDatabaseScoped } from "../persistence/sqlite.ts";
import { createRuntimeExecutionStore } from "../persistence/runtime/execution-store.ts";
import { createSendCommandStore } from "../persistence/runtime/runtime-store.ts";
import { createThreadReadStore } from "../persistence/runtime/thread-read-store.ts";
import { makeRunExecutor, type RunExecutorOptions } from "./run-executor.ts";
import { createSendMessageUseCase } from "./send-message.ts";
import { createThreadRead } from "./thread-read.ts";

type Options<E, R> = Omit<RunExecutorOptions, "store"> &
  Pick<Parameters<typeof createSendMessageUseCase>[0], "authorizeThreadAccess" | "resolveFirstExecutionContext"> & {
    dbPath: string;
    migrationsFolder?: string;
    initializeProviders?: Effect.Effect<void, E, R | Scope.Scope>;
    readHistory?: Parameters<typeof createThreadRead>[1];
  };

export function startRuntimeHost<E = never, R = never>(options: Options<E, R>) {
  return Effect.gen(function* () {
    const db = yield* openRuntimeDatabaseScoped(options.dbPath, options.migrationsFolder);
    const store = createRuntimeExecutionStore(db);
    const commands = createSendCommandStore(db);
    const readStore = createThreadReadStore(db);
    const threadRead = createThreadRead(readStore, options.readHistory);
    const now = options.now ?? (() => new Date().toISOString());
    yield* Effect.try(() => store.recoverPreviousProcess(now()));
    if (options.initializeProviders) yield* options.initializeProviders;
    const executor = yield* Effect.acquireRelease(
      Effect.sync(() => makeRunExecutor({ ...options, store })),
      executor => Effect.orDie(executor.closeAll),
    );
    const wake = yield* Queue.dropping<void>(1);
    let accepting = true;
    const requireOpen = () => {
      if (!accepting) throw new Error("Runtime host is closed");
    };
    const reconciliationStore = createReconciliationStore(db);
    const reconciliation = createReconciliationUseCase({ ...options, now, store: {
      recordObservation: input => { requireOpen(); return reconciliationStore.recordObservation(input); },
      confirmRelease: input => { requireOpen(); return reconciliationStore.confirmRelease(input); },
    } });
    const send = createSendMessageUseCase({ ...options, now, store: {
      lookup: key => { requireOpen(); return commands.lookup(key); },
      accept: input => { requireOpen(); return commands.accept(input); },
    } });
    yield* Effect.gen(function* () {
      yield* Queue.take(wake);
      while (accepting) {
        const claim = store.claimNext(now());
        if (!claim) break;
        const providerThreadId = readStore.snapshot(claim.threadId)?.bindings.find(
          binding => binding.instanceId === claim.firstContext.selection.instanceId,
        )?.providerThreadId;
        yield* executor.dispatchClaimed(claim, providerThreadId).pipe(Effect.catch(error => Effect.logError(error)));
      }
    }).pipe(Effect.forever, Effect.forkScoped);
    yield* Effect.addFinalizer(() => Effect.sync(() => { accepting = false; }));
    return { threadRead, reconciliation, async sendMessage(command: Parameters<typeof send>[0]) {
      requireOpen();
      const result = await send(command);
      if (accepting && result.kind === "accepted") Queue.offerUnsafe(wake, undefined);
      return result;
    } };
  });
}
