import { appendOrchestrationInput, McpSessionRegistry, type OrchestrationInput } from "../mcp/mcp-session-registry.ts";
import { createOrchestrationHandler } from "../mcp/orchestration-handlers.ts";
import { captureWorktreeFingerprint } from "./worktree-fingerprint.ts";
import { createDelegationKernel } from "./delegation-kernel.ts";
import { createOrchestrationFacade } from "./orchestration-facade.ts";
import { checkComposerTarget } from "./composer-target.ts";
import { referenceBlocks, authorizeReferences, createReferenceReader } from "./thread-reference.ts";
import { constants } from "node:fs";
import { access, stat } from "node:fs/promises";
import type { ProviderDriverKind, ServerSettings } from "@workloom/contracts";
import { storeOperation } from "./retry-store.ts";
import { AttachmentStore } from "./attachment-store.ts";
import { runtimePaths } from "../shared/runtime-paths.ts";
import { DELEGATION_ACTIVE_STATUSES, LOCAL_COMMAND_SCOPE } from "@workloom/contracts";
import { canSteerPrompt } from "@workloom/contracts";
import { LiveStreamHub } from "./live-stream-hub.ts";
import type { QueueAction, RespondRuntimeRequestBody, RunId, RuntimeMode, SendCommandInput, ThreadBinding, ThreadId } from "@workloom/contracts";
import { RuntimeError } from "../shared/runtime-errors.ts";
import { type WorkspaceBinding, RuntimeStores } from "../shared/ports/runtime-stores.ts";
import { Cause, Context, Layer, Effect, Queue, Semaphore } from "effect";
import { ProviderRegistry } from "../providers/provider-registry.ts";
import { makeRunExecutor } from "./run-executor.ts";
import { createLaunchThreadUseCase } from "./launch-thread.ts";
import { createSendMessageUseCase } from "./send-message.ts";
import { resolveExecutionPolicy } from "./policy-resolver.ts";
import { createWorkspace } from "./workspace.ts";
import { createThreadRead } from "./thread-read.ts";

function withCollaboration<T extends SendCommandInput>(command: T, collaboration?: OrchestrationInput): T {
  const input = collaboration ?? (command.delegationTarget ? { target: command.delegationTarget } : undefined);
  if (!input) return command;
  if (command.collaborationEnabled === false) throw new RuntimeError("Runtime:PolicyNotAllowed");
  return { ...command, ...(!command.delegationTarget && { collaborationEnabled: true }),
    prompt: appendOrchestrationInput(command.prompt, input) };
}

const MAX_CONTINUATION_CHAIN = 3;
const CONTINUATION_LOOP_WINDOW_MS = 5 * 60_000;
const CONTINUE_PROMPT = "Continue where you left off. Your last turn was cut short, so a command or other action it started may have finished or may still be running. Before you repeat one that changes state, confirm it did not take effect and is not still running; if you cannot tell, say so instead of repeating it.";

type AuthorizeThreadAccess = Parameters<typeof createSendMessageUseCase>[0]["authorizeThreadAccess"];

type ResolveScratchDirectory = (mode: RuntimeMode, expected?: string) => Promise<string>;

async function accessibleDirectory(dir: string | undefined, signal?: AbortSignal) {
  if (!dir || signal?.aborted) return undefined;
  try {
    if (!(await stat(dir)).isDirectory() || signal?.aborted) return undefined;
    await access(dir, constants.R_OK | constants.X_OK);
    return signal?.aborted ? undefined : dir;
  } catch { return undefined; }
}

