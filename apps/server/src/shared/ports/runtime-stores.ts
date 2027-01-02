import type { GitRefVerificationStore } from "./git-ref-verification.ts";
import type { RecoveryAdmission } from "../recovery-command.ts";
import type { HistoryImports } from "./history-import.ts";
import type { HandoffStore } from "./handoff.ts";
import type { ConversationStore } from "./conversation.ts";
import type { ConversationInsightsStore } from "./conversation-insights.ts";
import type { HistoryRound, ThreadExecutionOutcomes } from "@workloom/contracts";
import type { BoardCaller, WorkingBoardStore } from "./working-board.ts";
import type { ThreadHistory } from "./thread-history.ts";
import type { DelegationStore, MemberFollowUpAuthority } from "./delegations.ts";
import type { ExecutionPresetsStore } from "./execution-presets.ts";
import type { ProviderUsageObservation } from "@workloom/provider-core";
import type { RuntimeErrorCode } from "@workloom/contracts";

import { Context } from "effect";
import type {
  AcceptSendResult, ResumeResult, ResumeTarget, QueueAction, ThreadInput,
  MemberFollowUpReceipt,
  AttemptDispatch,
  AttemptTrace, TraceQuery,
  AttemptId,
  AttemptUsage,
  CompactionEventPhase,
  CompactionObservationCapability,
  ContinuityMaterialMode,
  ExecutionMentionMarkerEntry,
  PresetSkillRef,
  PresetSourceVersion,
  Project,
  ProjectId,
  ProviderThreadId,
  ProviderTurnId,
  Run,
  RunUsageItem,
  UsageAggregate,
  UsageRange, UsageSummaryResponse,
  LaunchThreadBody,
  ModelSelection,
  RequestedPolicy,
  LaunchThreadResult,
  ThreadBinding,
  WorktreeSlot,
  AttemptNative,
  CommandReceipt,
  DispatchLoss,
  ErrorInfo,
  FirstExecutionContext,
  IsoDateTime,
  NativeTerminalObservation,
  NonNegativeInt,
  ProviderSessionId,
  RunId,
  Attempt,
  SendCommandInput,
  ThreadChangesPage,
  ThreadId,
  ThreadSnapshotWithHistory,
  ThreadSummary,
} from "@workloom/contracts";

export type LaunchCommand = LaunchThreadBody & { readonly scope: string };
type LaunchKey = Pick<LaunchCommand, "scope" | "commandId" | "threadId">;

export interface ResolvedExecutionMetadata {
  readonly executionMentions?: readonly ExecutionMentionMarkerEntry[];
  readonly mainPreset?: {
    readonly preset: PresetSourceVersion;
    readonly skills?: readonly PresetSkillRef[];
    readonly refs?: readonly string[];
    readonly prompt?: string;
  };
}

export type RunPreparation = {
  readonly firstContext: FirstExecutionContext;
  readonly checkedBinding?: WorkspaceBinding;
  readonly resolvedExecution?: ResolvedExecutionMetadata;
};

/** Pinned intent can join a real queue without preparing an execution context. */
export type QueuePreparation = {
  readonly selection: ModelSelection;
  readonly policy: RequestedPolicy;
  readonly checkedBinding: WorkspaceBinding;
  readonly resolvedExecution?: ResolvedExecutionMetadata;
};

export type CommandPreparation = RunPreparation | QueuePreparation;

type AcceptSendStoreResult =
  | Exclude<AcceptSendResult, { kind: "accepted" }>
  /** No writes: the thread is now idle, so prepare a Run before attempting admission again. */
  | { readonly kind: "prepareRun" }
  | (Extract<AcceptSendResult, { kind: "accepted" }> & {
      /** Present only when this transaction newly persisted a `delivery_mode = 'steer'` input. */
      readonly steerRunId?: RunId;
      /** A fresh correction replaced a failed inbox entry; keep the queue paused. */
      readonly retryHead?: true;
    });

