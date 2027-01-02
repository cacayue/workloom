import { createGitAdoption } from "./git-adoption.ts";
import { resolveMemberFollowUpPolicy } from "./member-follow-up-policy.ts";
import { recoveryKeyId } from "../shared/recovery-command.ts";
import { compareGitRef, prepareGitRefVerification } from "./git-ref-verification.ts";
import type { GitVerificationScope } from "../shared/ports/git-ref-verification.ts";
import { BackgroundJobs } from "../process/background-jobs.ts";
import { JobPreviews } from "./job-previews.ts";
import type { AcceptSendResult, JobControl } from "@workloom/contracts";
import { type MeasurementRecorder, begin, measureLaunchPhase, measureRuntime } from "../shared/measurement-context.ts";
import { rejectCommand, rejectionCode } from "./send-measurement.ts";
import { measureRun } from "./run-measurement.ts";
import { formatHostContextBlock } from "../shared/host-context-blocks.ts";
import { buildContinuityPlan } from "./context-continuity.ts";
import { createExecutionPresetsService, ExecutionPresetError } from "./execution-presets.ts";
import { readBoardSource } from "./board-source.ts";
import { BoardError } from "../shared/ports/working-board.ts";
import { rewind } from "./rewind.ts";
import { gitDiffSummary } from "./git-diff-summary.ts";
import { createSegmentReader } from "./thread-segment.ts";
import { isMcpReachable } from "../shared/mcp-reachability.ts";
import type { SelectMount } from "../shared/ports/session-mount.ts";
import { delegationRetention } from "./delegation-retention.ts";
import { createDelegationKernel } from "./delegation-kernel.ts";
import { runSelection } from "./spawn-selection.ts";
import { createOrchestrationFacade } from "./orchestration-facade.ts";
import { checkComposerTarget } from "./composer-target.ts";
import { referenceBlocks, authorizeReferences, createReferenceReader } from "./thread-reference.ts";
import { acceptsBinding } from "../shared/native-bindings.ts";
import { randomUUID, createHash } from "node:crypto";
import { realpathSync } from "node:fs";
import type { HostInstructionBlock } from "@workloom/provider-core";
import type { BoardBlock, BoardSourceQuery, ConfirmGitRefVerification, ConversationInsightsQuery, ExecutionMentionMarkerEntry, ExecutionMentionRef, FirstExecutionContext, ModelSelection, ProposalResponseBody, ProposalResponseRecord, ProviderDriverKind, QueueAction, RecoveryCommandKey, RequestedPolicy, ResolveTargetBody, RespondRuntimeRequestBody, ResumeResult, ResumeTarget, RunId, RuntimeMode, SendCommandInput, ServerSettings, SetThreadBindingBody, ThreadId, ThreadSnapshot } from "@workloom/contracts";
import { storeOperation } from "./retry-store.ts";
import { AttachmentStore } from "./attachment-store.ts";
import { runtimePaths } from "../shared/runtime-paths.ts";
import {
  type TraceQuery, type HistoryImportCommand,
  DELEGATION_ACTIVE_STATUSES,
  LOCAL_COMMAND_SCOPE,
  THREAD_RUNTIME_MODE,
  canSteerPrompt,
  executionTargetKey,
  extractExecutionRefsFromFragments,
  extractThreadRefsFromFragments,
  isRuntimeModeAbove,
  withCurrentReply,
  normalizeModelSelection,
  toExecutionMentionRef,
} from "@workloom/contracts";
import { LiveStreamHub } from "./live-stream-hub.ts";
import { RuntimeError } from "../shared/runtime-errors.ts";
import { toErrorInfo } from "./attempt-state.ts";
import type { FrozenDelegationAdoptionSnapshot } from "../shared/ports/delegations.ts";
import type { ResolvedExecutionMetadata } from "../shared/ports/runtime-stores.ts";
import { type WorkspaceBinding, RuntimeStores } from "../shared/ports/runtime-stores.ts";
import { Cause, Context, FiberMap, Layer, Effect, Queue, Semaphore } from "effect";
import { relative, resolve } from "node:path";
import { buildRequestedRefs, buildRequestedSkills, isInsideRoot, verifyDriverSkills, verifyWorkspaceFiles, verifyWorkspaceRefs } from "./workspace-skills-refs.ts";
import { createHistoryImporter } from "./history-import.ts";
import { createThreadTitles } from "./thread-title.ts";
import { ProviderRegistry } from "../providers/provider-registry.ts";
import type { ProviderProcessMonitor } from "../process/provider-process-registry.ts";
import { makeRunExecutor, type RunExecutorShape } from "./run-executor.ts";
import { createLaunchThreadUseCase } from "./launch-thread.ts";
import { createSendMessageUseCase } from "./send-message.ts";
import { withThreadLock } from "./session-entry.ts";
import { resolveExecutionPolicy, runtimeModeOverride } from "./policy-resolver.ts";
import { findInvalidModelOption, snapshotExecutionReason } from "../providers/snapshot-policy.ts";
import { mergeSelectionInputs } from "./provider-availability.ts";
import { createWorkspace } from "./workspace.ts";
import { createThreadRead, linkedThread, projectBranchLinks } from "./thread-read.ts";

function normalizeCommandFragments<T extends SendCommandInput>(command: T, operation: "launch" | "send"): T {
  let next = command;
  if (command.promptFragments?.length) {
    const references = command.references ?? extractThreadRefsFromFragments(command.promptFragments);
    const executionMentions = command.executionMentions ?? extractExecutionRefsFromFragments(command.promptFragments);
    next = {
      ...command,
      ...(references.length && { references }),
      ...(executionMentions.length && { executionMentions }),
    };
  }
  if (next.executionMentions?.length && next.collaborationEnabled === false) {
    const error = new RuntimeError("Runtime:PolicyNotAllowed");
    rejectCommand(operation, command, error);
    throw error;
  }
  return next;
}

function executionContextBlocks(
  snapshot: Pick<ThreadSnapshot, "inputs" | "runs" | "systemMarkers" | "delegations"> | null,
  delegationSnapshot: FrozenDelegationAdoptionSnapshot | null,
  inputId: string,
  runId: string,
  routingHint: () => unknown,
): HostInstructionBlock[] {
  const blocks: HostInstructionBlock[] = [];
  const { mentions, requested } = runSelection(snapshot, runId);
  const mainPreset = snapshot?.inputs?.find(input => input.id === inputId)?.mainPreset;
  if (mainPreset) {
    blocks.push(formatHostContextBlock("main_thread_preset", {
      presetId: mainPreset.preset.presetId,
      presetName: mainPreset.preset.presetName,
      presetUpdatedAt: mainPreset.preset.presetUpdatedAt,
      ...(mainPreset.skills?.length && { skills: mainPreset.skills }),
      ...(mainPreset.refs?.length && { refs: mainPreset.refs }),
      ...(mainPreset.prompt && { prompt: mainPreset.prompt }),
    }));
  }
  if (delegationSnapshot && (delegationSnapshot.presetSource || delegationSnapshot.selectedSkills?.length || delegationSnapshot.refs?.length || delegationSnapshot.presetPrompt)) {
    blocks.push(formatHostContextBlock("delegation_preset", {
      ...(delegationSnapshot.presetSource && {
        presetId: delegationSnapshot.presetSource.presetId,
        presetName: delegationSnapshot.presetSource.presetName,
        presetUpdatedAt: delegationSnapshot.presetSource.presetUpdatedAt,
      }),
      ...(delegationSnapshot.selectedSkills?.length && { skills: delegationSnapshot.selectedSkills }),
      ...(delegationSnapshot.refs?.length && { refs: delegationSnapshot.refs }),
      ...(delegationSnapshot.presetPrompt && { prompt: delegationSnapshot.presetPrompt }),
    }));
  }
  if (mentions.length || requested) {
    blocks.push(formatHostContextBlock("execution_mentions", {
      note: "For this request, spawn listed presets or Crew members by presetId. Spawn a separate target without presetId. Follow up named child_thread IDs exactly. Never substitute or expand a selection; ask the user to fix unavailable choices.",
      mentions,
      ...(requested && { target: requested }),
    }));
  } else {
    const hint = routingHint();
    if (hint) blocks.push(formatHostContextBlock("crew_candidates", hint));
  }
  return blocks;
}

const MAX_CONTINUATION_CHAIN = 3;
const CONTINUATION_LOOP_WINDOW_MS = 5 * 60_000;
const CONTINUE_PROMPT = "Continue where you left off. Your last turn was cut short, so a command or other action it started may have finished or may still be running. Before you repeat one that changes state, confirm it did not take effect and is not still running; if you cannot tell, say so instead of repeating it.";

type AuthorizeThreadAccess = Parameters<typeof createSendMessageUseCase>[0]["authorizeThreadAccess"] & { isCurrent?: (scope: string, id: ThreadId) => boolean };

type ResolveScratchDirectory = (mode: RuntimeMode, expected?: string) => Promise<string>;

