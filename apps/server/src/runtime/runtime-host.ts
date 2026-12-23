import { type MeasurementRecorder, begin } from "../shared/measurement-context.ts";
import { rejectCommand, rejectionCode } from "./send-measurement.ts";
import { measureRun } from "./run-measurement.ts";
import { formatHostContextBlock } from "../shared/host-context-blocks.ts";
import { buildContinuityPlan } from "./context-continuity.ts";
import { createExecutionPresetsService, ExecutionPresetError } from "./execution-presets.ts";
import { readBoardSource } from "./board-source.ts";
import { createSegmentReader, type LoadHistory } from "./thread-segment.ts";
import { McpSessionRegistry } from "../mcp/mcp-session-registry.ts";
import { createOrchestrationHandler } from "../mcp/orchestration-handlers.ts";
import { createDelegationKernel } from "./delegation-kernel.ts";
import { runSelection } from "./spawn-selection.ts";
import { createOrchestrationFacade } from "./orchestration-facade.ts";
import { checkComposerTarget } from "./composer-target.ts";
import { referenceBlocks, authorizeReferences, createReferenceReader } from "./thread-reference.ts";
import { canonicalizeCheckoutPath, inspectGitCandidateDetailed, verifyHandoffCandidate } from "./handoff-candidate.ts";
import { constants, realpathSync } from "node:fs";
import { access, stat } from "node:fs/promises";
import type { HostInstructionBlock } from "@workloom/provider-core";
import type { BoardSourceQuery, ExecutionMentionMarkerEntry, ExecutionMentionRef, FirstExecutionContext, HandoffReadQuery, HandoffTransferBody, ProviderDriverKind, QueueAction, RequestedPolicy, ResolveTargetBody, RespondRuntimeRequestBody, RunId, RuntimeMode, SendCommandInput, ServerSettings, ThreadBinding, ThreadId, ThreadSnapshot } from "@workloom/contracts";
import { storeOperation } from "./retry-store.ts";
import { AttachmentStore } from "./attachment-store.ts";
import { runtimePaths } from "../shared/runtime-paths.ts";
import {
  DELEGATION_ACTIVE_STATUSES,
  LOCAL_COMMAND_SCOPE,
  THREAD_RUNTIME_MODE,
  canSteerPrompt,
  executionTargetKey,
  extractExecutionRefsFromFragments,
  extractThreadRefsFromFragments,
  isRuntimeModeAbove,
} from "@workloom/contracts";
import { LiveStreamHub } from "./live-stream-hub.ts";
import { RuntimeError } from "../shared/runtime-errors.ts";
import type { FrozenDelegationAdoptionSnapshot } from "../shared/ports/delegations.ts";
import type { QueryRunDetails } from "../shared/ports/run-details.ts";
import type { ResolvedExecutionMetadata } from "../shared/ports/runtime-stores.ts";
import { type WorkspaceBinding, RuntimeStores } from "../shared/ports/runtime-stores.ts";
import { Cause, Context, Layer, Effect, Queue, Semaphore } from "effect";
import { ProviderRegistry } from "../providers/provider-registry.ts";
import type { ProviderProcessMonitor } from "../process/provider-process-registry.ts";
import { makeRunExecutor, type RunExecutorShape } from "./run-executor.ts";
import { createLaunchThreadUseCase } from "./launch-thread.ts";
import { createSendMessageUseCase } from "./send-message.ts";
import { DelegationScopeError, resolveDelegationPolicy, resolveExecutionPolicy } from "./policy-resolver.ts";
import { createTargetResolver } from "./target-resolution.ts";
import { createWorkspace } from "./workspace.ts";
import { createThreadRead } from "./thread-read.ts";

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
  }
  return blocks;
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