export interface SendCommandStore {
  readonly attachmentIds: (threadId?: string) => ReadonlySet<string>;
  readonly replayLaunch: (key: LaunchKey, fingerprint: string) => LaunchThreadResult | null;
  readonly acceptLaunch: (input: {
    readonly command: LaunchCommand;
    readonly payloadFingerprint: string;
    readonly checkedBinding: WorkspaceBinding;
    readonly at: IsoDateTime;
  } & RunPreparation) => LaunchThreadResult;
  readonly isLaunchInput: (inputId: string) => boolean;
  readonly applyGeneratedTitle: (inputId: string, prompt: string, title: string, at: IsoDateTime) => void;
  readonly readFollowUpReceipt: (threadId: string, commandId: string) => MemberFollowUpReceipt | null;
  readonly lookup: (key: Pick<SendCommandInput, "scope" | "commandId">, readableThreadId?: string) => {
    readonly steerFailed?: boolean;
    readonly steerUnconfirmed?: boolean;
    readonly receipt: CommandReceipt;
    readonly payloadFingerprint: string;
  } | null;
  /** Recheck the receipt, approval, binding, and queue in the same transaction as the acceptance writes. */
  readonly accept: (input: {
    readonly steerRunId?: string;
    readonly hasPendingRequests?: boolean;
    readonly followUp?: { parentThreadId: string; parentRunId: string; userMode?: FirstExecutionContext["policy"]["runtimeMode"]; authority?: MemberFollowUpAuthority; agentFollowUp?: boolean };
    readonly command: SendCommandInput;
    /** SHA-256 fingerprint of the user-controlled payload (persisted in `command_receipts.payload_hash`). */
    readonly payloadFingerprint: string;
    readonly at: IsoDateTime;
  } & CommandPreparation) => AcceptSendStoreResult;
}

export interface ThreadReadStore {
  readonly gitRefVerification?: GitRefVerificationStore;
  readonly withSnapshotRead?: <T>(read: () => T & (T extends PromiseLike<unknown> ? never : unknown)) => T;
  readonly executionOutcomes?: (threadId: ThreadId, runId: string) => ThreadExecutionOutcomes | null;
  readonly imports?: HistoryImports;
  readonly trace: (query: TraceQuery) => AttemptTrace;
  readonly records?: ConversationStore;
  readonly history: ThreadHistory;
  readonly referencePreview: (sourceId: string) => string | null;
  readonly referenceSource: (sourceId: string) => Pick<ThreadSummary, "title" | "archivedAt" | "settledAt"> & { projectName: string | null } | null;
  readonly hasReference: (targetId: string, inputId: string, sourceId: string) => boolean;
  readonly authorizedReferenceCutoff?: (
    targetId: string,
    sourceId: string,
    specificInputId?: string,
  ) => { readonly maxEventRowId: number; readonly grantedAt: string } | null;
  readonly threadIds: () => readonly string[];
  /** Undefined for a missing thread, null when the thread is idle. */
  readonly activeRun: (threadId: ThreadId) => ThreadSummary["activeRun"] | undefined;
  readonly runCheckout: (threadId: ThreadId, runId: RunId) => FirstExecutionContext["checkout"] | undefined;
  /** Order by updatedAt DESC, id DESC. The sidebar index also needs archived roots on reconnect. */
  readonly list: (input: {
    readonly settled?: boolean;
    readonly includeArchived?: boolean;
    readonly limit: number;
    readonly after?: { readonly updatedAt: IsoDateTime; readonly threadId: ThreadId };
  }) => readonly ThreadSummary[];
  readonly snapshot: (threadId: ThreadId, window?: { limit: number; offset?: number }) => Omit<ThreadSnapshotWithHistory, "pendingRequests" | "history"> | null;
  /** Read after the cursor, or require resync outside [first retained seq - 1, last seq]. */
  readonly changes: (input: {
    readonly threadId: ThreadId;
    readonly afterSeq: NonNegativeInt;
    readonly limit: number;
  }) => ThreadChangesPage;
  readonly usageSummary: (input: {
    readonly allowedThreads?: readonly string[];
    readonly projectId?: string;
    readonly model?: string;
    readonly instanceId?: string;
    readonly range?: UsageRange;
    readonly threadId?: string;
    readonly limit?: number;
  }) => {
    readonly coverage: readonly string[];
    readonly attempts: NonNullable<UsageSummaryResponse["attempts"]>;
    readonly byProject: NonNullable<UsageSummaryResponse["byProject"]>;
    readonly byThread: NonNullable<UsageSummaryResponse["byThread"]>;
    readonly totals: UsageAggregate;
    readonly byInstance: ReadonlyMap<string, UsageAggregate>;
    readonly byRun: readonly RunUsageItem[];
    readonly byModel: readonly { instanceId: string; model: string; usage: UsageAggregate }[];
    readonly byDay: readonly { date: string; byInstance: ReadonlyMap<string, UsageAggregate>; totals: UsageAggregate }[];
  };
}