function startRuntimeHost(authorizeThreadAccess: AuthorizeThreadAccess, resolveScratchDirectory: ResolveScratchDirectory, continueThreadsAfterRestart = false, settings?: () => ServerSettings, blockedWorkspaces: ReadonlySet<string | undefined> = new Set(), resolveDriverDisplayName?: (driverKind: ProviderDriverKind) => string, paths = runtimePaths(), processMonitor?: ProviderProcessMonitor, measurement?: MeasurementRecorder, mountSelector?: Effect.Effect<SelectMount>) {
  return Effect.gen(function* () {
    const { board, insights, delegations, presets: presetsStore, execution: store, commands, threads: readStore, workspace: workspaceStore, cancellation } = yield* RuntimeStores;
    const { resolveAdapter, resolveModel, cachedSnapshots, listSnapshots, composer, readHistory: readImportHistory } = yield* ProviderRegistry;
    const jobs = new BackgroundJobs(paths.stateDir);
    const jobPreviews = new JobPreviews(paths.stateDir);
    yield* Effect.addFinalizer(() => Effect.promise(() => jobs.close()));
    const attachments = new AttachmentStore(paths.attachmentsDir, readStore.threadIds, id => authorizeLocalRead(id), commands.attachmentIds);
    const resolveRefs = (refs: SendCommandInput["attachments"]) => refs?.map(ref => ({ ...ref, absPath: attachments.content(ref.id).absPath }));
    const workspace = createWorkspace(workspaceStore, settings, paths.baseDir);
    const adoption = createGitAdoption(workspaceStore, workspace.adoptionTarget,
      action => guarded(exclusive, action), id => {
        for (const thread of workspaceStore.projectThreadIds(id)) jobs.assertIdle(thread);
      }, id => invalidateReads(workspaceStore.projectThreadIds(id)));
    yield* Effect.addFinalizer(() => Effect.sync(adoption.close));
    // Git mutations exclude run admission through the DB commit; unrelated admissions can overlap.
    const exclusive = 65536;
    const checkoutGate = yield* Semaphore.make(exclusive);
    async function guarded<T>(permits: number, action: () => Promise<T>) {
      await Effect.runPromise(checkoutGate.take(permits));
      try { return await action(); } finally { Effect.runSync(checkoutGate.release(permits)); }
    }
    const sendAdmissions: Parameters<typeof withThreadLock>[0] = { locks: new Map() };
    const admitInOrder = <T>(threadId: ThreadId, action: () => Promise<T>) =>
      Effect.runPromise(withThreadLock(sendAdmissions, threadId, Effect.tryPromise({
        try: () => guarded(1, action), catch: error => error,
      })));
    const now = () => new Date().toISOString();
    const presets = createExecutionPresetsService({ store: presetsStore, workspaceStore, listSnapshots, now,
      routingMode: () => settings?.().workbench?.crewRouting ?? "prefer",
    });
    const targetResolutionDeps = {
      providers: { resolveAdapter, resolveModel, listSnapshots, composer },
      resolvePreset(presetId: string, scopeProjectId?: string | null) {
        try {
          return { status: "available" as const, preset: presets.getExecutablePreset(presetId, scopeProjectId) };
        } catch (error) {
          if (error instanceof ExecutionPresetError) {
            if (error.errorCode === "Preset:RuntimeModeReselectionRequired")
              return { status: "blocked" as const, reason: error.message };
            return {
              status: error.status === "forbidden" ? "forbidden" as const : "missing" as const,
              reason: error.message,
            };
          }
          if (error instanceof RuntimeError && error.code === "Project:NotFound") {
            return { status: "forbidden" as const, reason: error.message };
          }
          throw error;
        }
      },
    };
    const canonicalPathSync = (cwd: string) => {
      try { return realpathSync(cwd); } catch { return cwd; }
    };
    const normalizedBlockedWorkspaces = new Set<string | undefined>();
    for (const entry of blockedWorkspaces) {
      normalizedBlockedWorkspaces.add(entry);
      if (entry !== undefined) normalizedBlockedWorkspaces.add(canonicalPathSync(entry));
    }
    const pendingListeners = new Set<(id: ThreadId) => void>();
    const invalidationListeners = new Set<(ids: readonly ThreadId[]) => void>();
    const directReadInvalidations = new Set<(ids: readonly ThreadId[]) => void>();
    const unconfirmedWriteCwds = new Map<string, Set<string>>();
    let executorRef: RunExecutorShape | undefined;
    let accepting = true;
    const wake = yield* Queue.dropping<void>(1);
    const clearUnconfirmedWriter = (threadId: ThreadId) => {
      let cleared = false;
      for (const [cwd, owners] of unconfirmedWriteCwds) {
        if (owners.delete(threadId)) cleared = true;
        if (owners.size === 0) unconfirmedWriteCwds.delete(cwd);
      }
      if (cleared && accepting) Queue.offerUnsafe(wake, undefined);
      return cleared;
    };
    const markUnconfirmedWriter = (threadId: ThreadId, cwd: string | undefined) => {
      if (!cwd) return;
      for (const key of new Set([cwd, canonicalPathSync(cwd)])) {
        let owners = unconfirmedWriteCwds.get(key);
        if (!owners) {
          owners = new Set();
          unconfirmedWriteCwds.set(key, owners);
        }
        owners.add(threadId);
      }
    };
    /**
     * Recover unconfirmed writer locks ONLY when credible exit/reclamation is confirmed:
     * the thread's session is closed AND (when a process monitor is active) no live OS process
     * remains for that checkout directory. Never releases locks based on elapsed time/timeouts.
     */
    const tryRecoverUnconfirmedWriters = (targetThreadId?: ThreadId) => {
      if (!executorRef || unconfirmedWriteCwds.size === 0) return false;
      let recovered = false;
      for (const [cwd, owners] of unconfirmedWriteCwds) {
        if (processMonitor?.hasLiveChildProcessForCwd(cwd)) continue;
        for (const ownerId of owners) {
          if (targetThreadId && ownerId !== targetThreadId) continue;
          if (executorRef.hasOpenSession(ownerId)) continue;
          owners.delete(ownerId);
          recovered = true;
        }
        if (owners.size === 0) unconfirmedWriteCwds.delete(cwd);
      }
      if (recovered && accepting) Queue.offerUnsafe(wake, undefined);
      return recovered;
    };
    const isWriterBlockedForCwd = (cwd: string) => {
      tryRecoverUnconfirmedWriters();
      const canonical = canonicalPathSync(cwd);
      const startupBlocked = processMonitor
        ? processMonitor.hasUnknownStartupBlock() || processMonitor.hasLiveStartupOrphanForCwd(cwd)
        : normalizedBlockedWorkspaces.has(undefined) ||
          normalizedBlockedWorkspaces.has(cwd) ||
          normalizedBlockedWorkspaces.has(canonical);
      return startupBlocked ||
        (unconfirmedWriteCwds.get(cwd)?.size ?? 0) > 0 ||
        (unconfirmedWriteCwds.get(canonical)?.size ?? 0) > 0;
    };
    if (processMonitor) {
      const unsubscribeExit = processMonitor.onProcessExited(() => {
        tryRecoverUnconfirmedWriters();
      });
      yield* Effect.addFinalizer(() => Effect.sync(unsubscribeExit));
    }
    const at = now();
    const candidates = yield* Effect.try(() => store.recoverPreviousProcess(at, continueThreadsAfterRestart));
    const cutoff = new Date(Date.parse(at) - CONTINUATION_LOOP_WINDOW_MS).toISOString();
    for (const source of candidates) {
      if (source.firstContext.policy.runtimeMode !== "read-only" && isWriterBlockedForCwd(source.firstContext.policy.cwd)) {
        yield* Effect.logWarning("旧进程未确认退出，已跳过自动续跑", { threadId: source.threadId });
        continue;
      }
      const result = yield* Effect.try(() => store.enqueueRestart(source, CONTINUE_PROMPT, cutoff, MAX_CONTINUATION_CHAIN, continueThreadsAfterRestart));
      if (result === "queued") Queue.offerUnsafe(wake, undefined);
      if (result === "limited") yield* Effect.logWarning("Restart continuation limit reached", { threadId: source.threadId, runId: source.runId });
    }
    const stricterRuntimeMode = (a: RuntimeMode | undefined, b: RuntimeMode | undefined): RuntimeMode | undefined => {
      if (!a) return b;
      if (!b) return a;
      return isRuntimeModeAbove(a, b) ? b : a;
    };
    const stricterInteractionMode = (
      a: RequestedPolicy["interactionMode"],
      b: RequestedPolicy["interactionMode"],
    ): RequestedPolicy["interactionMode"] => {
      if (a === "plan" || b === "plan") return "plan";
      return b ?? a;
    };
    const resolveEffectiveThreadContext = (
      threadId: ThreadId,
      fallbackSelection: SendCommandInput["selection"],
      fallbackPolicy: SendCommandInput["policy"],
    ) => {
      const snap = readStore.snapshot(threadId);
      if (!snap) return { selection: fallbackSelection, policy: fallbackPolicy };
      const inputsById = new Map((snap.inputs ?? []).map(item => [item.id, item]));
      const latestUserRun = snap.runs.findLast(run => inputsById.get(run.inputId)?.sourceKind === "user");
      const effectiveContext = latestUserRun?.firstContext ?? snap.runs.at(-1)?.firstContext;
      if ((latestUserRun ?? snap.runs.at(-1))?.continuationBlocked)
        throw new RuntimeError("Runtime:PolicyNotAllowed", undefined, { reason: "permissionMigrationIdentityUnknown" });
      const selection = effectiveContext?.selection ?? fallbackSelection;
      const latestPolicy = effectiveContext
        ? { runtimeMode: (latestUserRun ?? snap.runs.at(-1))?.continuationRuntimeMode ?? effectiveContext.policy.runtimeMode, interactionMode: effectiveContext.policy.interactionMode }
        : undefined;
      const runtimeMode = stricterRuntimeMode(fallbackPolicy?.runtimeMode, latestPolicy?.runtimeMode);
      const interactionMode = stricterInteractionMode(fallbackPolicy?.interactionMode, latestPolicy?.interactionMode);
      const policy: RequestedPolicy | undefined = runtimeMode !== undefined || interactionMode !== undefined
        ? { ...(runtimeMode !== undefined && { runtimeMode }), ...(interactionMode !== undefined && { interactionMode }) }
        : undefined;
      return { selection, policy };
    };
    const liveHub = new LiveStreamHub();
    yield* Effect.addFinalizer(() => Effect.sync(() => liveHub.closeAll()));
    yield* Effect.addFinalizer(() => Effect.sync(() => {
      // The desktop may have changed the policy since startup. Leave eligible
      // runs intact for the next Host's recovery pass only while it is enabled.
      const continueOnRestart = settings?.().continueThreadsAfterRestart ?? continueThreadsAfterRestart;
      if (!continueOnRestart) store.shutdownActiveRuns(now());
    }));
    // The session event pump cannot close its own scope while processing the terminal event.
    const idle = yield* Queue.unbounded<ThreadId>();
    // A successful conversation can reuse its session. Replace its expiry on
    // each completion; closeIdleSession still checks ownership under the lock.
    const expirations = yield* FiberMap.make<ThreadId>();
    const scheduleExpiry = yield* FiberMap.runtime(expirations)();
    const executor = yield* Effect.acquireRelease(
      Effect.sync(() => makeRunExecutor({
        store: { ...store, recordIntent(input) {
          if (!delegations.managedChild(input.threadId) &&
            authorizeThreadAccess.isCurrent?.(LOCAL_COMMAND_SCOPE, input.threadId) === false) return false;
          return store.recordIntent(input);
        } }, observeInsight: insights.observe, ...(mountSelector && { mountSelector }), delegations, now, resolveAdapter, resolveModel, liveHub,
        ...(measurement && { measurement }),
        onPendingRequestsChanged: id => {
          const parent = delegations.managedChild(id)?.parentThreadId;
          if (parent) Queue.offerUnsafe(wake, undefined);
          for (const notify of pendingListeners) {
            notify(id);
            if (parent) notify(parent);
          }
        },
        ...(resolveDriverDisplayName && { resolveDriverDisplayName }), isHostClosing: () => !accepting,
        onSessionClosed: threadId => {
          tryRecoverUnconfirmedWriters(threadId);
        },
        onSettled: (threadId, exitConfirmed, keepWarm) => {
          if (exitConfirmed !== false) clearUnconfirmedWriter(threadId);
          else tryRecoverUnconfirmedWriters(threadId);
          if (keepWarm) {
            scheduleExpiry(threadId, Effect.sleep("45 seconds").pipe(Effect.andThen(Queue.offer(idle, threadId))));
          } else Queue.offerUnsafe(idle, threadId);
          Queue.offerUnsafe(wake, undefined);
        },
      })),
      executor => Effect.orDie(executor.closeAll),
    );
    executorRef = executor;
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
        tryRecoverUnconfirmedWriters(threadId);
        Queue.offerUnsafe(idle, child.parentThreadId);
      }
    }, () => Queue.offerUnsafe(wake, undefined), { targetResolution: targetResolutionDeps });
    yield* Effect.tryPromise(() => delegationKernel.recover(blockedWorkspaces));
    function invalidateReads(ids: readonly ThreadId[]) {
      if (!ids.length) return;
      for (const notify of directReadInvalidations) notify(ids);
      if (!invalidationListeners.size) return;
      const affected = [...new Set([...ids, ...workspaceStore.branchChildren(ids)])];
      for (const notify of invalidationListeners) notify(affected);
    }
    async function finishDeletion(threadId: ThreadId, expectedThroughSeq?: number) {
      const ids = workspaceStore.prepareDelete(threadId, now(), expectedThroughSeq);
      if (!ids.length) return;
      invalidateReads(ids);
      await delegationKernel.cancelForThread(threadId, true);
      for (const id of ids) {
        if (id !== threadId) await Effect.runPromise(executor.closeSession(id));
      }
      await Effect.runPromise(executor.reclaimThread(threadId));
      for (const id of ids) {
        tryRecoverUnconfirmedWriters(id);
        if (executor.hasOpenSession(id) || [...unconfirmedWriteCwds.values()].some(owners => owners.has(id)))
          throw new RuntimeError("Workspace:Busy");
      }
      for (const id of ids) {
        await jobs.removeThread(id);
        await jobPreviews.removeThread(id);
        await attachments.removeThread(id);
      }
      workspaceStore.deleteThread(threadId);
      Queue.offerUnsafe(wake, undefined);
    }
    for (const id of workspaceStore.pendingDeletions()) {
      yield* Effect.tryPromise(() => finishDeletion(id)).pipe(
        Effect.catch(() => Effect.logError("会话清理未完成，已隔离，重启或再次删除时重试", { threadId: id })));
    }
    yield* Effect.tryPromise(() => attachments.sweep()).pipe(Effect.catch(() => Effect.logWarning("附件清扫未完成")));
    const activeStatuses = new Set<string>(DELEGATION_ACTIVE_STATUSES);
    const threadCountsBatch = (ids: readonly ThreadId[]) => {
      const result = new Map<ThreadId, { pendingRequestCount: number; activeDelegationCount: number }>();
      if (!ids.length) return result;
      const uniqueIds = [...new Set(ids)];
      const activeByParent = delegations.listActiveCountsByParents
        ? delegations.listActiveCountsByParents(uniqueIds)
        : undefined;
      if (activeByParent) {
        let childPendingCache: Map<string, ReturnType<typeof executor.listPendingRequests>> | undefined;
        const getChildPending = (childId: string) => {
          childPendingCache ??= new Map();
          let cached = childPendingCache.get(childId);
          if (!cached) {
            cached = executor.listPendingRequests(childId);
            childPendingCache.set(childId, cached);
          }
          return cached;
        };
        for (const id of uniqueIds) {
          let pendingRequestCount = executor.listPendingRequests(id).length;
          const entry = activeByParent.get(id);
          if (entry) {
            for (const blocked of entry.blockedAttempts) {
              const requests = getChildPending(blocked.childThreadId);
              for (let i = 0; i < requests.length; i++) {
                if (requests[i]!.attemptId === blocked.boundAttemptId) pendingRequestCount++;
              }
            }
          }
          result.set(id, { pendingRequestCount, activeDelegationCount: entry?.activeDelegationCount ?? 0 });
        }
        return result;
      }
      for (const id of uniqueIds) {
        let pendingRequestCount = executor.listPendingRequests(id).length;
        const active = new Set<string>();
        for (const row of delegations.listByParent(id)) {
          if (activeStatuses.has(row.status)) active.add(row.childThreadId);
          if (row.status === "blocked" && row.boundAttemptId) {
            pendingRequestCount += executor.listPendingRequests(row.childThreadId).filter(r => r.attemptId === row.boundAttemptId).length;
          }
        }
        result.set(id, { pendingRequestCount, activeDelegationCount: active.size });
      }
      return result;
    };
    const threadCounts = (id: ThreadId) => threadCountsBatch([id]).get(id)!;
    const threadRead = createThreadRead(readStore, executor.listPendingRequests, threadCounts, threadCountsBatch);
    const readReference = createReferenceReader(authorizeThreadAccess, readStore, workspaceStore, workspace.prepare);
    const requireOpen = () => {
      if (!accepting) throw new Error("Runtime host is closed");
    };
    async function verifyProviderAuthentication(instanceId: string) {
      const adapter = await Effect.runPromise(resolveAdapter(instanceId));
      if (!adapter.checkAuthentication) return;
      const authenticated = await Effect.runPromise(adapter.checkAuthentication().pipe(
        Effect.mapError(() => new RuntimeError("Runtime:ModelUnavailable", undefined, { reason: "probe_failed" })),
      ));
      if (!authenticated) throw new RuntimeError("Runtime:ModelUnavailable", undefined, { reason: "unauthenticated" });
    }
    const composerTarget = checkComposerTarget(workspaceStore, workspace.prepare, readStore, authorizeThreadAccess,
      resolveModel, targetResolutionDeps);
    async function validateExecutionMentions(
      mentions: readonly ExecutionMentionRef[] | undefined,
      projectId: string | null,
      parentThreadId?: string,
      admission = false,
    ): Promise<ExecutionMentionMarkerEntry[]> {
      if (!mentions?.length) return [];
      const seen = new Set<string>();
      const resolved: ExecutionMentionMarkerEntry[] = [];
      for (const ref of mentions) {
        if (ref.kind === "preset") {
          const key = `preset:${ref.presetId}`;
          if (seen.has(key)) continue;
          seen.add(key);
          const preset = presets.getExecutablePreset(ref.presetId, projectId);
          resolved.push({ kind: "preset", presetId: preset.id, label: preset.name });
        } else if (ref.kind === "crew") {
          const key = `crew:${ref.crewId}`;
          if (seen.has(key)) continue;
          seen.add(key);
          const crew = presets.crewForMention(ref.crewId, projectId);
          const expected = ref.expectedPresetIds;
          if (expected && (expected.length !== crew.presetIds.length || expected.some((id, i) => id !== crew.presetIds[i]))) {
            throw new ExecutionPresetError("conflict", "Crew:InvalidMembers", `Crew“${crew.name}”的成员已变化，请重新选择后发送。`);
          }
          if (crew.missingMembers) {
            throw new ExecutionPresetError("conflict", "Crew:InvalidMembers", `Crew“${crew.name}”包含已失效的预设引用，请先修复或改选有效预设。`);
          }
          resolved.push({ kind: "crew", crewId: crew.id, label: crew.name, presetIds: [...crew.presetIds] });
        } else if (ref.kind === "child_thread") {
          if (!parentThreadId) {
            throw new ExecutionPresetError("bad_request", "Runtime:PolicyNotAllowed", "新建主线程不能引用已有子成员。");
          }
          const key = `child_thread:${ref.childThreadId}`;
          if (seen.has(key)) continue;
          seen.add(key);
          const directory = await orchestrationFacade.listMembers(parentThreadId, {
            childThreadId: ref.childThreadId,
            includeTerminal: true,
          });
          const member = directory.members.find(item => item.childThreadId === ref.childThreadId);
          const reusable = !!member && (member.reuse.canFollowUp || member.reuse.reasonCode === "target_unavailable");
          if (!reusable) {
            throw new ExecutionPresetError(
              "conflict",
              "Runtime:PolicyNotAllowed",
              member?.reuse.reasonMessage ?? "所选子成员当前不可续问。",
            );
          }
          resolved.push({ kind: "child_thread", childThreadId: member.childThreadId, label: member.displayName });
        } else {
          const key = `target:${executionTargetKey(ref.target)}`;
          if (seen.has(key)) continue;
          seen.add(key);
          const resolvedTarget = admission ? await selectForAdmission(ref.target) : (await resolveModel(ref.target)).selection;
          const snapshots = cachedSnapshots && await Effect.runPromise(cachedSnapshots);
          const providerName = snapshots?.find(item => item.instanceId === resolvedTarget.instanceId)?.displayName ?? resolvedTarget.instanceId;
          resolved.push({ kind: "target", target: ref.target, label: `${providerName} / ${resolvedTarget.model}` });
        }
      }
      return resolved;
    }
    function selectedSkills(fragments: SendCommandInput["promptFragments"]) {
      return fragments?.flatMap(f => f.kind === "skill" && f.path ? [{ name: f.name, path: f.path }] : []);
    }
    async function verifySelection(fragments: SendCommandInput["promptFragments"], cwd: string, instanceId: string) {
      const requested = fragments?.flatMap(fragment => fragment.kind === "skill" ? [{
        name: fragment.name, source: "explicit" as const,
        ...(fragment.path && { path: fragment.path, ...(isInsideRoot(cwd, fragment.path) && { scope: "project" }) }),
      }] : []);
      if (!requested?.length) return;
      const { instance, snapshot } = await composer(instanceId);
      const { issues } = await verifyDriverSkills({ canonicalCwd: cwd, requested, mode: "thread", instanceId, instance, snapshot });
      // An unpinned legacy $skill token is resolved by the driver. A failed
      // catalog read still blocks it; a successful read need not resolve it here.
      const pinned = new Set(requested.filter(skill => skill.path).map(skill => skill.name));
      const blockers = issues.filter(issue => issue.code === "skill_unreadable" || pinned.has(issue.item));
      if (blockers.length) throw new ExecutionPresetError("conflict", "Runtime:TargetBlocked",
        blockers.map(issue => issue.message).join("; "));
    }
    async function selectForAdmission(requested: ModelSelection | undefined, policy?: RequestedPolicy): Promise<ModelSelection> {
      // Only the registry owns implicit driver/model selection. On cold start with no
      // configured default, it may need the initial snapshot to pin a concrete target.
      if (!requested) return (await resolveModel(undefined, policy?.interactionMode)).selection;
      const configured = settings?.().providerInstances?.[requested.instanceId];
      if (configured?.enabled === false) throw new RuntimeError("Runtime:ModelUnavailable", undefined, { reason: "disabled" });
      if (new Set(requested.options?.map(option => option.id)).size !== (requested.options?.length ?? 0))
        throw new RuntimeError("Runtime:ModelUnavailable", undefined, { reason: "invalid_model_options" });
      const snapshots = cachedSnapshots && await Effect.runPromise(cachedSnapshots);
      const snapshot = snapshots?.find(item => item.instanceId === requested.instanceId);
      if (snapshots && !snapshot) throw new RuntimeError("Runtime:ModelUnavailable", undefined, { reason: "instance_not_found" });
      if (!snapshot) return requested;
      const unavailable = snapshotExecutionReason(snapshot);
      // An unchecked snapshot is not an execution grant or proof that a model is missing.
      if (snapshot.enabled && snapshot.status === "warning" && snapshot.auth.status === "unknown" && !snapshot.installed)
        return requested;
      const model = snapshot.models.find(item => item.slug === requested.model);
      if (unavailable) throw new RuntimeError("Runtime:ModelUnavailable", undefined, { reason: unavailable });
      if (!model) throw new RuntimeError("Runtime:ModelUnavailable", undefined, { reason: "model_not_found" });
      if (!model.optionsPending && findInvalidModelOption(model, requested.options))
        throw new RuntimeError("Runtime:ModelUnavailable", undefined, { reason: "invalid_model_options" });
      if (policy?.runtimeMode && snapshot.supportedRuntimeModes && !snapshot.supportedRuntimeModes.includes(policy.runtimeMode))
        throw new RuntimeError("Runtime:PolicyNotAllowed", undefined, { reason: "unsupported_runtime_mode" });
      return model.optionsPending ? requested : normalizeModelSelection(requested, model);
    }
    function validateMentionIntent(command: SendCommandInput) {
      // Receipt lookup precedes prepare: an unpinned legacy retry can only replay an accepted command.
      if (command.intent === "retry" && command.executionMentions?.some(ref => ref.kind === "crew" && !ref.expectedPresetIds?.length)) {
        throw new ExecutionPresetError("conflict", "Crew:InvalidMembers", "无法确认原 Crew 成员，请重新选择后发送。");
      }
    }
    function checkCurrentCommandAccess(command: Pick<SendCommandInput, "scope" | "threadId" | "references">) {
      if (authorizeThreadAccess.isCurrent && [command.threadId, ...(command.references?.map(ref => ref.threadId) ?? [])]
        .some(id => !authorizeThreadAccess.isCurrent!(command.scope, id))) throw new RuntimeError("Thread:NotFound");
    }
    async function prepareAdmission(
      command: SendCommandInput & { readonly mainPresetId?: string },
      checkedBinding: WorkspaceBinding,
      launch = false,
    ) {
      validateMentionIntent(command);
      await authorizeReferences(command, authorizeThreadAccess);
      const { binding, project, slot } = checkedBinding;
      if (binding.projectId !== null &&
        (!project || project.status !== "active" || (binding.worktreeId !== null && slot?.projectId !== project.id)))
        throw new RuntimeError("Runtime:WorktreeUnavailable");
      const preset = command.mainPresetId ? presets.getExecutablePreset(command.mainPresetId, binding.projectId) : undefined;
      const runtimeMode = command.policy?.runtimeMode ?? preset?.runtimeMode ?? THREAD_RUNTIME_MODE;
      if ((slot?.readonly && runtimeMode !== "read-only") || isRuntimeModeAbove(runtimeMode, preset?.runtimeMode ?? undefined))
        throw new RuntimeError("Runtime:PolicyNotAllowed", undefined, { reason: "runtime_mode_exceeds_ceiling" });
      const policy = { runtimeMode, interactionMode: command.policy?.interactionMode ?? "default" } as const;
      const merged = preset ? mergeSelectionInputs(command.selection && { selection: command.selection }, preset, preset.selection) : undefined;
      if (merged?.duplicateOptionIds.length) throw new RuntimeError("Runtime:ModelUnavailable", undefined, { reason: "invalid_model_options" });
      const candidate = merged?.selection;
      const requested = candidate?.model ? { ...candidate, model: candidate.model } : command.selection;
      const selection = await measureRuntime("resolve_model", () => selectForAdmission(requested ?? command.selection ??
        (binding.projectId ? settings?.().projectOverrides?.[binding.projectId]?.defaultModelSelection : undefined) ??
        settings?.().defaultModelSelection ?? undefined, policy));
      const modeOverride = runtimeModeOverride(selection.options);
      if (modeOverride) throw new RuntimeError("Runtime:PolicyNotAllowed", undefined, { reason: "invalid_model_options" });
      const executionMentions = await validateExecutionMentions(command.executionMentions, binding.projectId,
        launch ? undefined : command.threadId, true);
      const mainPreset: ResolvedExecutionMetadata["mainPreset"] = preset && {
        preset: { presetId: preset.id, presetName: preset.name, presetUpdatedAt: preset.updatedAt,
          ...(preset.runtimeMode !== undefined && { runtimeMode: preset.runtimeMode }) },
        ...(preset.skills?.length && { skills: preset.skills }),
        ...(preset.refs?.length && { refs: preset.refs }),
        ...(preset.prompt && { prompt: preset.prompt }),
      };
      return {
        checkedBinding, selection, policy,
        resolvedExecution: { executionMentions, ...(mainPreset && { mainPreset }) },
      };
    }
    async function prepare(command: SendCommandInput, checkedBinding: WorkspaceBinding,
      options?: { mainPreset?: ResolvedExecutionMetadata["mainPreset"]; isolated?: boolean; checkAuthentication?: true }) {
      validateMentionIntent(command);
      await authorizeReferences(command, authorizeThreadAccess);
      const managed = delegations.managedChild(command.threadId);
      const { binding } = checkedBinding;
      const resolvedModel = await measureRuntime("resolve_model", () => resolveModel(
        command.selection ?? (binding.projectId ? settings?.().projectOverrides?.[binding.projectId]?.defaultModelSelection : null) ?? undefined,
        command.policy?.interactionMode,
      ));
      const selection = resolvedModel.selection;
      const policy = resolveExecutionPolicy({
        requestedMode: command.policy?.runtimeMode, requestedInteraction: command.policy?.interactionMode,
        ...(managed ? { hostCeiling: command.policy?.runtimeMode ?? managed.context.policy.runtimeMode }
          : options?.mainPreset?.preset.runtimeMode && { hostCeiling: options.mainPreset.preset.runtimeMode }),
        supportedModes: resolvedModel.supportedRuntimeModes, selectedOptions: selection.options, slotReadonly: checkedBinding.slot?.readonly === true,
      });
      const checkout = await measureRuntime("prepare_workspace", () => workspace.prepare(checkedBinding, policy.runtimeMode));
      const cwd = binding.projectId === null ? await resolveScratchDirectory(policy.runtimeMode) : checkout?.root;
      if (!cwd) throw new RuntimeError("Runtime:WorktreeUnavailable");

      const sourceRoot = options?.isolated ? checkedBinding.project?.workspaceRoot : undefined;
      const files = sourceRoot ? command.promptFragments?.flatMap(fragment => fragment.kind === "file" ? [fragment.path] : []) : undefined;
      if (files?.length) {
        const checked = await verifyWorkspaceFiles(cwd, files);
        const invalid = checked.results.find(item => !item.ok);
        if (invalid) throw new ExecutionPresetError("conflict", "Runtime:TargetBlocked",
          `隔离工作树无法读取 @${invalid.file}，请确认文件已提交到起点分支，或改用已有目录。`);
      }
      const promptFragments = sourceRoot ? command.promptFragments?.map(fragment => {
        if (fragment.kind !== "skill" || !fragment.path || !isInsideRoot(sourceRoot, fragment.path)) return fragment;
        return { ...fragment, path: resolve(cwd, relative(sourceRoot, fragment.path)) };
      }) : undefined;
      await verifySelection(promptFragments ?? command.promptFragments, cwd, selection.instanceId);
      await verifyMainPreset(options?.mainPreset, cwd, selection.instanceId);
      if (options?.checkAuthentication) await verifyProviderAuthentication(selection.instanceId);
      const executionMentions = await validateExecutionMentions(command.executionMentions, binding.projectId, command.threadId);
      const firstContext: FirstExecutionContext = binding.projectId === null
        ? { ...binding, selection, checkout: null, policy: { ...policy, cwd } }
        : { ...binding, selection, checkout: checkout!, policy: { ...policy, cwd } };
      return {
        checkedBinding, firstContext,
        ...(promptFragments && { promptFragments }),
        resolvedExecution: { executionMentions, ...(options?.mainPreset && { mainPreset: options.mainPreset }) },
      };
    }
    async function verifyMainPreset(preset: ResolvedExecutionMetadata["mainPreset"], cwd: string, instanceId: string) {
      if (!preset) return;
      const { skills, refs, prompt } = preset;
      const requested = buildRequestedSkills(undefined, skills, [prompt]);
      const refCheck = await verifyWorkspaceRefs(cwd, buildRequestedRefs(undefined, refs));
      const issues = [...refCheck.issues];
      if (requested.length) {
        const { instance, snapshot } = await composer(instanceId);
        const checked = await verifyDriverSkills({ canonicalCwd: cwd, mode: "thread", requested, instance, snapshot, instanceId });
        issues.push(...checked.issues);
      }
      if (issues.length) throw new ExecutionPresetError("conflict", "Runtime:TargetBlocked", issues.map(issue => issue.message).join("; "));
    }
    async function deliverSteer(id: string, runId: string, prompt: string, signal?: AbortSignal, refs?: SendCommandInput["attachments"], fragments?: SendCommandInput["promptFragments"]) {
      try {
        try { await executor.steer(runId, prompt, signal, resolveRefs(refs), selectedSkills(fragments)); }
        catch (error) {
          await Effect.runPromise(storeOperation(() => store.finishSteer(id, error instanceof RuntimeError && error.code === "Runtime:OutcomeUnknown" ? "unknown"
            : error instanceof RuntimeError && error.code === "Runtime:SteerUnavailable" ? "unavailable" : false, now())));
          throw error;
        }
        await Effect.runPromise(storeOperation(() => store.finishSteer(id, true, now())));
      } finally {
        if (accepting) Queue.offerUnsafe(wake, undefined);
      }
    }
    type PreparedSend = Awaited<ReturnType<typeof prepare>> & {
      followUp?: NonNullable<Parameters<typeof commands.accept>[0]["followUp"]>;
    };
    const canAutoSteer = (command: SendCommandInput) =>
      !command.executionMentions?.length && command.collaborationEnabled === undefined &&
      !command.references?.length && !command.promptFragments?.some(fragment => fragment.kind === "citation") && canSteerPrompt(command.prompt, command.deliveryMode);
    const inFlightSteers = new Map<string, Promise<AcceptSendResult>>();
    const makeSend = (
      prepareManaged?: (command: SendCommandInput) => Promise<PreparedSend>,
      recheck?: (input: Parameters<typeof commands.accept>[0]) => void,
    ) => createSendMessageUseCase({ admitInOrder, claim: attachments.claim.bind(attachments), hasPendingRequests: id => executor.listPendingRequests(id).length > 0, now, authorizeThreadAccess,
      deliverSteer, inFlightSteers,
      retryAccepted: (threadId, inputId) => { retryInputs.set(threadId, inputId); },
      prepare: async command => {
        const end = begin({ source: "runtime", stage: "prepare" }, { threadId: command.threadId, commandId: command.commandId, operation: "send" });
        try {
          if (prepareManaged) return await prepareManaged(command);
          const binding = workspaceStore.readBinding(command.threadId, "send");
          const admitted = await prepareAdmission(command, binding);
          if (canAutoSteer(command) && executor.steerTarget(command.threadId, admitted.selection, command.expectedRunId)) {
            const checked = await prepare({ ...command, selection: admitted.selection, policy: admitted.policy }, binding);
            return checked;
          }
          return admitted;
        } finally { end(); }
      }, prepareRun: (command, admitted) => prepare({ ...command, selection: admitted.selection, policy: admitted.policy }, admitted.checkedBinding),
      store: {
      lookup: key => { requireOpen(); return commands.lookup(key); },
      accept: input => {
        requireOpen();
        const { command } = input;
        checkCurrentCommandAccess(command);
        const steerContext = "firstContext" in input ? input.firstContext : undefined;
        const target = steerContext && canAutoSteer(command)
          ? executor.steerTarget(command.threadId, steerContext.selection, command.expectedRunId) : undefined;
        recheck?.(input);
        return commands.accept({ ...input, ...(target && { steerRunId: target }) });
      },
    } });
    const titles = createThreadTitles(commands, composer, now);
    yield* Effect.addFinalizer(() => Effect.sync(titles.close));
    const launch = createLaunchThreadUseCase({ isolate: (projectId, base) => workspace.isolate(projectId, base, { forLaunch: true }), claim: attachments.claim.bind(attachments), now, authorizeThreadAccess, prepare: async (command, isolated) => {
      return measureLaunchPhase("prepare", { threadId: command.threadId, commandId: command.commandId, operation: "launch" },
        async () => {
          const admitted = await prepareAdmission(command, workspaceStore.resolveBinding(command.binding), true);
          return prepare({ ...command, selection: admitted.selection, policy: admitted.policy }, admitted.checkedBinding,
            { isolated, mainPreset: admitted.resolvedExecution.mainPreset });
        });
    }, store: {
      replayLaunch: (key, fingerprint) => { requireOpen(); return commands.replayLaunch(key, fingerprint); },
      acceptLaunch: input => {
        requireOpen();
        checkCurrentCommandAccess(input.command);
        return commands.acceptLaunch(input);
      },
    } });
    const send = makeSend();
    let mountsReady = !mountSelector;
    if (mountSelector) yield* Effect.forkScoped(Effect.gen(function* () {
      yield* mountSelector;
      mountsReady = true;
      Queue.offerUnsafe(wake, undefined);
    }));

    // Only bypass the unpublished endpoint for drivers known not to use MCP.
    // Probe outside SQLite transactions; never retain a preflight across publication.
    type InstanceId = FirstExecutionContext["selection"]["instanceId"];
    const withoutMount = new Map<InstanceId, boolean>();
    const skipThreads = new Set<ThreadId>();
    const preflighting = new Set<ThreadId>();
    const retryInputs = new Map<ThreadId, string>();
    const checkDriver = (id: InstanceId) => Effect.gen(function* () {
      if (mountsReady || withoutMount.has(id)) return;
      const bypass = yield* resolveAdapter(id).pipe(
        Effect.flatMap(adapter => adapter.getCapabilities()),
        Effect.map(capabilities => !isMcpReachable(capabilities)),
        Effect.catch(() => Effect.succeed(false)),
      );
      withoutMount.set(id, bypass);
    });
    const canClaim = (context: FirstExecutionContext) => mountsReady || withoutMount.get(context.selection.instanceId) === true;
    const nextClaim = Effect.gen(function* () {
      const unknown = new Set<InstanceId>();
      const ready = yield* checkoutGate.withPermit(storeOperation(() => store.claimNext(now(), { isWriterBlockedForCwd, canClaim(context) {
        const id = context.selection.instanceId;
        if (!mountsReady && !withoutMount.has(id)) unknown.add(id);
        return canClaim(context);
      } })));
      if (!ready) for (const id of unknown) yield* checkDriver(id);
      return { ready, checkedMount: !ready && unknown.size > 0 };
    });
    type QueueHead = NonNullable<ReturnType<typeof store.nextInput>>;
    function preflight(head: QueueHead, retryOnly: boolean) {
      const { threadId, id: inputId } = head;
      return measureRun(measurement, "preflight", { threadId, inputId }, Effect.gen(function* () {
        const command = { scope: LOCAL_COMMAND_SCOPE, commandId: inputId, threadId, prompt: head.prompt,
          ...(head.promptFragments && { promptFragments: head.promptFragments }),
          ...(head.executionMentions && { executionMentions: head.executionMentions.map(entry => entry.kind === "crew"
            ? { kind: "crew" as const, crewId: entry.crewId, ...(entry.presetIds && { expectedPresetIds: entry.presetIds }) }
            : toExecutionMentionRef(entry)) }),
        };
        const ordinary = head.sourceKind === "user" && !delegations.managedChild(threadId);
        const prepared = yield* Effect.exit(Effect.gen(function* () {
          if (head.sourceKind === "user" && !head.selection)
            return yield* Effect.fail(new RuntimeError("Runtime:ModelUnavailable"));
          if (ordinary) yield* Effect.promise(() => authorizeLocalRead(threadId));
          const binding = yield* storeOperation(() => workspaceStore.readBinding(threadId));
          // Delegation callbacks intentionally follow the current target. User inputs stay pinned.
          const effective = head.sourceKind === "delegation_result"
            ? resolveEffectiveThreadContext(threadId, head.selection ?? undefined, head.policy ?? undefined)
            : { selection: head.selection ?? undefined, policy: head.policy ?? undefined };
          return yield* Effect.promise(async () => {
            const target = await prepare({ ...command,
              ...(effective.selection && { selection: effective.selection }),
              ...(effective.policy && { policy: effective.policy }),
            }, binding, { mainPreset: head.mainPreset ?? undefined });
            if (ordinary) {
              await authorizeThreadAccess(command.scope, threadId);
            }
            return target;
          });
        }));
        if (prepared._tag === "Failure" && Cause.hasInterruptsOnly(prepared.cause))
          return yield* Effect.failCause(prepared.cause);
        if (prepared._tag === "Success" && !mountsReady) {
          const context = prepared.value.firstContext;
          yield* checkDriver(context.selection.instanceId);
          if (!canClaim(context)) {
            skipThreads.add(threadId);
            return null;
          }
        }
        if (retryOnly && retryInputs.get(threadId) === inputId) retryInputs.delete(threadId);
        return yield* checkoutGate.withPermit(storeOperation(() => {
          const error = prepared._tag === "Failure" ? Cause.squash(prepared.cause) : undefined;
          const result = prepared._tag === "Success" ? {
            firstContext: prepared.value.firstContext, binding: prepared.value.checkedBinding,
          } : { error: error instanceof ExecutionPresetError
            ? { message: error.message, code: rejectionCode(error) }
            : toErrorInfo(error) };
          try { if (ordinary) checkCurrentCommandAccess(command); }
          catch { return store.finishPreflight(head, { error: { code: "Thread:NotFound", message: "线程访问权限已撤销。" } },
            now(), false, { retryOnly }); }
          return store.finishPreflight(head, result, now(), executor.listPendingRequests(threadId).length > 0,
            { isWriterBlockedForCwd, retryOnly });
        }));
      }));
    }
    type Claim = NonNullable<ReturnType<typeof store.claimNext>>;
    function dispatch(claim: Claim, recheck: boolean) {
      const context = claim.firstContext;
      const links = { threadId: claim.threadId, inputId: claim.inputId, runId: claim.runId };
      return Effect.gen(function* () {
        yield* FiberMap.remove(expirations, claim.threadId);
        measurement?.observe({ source: "runtime", stage: "scheduled" }, links);
        {
          const current = yield* storeOperation(() => workspaceStore.readBinding(claim.threadId));
          if (current.binding.projectId !== context.projectId || current.binding.worktreeId !== context.worktreeId)
            throw new RuntimeError("Runtime:ThreadBindingChanged");
          if (current.slot?.readonly && context.policy.runtimeMode !== "read-only")
            throw new RuntimeError("Runtime:PolicyNotAllowed");
          if (context.projectId !== null && (current.slot?.checkoutPath ?? current.project?.workspaceRoot) !== context.checkout?.root)
            throw new RuntimeError("Runtime:ThreadBindingChanged");
          if (recheck) {
            if (context.projectId === null) yield* Effect.promise(() => resolveScratchDirectory(context.policy.runtimeMode, context.policy.cwd));
            else yield* Effect.promise(() => workspace.recheck(context));
          }
        }
        if (context.policy.runtimeMode !== "read-only" && isWriterBlockedForCwd(context.policy.cwd)) {
          throw new RuntimeError("Workspace:Busy", "原写者退出状态未确认，已阻止并发写入。");
        }
        const ledgerRead = measurement?.begin({ source: "runtime", stage: "ledger" }, links);
        const threadSnapshot = yield* storeOperation(() => readStore.snapshot(claim.threadId));
        const hasPriorAttempts = threadSnapshot?.attempts.some(a => a.runId !== claim.runId) === true;
        const threadLedger = hasPriorAttempts
          ? yield* storeOperation(() => readStore.history.continuityLedger?.(claim.threadId) ?? null)
          : null;
        const delegationSnapshot = yield* storeOperation(() =>
          delegations.getAdoptionSnapshot?.(claim.runId, claim.inputId) ?? null);
        ledgerRead?.();
        const savedProviderThreadId = threadSnapshot?.bindings.find(
          binding => binding.instanceId === context.selection.instanceId,
        )?.providerThreadId;
        const boundAttempts = threadSnapshot?.attempts.filter(attempt =>
          attempt.instanceId === context.selection.instanceId && attempt.providerThreadId === savedProviderThreadId);
        const previous = boundAttempts?.at(-1);
        const previousContext = previous && threadSnapshot?.runs.find(run => run.id === previous.runId)?.firstContext;
        // thread/start can allocate an ID before the first turn persists a rollout.
        // A fork already has inherited history even without a local turn.
        const emptyBinding = boundAttempts?.length && !threadSnapshot?.systemMarkers?.some(entry => entry.marker.markerKind === "branchOrigin") &&
          boundAttempts.every(attempt => attempt.native.kind === "unobserved" &&
            (attempt.dispatch.kind === "notSent" || attempt.dispatch.kind === "rejected"));
        if (emptyBinding) yield* executor.closeIdleSession(claim.threadId);
        // Native sessions may persist cwd. On a checkout change, keep historical IDs and seed a new session from the Host ledger.
        const providerThreadId = emptyBinding || (previousContext && previousContext.policy.cwd !== context.policy.cwd)
          ? undefined : savedProviderThreadId;
        const continuityPlan = yield* measureRun(measurement, "context", links, storeOperation(() => buildContinuityPlan({
          snapshot: threadSnapshot,
          ledger: threadLedger,
          currentRunId: claim.runId,
          currentInputId: claim.inputId,
          context,
          ...(providerThreadId !== undefined && { targetProviderThreadId: providerThreadId }),
          loadMaterial: () => {
            const isManagedChild = !!delegations.managedChild(claim.threadId);
            return {
              board: board.view(claim.threadId),
              pendingRequests: executor.listPendingRequests(claim.threadId),
              ...(!isManagedChild && {
                collaborationRecords: delegations.listByParent(claim.threadId).filter(record =>
                  threadSnapshot?.runs.some(run => run.id === record.parentRunId)),
                listPendingRequests: executor.listPendingRequests,
              }),
            };
          },
        })));
        const blocks = Effect.promise(async signal => [
          ...(await referenceBlocks(claim, readReference, readStore, signal)),
          ...(continuityPlan?.block ? [continuityPlan.block] : []),
          ...executionContextBlocks(threadSnapshot, delegationSnapshot, claim.inputId, claim.runId, () =>
            threadSnapshot?.thread.collaborationEnabled && threadSnapshot.thread.parentThreadId === null
              ? presets.routingHint(context.projectId) : null),
        ]);
        const skills = selectedSkills(threadSnapshot?.inputs?.find(item => item.id === claim.inputId)?.promptFragments);
        if (claim.originalResume) {
          const parentId = threadSnapshot?.thread.parentThreadId;
          yield* Effect.promise(() => authorizeLocalRead(claim.threadId, ...(parentId ? [parentId] : [])));
          if (executor.listPendingRequests(claim.threadId).length)
            throw new RuntimeError("Runtime:PendingRequestBlocksAction");
        }
        const userInput = threadSnapshot?.inputs?.find(input => input.id === claim.inputId && input.sourceKind === "user");
        if (userInput && !threadSnapshot?.thread.readOnly) {
          yield* Effect.promise(() => authorizeLocalRead(claim.threadId));
        }
        yield* executor.dispatchClaimed(
          { ...claim, ...(skills?.length && { skills }), blocks, ...(continuityPlan && { continuity: continuityPlan.continuity }) },
          providerThreadId,
          resolveRefs(claim.attachmentRefs),
        );
        if (userInput && currentLocalRead(claim.threadId)) {
          try { titles.start(userInput, context.selection); }
          catch { console.warn("thread_title", "preparation_failed"); }
        }
      }).pipe(Effect.catchCause(cause => Effect.gen(function* () {
        if (Cause.hasInterruptsOnly(cause)) return yield* Effect.failCause(cause);
        const error = Cause.squash(cause);
        measurement?.observe({ source: "runtime", stage: "dispatch_failed" }, { ...links, reason: rejectionCode(error) });
        const info = toErrorInfo(error);
        yield* Effect.logError("派发失败", { runId: claim.runId, code: info.code, params: info.params });
        yield* storeOperation(() => store.failPreparation({ runId: claim.runId, at: now(), error: info }));
        Queue.offerUnsafe(idle, claim.threadId);
      })), Effect.ensuring(Effect.sync(() => Queue.offerUnsafe(wake, undefined))));
    }
    Queue.offerUnsafe(wake, undefined);
    yield* Effect.gen(function* () {
      yield* Queue.take(wake);
      skipThreads.clear();
      withoutMount.clear();
      while (accepting) {
        const { ready, checkedMount } = yield* nextClaim;
        if (ready) {
          yield* Effect.forkScoped(dispatch(ready, true));
          continue;
        }
        if (checkedMount) continue;
        const excluded = new Set([...skipThreads, ...preflighting]);
        let retry: QueueHead | null = null;
        for (const [threadId, inputId] of retryInputs) {
          if (excluded.has(threadId)) continue;
          const head = yield* storeOperation(() => store.nextInput(undefined, threadId));
          if (head?.id === inputId) { retry = head; break; }
          retryInputs.delete(threadId);
        }
        const head = retry ?? (yield* storeOperation(() => store.nextInput(excluded)));
        if (!head) break;
        preflighting.add(head.threadId);
        yield* Effect.forkScoped(preflight(head, retry !== null).pipe(
          Effect.flatMap(claim => claim ? dispatch(claim, false) : Effect.void),
          Effect.catchCause(cause => Cause.hasInterruptsOnly(cause) ? Effect.failCause(cause) :
            Effect.logError("消费队首失败", cause).pipe(Effect.andThen(Effect.sleep("1 second")))),
          Effect.ensuring(Effect.sync(() => {
            preflighting.delete(head.threadId);
            if (!skipThreads.has(head.threadId)) Queue.offerUnsafe(wake, undefined);
          })),
        ));
      }
    }).pipe(Effect.catchCause(cause => Cause.hasInterruptsOnly(cause) ? Effect.failCause(cause) :
      Effect.logError("消费队列失败", cause).pipe(Effect.andThen(Effect.sleep("1 second")),
        Effect.andThen(Effect.sync(() => Queue.offerUnsafe(wake, undefined))))), Effect.forever, Effect.forkScoped);
    yield* Effect.addFinalizer(() => Effect.sync(() => { accepting = false; }));
    async function checkLocalRead(...ids: ThreadId[]) {
      requireOpen();
      const subjects = new Set(ids);
      try {
        for (const id of subjects) await authorizeThreadAccess(LOCAL_COMMAND_SCOPE, id);
        for (const id of subjects) {
          if (readStore.records?.blocked(id) ||
              (authorizeThreadAccess.isCurrent && !authorizeThreadAccess.isCurrent(LOCAL_COMMAND_SCOPE, id)))
            throw new RuntimeError("Thread:NotFound");
        }
      } catch {
        throw new RuntimeError("Thread:NotFound");
      }
      requireOpen();
    }
    function currentLocalRead(id: ThreadId) {
      try {
        return !readStore.records?.blocked(id) &&
          (authorizeThreadAccess.isCurrent?.(LOCAL_COMMAND_SCOPE, id) ?? true);
      } catch { return false; }
    }
    async function authorizeLocalRead(...ids: ThreadId[]) {
      try { await checkLocalRead(...ids); }
      catch (cause) {
        // Invalidate active readers even when an earlier authorization is still in transit.
        // Mixed index projections call checkLocalRead directly to avoid recursive refreshes.
        if (ids.length === 1) invalidateReads(ids);
        throw cause;
      }
    }
    async function gitVerificationContext(ids: GitVerificationScope) {
      await authorizeLocalRead(ids.threadId);
      const owner = readStore.gitRefVerification?.context(ids);
      if (!owner) throw new RuntimeError("Run:NotFound");
      const binding = workspaceStore.readBinding(ids.threadId);
      const { projectId, worktreeId, checkout: original } = owner.context;
      if (projectId === null || !original?.branch || !binding.project?.repositoryIdentity ||
          binding.binding.projectId !== projectId || binding.binding.worktreeId !== worktreeId)
        throw new RuntimeError("Runtime:WorktreeUnavailable");
      const current = await workspace.prepare(binding, "read-only");
      if (!current?.head || current.root !== original.root || current.branch !== original.branch)
        throw new RuntimeError("Runtime:WorktreeUnavailable");
      const prepared = await prepareGitRefVerification(owner.scope, current.root,
        binding.project.repositoryIdentity, current.branch, current.head);
      await authorizeLocalRead(ids.threadId);
      return { scope: owner.scope, prepared };
    }
    async function readableIds(ids: readonly ThreadId[]) {
      const allowed = new Set<ThreadId>();
      for (const id of new Set(ids)) {
        try { await checkLocalRead(id); allowed.add(id); }
        catch { /* Omit inaccessible objects from mixed projections. */ }
      }
      if (authorizeThreadAccess.isCurrent) {
        for (const id of allowed) {
          try {
            if (authorizeThreadAccess.isCurrent(LOCAL_COMMAND_SCOPE, id) !== true) allowed.delete(id);
          } catch { allowed.delete(id); }
        }
      }
      return allowed;
    }
    async function authorizeMutation(threadId: ThreadId) {
      requireOpen();
      await authorizeThreadAccess(LOCAL_COMMAND_SCOPE, threadId);
      requireOpen();
    }
    async function importRoot(projectId: string) {
      requireOpen();
      const checked = workspaceStore.resolveBinding({ projectId, worktreeId: null });
      const checkout = await workspace.prepare(checked, "read-only");
      if (!checkout) throw new RuntimeError("Runtime:WorktreeUnavailable");
      return checkout.root;
    }
    async function localSessions(projectId: string) {
      const root = await importRoot(projectId);
      const imports = readStore.imports;
      if (!imports || !cachedSnapshots) throw new RuntimeError("Runtime:ModelUnavailable");
      const rows = [];
      for (const { enabled, instanceId } of await Effect.runPromise(cachedSnapshots)) {
        if (!enabled) continue;
        const adapter = await Effect.runPromise(resolveAdapter(instanceId));
        for (const item of adapter.localSessions?.(root) ?? []) {
          const state = imports.disposition({ instanceId, providerThreadId: item.providerThreadId });
          if (state !== "hidden" && acceptsBinding(adapter, "", item.providerThreadId))
            rows.push({ ...item, instanceId, imported: state === "imported" });
        }
      }
      const batches = imports.projectBatches(projectId);
      const allowed = await readableIds(batches.map(batch => batch.threadId));
      if (root !== await importRoot(projectId)) throw new RuntimeError("Runtime:WorktreeUnavailable");
      return { sessions: rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
        batches: batches.filter(batch => allowed.has(batch.threadId)) };
    }
    async function importSession(projectId: string, binding: { instanceId: string; providerThreadId: string }) {
      const root = await importRoot(projectId);
      const { instanceId, providerThreadId } = binding;
      const adapter = await Effect.runPromise(resolveAdapter(instanceId));
      const item = adapter.localSessions?.(root).find(row => row.providerThreadId === providerThreadId);
      const threadId = "import-" + randomUUID();
      if (!item || !adapter.readLocalHistory || !acceptsBinding(adapter, threadId, providerThreadId) ||
          readStore.imports?.disposition(binding) !== "available") throw new RuntimeError("Thread:NotFound");
      const snapshot = await Effect.runPromise(adapter.readLocalHistory(root)({
        threadId, providerThreadId, purpose: "import", expectedCwd: root,
      }).pipe(Effect.timeout("15 seconds")));
      if (!snapshot || snapshot.threadId !== threadId || root !== await importRoot(projectId) ||
          adapter !== await Effect.runPromise(resolveAdapter(instanceId)) || !acceptsBinding(adapter, threadId, providerThreadId))
        throw new RuntimeError("Thread:NotFound");
      return readStore.imports.saveExternal(projectId, root, binding, item.title, snapshot);
    }
    const importer = readStore.imports && createHistoryImporter(readStore.imports, readImportHistory, id => {
      const instances = settings?.().providerInstances;
      return !instances || !Object.keys(instances).length || instances[id]?.enabled === true;
    }, async id => {
      try {
        await authorizeMutation(id);
        if (authorizeThreadAccess.isCurrent && !authorizeThreadAccess.isCurrent(LOCAL_COMMAND_SCOPE, id))
          throw new RuntimeError("Thread:NotFound");
      } catch { throw new RuntimeError("Thread:NotFound"); }
    });
    if (importer) {
      yield* Effect.addFinalizer(() => Effect.sync(importer.close));
      yield* Effect.promise(importer.resume).pipe(Effect.forkScoped);
    }
    async function closeIdleSession(threadId: ThreadId) {
      await Effect.runPromise(executor.closeIdleSession(threadId)).catch(error =>
        Effect.runPromise(Effect.logError("Could not close the idle thread session", { threadId, error })));
    }
    async function createFork(threadId: string, runId: string, targetThreadId: string) {
      const source = readStore.snapshot(threadId);
      if (!source) throw new RuntimeError("Thread:NotFound");
      if (source.thread.readOnly) throw new RuntimeError("Thread:ReadOnly");
      const binding = workspaceStore.readBinding(threadId, "send");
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
      if (binding.binding.projectId !== context.projectId || binding.binding.worktreeId !== context.worktreeId) throw new RuntimeError("Runtime:ThreadBindingChanged");
      if (context.projectId === null) await resolveScratchDirectory(context.policy.runtimeMode, context.policy.cwd);
      else {
        if (binding.slot?.readonly && context.policy.runtimeMode !== "read-only") throw new RuntimeError("Runtime:PolicyNotAllowed");
        if ((await workspace.prepare(binding, context.policy.runtimeMode))?.root !== context.policy.cwd) throw new RuntimeError("Runtime:WorktreeUnavailable");
      }
      const adapter = await Effect.runPromise(resolveAdapter(attempt.instanceId));
      if (!(await Effect.runPromise(adapter.getCapabilities())).supportsFork) return { kind: "blocked", reason: "unsupported" } as const;
      if (attempt.instanceId !== context.selection.instanceId || !attempt.native.turnId)
        return { kind: "blocked", reason: "no_terminal_turn" } as const;
      const input = { threadId, targetThreadId, providerThreadId: attempt.providerThreadId, keepThroughTurnId: attempt.native.turnId };
      const checkAccess = async () => {
        await checkLocalRead(threadId, targetThreadId);
        const current = workspaceStore.readBinding(threadId, "send");
        if (current.binding.projectId !== context.projectId || current.binding.worktreeId !== context.worktreeId)
          throw new RuntimeError("Runtime:ThreadBindingChanged");
      };
      await checkAccess();
      const claim = workspaceStore.claimFork({ sourceId: threadId, runId, targetId: targetThreadId,
        attemptId: attempt.id, instanceId: attempt.instanceId, driver: adapter.driverKind,
        providerThreadId: input.providerThreadId, turnId: input.keepThroughTurnId });
      const unknown = { kind: "blocked", reason: "unknown" } as const;
      if (!claim.fresh && claim.failure) return { kind: "blocked", reason: claim.failure } as const;
      let nativeId = claim.fresh ? null : claim.nativeId;
      if (claim.fresh) {
        let dispatched = false;
        const result = await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
          const session = yield* adapter.openSession(context);
          if (!session.forkThread) return { failure: "unsupported" } as const;
          yield* Effect.promise(checkAccess);
          dispatched = true;
          const id = yield* session.forkThread(input).pipe(Effect.catch(error => Effect.succeed(error.dispatchDecision
            ? { failure: error.dispatchDecision } : undefined)));
          if (typeof id !== "string") return id;
          // Save the validated native return before session cleanup or local registration.
          if (!id || id === input.providerThreadId) return undefined;
          workspaceStore.confirmFork(targetThreadId, id);
          return id;
        })).pipe(Effect.timeout("30 seconds"))).catch(() => dispatched ? undefined : { failure: "notSent" } as const);
        if (result && typeof result !== "string") {
          workspaceStore.rejectFork(targetThreadId, result.failure);
          return { kind: "blocked", reason: result.failure } as const;
        }
        nativeId = result ?? null;
      }
      if (!nativeId) return unknown;
      // The provider already created the branch. A later access or registration
      // failure must not be mistaken for permission to dispatch another fork.
      try {
        await checkAccess();
        return { kind: "created", thread: workspaceStore.recordFork(threadId, runId, source.runs.indexOf(run) + 1, targetThreadId, nativeId, context, now()) } as const;
      } catch {
        return unknown;
      }
    }
    const followUpProviders = { resolveModel, resolveAdapter };
    async function sendManaged(command: SendCommandInput, signal?: AbortSignal,
      caller?: { parentThreadId: string; parentRunId: string; recheck: () => void }, checkAdmission?: () => Promise<void>) {
      const localFollowUp = checkAdmission !== undefined && !caller;
      const submit = makeSend(async original => {
        if (checkAdmission) await checkAdmission();
        const authority = localFollowUp ? delegations.readMemberFollowUpAuthority(original.threadId) : undefined;
        if (localFollowUp && (!authority?.parentPolicy || authority.originalIdentityUnknown))
          throw new RuntimeError("Runtime:PolicyNotAllowed", undefined, { reason: authority?.originalIdentityUnknown
            ? "original_identity_unknown" : "parent_policy_missing" });
        const child = delegations.managedChild(original.threadId);
        if (!child || (caller && child.parentThreadId !== caller.parentThreadId)) throw new RuntimeError("Thread:ReadOnly");
        const steer = original.deliveryMode === "steer";
        if (original.collaborationEnabled !== undefined || (caller && original.references?.length) || original.executionMentions?.length ||
            original.promptFragments?.some(f => (caller && f.kind === "thread") || f.kind === "preset" || f.kind === "crew" || f.kind === "child_thread" || f.kind === "target") ||
            (original.policy?.runtimeMode && (localFollowUp ? steer : original.policy.runtimeMode !== child.context.policy.runtimeMode)) ||
            (original.policy?.interactionMode && original.policy.interactionMode !== child.context.policy.interactionMode))
          throw new RuntimeError("Runtime:PolicyNotAllowed");
        let selection = original.selection ?? child.context.selection;
        let runtimeMode = child.context.policy.runtimeMode;
        if (localFollowUp) {
          const preview = await resolveMemberFollowUpPolicy(authority, {
            ...(original.selection && { selection: original.selection }),
            ...(original.policy?.runtimeMode && { runtimeMode: original.policy.runtimeMode }),
          }, followUpProviders);
          if (preview.status === "blocked") throw new RuntimeError("Runtime:PolicyNotAllowed", undefined, { reason: preview.blockedReason });
          runtimeMode = preview.effectiveRuntimeMode;
          selection = preview.selection;
          if (original.expectedRuntimeMode && runtimeMode !== original.expectedRuntimeMode)
            throw new RuntimeError("Runtime:PolicyNotAllowed", undefined, { reason: "preview_changed" });
          if (steer && runtimeMode !== child.context.policy.runtimeMode) throw new RuntimeError("Runtime:SteerUnavailable");
        }
        const prepared = await prepare({ ...original, selection, policy: { runtimeMode, interactionMode: child.context.policy.interactionMode } },
          workspaceStore.readBinding(original.threadId, "send"), { checkAuthentication: true });
        if (localFollowUp && executionTargetKey(selection) !== executionTargetKey(prepared.firstContext.selection))
          throw new RuntimeError("Runtime:PolicyNotAllowed", undefined, { reason: "preview_changed" });
        await authorizeLocalRead(child.parentThreadId, original.threadId);
        return { ...prepared, followUp: {
          parentThreadId: child.parentThreadId,
          parentRunId: authority?.parentRunId ?? caller?.parentRunId ?? child.parentRunId,
          ...(caller && { agentFollowUp: true }),
          ...(authority && !steer && { authority }),
        } };
      }, input => {
        caller?.recheck();
        if (input.followUp && (!currentLocalRead(input.followUp.parentThreadId) || !currentLocalRead(input.command.threadId)))
          throw new RuntimeError("Thread:NotFound");
      });
      const result = await submit({ ...command, deliveryMode: command.deliveryMode === "steer" ? "steer" : "queue",
        ...(localFollowUp && { intent: "member-follow-up" }) }, signal);
      if (accepting && result.kind === "accepted") Queue.offerUnsafe(wake, undefined);
      return result;
    }
    const cancelRunInternal = async (threadId: ThreadId, runId: RunId) => {
      try {
        return await executor.cancelRun(cancellation, threadId, runId);
      } catch (error) {
        if (error instanceof RuntimeError && error.code === "Runtime:CancelUnconfirmed") {
          const run = readStore.snapshot(threadId)?.runs.find(item => item.id === runId);
          if (run?.firstContext && run.firstContext.policy.runtimeMode !== "read-only") {
            markUnconfirmedWriter(threadId, run.firstContext.policy.cwd);
          }
        }
        throw error;
      }
    };
    const retention = delegationRetention(paths.stateDir, workspaceStore, workspace.isolateDelegation,
      async action => {
        // Never queue an old occupancy decision behind a foreground checkout operation.
        if (!Effect.runSync(checkoutGate.takeIfAvailable(exclusive))) return false;
        try { await action(); return true; }
        finally { Effect.runSync(checkoutGate.release(exclusive)); }
      }, (id, path) => {
        if (!accepting || executor.hasOpenSession(id) || isWriterBlockedForCwd(path) ||
            delegations.hasPendingWork(id)) return false;
        jobs.assertCheckoutIdle(path);
        return true;
      });
    yield* Effect.promise(retention.sweep).pipe(
      Effect.catchCause(cause => Effect.logError("委派工作树复查失败", cause)),
      Effect.uninterruptible, Effect.andThen(Effect.sleep("15 minutes")), Effect.forever, Effect.forkScoped,
    );
    const recoveryCommandEpoch = randomUUID();
    const resumeInFlight = new Map<string, Promise<ResumeResult>>();
    const orchestrationFacade = createOrchestrationFacade({
      recoveryCommandEpoch,
      routing: presets.routing,
      workspaceReadonly: context => workspaceStore.resolveBinding(context).slot?.readonly === true,
      isolate: retention.isolate,
      decisions: executor,
      store: delegations,
      kernel: delegationKernel,
      authorize: authorizeMutation,
      isMemberReadCurrent: currentLocalRead,
      ...(authorizeThreadAccess.isCurrent && {
        isCurrent: authorizeThreadAccess.isCurrent.bind(authorizeThreadAccess, LOCAL_COMMAND_SCOPE),
      }),
      authorizeReferenceCutoff(targetThreadId, sourceThreadId) {
        try {
          return readStore.authorizedReferenceCutoff?.(targetThreadId, sourceThreadId) ?? null;
        } catch {
          return null;
        }
      },
      send: ({ childThreadId, runtimeMode, ...body }, caller, checkAdmission) =>
        sendManaged({ ...body, deliveryMode: body.deliveryMode ?? "queue", threadId: childThreadId, scope: LOCAL_COMMAND_SCOPE,
          ...(runtimeMode !== undefined && { policy: { runtimeMode } }) }, undefined, caller, checkAdmission),
      previewFollowUp: (threadId, body) =>
        resolveMemberFollowUpPolicy(delegations.readMemberFollowUpAuthority(threadId), body, followUpProviders),
      readFollowUpReceipt: commands.readFollowUpReceipt,
      interruptRun: cancelRunInternal,
      isWriterBlockedForCwd,
      segment: createSegmentReader(readStore.history, threadRead, readStore.records!),
      readStore,
      resolvePreset: targetResolutionDeps.resolvePreset,
      providers: { resolveModel, resolveAdapter, listSnapshots },
      now,
      async readBody(row) {
        await authorizeThreadAccess(LOCAL_COMMAND_SCOPE, row.childThreadId);
        if (authorizeThreadAccess.isCurrent && !authorizeThreadAccess.isCurrent(LOCAL_COMMAND_SCOPE, row.childThreadId)) return;
        const snapshot = readStore.snapshot(row.childThreadId);
        const run = snapshot?.runs.find(r => r.id === row.boundRunId);
        const input = snapshot?.inputs?.find(i => i.id === run?.inputId);
        if (!run || !input || (row.followUpInputId && input.id !== row.followUpInputId)) return;
        const ownerId = input.deliveryMode === "steer" ? delegations.steerExecutionRunId?.(row) : run.id;
        if (!ownerId || (input.deliveryMode === "steer" && input.targetRunId !== ownerId)) return;
        const attempt = snapshot?.attempts.find(a => a.id === row.boundAttemptId && a.runId === ownerId);
        if (!attempt || attempt.native.kind !== "terminal") return;
        const turnId = attempt.native.turnId;
        const ref = row.resultRefJson && JSON.parse(row.resultRefJson);
        if (!ref || ref.delegationId !== row.id || ref.boundRunId !== run.id ||
            ref.boundAttemptId !== attempt.id || ref.turnId !== turnId) return;
        return readStore.records?.read(row.childThreadId, [attempt.id]).findLast(message =>
          message.turn === turnId && message.integrity === "confirmed" && message.kind === "answer")?.body;
      },
      async readTurnCheckpointSummary(row, cwd) {
        if (!row.boundRunId || !cwd) return null;
        const result = await gitDiffSummary(cwd, { scope: "turn", runId: row.boundRunId }, row.childThreadId);
        return result.kind === "ready" ? result.summary : null;
      },
    });
    const resolveCheckoutPath = (threadId: string) => {
      try {
        const bound = workspaceStore.readBinding(threadId);
        return bound.slot?.checkoutPath ?? bound.project?.workspaceRoot ?? null;
      } catch {
        return null;
      }
    };
    const forks = new Map<string, { threadId: string; runId: string; result: ReturnType<typeof createFork> }>();
    async function applyResume(threadId: string, commandId: string, expectedTarget: ResumeTarget | undefined,
      snap: NonNullable<ReturnType<typeof readStore.snapshot>>, admitted: boolean) {
      const parentId = snap.thread.parentThreadId;
      await authorizeLocalRead(threadId, ...(parentId ? [parentId] : []));
      const latestRun = snap.runs.at(-1);
      if (expectedTarget?.kind === "original_run") {
        if (latestRun?.id === expectedTarget.sourceRunId && latestRun.continuationBlocked)
          throw new RuntimeError("Runtime:PolicyNotAllowed", undefined, { reason: "permissionMigrationIdentityUnknown" });
        const context = latestRun?.id === expectedTarget.sourceRunId && latestRun.status === "cancelled"
          ? latestRun.firstContext : undefined;
        let preparation: NonNullable<Parameters<typeof store.resumeThread>[5]>["originalPreparation"];
        if (context && context.projectId === expectedTarget.binding.projectId && context.worktreeId === expectedTarget.binding.worktreeId) {
          try {
            const { selection, policy: { interactionMode } } = context;
            const runtimeMode = latestRun?.continuationRuntimeMode ?? context.policy.runtimeMode;
            const binding = workspaceStore.readBinding(threadId);
            if (binding.binding.projectId === context.projectId && binding.binding.worktreeId === context.worktreeId) {
              preparation = await prepare({ scope: LOCAL_COMMAND_SCOPE, commandId, threadId, prompt: CONTINUE_PROMPT,
                selection, policy: { runtimeMode, interactionMode } }, binding);
            }
          } catch (error) {
            preparation = { error };
          }
        }
        // Probe/prepare can yield. Reauthorize before the synchronous admission transaction.
        await authorizeLocalRead(threadId, ...(parentId ? [parentId] : []));
        const preparedPolicy = preparation && "firstContext" in preparation ? preparation.firstContext.policy : undefined;
        const sourceWriterBlocked = !!context && context.policy.runtimeMode !== "read-only" && isWriterBlockedForCwd(context.policy.cwd);
        const writerBlocked = sourceWriterBlocked ||
          (!!preparedPolicy && preparedPolicy.runtimeMode !== "read-only" && isWriterBlockedForCwd(preparedPolicy.cwd));
        const writerExitUnconfirmed = !!context && context.policy.runtimeMode !== "read-only" &&
          (sourceWriterBlocked || executor.hasOpenSession(threadId));
        const result = store.resumeThread(threadId, commandId, CONTINUE_PROMPT, now(),
          executor.listPendingRequests(threadId).length > 0,
          { admitted, expectedTarget, writerBlocked, writerExitUnconfirmed, ...(preparation && { originalPreparation: preparation }) });
        if (result.kind === "original_run") Queue.offerUnsafe(wake, undefined);
        return result;
      }
      const queuedHead = (snap.inputs ?? [])
        .filter(item => item.status === "queued" && item.deliveryMode !== "steer")
        .sort((a, b) => a.position - b.position || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))[0];
      const resumeMode = queuedHead?.policy?.runtimeMode ?? latestRun?.firstContext?.policy.runtimeMode;
      const boundCheckout = resolveCheckoutPath(threadId) ?? undefined;
      const resumeCwd = latestRun?.firstContext?.policy.cwd ?? boundCheckout;
      const writerBlocked = Boolean(resumeCwd && resumeMode !== "read-only" && isWriterBlockedForCwd(resumeCwd));
      const writerExitUnconfirmed = resumeMode !== "read-only" && (writerBlocked || executor.hasOpenSession(threadId));
      const result = store.resumeThread(
        threadId,
        commandId,
        CONTINUE_PROMPT,
        now(),
        executor.listPendingRequests(threadId).length > 0,
        { admitted, writerExitUnconfirmed, writerBlocked, expectedTarget },
      );
      if (result.kind === "manual_resume" || result.kind === "resumed_queue") Queue.offerUnsafe(wake, undefined);
      return result;
    }
    return {
      recoveryCommandEpoch,
      delegationKernel,
      presets,
      async historyImport(threadId: string, command: HistoryImportCommand) {
        if (!importer) throw new RuntimeError("Thread:NotFound");
        const { id, state, issue, imported, conflicts, external } = await importer.command(threadId, command);
        return { id, state, issue, imported, conflicts, external };
      },
      async trace(query: TraceQuery) {
        await authorizeLocalRead(query.readerThreadId, query.threadId);
        return readStore.trace(query);
      },
      async readConversationInsights(query: ConversationInsightsQuery) {
        await authorizeLocalRead(query.threadId);
        return insights.read(query);
      },
      jobs, jobPreviews,
      async jobView(threadId: string, issue: (thread: string, root: string) => string, control?: JobControl) {
        const allowed = async (cwd?: string) => {
          await authorizeMutation(threadId);
          const binding = workspaceStore.readBinding(threadId, "send");
          if (cwd) {
            const root = (await workspace.prepare(binding, "read-only"))?.root;
            if (root && root !== cwd) throw new RuntimeError("Runtime:ThreadBindingChanged");
            if (!root) await resolveScratchDirectory("full-access", cwd);
            await authorizeMutation(threadId);
          }
        };
        await authorizeLocalRead(threadId);
        if (control) {
          await allowed();
          if (control.action === "stopForFinish") {
            const snapshot = readStore.snapshot(threadId);
            if (!snapshot || snapshot.thread.readOnly || snapshot.thread.activeRun ||
              snapshot.throughSeq !== control.expectedThroughSeq) throw new RuntimeError("Thread:LifecycleConflict");
          }
          await jobs.control(threadId, control, allowed);
        }
        try {
          const saved = await jobPreviews.list(threadId);
          await authorizeLocalRead(threadId);
          return { jobs: jobs.list(threadId), snapshots: saved.map(({ entry, route, ...item }) => ({
            ...item, url: "/api/workspace-preview/" + issue(threadId, jobPreviews.root(threadId, item.id)) + "/" + entry + route,
          })) };
        } catch (error) {
          // A failed read after admission isn't a rejection of the restart.
          if (control?.action === "restart" && control.restartId) throw new RuntimeError("Runtime:OutcomeUnknown");
          throw error;
        }
      },
      async readBoardSource(threadId: string, query: BoardSourceQuery) {
        await authorizeLocalRead(threadId, query.threadId);
        return readBoardSource(board, readStore.history, threadId, query);
      },
      async readBoard(threadId: string) {
        await authorizeLocalRead(threadId);
        const result = board.view(threadId);
        if (!result) throw new RuntimeError("Thread:NotFound");
        const versions = [...result.blocks, ...Object.values(result.proposalHistory ?? {}).flat()];
        const allowed = await readableIds(versions.flatMap(block => block.sources.map(source => source.threadId)));
        const hidden = new Set(versions.filter(block => block.sources.some(source => !allowed.has(source.threadId)))
          .map(block => block.blockId));
        await authorizeLocalRead(threadId);
        if (!hidden.size) return result;
        return { ...result, blocks: result.blocks.filter(block => !hidden.has(block.blockId)),
          removedBlockIds: [...new Set([...result.removedBlockIds, ...hidden])],
          ...(result.proposalHistory && { proposalHistory: Object.fromEntries(
            Object.entries(result.proposalHistory).filter(([key]) => !hidden.has(key))) }),
          ...(result.proposalResponses && { proposalResponses: result.proposalResponses.filter(row => !hidden.has(row.blockId)) }) };
      },
      async respondProposal(threadId: ThreadId, blockId: string, input: ProposalResponseBody) {
        await authorizeMutation(threadId);
        if (!board.respondProposal) throw new BoardError("not_found");
        if (input.action === "confirmed") {
          // Confirming only records agreement; never queues an input, starts a Run, or wakes the scheduler.
          return board.respondProposal(threadId, blockId, input, now());
        }
        if (!board.proposalTarget) throw new BoardError("not_found");
        if (delegations.managedChild(threadId)) throw new BoardError("caller_not_authorized");
        const snap = readStore.snapshot(threadId);
        if (!snap || snap.thread.parentThreadId !== null || snap.thread.readOnly || snap.thread.archivedAt) {
          throw new BoardError("caller_not_authorized");
        }
        const initial = board.proposalTarget(threadId, blockId, input);
        if (initial.kind === "replay") return initial.record;
        const block: BoardBlock = initial.block;
        const selection =
          snap.runs.find(run => run.id === block.authorRunId)?.firstContext?.selection ??
          snap.runs.findLast(run => run.firstContext !== undefined)?.firstContext?.selection;
        const executing = input.action === "execution_requested";
        const latestContext = snap.runs.findLast(run => run.firstContext !== undefined)?.firstContext;
        const commandId = executing
          ? `proposal-execute:${createHash("sha256").update(JSON.stringify([threadId, blockId, input.revision])).digest("hex")}`
          : `proposal-revision:${createHash("sha256").update(JSON.stringify([threadId, blockId, input.requestKey])).digest("hex")}`;
        const prompt = executing ? [
          `用户仅授权以下动作和范围：${JSON.stringify(block.nextAction)}。完成后报告结果和验证情况。`,
          `先调用 board_read({ blockId: ${JSON.stringify(blockId)} }) 核对版本。若无法读取、版本已改变或已被替代，停止并说明原因。该版本仅作参考，不执行范围外的其他步骤。遵守原有权限和审批要求。`,
        ].join("\n") : [
          "请仅修订以下方案，不得执行方案、不得修改工作区文件、不得派发或转交子线程、不得代为确认。",
          "",
          `- 方案块 ID：${block.blockId}`,
          `- 目标版本：v${input.revision}`,
          `- 方案标题：${block.title}`,
          "- 用户修改意见：",
          input.note ?? "",
          "",
          "执行要求：",
          `1. 先调用 board_read({ blockId: ${JSON.stringify(block.blockId)} }) 读取当前版本，确认 revision 仍为 ${input.revision}。若版本已变更，请先核对最新版本并在回复中说明，不要覆盖新版。`,
          `2. 仅调用 board_write 更新该块：blockId=${JSON.stringify(block.blockId)}，baseRevision=${input.revision}，kind="proposal"，使用新的 requestKey；不得设置 nextAction；省略 visibility、memberThreadIds 与 sources 以保留原有可见范围与来源。`,
          "3. 除调用 board_read / board_write 外不得执行任何方案步骤或改动代码。若当前会话无法调用 board_write，请直接说明原因，不要声称已生成新版。",
        ].join("\n");
        const replaySignal = Symbol("proposal-replay");
        let recorded: ProposalResponseRecord | undefined;
        let newlyAccepted = false;
        const recheckTarget = () => {
          const current = board.proposalTarget!(threadId, blockId, input);
          if (current.kind === "replay") {
            recorded = current.record;
            throw replaySignal;
          }
        };
        const submitProposal = createSendMessageUseCase({
          admitInOrder,
          hasPendingRequests: id => executor.listPendingRequests(id).length > 0,
          now,
          authorizeThreadAccess,
          prepare: async command => {
            recheckTarget();
            const end = begin({ source: "runtime", stage: "prepare" }, { threadId: command.threadId, commandId: command.commandId, operation: "send" });
            try { return await prepare(command, workspaceStore.readBinding(command.threadId, "send"), { checkAuthentication: true }); }
            finally { end(); }
          },
          store: {
            lookup: key => { requireOpen(); return commands.lookup(key); },
            accept: acceptInput => {
              requireOpen();
              checkCurrentCommandAccess(acceptInput.command);
              recheckTarget();
              const accepted = commands.accept(acceptInput);
              if (accepted.kind === "accepted") {
                newlyAccepted = true;
                recorded = board.respondProposal!(threadId, blockId, input, now(), {
                  status: "queued",
                  commandId: accepted.receipt.commandId,
                  inputId: accepted.receipt.inputId,
                  runId: accepted.receipt.runId,
                  queuedAt: accepted.receipt.acceptedAt,
                });
              }
              return accepted;
            },
          },
        });
        const command: SendCommandInput = {
          scope: LOCAL_COMMAND_SCOPE,
          commandId,
          threadId,
          prompt,
          deliveryMode: "queue",
          policy: {
            runtimeMode: executing ? latestContext?.policy.runtimeMode ?? THREAD_RUNTIME_MODE : THREAD_RUNTIME_MODE,
            interactionMode: "default",
          },
          ...(selection && { selection }),
        };
        let result;
        try {
          result = await submitProposal(command);
        } catch (error) {
          if (error === replaySignal && recorded) return recorded;
          throw error;
        }
        if (recorded) {
          if (newlyAccepted && accepting) Queue.offerUnsafe(wake, undefined);
          return recorded;
        }
        if (result.kind !== "accepted") throw new BoardError("request_key_conflict");
        if (accepting) Queue.offerUnsafe(wake, undefined);
        return board.respondProposal(threadId, blockId, input, now(), {
          status: "queued",
          commandId: result.receipt.commandId,
          inputId: result.receipt.inputId,
          runId: result.receipt.runId,
          queuedAt: result.receipt.acceptedAt,
        });
      },
      orchestration: { facade: orchestrationFacade },
      attachments,
      readReference,
      checkComposerTarget: composerTarget,
      async resolvePresetTarget(input: ResolveTargetBody) {
        requireOpen();
        const projectId = input.projectId ?? null;
        if (projectId == null && !input.targetCwd) {
          const mode = input.explicit?.runtimeMode ?? input.inherited.runtimeMode;
          const scratch = await resolveScratchDirectory(mode);
          return composerTarget.resolveTarget({ ...input, targetCwd: scratch }, { allowUnboundCwd: true, projectId: null });
        }
        return composerTarget.resolveTarget(input, { projectId, allowUnboundCwd: projectId === null });
      },
      async previewGitRefVerification(ids: GitVerificationScope) {
        return (await gitVerificationContext(ids)).prepared.target;
      },
      async verifyGitRef(ids: GitVerificationScope, { confirm, ...submitted }: ConfirmGitRefVerification) {
        const records = readStore.gitRefVerification;
        if (!records || confirm !== true) throw new RuntimeError("Runtime:RequestExpired");
        const { scope, prepared } = await gitVerificationContext(ids);
        const { target } = prepared;
        if (submitted.targetKey !== target.targetKey || submitted.remote !== target.remote ||
            submitted.ref !== target.ref || submitted.expectedCommit !== target.expectedCommit)
          throw new RuntimeError("Runtime:RequestExpired");
        const ticket = records.start(scope, target.targetKey, now());
        let result = await compareGitRef(prepared);
        // Do not certify a checkout or destination which changed during the read.
        const current = await gitVerificationContext(ids).catch(() => null);
        if (current?.prepared.target.targetKey !== target.targetKey)
          result = { verdict: "unverified", reason: "query_unavailable" };
        await authorizeLocalRead(ids.threadId);
        return records.finish(ticket, result, now());
      },
      async workspaceImageRoot(id: string, previewRoot?: string) {
        await authorizeLocalRead(id);
        if (previewRoot && jobPreviews.owns(id, previewRoot)) return previewRoot;
        return (await workspace.prepare(workspaceStore.readBinding(id), "read-only"))?.root;
      },
      projects: {
        gitAdoption: adoption.read, adoptGit: adoption.apply,
        localSessions, importSession,
        searchFiles: workspace.searchFiles, list: workspace.listProjects, register: workspace.registerProject,
        create: workspace.createProject, update: workspaceStore.renameProject,
        async relocate(id: string, expectedRoot: string, root: string) {
          for (const thread of workspaceStore.projectThreadIds(id)) jobs.assertIdle(thread);
          const project = await workspace.relocateProject(id, expectedRoot, root);
          if (project.workspaceRoot !== expectedRoot) invalidateReads(workspaceStore.projectThreadIds(id));
          return project;
        },
        archive(id: string) {
          for (const thread of workspaceStore.projectThreadIds(id)) jobs.assertIdle(thread);
          const project = workspaceStore.setProjectStatus(id, "archived");
          invalidateReads(workspaceStore.projectThreadIds(id));
          return project;
        },
        restore: (id: string) => workspaceStore.setProjectStatus(id, "active"),
        forgetMissingWorktrees: (...args: Parameters<typeof workspace.forgetMissingWorktrees>) =>
          guarded(exclusive, () => workspace.forgetMissingWorktrees(...args)),
        removeWorktree: (...args: Parameters<typeof workspace.removeWorktree>) => guarded(exclusive, () => {
          const slot = workspaceStore.listSlots(args[0]).find(item => item.id === args[1]);
          if (slot) jobs.assertCheckoutIdle(slot.checkoutPath);
          return workspace.removeWorktree(...args);
        }),
        checkoutBranch: (...args: Parameters<typeof workspace.checkoutBranch>) => guarded(exclusive, () => workspace.checkoutBranch(...args)), listBranches: workspace.listBranches,
        syncBranches: (id: string) => guarded(exclusive, () => workspace.syncBranches(id)),
        gitOverview: workspace.gitOverview, listSlots: workspace.listSlots, registerSlot: workspace.registerSlot,
      },
      async rewind(threadId: string, runId: string, body: Parameters<typeof rewind>[2]) {
        await authorizeMutation(threadId);
        return guarded(body.mode === "preview" ? 1 : exclusive, async () => {
          await authorizeMutation(threadId);
          const binding = workspaceStore.readBinding(threadId, "send");
          return rewind(threadId, runId, body, {
            read: readStore.snapshot,
            commit: (...args) => {
              const committed = cancellation.rewind(...args);
              if (committed) invalidateReads([threadId]);
              return committed;
            },
            check: () => authorizeMutation(threadId),
            busy: () => !!threadCounts(threadId).pendingRequestCount || delegations.hasPendingWork(threadId),
            close: () => Effect.runPromise(executor.closeSession(threadId)),
            adapter: id => Effect.runPromise(resolveAdapter(id)),
            history: (binding, root) => readImportHistory(binding, threadId, undefined, root),
            root: async ids => {
              if (body.mode === "conversation" || ids.some(id => store.sharedCheckout(id)) || !cancellation.checkoutAvailable(threadId, runId)) return undefined;
              const root = (await workspace.prepare(binding, "read-only"))?.root;
              return binding.slot?.readonly || !root || isWriterBlockedForCwd(root) ? undefined : root;
            },
          });
        });
      },
      async forkFromRun(threadId: string, runId: string, targetThreadId: string) {
        await checkLocalRead(threadId, targetThreadId);
        const pending = forks.get(targetThreadId);
        if (pending) {
          if (pending.threadId !== threadId || pending.runId !== runId) throw new RuntimeError("Thread:AlreadyExists");
          return pending.result;
        }
        const result = createFork(threadId, runId, targetThreadId);
        forks.set(targetThreadId, { threadId, runId, result });
        try { return await result; } finally { forks.delete(targetThreadId); }
      },
      async setBinding(threadId: ThreadId, binding: SetThreadBindingBody) {
        await authorizeMutation(threadId);
        return guarded(exclusive, async () => {
          const snap = readStore.snapshot(threadId);
          if (snap?.thread.readOnly) throw new RuntimeError("Thread:ReadOnly");
          if (snap?.thread.activeRun) throw new RuntimeError("Workspace:Busy");
          jobs.assertIdle(threadId);
          const thread = "isolateWorktree" in binding
            ? await workspace.isolateThread(threadId, binding, now, async () => {
              await authorizeMutation(threadId);
              if (authorizeThreadAccess.isCurrent && !authorizeThreadAccess.isCurrent(LOCAL_COMMAND_SCOPE, threadId))
                throw new RuntimeError("Thread:NotFound");
            })
            : await workspace.setBinding(threadId, binding, now());
          if (snap?.thread.projectId !== thread.projectId || snap.thread.worktreeId !== thread.worktreeId) {
            await closeIdleSession(threadId);
            invalidateReads([threadId]);
          }
          return thread;
        });
      },
      async rename(threadId: ThreadId, title: string, expectedThroughSeq?: number) {
        await authorizeMutation(threadId);
        const renamed = workspace.rename(threadId, title, now(), expectedThroughSeq);
        titles.cancel(threadId);
        return renamed;
      },
      async settle(threadId: ThreadId, expectedThroughSeq?: number) {
        await authorizeMutation(threadId);
        jobs.assertIdle(threadId);
        const thread = workspaceStore.settle(threadId, now(), expectedThroughSeq);
        await closeIdleSession(threadId);
        return thread;
      },
      async deleteThread(threadId: ThreadId, expectedThroughSeq?: number) {
        await authorizeMutation(threadId);
        jobs.assertIdle(threadId);
        return guarded(exclusive, async () => {
          await finishDeletion(threadId, expectedThroughSeq);
          return { threadId };
        });
      },
      async archive(threadId: ThreadId, expectedThroughSeq?: number) {
        await authorizeMutation(threadId);
        jobs.assertIdle(threadId);
        const thread = workspaceStore.archive(threadId, now(), expectedThroughSeq);
        await delegationKernel.cancelForThread(threadId, false);
        await closeIdleSession(threadId);
        return thread;
      },
      async restore(threadId: ThreadId, expectedThroughSeq?: number) {
        await authorizeMutation(threadId);
        const thread = workspaceStore.restore(threadId, now(), expectedThroughSeq);
        Queue.offerUnsafe(wake, undefined);
        return thread;
      },
      async unsettle(threadId: ThreadId, expectedThroughSeq?: number) {
        await authorizeMutation(threadId);
        return workspaceStore.unsettle(threadId, now(), expectedThroughSeq);
      },
      async respondRequest(threadId: ThreadId, requestId: string, input: RespondRuntimeRequestBody, signal?: AbortSignal) {
        await authorizeMutation(threadId);
        const decision = await executor.respondToRuntimeRequest(threadId, requestId, input,
          { by: "user", recheck: () => checkLocalRead(threadId) }, signal);
        return { status: "resolved" as const, decision };
      },
      async resumeThread(threadId: string, key: string | RecoveryCommandKey, expectedTarget?: ResumeTarget): Promise<ResumeResult> {
        await authorizeLocalRead(threadId);
        const snap = readStore.snapshot(threadId);
        if (!snap) throw new RuntimeError("Thread:NotFound");
        const parentId = snap.thread.parentThreadId;
        if (parentId) await authorizeLocalRead(threadId, parentId);
        if (!currentLocalRead(threadId) || (parentId && !currentLocalRead(parentId)))
          throw new RuntimeError("Thread:NotFound");
        const commandId = recoveryKeyId(key);
        if (commandId === null) return { kind: "blocked", reason: "replay_unavailable" };
        // Legacy unpinned admission and its result belong to one SQLite transaction.
        if (typeof key === "string" && expectedTarget === undefined)
          return applyResume(threadId, commandId, expectedTarget, snap, false);
        const admission = store.claimResume(threadId, commandId, expectedTarget,
          typeof key === "string" || (key.epoch.toLowerCase() === recoveryCommandEpoch && expectedTarget !== undefined));
        if (admission.kind === "settled") {
          const receipt = admission.result;
          if (receipt.kind === "runtime_error") throw new RuntimeError(receipt.code, receipt.referenceId, receipt.params);
          if (receipt.kind === "preset_error") throw new ExecutionPresetError(receipt.status, receipt.code, receipt.message);
          return receipt;
        }
        if (admission.kind === "conflict") return { kind: "commandConflict" };
        if (admission.kind === "unavailable") return { kind: "blocked", reason: "replay_unavailable" };
        let flight = resumeInFlight.get(commandId);
        if (admission.kind === "execute") {
          flight = Promise.resolve()
            .then(() => applyResume(threadId, commandId, expectedTarget, snap, true))
            .catch((error: unknown) => {
              // The admission transaction rolled back. Preserve typed denials; an unexpected
              // failure leaves the claim pending, so a retransmit cannot execute it anew.
              if (error instanceof RuntimeError && error.code !== "Thread:NotFound") {
                store.rejectResume(commandId, { kind: "runtime_error", code: error.code,
                  ...(error.referenceId !== undefined && { referenceId: error.referenceId }),
                  ...(error.params && { params: error.params }) });
              } else if (error instanceof ExecutionPresetError) {
                store.rejectResume(commandId, { kind: "preset_error", status: error.status, code: error.errorCode, message: error.message });
              }
              throw error;
            })
            .finally(() => { resumeInFlight.delete(commandId); });
          resumeInFlight.set(commandId, flight);
        }
        if (!flight) return { kind: "blocked", reason: "outcome_unknown" };
        try { return await flight; }
        finally { await authorizeLocalRead(threadId, ...(parentId ? [parentId] : [])); }
      },
      async queueAction(threadId: string, inputId: string, action: QueueAction, signal?: AbortSignal) {
        await authorizeMutation(threadId);
        const thread = readStore.snapshot(threadId)?.thread;
        if (thread?.archivedAt) throw new RuntimeError("Thread:Archived");
        if (thread?.readOnly && !thread.canFollowUp) throw new RuntimeError("Thread:ReadOnly");
        if (action.kind === "retry") {
          const head = store.nextInput(undefined, threadId);
          if (head?.id !== inputId || head.sourceKind !== "user") throw new RuntimeError("Runtime:QueueConflict");
          if (executor.listPendingRequests(threadId).length) throw new RuntimeError("Runtime:PendingRequestBlocksAction");
          retryInputs.set(threadId, inputId);
          Queue.offerUnsafe(wake, undefined);
          return { inputId };
        }
        if (action.kind === "promote_to_steer" && executor.listPendingRequests(threadId).length) throw new RuntimeError("Runtime:PendingRequestBlocksAction");
        let target: string | undefined;
        if (action.kind === "promote_to_steer") {
          const queuedItem = readStore.snapshot(threadId)?.inputs?.find(item => item.id === inputId);
          if (!queuedItem?.selection || !queuedItem.policy?.runtimeMode || !queuedItem.policy.interactionMode)
            throw new RuntimeError("Runtime:SteerUnavailable");
          const resolved = await resolveModel(queuedItem.selection, queuedItem.policy.interactionMode);
          if (!resolved.supportedRuntimeModes.includes(queuedItem.policy.runtimeMode))
            throw new RuntimeError("Runtime:PolicyNotAllowed");
          if (queuedItem.promptFragments?.some(fragment => fragment.kind === "skill")) {
            const checkout = await workspace.prepare(workspaceStore.readBinding(threadId), queuedItem.policy.runtimeMode);
            const cwd = checkout?.root ?? await resolveScratchDirectory(queuedItem.policy.runtimeMode);
            await verifySelection(queuedItem.promptFragments, cwd, resolved.selection.instanceId);
          }
          target = executor.steerTarget(threadId, resolved.selection);
        } else {
          target = executor.steerTarget(threadId);
        }
        if (action.kind === "edit") {
          const effectiveRefs = action.references ?? (action.promptFragments !== undefined ? extractThreadRefsFromFragments(action.promptFragments) : undefined);
          if (effectiveRefs?.length) await authorizeReferences({ scope: LOCAL_COMMAND_SCOPE, references: effectiveRefs }, authorizeThreadAccess);
        }
        let resolvedMentions: ExecutionMentionMarkerEntry[] | undefined;
        if (action.kind === "edit") {
          const effectiveMentions = action.executionMentions ?? (action.promptFragments !== undefined ? extractExecutionRefsFromFragments(action.promptFragments) : undefined);
          if (effectiveMentions !== undefined) {
            const snap = readStore.snapshot(threadId);
            resolvedMentions = await validateExecutionMentions(effectiveMentions, snap?.thread.projectId ?? null, threadId);
          }
        }
        using batch = action.kind === "edit" && action.attachments?.length
          ? await attachments.claim(threadId, action.attachments) : undefined;
        if (batch && action.kind === "edit") action = { ...action, attachments: batch.refs };
        const prompt = store.mutateInput(threadId, inputId, action, target, now(), resolvedMentions);
        try {
          if (action.kind === "promote_to_steer" && target) {
            const row = readStore.snapshot(threadId)?.inputs?.find(item => item.id === inputId);
            await deliverSteer(inputId, target, prompt, signal, row?.attachments, row?.promptFragments);
          }
        } finally { Queue.offerUnsafe(wake, undefined); }
        return { inputId };
      },
      async cancelRun(threadId: ThreadId, runId: RunId) {
        await authorizeMutation(threadId);
        return cancelRunInternal(threadId, runId);
      },
      threadCounts,
      threadCountsBatch,
      pendingRequestKinds(threadId: ThreadId) {
        return executor.listPendingRequests(threadId).map(({ attemptId, kind }) => ({ attemptId, kind }));
      },
      invalidateReads,
      // The public index contains owners only, never private member IDs.
      readPanelOwners(ids: readonly ThreadId[]) {
        return [...new Set(ids.map(id => delegations.managedChild(id)?.parentThreadId ?? id))];
      },
      subscribeReadInvalidations(listener: (ids: readonly ThreadId[]) => void) {
        invalidationListeners.add(listener);
        return () => { invalidationListeners.delete(listener); };
      },
      subscribePendingRequestChanges(listener: (id: ThreadId) => void) {
        pendingListeners.add(listener);
        return () => { pendingListeners.delete(listener); };
      },
      threadRead: {
        ...threadRead,
        authorizeLocalRead,
        currentLocalRead,
        readableIds,
        async list(input: Parameters<typeof threadRead.list>[0]) {
          const rows = threadRead.list(input);
          const allowed = await readableIds(rows.map(row => row.id));
          return rows.filter(row => allowed.has(row.id));
        },
        async executionOutcomes(threadId: ThreadId, runId: string) {
          await authorizeLocalRead(threadId);
          return threadRead.executionOutcomes(threadId, runId);
        },
        async changes(input: Parameters<typeof threadRead.changes>[0]) {
          await authorizeLocalRead(input.threadId);
          const page = threadRead.changes(input);
          if (page.resyncRequired) return page;
          const peers = page.events.map(({ change }) => linkedThread(change));
          const allowed = await readableIds(peers.filter((id): id is string => id !== undefined));
          await authorizeLocalRead(input.threadId);
          return { ...page, events: page.events.map((entry, index) => {
            const peer = peers[index];
            return peer !== undefined && (!allowed.has(peer) || !currentLocalRead(peer))
              ? { ...entry, change: { kind: "historyChanged" as const } } : entry;
          }) };
        },
        async snapshot(id: ThreadId, includeHistory?: boolean, signal?: AbortSignal, window?: Parameters<typeof threadRead.snapshot>[3], followUpCommandId?: string) {
          const invalidated = new Set<ThreadId>();
          const track = (ids: readonly ThreadId[]) => { for (const changed of ids) invalidated.add(changed); };
          directReadInvalidations.add(track);
          try {
            try { await authorizeLocalRead(id); } catch { return null; }
            let result = await threadRead.snapshot(id, includeHistory, signal, window);
            if (!result || signal?.aborted) return null;
            const items = result.delegations?.items ?? [];
            const peers = items.map(item => item.childThreadId);
            for (const { marker } of result.systemMarkers ?? []) {
              if (marker.markerKind === "branchOrigin") peers.push(marker.threadId);
              if (marker.markerKind === "branchCreated") peers.push(marker.childThreadId);
            }
            const allowed = await readableIds(peers);
            try { await authorizeLocalRead(id); } catch { return null; }
            if (signal?.aborted || invalidated.has(id)) return null;
            for (const peer of allowed) {
              if (invalidated.has(peer) || !currentLocalRead(peer)) allowed.delete(peer);
            }
            if (window && window.offset === undefined) result = withCurrentReply(result, liveHub.current(id));
            result = projectBranchLinks(result, peer => allowed.has(peer), workspaceStore.hasSourceRun);
            if (followUpCommandId && result.thread.parentThreadId) {
              // Only a receipt for this authorized child proves admission, not delivery.
              const accepted = commands.lookup({ scope: LOCAL_COMMAND_SCOPE, commandId: followUpCommandId }, id);
              if (accepted) result = { ...result, acceptedFollowUpInputId: accepted.receipt.inputId };
            }
            if (result.delegations && items.some(item => !allowed.has(item.childThreadId))) {
              const visible = items.filter(item => allowed.has(item.childThreadId));
              return { ...result, delegations: { ...result.delegations, items: visible },
                thread: { ...result.thread, pendingRequestCount: result.pendingRequests.length +
                  visible.reduce((count, item) => count + (item.pendingRequests?.length ?? 0), 0) } };
            }
            return result;
          } finally { directReadInvalidations.delete(track); }
        },
      },
      subscribeLiveStream: liveHub.subscribe.bind(liveHub),
      async usageSummary(query: Parameters<typeof readStore.usageSummary>[0]) {
        requireOpen();
        const candidates = query.threadId ? [query.threadId] : readStore.threadIds();
        const allowed: string[] = [];
        for (const id of candidates) {
          try { await authorizeThreadAccess(LOCAL_COMMAND_SCOPE, id); }
          catch { continue; }
          allowed.push(id);
        }
        requireOpen();
        const allowedThreads = allowed.filter(id => !authorizeThreadAccess.isCurrent ||
          authorizeThreadAccess.isCurrent(LOCAL_COMMAND_SCOPE, id));
        return readStore.usageSummary({ ...query, allowedThreads });
      },
      async launchThread(command: Parameters<typeof launch>[0]) {
        requireOpen();
        command = normalizeCommandFragments(command, "launch");
        const result = await admitInOrder(command.threadId, () => launch(command));
        if (accepting && result.kind === "accepted") Queue.offerUnsafe(wake, undefined);
        return result;
      },
      async sendMessage(command: Parameters<typeof send>[0], signal?: AbortSignal) {
        requireOpen();
        command = normalizeCommandFragments(command, "send");
        if (delegations.managedChild(command.threadId)) {
          return sendManaged(command, signal);
        }
        const result = await send(command, signal);
        if (accepting && result.kind === "accepted") Queue.offerUnsafe(wake, undefined);
        return result;
      },
    };
  });
}

export class RuntimeHost extends Context.Service<RuntimeHost, Effect.Success<ReturnType<typeof startRuntimeHost>>>()("RuntimeHost") {}
export function makeRuntimeHostLayer(authorizeThreadAccess: AuthorizeThreadAccess, resolveScratchDirectory: ResolveScratchDirectory, continueThreadsAfterRestart = false, settings?: () => ServerSettings, blockedWorkspaces: ReadonlySet<string | undefined> = new Set(), resolveDriverDisplayName?: (driverKind: ProviderDriverKind) => string, paths = runtimePaths(), processMonitor?: ProviderProcessMonitor, measurement?: MeasurementRecorder, mountSelector?: Effect.Effect<SelectMount>) {
  return Layer.effect(RuntimeHost, startRuntimeHost(authorizeThreadAccess, resolveScratchDirectory, continueThreadsAfterRestart, settings, blockedWorkspaces, resolveDriverDisplayName, paths, processMonitor, measurement, mountSelector));
}