function startRuntimeHost(authorizeThreadAccess: AuthorizeThreadAccess, resolveScratchDirectory: ResolveScratchDirectory, continueThreadsAfterRestart = false, settings?: () => ServerSettings, blockedWorkspaces: ReadonlySet<string | undefined> = new Set(), resolveDriverDisplayName?: (driverKind: ProviderDriverKind) => string, paths = runtimePaths(), processMonitor?: ProviderProcessMonitor, measurement?: MeasurementRecorder) {
  return Effect.gen(function* () {
    const { authorizeAgent, board, delegations, presets: presetsStore, responsibilities, execution: store, commands, threads: readStore, workspace: workspaceStore, cancellation } = yield* RuntimeStores;
    const { resolveAdapter, resolveModel, readHistory, listSnapshots, composer } = yield* ProviderRegistry;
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
    const presets = createExecutionPresetsService({ store: presetsStore, workspaceStore, listSnapshots, now });
    const targetResolutionDeps = {
      providers: { resolveAdapter, resolveModel, listSnapshots, composer },
      resolvePreset(presetId: string, scopeProjectId?: string | null) {
        try {
          return { status: "available" as const, preset: presets.getPreset(presetId, scopeProjectId) };
        } catch (error) {
          if (error instanceof ExecutionPresetError) {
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
    const candidates = yield* Effect.try(() => store.recoverPreviousProcess(at));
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
      const selection = effectiveContext?.selection ?? fallbackSelection;
      const latestPolicy = effectiveContext
        ? { runtimeMode: effectiveContext.policy.runtimeMode, interactionMode: effectiveContext.policy.interactionMode }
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
    if (!continueThreadsAfterRestart) yield* Effect.addFinalizer(() => Effect.sync(() => store.shutdownActiveRuns(now())));
    const sessions = new McpSessionRegistry();
    // The session event pump cannot close its own scope while processing the terminal event.
    const idle = yield* Queue.unbounded<ThreadId>();
    const executor = yield* Effect.acquireRelease(
      Effect.sync(() => makeRunExecutor({
        store, sessions, delegations, now, resolveAdapter, resolveModel, liveHub,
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
        onSettled: (threadId, exitConfirmed) => {
          if (exitConfirmed !== false) clearUnconfirmedWriter(threadId);
          else tryRecoverUnconfirmedWriters(threadId);
          Queue.offerUnsafe(idle, threadId);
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
    const loadHistory: LoadHistory = async (binding, threadId, signal, matchedCwd) => {
      const live = await Effect.runPromise(executor.readLiveHistory(threadId, binding).pipe(Effect.timeout("15 seconds")), { signal });
      if (live != null || signal?.aborted) return live;
      let cwd = await accessibleDirectory(matchedCwd, signal);
      if (!cwd && !signal?.aborted) {
        const { project, slot } = workspaceStore.readBinding(threadId);
        cwd = await accessibleDirectory(slot?.checkoutPath ?? project?.workspaceRoot, signal);
      }
      return signal?.aborted ? null : readHistory(binding, threadId, signal, cwd);
    };
    const threadRead = createThreadRead(readStore, loadHistory, executor.listPendingRequests, threadCounts);
    const readReference = createReferenceReader(authorizeThreadAccess, readStore, workspaceStore, workspace.prepare);
    const requireOpen = () => {
      if (!accepting) throw new Error("Runtime host is closed");
    };
    const composerTarget = checkComposerTarget(workspaceStore, workspace.prepare, readStore, authorizeThreadAccess, targetResolutionDeps);
    const mainTargetResolver = createTargetResolver(targetResolutionDeps);
    async function validateExecutionMentions(
      mentions: readonly ExecutionMentionRef[] | undefined,
      projectId: string | null,
      parentThreadId?: string,
    ): Promise<ExecutionMentionMarkerEntry[]> {
      if (!mentions?.length) return [];
      const seen = new Set<string>();
      const resolved: ExecutionMentionMarkerEntry[] = [];
      for (const ref of mentions) {
        if (ref.kind === "preset") {
          const key = `preset:${ref.presetId}`;
          if (seen.has(key)) continue;
          seen.add(key);
          const preset = presets.getPreset(ref.presetId, projectId);
          resolved.push({ kind: "preset", presetId: preset.id, label: preset.name });
        } else if (ref.kind === "crew") {
          const key = `crew:${ref.crewId}`;
          if (seen.has(key)) continue;
          seen.add(key);
          const crew = await presets.getCrew(ref.crewId, projectId);
          const expected = ref.expectedPresetIds;
          if (expected && (expected.length !== crew.presetIds.length || expected.some((id, i) => id !== crew.presetIds[i]))) {
            throw new ExecutionPresetError("conflict", "Crew:InvalidMembers", `Crew“${crew.name}”的成员已变化，请重新选择后发送。`);
          }
          if (crew.members.some(member => member.status === "missing")) {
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
          const { selection: resolvedTarget } = await resolveModel(ref.target);
          const snapshots = await Effect.runPromise(listSnapshots);
          const providerName = snapshots.find(item => item.instanceId === resolvedTarget.instanceId)?.displayName ?? resolvedTarget.instanceId;
          resolved.push({ kind: "target", target: ref.target, label: `${providerName} / ${resolvedTarget.model}` });
        }
      }
      return resolved;
    }
    async function prepare(command: SendCommandInput & { readonly mainPresetId?: string }, checkedBinding: WorkspaceBinding, phase: "launch" | "send" | "queue" = "send") {
      const isLaunch = phase === "launch";
      // Receipt lookup precedes prepare: an unpinned legacy retry can only replay an accepted command.
      if (command.intent === "retry" && command.executionMentions?.some(ref => ref.kind === "crew" && !ref.expectedPresetIds?.length)) {
        throw new ExecutionPresetError("conflict", "Crew:InvalidMembers", "无法确认原 Crew 成员，请重新选择后发送。");
      }
      if (command.references?.length) await authorizeReferences(command, authorizeThreadAccess);
      const managed = delegations.managedChild(command.threadId);
      if (command.mainPresetId && (!isLaunch || managed)) throw new RuntimeError("Runtime:PolicyNotAllowed");
      const mainPresetRecord = command.mainPresetId
        ? presets.getPreset(command.mainPresetId, checkedBinding.binding.projectId)
        : undefined;
      const { binding } = checkedBinding;
      let selection: FirstExecutionContext["selection"];
      let policy: Omit<FirstExecutionContext["policy"], "cwd">;
      let checkout: Awaited<ReturnType<typeof workspace.prepare>>;
      let cwd: string | undefined;
      let mainPreset: ResolvedExecutionMetadata["mainPreset"];

      if (mainPresetRecord) {
        const preset = mainPresetRecord;
        const spec = await mainTargetResolver.resolveExecutionSpec({
          presetId: preset.id,
          preset: {
            id: preset.id,
            name: preset.name,
            updatedAt: preset.updatedAt,
            selection: preset.selection,
            ...(preset.skills && { skills: preset.skills }),
            ...(preset.refs && { refs: preset.refs }),
            ...(preset.prompt && { prompt: preset.prompt }),
          },
          explicit: {
            ...(command.selection && { selection: command.selection }),
            ...(command.policy?.runtimeMode && { runtimeMode: command.policy.runtimeMode }),
            ...(command.policy?.interactionMode && { interactionMode: command.policy.interactionMode }),
          },
          inherited: {
            selection: preset.selection,
            runtimeMode: command.policy?.runtimeMode ?? THREAD_RUNTIME_MODE,
            interactionMode: command.policy?.interactionMode ?? "default",
          },
          callerKind: "user_mention",
        }, {
          mode: "thread",
          projectId: binding.projectId,
          slotReadonly: checkedBinding.slot?.readonly === true,
        });
        if (spec.status === "blocked" || !spec.resolvedSelection || !spec.resolvedPolicy) {
          throw new ExecutionPresetError(
            "conflict",
            "Runtime:TargetBlocked",
            spec.issues.map(issue => issue.message).join("; ") || "主线程预设在当前工作区不可用。",
          );
        }
        checkout = await workspace.prepare(checkedBinding, spec.resolvedPolicy.runtimeMode);
        cwd = binding.projectId === null
          ? await resolveScratchDirectory(spec.resolvedPolicy.runtimeMode)
          : checkout?.root;
        if (!cwd) throw new RuntimeError("Runtime:WorktreeUnavailable");
        const verified = await mainTargetResolver.verifyWorkspaceContext(spec, cwd);
        if (verified.status === "blocked" || !verified.resolvedSelection || !verified.resolvedPolicy) {
          throw new ExecutionPresetError(
            "conflict",
            "Runtime:TargetBlocked",
            verified.issues.map(issue => issue.message).join("; ") || "主线程预设在当前工作区不可用。",
          );
        }
        selection = verified.resolvedSelection;
        const { cwd: verifiedCwd, ...resolvedPolicy } = verified.resolvedPolicy;
        policy = resolvedPolicy;
        cwd = verifiedCwd;
        mainPreset = {
          preset: verified.presetSource ?? { presetId: preset.id, presetName: preset.name, presetUpdatedAt: preset.updatedAt },
          ...(preset.skills?.length && { skills: preset.skills }),
          ...(preset.refs?.length && { refs: preset.refs }),
          ...(preset.prompt && { prompt: preset.prompt }),
        };
      } else {
        const resolvedModel = await resolveModel(
          command.selection ?? (binding.projectId ? settings?.().projectOverrides?.[binding.projectId]?.defaultModelSelection : null) ?? undefined,
          command.policy?.interactionMode,
        );
        selection = resolvedModel.selection;
        policy = resolveExecutionPolicy({
          requestedMode: command.policy?.runtimeMode, requestedInteraction: command.policy?.interactionMode,
          ...(managed && { hostCeiling: managed.context.policy.runtimeMode }),
          supportedModes: resolvedModel.supportedRuntimeModes, slotReadonly: checkedBinding.slot?.readonly === true,
        });
        checkout = await workspace.prepare(checkedBinding, policy.runtimeMode);
        cwd = binding.projectId === null
          ? await resolveScratchDirectory(policy.runtimeMode)
          : checkout?.root;
        if (!cwd) throw new RuntimeError("Runtime:WorktreeUnavailable");
      }

      if (phase !== "queue") {
        const adapter = await Effect.runPromise(resolveAdapter(selection.instanceId));
        if (adapter.checkAuthentication) {
          const authenticated = await Effect.runPromise(adapter.checkAuthentication().pipe(
            Effect.mapError(() => new RuntimeError("Runtime:ModelUnavailable")),
          ));
          if (!authenticated) throw new RuntimeError("Runtime:ModelUnavailable", undefined, { reason: "unauthenticated" });
        }
      }
      const resolvedMentions = await validateExecutionMentions(
        command.executionMentions,
        binding.projectId,
        isLaunch ? undefined : command.threadId,
      );
      const resolvedExecution: ResolvedExecutionMetadata | undefined =
        resolvedMentions.length > 0 || mainPreset
          ? {
            ...(resolvedMentions.length > 0 && { executionMentions: resolvedMentions }),
            ...(mainPreset && { mainPreset }),
          }
          : undefined;
      const firstContext: FirstExecutionContext = binding.projectId === null
        ? { ...binding, selection, checkout: null, policy: { ...policy, cwd } }
        : { ...binding, selection, checkout: checkout!, policy: { ...policy, cwd } };
      return {
        checkedBinding,
        firstContext,
        ...(resolvedExecution && { resolvedExecution }),
      };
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
    type FollowUp = { parentThreadId: string; parentRunId: string; agentFollowUp?: boolean; recheck?: () => void };
    const makeSend = (followUp?: FollowUp, checkAdmission?: () => Promise<void>) => createSendMessageUseCase({ claim: attachments.claim.bind(attachments), hasPendingRequests: id => executor.listPendingRequests(id).length > 0, now, authorizeThreadAccess,
      deliverSteer,
      prepare: async command => {
        // Receipt replay precedes prepare, so only new follow-ups need a live target.
        if (checkAdmission) await checkAdmission();
        const end = begin({ source: "runtime", stage: "prepare" }, { threadId: command.threadId, commandId: command.commandId, operation: "send" });
        try { return await prepare(command, workspaceStore.readBinding(command.threadId, "send")); }
        finally { end(); }
      }, store: {
      lookup: key => { requireOpen(); return commands.lookup(key); },
      accept: input => {
        requireOpen();
        const { command } = input;
        const target = !command.executionMentions?.length && command.collaborationEnabled === undefined && !command.references?.length && canSteerPrompt(command.prompt, command.deliveryMode)
          ? executor.steerTarget(command.threadId, input.firstContext.selection, command.expectedRunId) : undefined;
        followUp?.recheck?.();
        return commands.accept({ ...input, ...(target && { steerRunId: target }), ...(followUp && { followUp }) });
      },
    } });
    const launch = createLaunchThreadUseCase({ isolate: workspace.isolate, claim: attachments.claim.bind(attachments), now, authorizeThreadAccess, prepare: async command => {
      const end = begin({ source: "runtime", stage: "prepare" }, { threadId: command.threadId, commandId: command.commandId, operation: "launch" });
      try { return await prepare(command, workspaceStore.resolveBinding(command.binding), "launch"); }
      finally { end(); }
    }, store: {
      replayLaunch: (key, fingerprint) => { requireOpen(); return commands.replayLaunch(key, fingerprint); },
      acceptLaunch: input => {
        requireOpen();
        return commands.acceptLaunch(input);
      },
    } });
    const send = makeSend();
    const nextClaim = Effect.gen(function* () {
      const ready = yield* storeOperation(() => store.claimNext(now(), { isWriterBlockedForCwd }));
      if (ready) return { claim: ready, recheck: true };
      const head = yield* storeOperation(() => store.nextInput());
      if (!head) return null;
      const claim = yield* measureRun(measurement, "preflight", { threadId: head.threadId, inputId: head.id },
        checkoutGate.withPermit(Effect.gen(function* () {
        const prepared = yield* Effect.exit(Effect.gen(function* () {
          if (head.sourceKind === "user" && !head.selection) {
            return yield* Effect.fail(new RuntimeError("Runtime:ModelUnavailable"));
          }
          const binding = yield* storeOperation(() => workspaceStore.readBinding(head.threadId));
          // Keep user-queued inputs pinned to their requested target, while letting delegation callbacks
          // wake the thread's current effective executor and sync latest permissions without widening stricter bounds.
          const effective = head.sourceKind === "delegation_result"
            ? resolveEffectiveThreadContext(head.threadId, head.selection ?? undefined, head.policy ?? undefined)
            : { selection: head.selection ?? undefined, policy: head.policy ?? undefined };
          const preflight = yield* Effect.promise(() => prepare({ scope: LOCAL_COMMAND_SCOPE, commandId: head.id, threadId: head.threadId, prompt: head.prompt,
            ...(effective.selection && { selection: effective.selection }), ...(effective.policy && { policy: effective.policy }) }, binding, "queue"));
          return preflight;
        }));
        if (prepared._tag === "Failure" && Cause.hasInterruptsOnly(prepared.cause)) return yield* Effect.failCause(prepared.cause);
        const cause = prepared._tag === "Failure" ? Cause.squash(prepared.cause) : null;
        return yield* storeOperation(() => store.finishPreflight(head, prepared._tag === "Success"
          ? { firstContext: prepared.value.firstContext, binding: prepared.value.checkedBinding }
          : { error: { message: cause instanceof Error ? cause.message : String(cause), ...(cause instanceof RuntimeError && { code: cause.code }) } },
          now(), executor.listPendingRequests(head.threadId).length > 0, { isWriterBlockedForCwd }));
      })));
      return { claim, recheck: false };
    });
    type Claim = NonNullable<ReturnType<typeof store.claimNext>>;
    function dispatch(claim: Claim, recheck: boolean) {
      const context = claim.firstContext;
      const links = { threadId: claim.threadId, inputId: claim.inputId, runId: claim.runId };
      return Effect.gen(function* () {
        measurement?.observe({ source: "runtime", stage: "scheduled" }, links);
        if (recheck) {
          const current = yield* storeOperation(() => workspaceStore.readBinding(claim.threadId));
          if (current.binding.projectId !== context.projectId || current.binding.worktreeId !== context.worktreeId)
            throw new RuntimeError("Runtime:ThreadBindingChanged");
          if (context.projectId === null) yield* Effect.promise(() => resolveScratchDirectory(context.policy.runtimeMode, context.policy.cwd));
          else yield* Effect.promise(() => workspace.recheck(context));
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
        const providerThreadId = threadSnapshot?.bindings.find(
          binding => binding.instanceId === context.selection.instanceId,
        )?.providerThreadId;
        const continuityPlan = yield* measureRun(measurement, "context", links, storeOperation(() => buildContinuityPlan({
          snapshot: threadSnapshot,
          ledger: threadLedger,
          currentRunId: claim.runId,
          currentInputId: claim.inputId,
          context,
          ...(providerThreadId !== undefined && { targetProviderThreadId: providerThreadId }),
          loadMaterial: () => {
            const isManagedChild = !!delegations.managedChild(claim.threadId);
            const responsibilityState = !isManagedChild && responsibilities &&
              threadSnapshot && !threadSnapshot.thread.readOnly && threadSnapshot.thread.parentThreadId === null
              ? responsibilities.read({ includeClosed: true }, {
                  callerThreadId: claim.threadId,
                  callerKind: "agent",
                  projectId: context.projectId,
                  worktreeId: context.worktreeId,
                })
              : null;
            return {
              board: board.view(claim.threadId),
              pendingRequests: executor.listPendingRequests(claim.threadId),
              ...(!isManagedChild && {
                collaborationRecords: delegations.listByParent(claim.threadId),
                listPendingRequests: executor.listPendingRequests,
              }),
              ...(responsibilityState && { responsibilityState }),
            };
          },
        })));
        const blocks = Effect.promise(async signal => [
          ...(await referenceBlocks(claim, readReference, readStore, workspaceStore, signal)),
          ...(continuityPlan?.block ? [continuityPlan.block] : []),
          ...executionContextBlocks(threadSnapshot, delegationSnapshot, claim.inputId, claim.runId),
        ]);
        yield* executor.dispatchClaimed(
          { ...claim, blocks, ...(continuityPlan && { continuity: continuityPlan.continuity }) },
          providerThreadId,
          resolveRefs(claim.attachmentRefs),
        );
      }).pipe(Effect.catchCause(cause => Effect.gen(function* () {
        if (Cause.hasInterruptsOnly(cause)) return yield* Effect.failCause(cause);
        const error = Cause.squash(cause);
        measurement?.observe({ source: "runtime", stage: "dispatch_failed" }, { ...links, reason: rejectionCode(error) });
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
    async function validateManagedSelection(
      child: NonNullable<ReturnType<typeof delegations.managedChild>>,
      selection: NonNullable<SendCommandInput["selection"]>,
    ) {
      const resolved = await resolveModel(selection, child.context.policy.interactionMode);
      const adapter = await Effect.runPromise(resolveAdapter(resolved.selection.instanceId));
      const capabilities = await Effect.runPromise(adapter.getCapabilities());
      try {
        resolveDelegationPolicy({
          parentRuntimeMode: child.context.policy.runtimeMode,
          parentInteractionMode: child.context.policy.interactionMode,
          requestedMode: child.context.policy.runtimeMode,
          requestedInteraction: child.context.policy.interactionMode,
          cwd: child.context.policy.cwd,
          capabilities,
          selectedOptions: resolved.selection.options,
        });
      } catch (error) {
        if (error instanceof DelegationScopeError) {
          throw new RuntimeError("Runtime:PolicyNotAllowed", "目标驱动无法维持成员既有运行权限边界，已保留草稿。");
        }
        throw error;
      }
      return resolved.selection;
    }
    async function sendManaged(command: SendCommandInput, signal?: AbortSignal,
      caller?: { parentThreadId: string; parentRunId: string; recheck: () => void }, checkAdmission?: () => Promise<void>) {
      const { child, effectiveSelection } = await (async () => {
        await authorizeThreadAccess(command.scope, command.threadId);
        const child = delegations.managedChild(command.threadId);
        if (!child || (caller && child.parentThreadId !== caller.parentThreadId)) throw new RuntimeError("Thread:ReadOnly");
        if (command.collaborationEnabled !== undefined || command.references?.length || command.executionMentions?.length ||
            command.promptFragments?.some(f => f.kind === "thread" || f.kind === "preset" || f.kind === "crew" || f.kind === "child_thread" || f.kind === "target") ||
            (command.policy?.runtimeMode && command.policy.runtimeMode !== child.context.policy.runtimeMode) ||
            (command.policy?.interactionMode && command.policy.interactionMode !== child.context.policy.interactionMode))
          throw new RuntimeError("Runtime:PolicyNotAllowed");
        const effectiveSelection = command.selection
          ? await validateManagedSelection(child, command.selection)
          : child.context.selection;
        return { child, effectiveSelection };
      })().catch(error => {
        rejectCommand("send", command, error);
        throw error;
      });
      const submit = makeSend({
        parentThreadId: child.parentThreadId, parentRunId: caller?.parentRunId ?? child.parentRunId,
        ...(caller && { agentFollowUp: true, recheck: caller.recheck }),
      }, checkAdmission);
      const result = await guarded(1, () => submit({ ...command, selection: effectiveSelection,
        deliveryMode: command.deliveryMode === "steer" ? "steer" : "queue",
        policy: { runtimeMode: child.context.policy.runtimeMode, interactionMode: child.context.policy.interactionMode } }, signal));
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
    const orchestrationFacade = createOrchestrationFacade({
      isolate: workspace.isolateDelegation,
      decisions: executor,
      store: delegations,
      kernel: delegationKernel,
      authorize: authorizeMutation,
      isAuthorizedReference(targetThreadId, sourceThreadId) {
        try {
          if (delegations.managedChild(targetThreadId) || delegations.managedChild(sourceThreadId)) return false;
          const target = workspaceStore.readBinding(targetThreadId);
          return readStore.hasAuthorizedReference?.(targetThreadId, sourceThreadId, target.binding) === true;
        } catch {
          return false;
        }
      },
      authorizeReferenceCutoff(targetThreadId, sourceThreadId) {
        try {
          if (delegations.managedChild(targetThreadId) || delegations.managedChild(sourceThreadId)) return null;
          const target = workspaceStore.readBinding(targetThreadId);
          return readStore.authorizedReferenceCutoff?.(targetThreadId, sourceThreadId, target.binding) ?? null;
        } catch {
          return null;
        }
      },
      send: ({ childThreadId, ...body }, caller, checkAdmission) =>
        sendManaged({ ...body, threadId: childThreadId, scope: LOCAL_COMMAND_SCOPE }, undefined, caller, checkAdmission),
      interruptRun: cancelRunInternal,
      isWriterBlockedForCwd,
      segment: createSegmentReader(readStore.history, threadRead, loadHistory),
      readStore,
      resolvePreset: targetResolutionDeps.resolvePreset,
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
    type HandoffCaller = {
      readonly callerKind: "agent" | "user";
      readonly callerRunId?: string;
      readonly verifiedDelegationIds?: ReadonlySet<string>;
      readonly onTargetsPresented?: (delegationIds: readonly string[]) => void;
      readonly recheck?: () => void;
    };
    const resolveCheckoutBinding = (threadId: string) => {
      try {
        const bound = workspaceStore.readBinding(threadId);
        const checkoutPath = bound.slot?.checkoutPath ?? bound.project?.workspaceRoot ?? null;
        const isGitProject = bound.project !== null && bound.project.repositoryIdentity !== null;
        return { binding: bound.binding, checkoutPath, isGitProject };
      } catch {
        return null;
      }
    };
    const readHandoff = async (
      threadId: string,
      query: HandoffReadQuery,
      caller: HandoffCaller = { callerKind: "user" },
    ) => {
      await authorizeMutation(threadId);
      caller.recheck?.();
      if (caller.callerKind === "agent" && delegations.managedChild(threadId)) {
        throw new RuntimeError("Thread:ReadOnly");
      }
      if (!responsibilities) return { responsibilities: [], handoffs: [] };
      const resolved = resolveCheckoutBinding(threadId);
      if (!resolved) throw new RuntimeError("Thread:NotFound");
      let currentCandidate: Awaited<ReturnType<typeof inspectGitCandidateDetailed>> extends infer R
        ? R extends { readonly ok: true; readonly candidate: infer C } ? C | undefined : undefined
        : undefined;
      let candidateIssue: string | undefined;
      const shouldInspectCandidate =
        query.includeCandidate !== false &&
        (query.includeCandidate === true || query.deliverableRef !== undefined || query.ownerThreadId !== undefined);
      if (shouldInspectCandidate) {
        const source = responsibilities.resolveCandidateSource({
          callerThreadId: threadId,
          callerKind: caller.callerKind,
          mode: "read",
          ...(query.deliverableRef !== undefined && { deliverableRef: query.deliverableRef }),
          ...(query.ownerThreadId !== undefined && { explicitSourceThreadId: query.ownerThreadId }),
          ...(query.includeCandidate !== undefined && { includeCandidate: query.includeCandidate }),
        });
        if (source.authorized && source.sourceThreadId) {
          const sourceCheckout = resolveCheckoutBinding(source.sourceThreadId);
          if (sourceCheckout?.checkoutPath && sourceCheckout.isGitProject) {
            const inspected = await inspectGitCandidateDetailed(sourceCheckout.checkoutPath);
            if (inspected.ok) {
              currentCandidate = inspected.candidate;
            } else {
              candidateIssue = inspected.message;
            }
          }
        }
      }
      await authorizeMutation(threadId);
      caller.recheck?.();
      return responsibilities.read(query, {
        callerThreadId: threadId,
        callerKind: caller.callerKind,
        projectId: resolved.binding.projectId,
        worktreeId: resolved.binding.worktreeId,
        ...(currentCandidate && { currentCandidate }),
        ...(candidateIssue && { candidateIssue }),
      });
    };
    const transferHandoff = async (
      callerThreadId: string,
      body: HandoffTransferBody,
      caller: HandoffCaller = { callerKind: "user" },
    ) => {
      await authorizeMutation(callerThreadId);
      caller.recheck?.();
      if (!responsibilities) throw new RuntimeError("Runtime:PolicyNotAllowed", "交付责任台账未启用。");
      if (delegations.managedChild(callerThreadId)) throw new RuntimeError("Thread:ReadOnly");
      const operator = caller.callerKind === "agent" ? `agent:${callerThreadId}` : "user";
      const action = body.action ?? "transfer";
      const sourceResolution = responsibilities.resolveCandidateSource({
        callerThreadId,
        callerKind: caller.callerKind,
        mode: "transfer",
        action,
        deliverableRef: body.deliverableRef,
        ...(body.fromThreadId !== undefined && { explicitSourceThreadId: body.fromThreadId }),
        ...(body.toThreadId !== undefined && { toThreadId: body.toThreadId }),
      });
      const sourceThreadId = sourceResolution.authorized ? sourceResolution.sourceThreadId : null;
      const sourceCheckout = sourceThreadId ? resolveCheckoutBinding(sourceThreadId) : null;

      let writerUnknown = false;
      let writerUnknownReason: string | undefined;
      const cwdsToCheck = new Set<string>();
      const checkUnconfirmedCancel = (snap: Pick<ThreadSnapshot, "attempts" | "runs"> | null, label: string, checkedThreadId: string) => {
        if (writerUnknown || !snap) return;
        const latestAttempt = snap.attempts.at(-1);
        if (!latestAttempt || latestAttempt.native.kind === "terminal") return;
        if (latestAttempt.dispatch.kind === "notSent" || latestAttempt.dispatch.kind === "rejected") return;
        if (!latestAttempt.cancellation) return;
        const latestRun = snap.runs.find(run => run.id === latestAttempt.runId);
        if (latestRun?.firstContext?.policy.runtimeMode === "read-only") return;
        if (latestAttempt.cancellation.delivery === "pending") {
          writerUnknown = true;
          writerUnknownReason = `${label}中断确认状态未知，需先确认写者已退出后再正式操作。`;
          return;
        }
        if (latestAttempt.cancellation.delivery === "unconfirmed") {
          const runStillActive = !latestRun || !("finishedAt" in latestRun);
          const runCwd = latestRun?.firstContext?.policy.cwd;
          const stillUnconfirmed = runStillActive || executor.hasOpenSession(checkedThreadId) || (runCwd ? isWriterBlockedForCwd(runCwd) : false);
          if (stillUnconfirmed) {
            writerUnknown = true;
            writerUnknownReason = `${label}中断确认状态未知，需先确认写者已退出后再正式操作。`;
          }
        }
      };

      if (sourceThreadId) {
        const sourceSnap = readStore.snapshot(sourceThreadId);
        checkUnconfirmedCancel(sourceSnap, "原责任线程", sourceThreadId);
        const candidateCheckoutPaths: string[] = [];
        if (sourceCheckout?.checkoutPath) {
          cwdsToCheck.add(sourceCheckout.checkoutPath);
          candidateCheckoutPaths.push(sourceCheckout.checkoutPath);
        } else {
          const latestCwd = sourceSnap?.runs.at(-1)?.firstContext?.policy.cwd;
          if (latestCwd) {
            cwdsToCheck.add(latestCwd);
            candidateCheckoutPaths.push(latestCwd);
          }
        }
        if (body.candidateBaseline?.checkoutPath) {
          cwdsToCheck.add(body.candidateBaseline.checkoutPath);
          candidateCheckoutPaths.push(body.candidateBaseline.checkoutPath);
          const canonicalRequested = await canonicalizeCheckoutPath(body.candidateBaseline.checkoutPath);
          if (canonicalRequested) {
            cwdsToCheck.add(canonicalRequested);
            candidateCheckoutPaths.push(canonicalRequested);
          }
        }
        const relevantChildren = responsibilities.listRelevantChildWriters({
          sourceThreadId,
          deliverableRef: body.deliverableRef,
          ...(body.associatedDelegationIds && { associatedDelegationIds: body.associatedDelegationIds }),
          ...(body.associatedInputIds && { associatedInputIds: body.associatedInputIds }),
          candidateCheckoutPaths,
        });
        for (const child of relevantChildren) {
          const childSnap = readStore.snapshot(child.childThreadId);
          checkUnconfirmedCancel(childSnap, `原责任线程关联写者成员 ${child.handle}`, child.childThreadId);
          if (child.childCwd) cwdsToCheck.add(child.childCwd);
        }
      }
      if (!writerUnknown) {
        for (const cwd of cwdsToCheck) {
          const canonicalCwd = await canonicalizeCheckoutPath(cwd);
          if (isWriterBlockedForCwd(cwd) || (canonicalCwd && isWriterBlockedForCwd(canonicalCwd))) {
            writerUnknown = true;
            writerUnknownReason = `候选目录 ${cwd} 仍有未确认退出的写者进程，已阻止正式操作。`;
            break;
          }
        }
      }

      const candidateCheck = writerUnknown || !sourceCheckout
        ? {}
        : await verifyHandoffCandidate({
          action,
          expectedCheckoutPath: sourceCheckout.checkoutPath,
          isGitProject: sourceCheckout.isGitProject,
          ...(body.candidateBaseline && { requested: body.candidateBaseline }),
        });

      await authorizeMutation(callerThreadId);
      caller.recheck?.();
      const result = responsibilities.transfer(
        body,
        now(),
        {
          callerThreadId,
          callerKind: caller.callerKind,
          ...(caller.callerRunId && { callerRunId: caller.callerRunId }),
          operator,
          ...(caller.verifiedDelegationIds && { verifiedDelegationIds: caller.verifiedDelegationIds }),
          ...(caller.onTargetsPresented && { onTargetsPresented: caller.onTargetsPresented }),
          ...(caller.recheck && { recheck: caller.recheck }),
        },
        {
          writerUnknown,
          ...(writerUnknownReason && { writerUnknownReason }),
          ...(sourceCheckout && { candidateCheckoutPath: sourceCheckout.checkoutPath }),
          ...candidateCheck,
        },
      );
      if (result.kind === "transferred" && accepting) Queue.offerUnsafe(wake, undefined);
      return result;
    };
    const forks = new Map<string, { threadId: string; runId: string; result: ReturnType<typeof createFork> }>();
    return {
      delegationKernel,
      presets,
      readHandoff,
      transferHandoff,
      readBoardSource(threadId: string, query: BoardSourceQuery) {
        requireOpen();
        return readBoardSource(board, readStore.history, threadId, query);
      },
      readBoard(threadId: string) {
        requireOpen();
        const result = board.view(threadId);
        if (!result) throw new RuntimeError("Thread:NotFound");
        return result;
      },
      orchestration: {
        sessions,
        facade: orchestrationFacade,
        createHandler: (queryRunDetails: QueryRunDetails) => createOrchestrationHandler({
          runDetails: { queryRunDetails, authorizeAgent }, sessions, board, now, store: delegations, facade: orchestrationFacade, presets,
          handoff: { read: readHandoff, transfer: transferHandoff },
        }),
      },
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
          for (const id of ids) {
            tryRecoverUnconfirmedWriters(id);
            if (executor.hasOpenSession(id) || [...unconfirmedWriteCwds.values()].some(owners => owners.has(id)))
              throw new RuntimeError("Workspace:Busy");
          }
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
        const snap = readStore.snapshot(threadId);
        const latestRun = snap?.runs.at(-1);
        const queuedHead = (snap?.inputs ?? [])
          .filter(item => item.status === "queued" && item.deliveryMode !== "steer")
          .sort((a, b) => a.position - b.position || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))[0];
        const resumeMode = queuedHead?.policy?.runtimeMode ?? latestRun?.firstContext?.policy.runtimeMode;
        const boundCheckout = resolveCheckoutBinding(threadId)?.checkoutPath ?? undefined;
        const resumeCwd = latestRun?.firstContext?.policy.cwd ?? boundCheckout;
        const writerBlocked = Boolean(resumeCwd && resumeMode !== "read-only" && isWriterBlockedForCwd(resumeCwd));
        if (writerBlocked) {
          return { kind: "blocked" as const, reason: "busy" as const };
        }
        const writerExitUnconfirmed = resumeMode !== "read-only" && (executor.hasOpenSession(threadId) || writerBlocked);
        const result = store.resumeThread(
          threadId,
          commandId,
          CONTINUE_PROMPT,
          now(),
          executor.listPendingRequests(threadId).length > 0,
          { writerExitUnconfirmed },
        );
        if (result.kind !== "blocked") Queue.offerUnsafe(wake, undefined);
        return result;
      },
      async queueAction(threadId: string, inputId: string, action: QueueAction, signal?: AbortSignal) {
        await authorizeMutation(threadId);
        const thread = readStore.snapshot(threadId)?.thread;
        if (thread?.archivedAt) throw new RuntimeError("Thread:Archived");
        if (thread?.readOnly && !thread.canFollowUp) throw new RuntimeError("Thread:ReadOnly");
        if (action.kind === "promote_to_steer" && executor.listPendingRequests(threadId).length) throw new RuntimeError("Runtime:PendingRequestBlocksAction");
        let target: string | undefined;
        if (action.kind === "promote_to_steer") {
          const queuedItem = readStore.snapshot(threadId)?.inputs?.find(item => item.id === inputId);
          if (!queuedItem?.selection || !queuedItem.policy?.runtimeMode || !queuedItem.policy.interactionMode)
            throw new RuntimeError("Runtime:SteerUnavailable");
          const resolved = await resolveModel(queuedItem.selection, queuedItem.policy.interactionMode, true);
          if (!resolved.supportedRuntimeModes.includes(queuedItem.policy.runtimeMode))
            throw new RuntimeError("Runtime:PolicyNotAllowed");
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
        if (action.kind === "edit" && action.selection) {
          const managed = delegations.managedChild(threadId);
          if (managed) {
            const validated = await validateManagedSelection(managed, action.selection);
            action = { ...action, selection: validated };
          }
        }
        if (action.kind === "edit" && action.attachments?.length) action = { ...action, attachments: await attachments.claim(threadId, action.attachments) };
        const prompt = store.mutateInput(threadId, inputId, action, target, now(), resolvedMentions);
        try {
          if (action.kind === "promote_to_steer" && target) await deliverSteer(inputId, target, prompt, signal, readStore.snapshot(threadId)?.inputs?.find(row => row.id === inputId)?.attachments);
        } finally { Queue.offerUnsafe(wake, undefined); }
        return { inputId };
      },
      async cancelRun(threadId: ThreadId, runId: RunId) {
        await authorizeMutation(threadId);
        return cancelRunInternal(threadId, runId);
      },
      threadCounts,
      pendingRequestKinds(threadId: ThreadId) {
        return executor.listPendingRequests(threadId).map(({ attemptId, kind }) => ({ attemptId, kind }));
      },
      subscribePendingRequestChanges(listener: (id: ThreadId) => void) {
        pendingListeners.add(listener);
        return () => { pendingListeners.delete(listener); };
      },
      threadRead, subscribeLiveStream: liveHub.subscribe.bind(liveHub),
      usageSummary: readStore.usageSummary,
      async launchThread(command: Parameters<typeof launch>[0]) {
        requireOpen();
        command = normalizeCommandFragments(command, "launch");
        const result = await guarded(1, () => launch(command));
        if (accepting && result.kind === "accepted") Queue.offerUnsafe(wake, undefined);
        return result;
      },
      async sendMessage(command: Parameters<typeof send>[0], signal?: AbortSignal) {
        requireOpen();
        command = normalizeCommandFragments(command, "send");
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
export function makeRuntimeHostLayer(authorizeThreadAccess: AuthorizeThreadAccess, resolveScratchDirectory: ResolveScratchDirectory, continueThreadsAfterRestart = false, settings?: () => ServerSettings, blockedWorkspaces: ReadonlySet<string | undefined> = new Set(), resolveDriverDisplayName?: (driverKind: ProviderDriverKind) => string, paths = runtimePaths(), processMonitor?: ProviderProcessMonitor, measurement?: MeasurementRecorder) {
  return Layer.effect(RuntimeHost, startRuntimeHost(authorizeThreadAccess, resolveScratchDirectory, continueThreadsAfterRestart, settings, blockedWorkspaces, resolveDriverDisplayName, paths, processMonitor, measurement));
}