export type DispatchIntent = Attempt & {
  readonly dispatch: { readonly kind: "possiblyDelivered"; readonly loss: null };
  readonly native: { readonly kind: "unobserved" };
};

export type ExecutionFact =
  | Exclude<AttemptDispatch, { kind: "possiblyDelivered" }>
  | { readonly kind: "possiblyDelivered"; readonly loss: DispatchLoss }
  | (Exclude<AttemptNative, { kind: "unobserved" }> & { readonly adoptedSkills?: readonly string[]; readonly usage?: AttemptUsage });

import type { AttemptPlanSnapshot, LivePlan, RunTimelineEntry, RuntimeRequestDecisionRecord, RuntimeRequestReview } from "@workloom/contracts";

export interface UsageObservation extends ProviderUsageObservation {
  readonly session: ProviderSessionId;
  readonly turn: ProviderTurnId;
  readonly at: IsoDateTime;
}

export interface RequestAnswerStore {
  readonly reserve: (intent: Omit<RuntimeRequestReview, "state"> & {
    threadId: ThreadId;
    providerThreadId: ProviderThreadId;
    providerSessionId: ProviderSessionId;
    providerTurnId: ProviderTurnId | null;
    parentRunId: RunId | null;
  }) => number;
  readonly claimed: (attemptId: AttemptId, requestId: string) => boolean;
  readonly reject: (id: number, reason: "notSent" | "rejected") => void;
  readonly record: (id: number, decision: RuntimeRequestDecisionRecord) => void;
}

