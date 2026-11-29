import type { RespondRuntimeRequestBody, FirstExecutionContext, RunId, RuntimeMode, SendCommandInput, ThreadBinding, ThreadId } from "@workloom/contracts";
import { RuntimeError } from "./runtime-errors.ts";
import { RuntimeStores } from "./runtime-ports.ts";
import { createReconciliationUseCase } from "./reconciliation.ts";
import { Context, Layer, Effect, Queue } from "effect";
import { ProviderRegistry } from "../providers/provider-registry.ts";
import { makeRunExecutor } from "./run-executor.ts";
import { createLaunchThreadUseCase } from "./launch-thread.ts";
import { createSendMessageUseCase } from "./send-message.ts";
import { createWorkspace } from "./workspace.ts";
import { createThreadRead } from "./thread-read.ts";

type AuthorizeThreadAccess = Parameters<typeof createSendMessageUseCase>[0]["authorizeThreadAccess"];

type ResolveScratchDirectory = (mode: RuntimeMode, expected?: string) => Promise<string>;

function startRuntimeHost(authorizeThreadAccess: AuthorizeThreadAccess, resolveScratchDirectory: ResolveScratchDirectory) {
  return Effect.gen(function* () {
    const { execution: store, commands, threads: readStore, reconciliation: reconciliationStore, workspace: workspaceStore, cancellation } = yield* RuntimeStores;
    const { resolveAdapter, resolveFirstExecutionContext, readHistory } = yield* ProviderRegistry;
    const workspace = createWorkspace(workspaceStore);
    const now = () => new Date().toISOString();
    yield* Effect.try(() => store.recoverPreviousProcess(now()));
    const executor = yield* Effect.acquireRelease(
      Effect.sync(() => makeRunExecutor({ store, now, resolveAdapter })),
      executor => Effect.orDie(executor.closeAll),
    );
    const threadRead = createThreadRead(readStore, async (binding, threadId, signal) => {
      const live = await Effect.runPromise(executor.readLiveHistory(threadId, binding).pipe(Effect.timeout("15 seconds")), { signal });
      return live ?? readHistory(binding, threadId, signal);
    }, executor.listPendingRequests);
    const wake = yield* Queue.dropping<void>(1);
    let accepting = true;
    const requireOpen = () => {
      if (!accepting) throw new Error("Runtime host is closed");
    };
    const reconciliation = createReconciliationUseCase({ now, authorizeThreadAccess, store: {
      recordObservation: input => { requireOpen(); return reconciliationStore.recordObservation(input); },
      confirmRelease: input => { requireOpen(); return reconciliationStore.confirmRelease(input); },
    } });
    async function resolveContext(command: SendCommandInput, checkout?: FirstExecutionContext["checkout"]) {
      const context = await resolveFirstExecutionContext(command);
      return checkout ? context : { ...context, policy: {
        ...context.policy, cwd: await resolveScratchDirectory(context.policy.runtimeMode),
      } };
    }
    const send = createSendMessageUseCase({ hasPendingRequests: id => executor.listPendingRequests(id).length > 0, now, authorizeThreadAccess, resolveFirstExecutionContext: resolveContext, async prepareWorkspace(threadId) {
      const checkedBinding = workspaceStore.readBinding(threadId);
      return { checkedBinding, checkout: await workspace.prepare(checkedBinding) };
    }, store: {
      lookup: key => { requireOpen(); return commands.lookup(key); },
      accept: input => { requireOpen(); return commands.accept(input); },
    } });
    const launch = createLaunchThreadUseCase({ now, authorizeThreadAccess, resolveFirstExecutionContext: resolveContext, async prepareWorkspace(binding) {
      const checkedBinding = workspaceStore.resolveBinding(binding);
      return { checkedBinding, checkout: await workspace.prepare(checkedBinding) };
    }, store: {
      replayLaunch: (key, fingerprint) => { requireOpen(); return commands.replayLaunch(key, fingerprint); },
      acceptLaunch: input => { requireOpen(); return commands.acceptLaunch(input); },
    } });
    yield* Effect.gen(function* () {
      yield* Queue.take(wake);
      while (accepting) {
        const claim = store.claimNext(now());
        if (!claim) break;
        const checked = yield* Effect.result(Effect.tryPromise({
          try: async () => {
            const context = claim.firstContext;
            if (context.projectId === null) await resolveScratchDirectory(context.policy.runtimeMode, context.policy.cwd);
            else await workspace.recheck(context);
          },
          catch: cause => cause,
        }));
        if (checked._tag === "Failure") {
          if (!(checked.failure instanceof RuntimeError)) yield* Effect.logError(checked.failure);
          const error = new RuntimeError("Runtime:WorktreeUnavailable");
          store.failPreparation({ runId: claim.runId, at: now(), error: { code: error.code, message: error.message } });
          continue;
        }
        const providerThreadId = readStore.snapshot(claim.threadId)?.bindings.find(
          binding => binding.instanceId === claim.firstContext.selection.instanceId,
        )?.providerThreadId;
        yield* executor.dispatchClaimed(claim, providerThreadId).pipe(Effect.catch(error => Effect.logError(error)));
      }
    }).pipe(Effect.forever, Effect.forkScoped);
    yield* Effect.addFinalizer(() => Effect.sync(() => { accepting = false; }));
    async function authorizeMutation(threadId: ThreadId) {
      requireOpen();
      await authorizeThreadAccess("local", threadId);
      requireOpen();
    }
    return {
      projects: {
        list: workspace.listProjects, register: workspace.registerProject, listSlots: workspace.listSlots, registerSlot: workspace.registerSlot,
      },
      async setBinding(threadId: ThreadId, binding: ThreadBinding) {
        await authorizeMutation(threadId);
        return workspace.setBinding(threadId, binding, now());
      },
      async rename(threadId: ThreadId, title: string) {
        await authorizeMutation(threadId);
        return workspace.rename(threadId, title, now());
      },
      async settle(threadId: ThreadId) {
        await authorizeMutation(threadId);
        const thread = workspaceStore.settle(threadId, now());
        await Effect.runPromise(executor.closeIdleSession(threadId)).catch(error =>
          Effect.runPromise(Effect.logError("Could not close the settled thread's idle session", { threadId, error })));
        return thread;
      },
      async unsettle(threadId: ThreadId) {
        await authorizeMutation(threadId);
        return workspaceStore.unsettle(threadId, now());
      },
      async respondRequest(threadId: ThreadId, requestId: string, input: RespondRuntimeRequestBody, signal?: AbortSignal) {
        await authorizeMutation(threadId);
        await executor.respondToRuntimeRequest(threadId, requestId, input, signal);
        return { status: "resolved" as const };
      },
      async cancelRun(threadId: ThreadId, runId: RunId) {
        await authorizeMutation(threadId);
        return executor.cancelRun(cancellation, threadId, runId);
      },
      threadRead, reconciliation,
      async launchThread(command: Parameters<typeof launch>[0]) {
        requireOpen();
        const result = await launch(command);
        if (accepting && result.kind === "accepted") Queue.offerUnsafe(wake, undefined);
        return result;
      },
      async sendMessage(command: Parameters<typeof send>[0]) {
        requireOpen();
        const result = await send(command);
        if (accepting && result.kind === "accepted") Queue.offerUnsafe(wake, undefined);
        return result;
      },
    };
  });
}

export class RuntimeHost extends Context.Service<RuntimeHost, Effect.Success<ReturnType<typeof startRuntimeHost>>>()("RuntimeHost") {}
export function makeRuntimeHostLayer(authorizeThreadAccess: AuthorizeThreadAccess, resolveScratchDirectory: ResolveScratchDirectory) {
  return Layer.effect(RuntimeHost, startRuntimeHost(authorizeThreadAccess, resolveScratchDirectory));
}