function startRuntimeHost(authorizeThreadAccess: AuthorizeThreadAccess, resolveScratchDirectory: ResolveScratchDirectory, continueThreadsAfterRestart = false, settings?: () => ServerSettings, blockedWorkspaces: ReadonlySet<string | undefined> = new Set(), resolveDriverDisplayName?: (driverKind: ProviderDriverKind) => string, paths = runtimePaths()) {
  return Effect.gen(function* () {
    const { delegations, execution: store, commands, threads: readStore, workspace: workspaceStore, cancellation } = yield* RuntimeStores;
    const { resolveAdapter, resolveModel, readHistory, listSnapshots } = yield* ProviderRegistry;
    const attachments = new AttachmentStore(paths.attachmentsDir, readStore.threadIds);
    const resolveRefs = (refs: SendCommandInput["attachments"]) => refs?.map(ref => ({ ...ref, absPath: attachments.content(ref.id).absPath }));
    const workspace = createWorkspace(workspaceStore, settings, paths.baseDir);
    // Git mutations exclude run admission through the DB commit; unrelated admissions can overlap.
    const exclusive = 65536;
    const checkoutGate = yield* Semaphore.make(exclusive);
    async function guarded<T>(permits: number, action: () => Promise<T>) {
      await Effect.runPromise(checkoutGate.take(permits));
      try { return await action(); } finally { Effect.runSync(checkoutGate.release(permits)); }
    }
    const now = () => new Date().toISOString();
    const at = now();
    const candidates = yield* Effect.try(() => store.recoverPreviousProcess(at));
    const wake = yield* Queue.dropping<void>(1);
    const cutoff = new Date(Date.parse(at) - CONTINUATION_LOOP_WINDOW_MS).toISOString();
    for (const source of candidates) {
      if (blockedWorkspaces.has(undefined) || blockedWorkspaces.has(source.firstContext.policy.cwd)) {
        yield* Effect.logWarning("旧进程未确认退出，已跳过自动续跑", { threadId: source.threadId });
        continue;
      }
      const result = yield* Effect.try(() => store.enqueueRestart(source, CONTINUE_PROMPT, cutoff, MAX_CONTINUATION_CHAIN, continueThreadsAfterRestart));
      if (result === "queued") Queue.offerUnsafe(wake, undefined);
      if (result === "limited") yield* Effect.logWarning("Restart continuation limit reached", { threadId: source.threadId, runId: source.runId });
    }
    const pendingListeners = new Set<(id: ThreadId) => void>();
    const liveHub = new LiveStreamHub();
    yield* Effect.addFinalizer(() => Effect.sync(() => liveHub.closeAll()));
    if (!continueThreadsAfterRestart) yield* Effect.addFinalizer(() => Effect.sync(() => store.shutdownActiveRuns(now())));
    let accepting = true;
    const sessions = new McpSessionRegistry();
    // The session event pump cannot close its own scope while processing the terminal event.
    const idle = yield* Queue.unbounded<ThreadId>();
    const executor = yield* Effect.acquireRelease(
      Effect.sync(() => makeRunExecutor({
        store, sessions, delegations, now, resolveAdapter, liveHub,
        onPendingRequestsChanged: id => {
          const parent = delegations.managedChild(id)?.parentThreadId;
          if (parent) Queue.offerUnsafe(wake, undefined);
          for (const notify of pendingListeners) {
            notify(id);
            if (parent) notify(parent);
          }
        },
        ...(resolveDriverDisplayName && { resolveDriverDisplayName }), isHostClosing: () => !accepting,
        onSettled: threadId => {
          Queue.offerUnsafe(idle, threadId);
          Queue.offerUnsafe(wake, undefined);
        },
      })),
      executor => Effect.orDie(executor.closeAll),
    );
    yield* Effect.gen(function* () {
      const id = yield* Queue.take(idle);
      if (!delegations.hasPendingWork(id)) yield* executor.closeIdleSession(id).pipe(
        Effect.catch(error => Effect.logError("Could not close the idle thread session", { id, error })));
    }).pipe(Effect.forever, Effect.forkScoped);
    const delegationKernel = createDelegationKernel(delegations, now, async child => {
      const threadId = child.childThreadId;
      try {
        if (child.boundRunId && cancellation.read(threadId, child.boundRunId).status === "running") {
          await executor.cancelRun(cancellation, threadId, child.boundRunId);
        }
      } catch (error) {
        if (!(error instanceof RuntimeError)) throw error;
        await Effect.runPromise(Effect.logWarning("子运行未确认中断，关闭所属会话", { threadId, code: error.code }));
      } finally {
        // Closing the owning scope releases the Provider process even without a native ACK.
        await Effect.runPromise(executor.reclaimThread(threadId));
        Queue.offerUnsafe(idle, child.parentThreadId);
      }
    }, () => Queue.offerUnsafe(wake, undefined));
    yield* Effect.tryPromise(() => delegationKernel.recover(blockedWorkspaces));
    const activeStatuses = new Set<string>(DELEGATION_ACTIVE_STATUSES);
    const threadCounts = (id: ThreadId) => {
      let pendingRequestCount = executor.listPendingRequests(id).length;
      const active = new Set<string>();
      for (const row of delegations.listByParent(id)) {
        if (activeStatuses.has(row.status)) active.add(row.childThreadId);
        if (row.status === "blocked" && row.boundAttemptId) {
          pendingRequestCount += executor.listPendingRequests(row.childThreadId).filter(r => r.attemptId === row.boundAttemptId).length;
        }
      }
      return { pendingRequestCount, activeDelegationCount: active.size };
    };
    const threadRead = createThreadRead(readStore, async (binding, threadId, signal, matchedCwd) => {
      const live = await Effect.runPromise(executor.readLiveHistory(threadId, binding).pipe(Effect.timeout("15 seconds")), { signal });
      if (live != null || signal?.aborted) return live;
      let cwd = await accessibleDirectory(matchedCwd, signal);
      if (!cwd && !signal?.aborted) {
        const { project, slot } = workspaceStore.readBinding(threadId);
        cwd = await accessibleDirectory(slot?.checkoutPath ?? project?.workspaceRoot, signal);
      }
      return signal?.aborted ? null : readHistory(binding, threadId, signal, cwd);
    }, executor.listPendingRequests, threadCounts);
    const readReference = createReferenceReader(authorizeThreadAccess, readStore, workspaceStore, workspace.prepare, threadRead);
    const requireOpen = () => {
      if (!accepting) throw new Error("Runtime host is closed");
    };
    async function prepare(command: SendCommandInput, checkedBinding: WorkspaceBinding) {
      if (command.references?.length) await authorizeReferences(command, authorizeThreadAccess);
      const { selection, supportedRuntimeModes: supportedModes } = await resolveModel(command.selection ?? (checkedBinding.binding.projectId ? settings?.().projectOverrides?.[checkedBinding.binding.projectId]?.defaultModelSelection : null) ?? undefined, command.policy?.interactionMode);
      const managed = delegations.managedChild(command.threadId);
      const policy = resolveExecutionPolicy({
        requestedMode: command.policy?.runtimeMode, requestedInteraction: command.policy?.interactionMode,
        ...(managed && { hostCeiling: managed.context.policy.runtimeMode }),
        supportedModes, slotReadonly: checkedBinding.slot?.readonly === true,
      });
      const { binding } = checkedBinding;
      const checkout = await workspace.prepare(checkedBinding, policy.runtimeMode);
      if (binding.projectId === null) {
        const cwd = await resolveScratchDirectory(policy.runtimeMode);
        return { checkedBinding, firstContext: { ...binding, selection, checkout: null, policy: { ...policy, cwd } } };
      }
      if (!checkout) throw new RuntimeError("Runtime:WorktreeUnavailable");
      return { checkedBinding, firstContext: { ...binding, selection, checkout, policy: { ...policy, cwd: checkout.root } } };
    }
    async function deliverSteer(id: string, runId: string, prompt: string, signal?: AbortSignal, refs?: SendCommandInput["attachments"]) {
      try { await executor.steer(runId, prompt, signal, resolveRefs(refs)); }
      catch (error) {
        await Effect.runPromise(storeOperation(() => store.finishSteer(id, error instanceof RuntimeError && error.code === "Runtime:OutcomeUnknown" ? "unknown"
          : error instanceof RuntimeError && error.code === "Runtime:SteerUnavailable" ? "unavailable" : false, now())));
        throw error;
      }
      await Effect.runPromise(storeOperation(() => store.finishSteer(id, true, now())));
    }
    type FollowUp = { parentThreadId: string; parentRunId: string; beforeFingerprint: string | null; recheck?: () => void };
    const makeSend = (followUp?: FollowUp) => createSendMessageUseCase({ claim: attachments.claim.bind(attachments), hasPendingRequests: id => executor.listPendingRequests(id).length > 0, now, authorizeThreadAccess,
      deliverSteer,
      prepare: command => prepare(command, workspaceStore.readBinding(command.threadId, "send")), store: {
      lookup: key => { requireOpen(); return commands.lookup(key); },
      accept: input => {
        requireOpen();
        const { command } = input;
        const target = !command.delegationTarget && command.collaborationEnabled === undefined && !command.references?.length && canSteerPrompt(command.prompt, command.deliveryMode)
          ? executor.steerTarget(command.threadId, input.firstContext.selection.instanceId) : undefined;
        followUp?.recheck?.();
        return commands.accept({ ...input, ...(target && { steerRunId: target }), ...(followUp && { followUp }) });
      },
    } });
    const launch = createLaunchThreadUseCase({ isolate: workspace.isolate, claim: attachments.claim.bind(attachments), now, authorizeThreadAccess, prepare: command =>
      prepare(command, workspaceStore.resolveBinding(command.binding)), store: {
      replayLaunch: (key, fingerprint) => { requireOpen(); return commands.replayLaunch(key, fingerprint); },
      acceptLaunch: input => {
        requireOpen();
        return commands.acceptLaunch(input);
      },
    } });
    const send = makeSend();
    const nextClaim = Effect.gen(function* () {
      const ready = yield* storeOperation(() => store.claimNext(now()));
      if (ready) return { claim: ready, recheck: true };
      const head = yield* storeOperation(() => store.nextInput());
      if (!head) return null;
      const claim = yield* checkoutGate.withPermit(Effect.gen(function* () {
        const prepared = yield* Effect.exit(Effect.gen(function* () {
          const binding = yield* storeOperation(() => workspaceStore.readBinding(head.threadId));
          return yield* Effect.promise(() => prepare({ scope: LOCAL_COMMAND_SCOPE, commandId: head.id, threadId: head.threadId, prompt: head.prompt,
            ...(head.selection && { selection: head.selection }), ...(head.policy && { policy: head.policy }) }, binding));
        }));
        if (prepared._tag === "Failure" && Cause.hasInterruptsOnly(prepared.cause)) return yield* Effect.failCause(prepared.cause);
        const cause = prepared._tag === "Failure" ? Cause.squash(prepared.cause) : null;
        return yield* storeOperation(() => store.finishPreflight(head, prepared._tag === "Success"
          ? { firstContext: prepared.value.firstContext, binding: prepared.value.checkedBinding }
          : { error: { message: cause instanceof Error ? cause.message : String(cause), ...(cause instanceof RuntimeError && { code: cause.code }) } },
          now(), executor.listPendingRequests(head.threadId).length > 0));
      }));
      return { claim, recheck: false };
    });
    type Claim = NonNullable<ReturnType<typeof store.claimNext>>;
    function dispatch(claim: Claim, recheck: boolean) {
      const context = claim.firstContext;
      return Effect.gen(function* () {
        if (recheck) {
          const current = yield* storeOperation(() => workspaceStore.readBinding(claim.threadId));
          if (current.binding.projectId !== context.projectId || current.binding.worktreeId !== context.worktreeId)
            throw new RuntimeError("Runtime:ThreadBindingChanged");
          if (context.projectId === null) yield* Effect.promise(() => resolveScratchDirectory(context.policy.runtimeMode, context.policy.cwd));
          else yield* Effect.promise(() => workspace.recheck(context));
        }
        const providerThreadId = yield* storeOperation(() => readStore.snapshot(claim.threadId)?.bindings.find(
          binding => binding.instanceId === context.selection.instanceId,
        )?.providerThreadId);
        const blocks = Effect.promise(signal => referenceBlocks(claim, readReference, signal));
        yield* executor.dispatchClaimed({ ...claim, blocks }, providerThreadId, resolveRefs(claim.attachmentRefs));
      }).pipe(Effect.catchCause(cause => Effect.gen(function* () {
        if (Cause.hasInterruptsOnly(cause)) return yield* Effect.failCause(cause);
        const error = Cause.squash(cause);
        yield* Effect.logError("派发失败", { runId: claim.runId, cause });
        yield* storeOperation(() => store.failPreparation({ runId: claim.runId, at: now(),
          error: { message: error instanceof Error ? error.message : String(error), ...(error instanceof RuntimeError && { code: error.code }) } }));
        Queue.offerUnsafe(idle, claim.threadId);
      })), Effect.ensuring(Effect.sync(() => Queue.offerUnsafe(wake, undefined))));
    }
    Queue.offerUnsafe(wake, undefined);
    yield* Effect.gen(function* () {
      yield* Queue.take(wake);
      while (accepting) {
        const next = yield* nextClaim;
        if (!next) break;
        if (next.claim) yield* Effect.forkScoped(dispatch(next.claim, next.recheck));
      }
    }).pipe(Effect.catchCause(cause => Cause.hasInterruptsOnly(cause) ? Effect.failCause(cause) :
      Effect.logError("消费队列失败", cause).pipe(Effect.andThen(Effect.sleep("1 second")),
        Effect.andThen(Effect.sync(() => Queue.offerUnsafe(wake, undefined))))), Effect.forever, Effect.forkScoped);
    yield* Effect.addFinalizer(() => Effect.sync(() => { accepting = false; }));
    async function authorizeMutation(threadId: ThreadId) {
      requireOpen();
      await authorizeThreadAccess(LOCAL_COMMAND_SCOPE, threadId);
      requireOpen();
    }
    async function closeIdleSession(threadId: ThreadId) {
      await Effect.runPromise(executor.closeIdleSession(threadId)).catch(error =>
        Effect.runPromise(Effect.logError("Could not close the idle thread session", { threadId, error })));
    }
    async function createFork(threadId: string, runId: string, targetThreadId: string) {
      const source = readStore.snapshot(threadId);
      if (!source) throw new RuntimeError("Thread:NotFound");
      if (source.thread.readOnly) throw new RuntimeError("Thread:ReadOnly");
      const existing = readStore.snapshot(targetThreadId);
      if (existing) {
        if (existing.systemMarkers?.some(({ marker }) => marker.markerKind === "branchOrigin" && marker.threadId === threadId && marker.runId === runId))
          return { kind: "created", thread: existing.thread } as const;
        throw new RuntimeError("Thread:AlreadyExists");
      }
      const run = source.runs.find(r => r.id === runId);
      if (!run) throw new RuntimeError("Run:NotFound");
      const attempt = source.attempts.findLast(a => a.runId === runId);
      if (!("finishedAt" in run) || attempt?.native.kind !== "terminal" || !attempt.providerThreadId || !run.firstContext)
        return { kind: "blocked", reason: "no_terminal_turn" } as const;
      const context = run.firstContext;
      const binding = workspaceStore.readBinding(threadId, "send");
      if (binding.binding.projectId !== context.projectId || binding.binding.worktreeId !== context.worktreeId) throw new RuntimeError("Runtime:ThreadBindingChanged");
      if (context.projectId === null) await resolveScratchDirectory(context.policy.runtimeMode, context.policy.cwd);
      else {
        if (binding.slot?.readonly && context.policy.runtimeMode !== "read-only") throw new RuntimeError("Runtime:PolicyNotAllowed");
        if ((await workspace.prepare(binding, context.policy.runtimeMode))?.root !== context.policy.cwd) throw new RuntimeError("Runtime:WorktreeUnavailable");
      }
      const adapter = await Effect.runPromise(resolveAdapter(attempt.instanceId));
      if (!(await Effect.runPromise(adapter.getCapabilities())).supportsFork) return { kind: "blocked", reason: "unsupported" } as const;
      const input = { threadId, targetThreadId, providerThreadId: attempt.providerThreadId, keepThroughTurnId: attempt.native.turnId };
      const nativeId = await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
        const session = yield* adapter.openSession(context);
        return session.forkThread ? yield* session.forkThread(input) : null;
      })).pipe(Effect.timeout("30 seconds")));
      if (!nativeId) return { kind: "blocked", reason: "unsupported" } as const;
      requireOpen();
      return { kind: "created", thread: workspaceStore.recordFork(threadId, runId, source.runs.indexOf(run) + 1, targetThreadId, nativeId, context, now()) } as const;
    }
    async function sendManaged(command: SendCommandInput, signal?: AbortSignal,
      caller?: { parentThreadId: string; parentRunId: string; recheck: () => void }) {
      await authorizeThreadAccess(command.scope, command.threadId);
      const child = delegations.managedChild(command.threadId);
      if (!child || (caller && child.parentThreadId !== caller.parentThreadId)) throw new RuntimeError("Thread:ReadOnly");
      if (command.collaborationEnabled !== undefined || command.delegationTarget || command.references?.length ||
          (command.policy?.runtimeMode && command.policy.runtimeMode !== child.context.policy.runtimeMode) ||
          (command.policy?.interactionMode && command.policy.interactionMode !== child.context.policy.interactionMode) ||
          (command.selection && (command.selection.instanceId !== child.context.selection.instanceId ||
            command.selection.model !== child.context.selection.model || command.selection.options?.length)))
        throw new RuntimeError("Runtime:PolicyNotAllowed");
      const before = await captureWorktreeFingerprint(child.context.policy.cwd);
      const submit = makeSend({
        parentThreadId: child.parentThreadId, parentRunId: caller?.parentRunId ?? child.parentRunId,
        beforeFingerprint: before.kind === "captured" ? before.fingerprint : null,
        ...(caller && { recheck: caller.recheck }),
      });
      const result = await guarded(1, () => submit({ ...command, selection: child.context.selection,
        deliveryMode: command.deliveryMode === "steer" ? "steer" : "queue",
        policy: { runtimeMode: child.context.policy.runtimeMode, interactionMode: child.context.policy.interactionMode } }, signal));
      if (accepting && result.kind === "accepted") Queue.offerUnsafe(wake, undefined);
      return result;
    }
    const orchestrationFacade = createOrchestrationFacade({
      isolate: workspace.isolateDelegation,
      decisions: executor,
      store: delegations,
      kernel: delegationKernel,
      authorize: authorizeMutation,
      send: ({ childThreadId, ...body }, caller) =>
        sendManaged({ ...body, threadId: childThreadId, scope: LOCAL_COMMAND_SCOPE }, undefined, caller),
      async segment({ threadId, offset = 0, limit = 10 }) {
        const page = await threadRead.snapshot(threadId, true, undefined, { offset, limit });
        if (!page) throw new RuntimeError("Thread:NotFound");
        const next = offset + page.runs.length;
        return { threadId, nextOffset: next < (page.totalRuns ?? 0) ? next : null,
          runs: page.runs.map(run => {
            const messages = (page.inputs ?? []).filter(i => i.id === run.inputId)
              .map(i => ({ role: "user" as const, text: i.prompt }));
            const replies = page.attempts.filter(a => a.runId === run.id).flatMap(a => {
              if (a.native.kind === "unobserved") return [];
              const turn = a.native.turnId;
              const history = page.history?.find(h => h.binding.instanceId === a.instanceId &&
                h.binding.providerThreadId === a.providerThreadId);
              return history?.status === "available" ? history.value.messages
                .filter(m => m.providerTurnId === turn && m.role === "assistant")
                .map(m => ({ role: m.role, text: m.text })) : [];
            });
            return { runId: run.id, status: run.status, messages: [...messages, ...replies],
              activities: page.timelineByRun?.[run.id] ?? [] };
          }) };
      },
      readStore,
      providers: { resolveModel, resolveAdapter, listSnapshots },
      now,
      async readBody(row) {
        const snapshot = await threadRead.snapshot(row.childThreadId, true);
        const run = snapshot?.runs.find(r => r.id === row.boundRunId);
        const input = snapshot?.inputs?.find(i => i.id === run?.inputId);
        const ownerId = input?.deliveryMode === "steer" ? input.targetRunId : row.boundRunId;
        const attempt = snapshot?.attempts.find(a => a.id === row.boundAttemptId && a.runId === ownerId);
        if (!attempt || attempt.native.kind !== "terminal") return;
        const turnId = attempt.native.turnId;
        const history = snapshot?.history?.find(h => h.binding.instanceId === attempt.instanceId
          && h.binding.providerThreadId === attempt.providerThreadId);
        if (history?.status !== "available") return;
        return history.value.messages.findLast(m => m.role === "assistant" && m.providerTurnId === turnId)?.text;
      },
    });
    const forks = new Map<string, { threadId: string; runId: string; result: ReturnType<typeof createFork> }>();
    return {
      delegationKernel,
      orchestration: {
        sessions,
        facade: orchestrationFacade,
        call: createOrchestrationHandler({
          sessions, store: delegations, facade: orchestrationFacade,
        }),
      },
      attachments,
      readReference,
      checkComposerTarget: checkComposerTarget(workspaceStore, workspace.prepare, readStore, authorizeThreadAccess),
      async workspaceImageRoot(id: string) {
        await authorizeMutation(id);
        return (await workspace.prepare(workspaceStore.readBinding(id), "read-only"))?.root;
      },
      projects: {
        searchFiles: workspace.searchFiles, list: workspace.listProjects, register: workspace.registerProject,
        create: workspace.createProject, update: workspaceStore.renameProject,
        archive: (id: string) => workspaceStore.setProjectStatus(id, "archived"),
        restore: (id: string) => workspaceStore.setProjectStatus(id, "active"),
        removeWorktree: (...args: Parameters<typeof workspace.removeWorktree>) => guarded(exclusive, () => workspace.removeWorktree(...args)),
        checkoutBranch: (...args: Parameters<typeof workspace.checkoutBranch>) => guarded(exclusive, () => workspace.checkoutBranch(...args)), listBranches: workspace.listBranches,
        syncBranches: (id: string) => guarded(exclusive, () => workspace.syncBranches(id)),
        gitOverview: workspace.gitOverview, listSlots: workspace.listSlots, registerSlot: workspace.registerSlot,
      },
      async forkFromRun(threadId: string, runId: string, targetThreadId: string) {
        await authorizeMutation(threadId);
        await authorizeMutation(targetThreadId);
        const pending = forks.get(targetThreadId);
        if (pending) {
          if (pending.threadId !== threadId || pending.runId !== runId) throw new RuntimeError("Thread:AlreadyExists");
          return pending.result;
        }
        const result = createFork(threadId, runId, targetThreadId);
        forks.set(targetThreadId, { threadId, runId, result });
        try { return await result; } finally { forks.delete(targetThreadId); }
      },
      async setBinding(threadId: ThreadId, binding: ThreadBinding) {
        await authorizeMutation(threadId);
        return guarded(exclusive, async () => {
          const snap = readStore.snapshot(threadId);
          if (snap?.thread.readOnly) throw new RuntimeError("Thread:ReadOnly");
          if (snap?.thread.activeRun) throw new RuntimeError("Workspace:Busy");
          return workspace.setBinding(threadId, binding, now());
        });
      },
      async rename(threadId: ThreadId, title: string) {
        await authorizeMutation(threadId);
        return workspace.rename(threadId, title, now());
      },
      async settle(threadId: ThreadId) {
        await authorizeMutation(threadId);
        const thread = workspaceStore.settle(threadId, now());
        await closeIdleSession(threadId);
        return thread;
      },
      async deleteThread(threadId: ThreadId) {
        await authorizeMutation(threadId);
        return guarded(exclusive, async () => {
          const ids = workspaceStore.prepareDelete(threadId, now());
          await delegationKernel.cancelForThread(threadId, true);
          for (const id of ids) {
            if (id !== threadId) await Effect.runPromise(executor.closeSession(id));
          }
          await Effect.runPromise(executor.reclaimThread(threadId));
          workspaceStore.deleteThread(threadId);
          Queue.offerUnsafe(wake, undefined);
          return { threadId };
        });
      },
      async archive(threadId: ThreadId) {
        await authorizeMutation(threadId);
        const thread = workspaceStore.archive(threadId, now());
        await delegationKernel.cancelForThread(threadId, false);
        await closeIdleSession(threadId);
        return thread;
      },
      async restore(threadId: ThreadId) {
        await authorizeMutation(threadId);
        const thread = workspaceStore.restore(threadId, now());
        Queue.offerUnsafe(wake, undefined);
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
      async resumeThread(threadId: string, commandId: string) {
        await authorizeMutation(threadId);
        const result = store.resumeThread(threadId, commandId, CONTINUE_PROMPT, now(), executor.listPendingRequests(threadId).length > 0);
        if (result.kind !== "blocked") Queue.offerUnsafe(wake, undefined);
        return result;
      },
      async queueAction(threadId: string, inputId: string, action: QueueAction, signal?: AbortSignal) {
        await authorizeMutation(threadId);
        const thread = readStore.snapshot(threadId)?.thread;
        if (thread?.readOnly && !thread.canFollowUp) throw new RuntimeError("Thread:ReadOnly");
        if (action.kind === "promote_to_steer" && executor.listPendingRequests(threadId).length) throw new RuntimeError("Runtime:PendingRequestBlocksAction");
        const target = executor.steerTarget(threadId);
        if (action.kind === "edit" && action.references?.length) await authorizeReferences({ scope: LOCAL_COMMAND_SCOPE, references: action.references }, authorizeThreadAccess);
        if (action.kind === "edit" && action.attachments?.length) action = { ...action, attachments: await attachments.claim(threadId, action.attachments) };
        const prompt = store.mutateInput(threadId, inputId, action, target, now());
        try {
          if (action.kind === "promote_to_steer" && target) await deliverSteer(inputId, target, prompt, signal, readStore.snapshot(threadId)?.inputs?.find(row => row.id === inputId)?.attachments);
        } finally { Queue.offerUnsafe(wake, undefined); }
        return { inputId };
      },
      async cancelRun(threadId: ThreadId, runId: RunId) {
        await authorizeMutation(threadId);
        return executor.cancelRun(cancellation, threadId, runId);
      },
      threadCounts,
      subscribePendingRequestChanges(listener: (id: ThreadId) => void) {
        pendingListeners.add(listener);
        return () => { pendingListeners.delete(listener); };
      },
      threadRead, subscribeLiveStream: liveHub.subscribe.bind(liveHub),
      usageSummary: readStore.usageSummary,
      async launchThread(command: Parameters<typeof launch>[0], collaboration?: OrchestrationInput) {
        requireOpen();
        command = withCollaboration(command, collaboration);
        const result = await guarded(1, () => launch(command));
        if (accepting && result.kind === "accepted") Queue.offerUnsafe(wake, undefined);
        return result;
      },
      async sendMessage(command: Parameters<typeof send>[0], signal?: AbortSignal, collaboration?: OrchestrationInput) {
        requireOpen();
        command = withCollaboration(command, collaboration);
        if (delegations.managedChild(command.threadId)) {
          return sendManaged(command, signal);
        }
        const result = await guarded(1, () => send(command, signal));
        if (accepting && result.kind === "accepted") Queue.offerUnsafe(wake, undefined);
        return result;
      },
    };
  });
}

export class RuntimeHost extends Context.Service<RuntimeHost, Effect.Success<ReturnType<typeof startRuntimeHost>>>()("RuntimeHost") {}
export function makeRuntimeHostLayer(authorizeThreadAccess: AuthorizeThreadAccess, resolveScratchDirectory: ResolveScratchDirectory, continueThreadsAfterRestart = false, settings?: () => ServerSettings, blockedWorkspaces: ReadonlySet<string | undefined> = new Set(), resolveDriverDisplayName?: (driverKind: ProviderDriverKind) => string, paths = runtimePaths()) {
  return Layer.effect(RuntimeHost, startRuntimeHost(authorizeThreadAccess, resolveScratchDirectory, continueThreadsAfterRestart, settings, blockedWorkspaces, resolveDriverDisplayName, paths));
}