export interface RuntimeExecutionStore {
  readonly records?: ConversationStore;
  recordTimelineItem?: (runId: string, entry: RunTimelineEntry) => RunTimelineEntry;
  recordPlanSnapshot?: (input: {
    readonly threadId: ThreadId;
    readonly runId: RunId;
    readonly attemptId: AttemptId;
    readonly providerSessionId: ProviderSessionId;
    readonly providerThreadId: ProviderThreadId;
    readonly providerTurnId: ProviderTurnId;
    readonly plan: LivePlan;
    readonly at: IsoDateTime;
  }) => AttemptPlanSnapshot | null;
  readonly answers: RequestAnswerStore;
  recordAttemptUsage?: (input: { readonly runId: RunId; readonly attemptId: AttemptId; readonly usage: AttemptUsage;
    readonly observation?: UsageObservation }) => void;
  recordCompaction?: (input: {
    readonly threadId: ThreadId;
    readonly instanceId: string;
    readonly providerThreadId: ProviderThreadId;
    readonly runId?: RunId;
    readonly attemptId?: AttemptId;
    readonly providerTurnId?: string;
    readonly compactionId?: string;
    readonly phase: CompactionEventPhase;
    readonly capability: CompactionObservationCapability;
    readonly summary?: string;
    readonly errorMessage?: string;
    readonly at: IsoDateTime;
  }) => boolean;
  /** An unanswered request or an unresolved submission prevents automatic continuation of its Run. */
  setAwaitingRequest?: (input: { readonly runId: RunId; readonly at?: string; readonly awaiting: boolean; readonly answerable?: boolean; readonly refresh?: boolean }) => void;
  /** Claim a prepared Run from an active queue, or one explicitly admitted as an original-run continuation. */
  readonly claimNext: (
    at: IsoDateTime,
    options?: {
      readonly isWriterBlockedForCwd?: (cwd: string) => boolean;
      readonly canClaim?: (context: FirstExecutionContext) => boolean;
    },
  ) => {
    readonly runId: RunId;
    readonly threadId: ThreadId;
    readonly prompt: string;
    readonly inputId: string;
    readonly references: ThreadInput["references"] | null;
    readonly attachmentRefs?: ThreadInput["attachments"];
    readonly firstContext: FirstExecutionContext;
    readonly originalResume?: true;
  } | null;
  readonly sharedCheckout: (runId: RunId) => boolean;
  readonly failPreparation: (input: {
    readonly runId: RunId;
    readonly at: IsoDateTime;
    readonly error: ErrorInfo;
  }) => void;
  /** Commit binding and dispatch intent once; false means do not call the Provider. */
  readonly recordIntent: (input: {
    readonly threadId: ThreadId;
    readonly attempt: DispatchIntent;
    readonly providerSessionId: ProviderSessionId;
    readonly correlationKey?: string;
    readonly continuity?: {
      readonly basis?: NonNullable<NonNullable<HistoryRound["continuity"]>["basis"]>;
      readonly previousRunId?: RunId;
      readonly previousInstanceId?: string;
      readonly previousProviderThreadId?: ProviderThreadId;
      readonly materialMode: ContinuityMaterialMode;
      readonly sessionReused: boolean;
      readonly coveredThroughInputId?: string | null;
      readonly gapSummary?: string;
    };
  }) => boolean;
  readonly recordFact: (input: {
    readonly runId: RunId;
    readonly attemptId: AttemptId;
    readonly at: IsoDateTime;
    readonly fact: ExecutionFact;
    readonly resultBody?: string;
  }) => void;
  /** On shutdown with continuation disabled, hold undelivered work and settle interrupted runs. */
  readonly shutdownActiveRuns: (at: IsoDateTime) => void;
  readonly recoverPreviousProcess: (at: IsoDateTime) => void;
}


export interface RestartCandidate {
  runId: RunId;
  threadId: ThreadId;
  firstContext: FirstExecutionContext;
  createdAt: IsoDateTime;
  finishedAt: IsoDateTime;
  awaitingRequest?: boolean;
}

export type ResumeRejection =
  | { kind: "runtime_error"; code: RuntimeErrorCode; referenceId?: string; params?: Readonly<Record<string, string | number>> }
  | { kind: "preset_error"; status: "not_found" | "forbidden" | "bad_request" | "conflict"; code: string; message: string };

export interface HostExecutionStore extends RuntimeExecutionStore {
  /** Return the head queued inbox input for an `active` thread with no active Run, or `null`. */
  readonly nextInput: (skipThreads?: ReadonlySet<ThreadId>, retryThreadId?: ThreadId) => ThreadInput | null;
  /** Atomically verify queue head, live pending requests, and binding; pause on error or promote to a `queued` Run. */
  readonly finishPreflight: (
    head: ThreadInput,
    result: { firstContext: FirstExecutionContext; binding: WorkspaceBinding } | { error: ErrorInfo },
    at: string,
    pending?: boolean,
    options?: {
      readonly isWriterBlockedForCwd?: (cwd: string) => boolean;
      readonly retryOnly?: boolean;
    },
  ) => ReturnType<RuntimeExecutionStore["claimNext"]>;
  /** Mutate a queued inbox input (edit/reorder/cancel/promote_to_steer); `steerRunId` is used only for `promote_to_steer`. */
  readonly mutateInput: (threadId: string, inputId: string, action: Exclude<QueueAction, { kind: "retry" }>, steerRunId: string | undefined, at: string, resolvedMentions?: readonly ExecutionMentionMarkerEntry[]) => string;
  /** ACK dispatches, explicit rejection releases/cancels, and unknown delivery reserves the input until the user reconciles it. */
  readonly finishSteer: (id: string, ok: boolean | "unknown" | "unavailable", at: string) => void;
  readonly recoverPreviousProcess: (at: IsoDateTime, continueQueue?: boolean) => RestartCandidate[];
  /** Reserve a command before asynchronous original-run preparation. */
  readonly claimResume: (threadId: string, commandId: string, target: ResumeTarget | undefined,
    allowNew: boolean) => RecoveryAdmission<ResumeResult | ResumeRejection>;
  readonly rejectResume: (commandId: string, rejection: ResumeRejection) => void;
  /** Check the target on first admission only. An original-run continuation leaves the queue state unchanged. */
  readonly resumeThread: (
    threadId: string,
    commandId: string,
    prompt: string,
    at: string,
    pending: boolean,
    options?: {
      readonly writerExitUnconfirmed?: boolean;
      readonly writerBlocked?: boolean;
      readonly expectedTarget?: ResumeTarget | undefined;
      readonly admitted?: boolean;
      readonly originalPreparation?: { firstContext: FirstExecutionContext; checkedBinding: WorkspaceBinding } | { error: unknown };
    },
  ) => ResumeResult;
  /** Enqueue a circuit-broken `restart_auto` continuation (`scope = 'system'`, `payload_hash = 'restart_auto'`). */
  readonly enqueueRestart: (source: RestartCandidate, prompt: string, cutoff: string, limit: number, enabled: boolean) => "queued" | "skipped" | "limited";
}

export interface RuntimeStores {
  readonly handoffs: HandoffStore;
  authorizeAgent(caller: BoardCaller): {
    rootId: string; runId: string; attemptId: string; members: ReadonlySet<string>;
  };
  board: WorkingBoardStore;
  insights: ConversationInsightsStore;
  delegations: DelegationStore;
  presets: ExecutionPresetsStore;
  commands: SendCommandStore;
  execution: HostExecutionStore;
  threads: ThreadReadStore;
  workspace: WorkspaceStore;
  cancellation: CancellationStore;
}

export const RuntimeStores = Context.Service<RuntimeStores>("RuntimeStores");

export interface WorkspaceBinding {
  readonly binding: ThreadBinding;
  readonly project: Project | null;
  readonly slot: WorktreeSlot | null;
}

type ForkFailure = "notSent" | "rejected" | "unsupported";

interface ForkIdentity {
  readonly sourceId: string;
  readonly runId: string;
  readonly targetId: string;
  readonly attemptId: string;
  readonly instanceId: string;
  readonly driver: string;
  readonly providerThreadId: string;
  readonly turnId: string;
}

export interface WorkspaceStore {
  readonly claimFork: (identity: ForkIdentity) => { fresh: true } | { fresh: false; nativeId: string | null; failure: ForkFailure | null };
  readonly rejectFork: (targetId: string, failure: ForkFailure) => void;
  readonly confirmFork: (targetId: string, nativeId: string) => void;
  readonly branchChildren: (ids: readonly string[]) => readonly string[];
  readonly hasSourceRun: (threadId: string, runId: string) => boolean;
  readonly recordFork: (sourceId: string, runId: string, turnNumber: number, childId: string, providerThreadId: string, context: FirstExecutionContext, at: string) => ThreadSummary;
  readonly projectThreadIds: (id: ProjectId) => ThreadId[];
  readonly listProjects: () => Project[];
  readonly getProject: (id: ProjectId) => Project & { directoryIdentity?: string | null };
  readonly relocateProject: (id: ProjectId, expectedRoot: string, next: Pick<Project, "workspaceRoot" | "repositoryIdentity"> & { directoryIdentity?: string | null }, verifiedAlias?: string) => Project;
  readonly renameProject: (id: ProjectId, name: string) => Project;
  readonly setProjectStatus: (id: ProjectId, status: Project["status"]) => Project;
  readonly registerProject: (input: Omit<Project, "id" | "status"> & { directoryIdentity?: string | null }) => Project;
  readonly deleteSlot: (id: string) => void;
  readonly releasedDelegation: (projectId: ProjectId, worktreeId: string, path: string) => string | undefined;
  readonly requireCheckoutIdle: (projectId: ProjectId, worktreeId: string | null, path: string) => void;
  readonly listSlots: (projectId: ProjectId) => WorktreeSlot[];
  readonly registerSlot: (input: Omit<WorktreeSlot, "id">, discoveredId?: string) => WorktreeSlot;
  readonly resolveBinding: (binding: ThreadBinding) => WorkspaceBinding;
  readonly readBinding: (threadId: ThreadId, purpose?: "send") => WorkspaceBinding;
  readonly assertIsolationIdle: (threadId: ThreadId, projectId: ProjectId) => void;
  readonly bindIsolation: (threadId: ThreadId, projectId: ProjectId, slotId: string, at: IsoDateTime) => ThreadSummary;
  readonly setBinding: (threadId: ThreadId, binding: ThreadBinding, at: IsoDateTime) => ThreadSummary;
  readonly rename: (threadId: ThreadId, title: string, at: IsoDateTime, expectedThroughSeq?: number) => ThreadSummary;
  readonly settle: (threadId: ThreadId, at: IsoDateTime, expectedThroughSeq?: number) => ThreadSummary;
  readonly pendingDeletions: () => readonly string[];
  readonly prepareDelete: (threadId: ThreadId, at: IsoDateTime, expectedThroughSeq?: number) => string[];
  readonly deleteThread: (threadId: ThreadId) => void;
  readonly archive: (threadId: ThreadId, at: IsoDateTime, expectedThroughSeq?: number) => ThreadSummary;
  readonly restore: (threadId: ThreadId, at: IsoDateTime, expectedThroughSeq?: number) => ThreadSummary;
  readonly unsettle: (threadId: ThreadId, at: IsoDateTime, expectedThroughSeq?: number) => ThreadSummary;
}

export interface CancelTarget {
  readonly threadId: ThreadId;
  readonly runId: RunId;
  readonly attemptId: AttemptId;
  readonly providerSessionId: ProviderSessionId;
  readonly providerThreadId: ProviderThreadId;
  readonly providerTurnId: ProviderTurnId;
}

type CancelDelivery = NonNullable<Attempt["cancellation"]>["delivery"];

export interface CancellationStore {
  checkoutAvailable(threadId: string, runId: string): boolean;
  rewind(threadId: string, ids: string[], throughSeq: number, at: string, binding?: { instanceId: string; nativeId: string | null }): boolean;
  readonly cancelQueued: (threadId: ThreadId, runId: RunId, at: IsoDateTime) => boolean;
  readonly read: (threadId: ThreadId, runId: RunId) => {
    readonly status: Run["status"];
    readonly attemptId: AttemptId | null;
    readonly delivery: CancelDelivery | null;
    readonly outcome: NativeTerminalObservation["outcome"] | null;
  };
  readonly request: (target: CancelTarget, at: IsoDateTime) => boolean;
  readonly recordDelivery: (target: CancelTarget, delivery: Exclude<CancelDelivery, "pending">, at: IsoDateTime) => void;
}
