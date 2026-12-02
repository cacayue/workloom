import { Context } from "effect";
import type {
  AcceptSendResult, ResumeResult, QueueAction, ThreadInput,
  AttemptDispatch,
  AttemptId,
  Project,
  ProjectId,
  ProviderThreadId,
  ProviderTurnId,
  Run,
  LaunchThreadBody,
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
  ThreadSnapshot,
  ThreadSummary,
} from "@workloom/contracts";

export type LaunchCommand = LaunchThreadBody & { readonly scope: string };
type LaunchKey = Pick<LaunchCommand, "scope" | "commandId" | "threadId">;

export interface SendCommandStore {
  readonly replayLaunch: (key: LaunchKey, fingerprint: string) => LaunchThreadResult | null;
  readonly acceptLaunch: (input: {
    readonly command: LaunchCommand;
    readonly payloadFingerprint: string;
    readonly firstContext: FirstExecutionContext;
    readonly checkedBinding: WorkspaceBinding;
    readonly at: IsoDateTime;
  }) => LaunchThreadResult;
  readonly lookup: (key: Pick<SendCommandInput, "scope" | "commandId">) => {
    readonly steerFailed?: boolean;
    readonly receipt: CommandReceipt;
    readonly payloadFingerprint: string;
  } | null;
  /** Recheck the receipt and send block in the same transaction as the acceptance writes. */
  readonly accept: (input: {
    readonly steerRunId?: string;
    readonly command: SendCommandInput;
    /** Fingerprint of the user-controlled send payload. */
    readonly payloadFingerprint: string;
    readonly firstContext: FirstExecutionContext;
    readonly checkedBinding?: WorkspaceBinding;
    readonly at: IsoDateTime;
  }) => AcceptSendResult;
}

export interface ThreadReadStore {
  /** Order by updatedAt DESC, id DESC. Omit settled to include all threads. */
  readonly list: (input: {
    readonly settled?: boolean;
    readonly limit: number;
    readonly after?: { readonly updatedAt: IsoDateTime; readonly threadId: ThreadId };
  }) => readonly ThreadSummary[];
  readonly snapshot: (threadId: ThreadId) => Omit<ThreadSnapshot, "pendingRequests"> | null;
  /** Read after the cursor, or require resync outside [first retained seq - 1, last seq]. */
  readonly changes: (input: {
    readonly threadId: ThreadId;
    readonly afterSeq: NonNegativeInt;
    readonly limit: number;
  }) => ThreadChangesPage;
}

export type DispatchIntent = Attempt & {
  readonly dispatch: { readonly kind: "possiblyDelivered"; readonly loss: null };
  readonly native: { readonly kind: "unobserved" };
};

export type ExecutionFact =
  | Exclude<AttemptDispatch, { kind: "possiblyDelivered" }>
  | { readonly kind: "possiblyDelivered"; readonly loss: DispatchLoss }
  | Exclude<AttemptNative, { kind: "unobserved" }>;

import type { RunTimelineEntry } from "@workloom/contracts";

export interface RuntimeExecutionStore {
  recordTimelineItem?: (runId: string, entry: RunTimelineEntry) => RunTimelineEntry;
  readonly claimNext: (at: IsoDateTime) => {
    readonly runId: RunId;
    readonly threadId: ThreadId;
    readonly prompt: string;
    readonly firstContext: FirstExecutionContext;
  } | null;
  readonly failPreparation: (input: {
    readonly runId: RunId;
    readonly at: IsoDateTime;
    readonly error: ErrorInfo;
  }) => void;
  /** Commit binding and intent with the Outbox handoff; false means do not call the Provider. */
  readonly recordIntent: (input: {
    readonly threadId: ThreadId;
    readonly attempt: DispatchIntent;
    readonly providerSessionId: ProviderSessionId;
    readonly correlationKey?: string;
  }) => boolean;
  readonly recordFact: (input: {
    readonly runId: RunId;
    readonly attemptId: AttemptId;
    readonly at: IsoDateTime;
    readonly fact: ExecutionFact;
  }) => void;
  /** Before accepting or claiming commands, cancel stale Outbox work and mark lost channels. */
  readonly shutdownActiveRuns: (at: IsoDateTime) => void;
  readonly recoverPreviousProcess: (at: IsoDateTime) => void;
}


export interface RestartCandidate {
  runId: RunId;
  threadId: ThreadId;
  firstContext: FirstExecutionContext;
  createdAt: IsoDateTime;
  finishedAt: IsoDateTime;
}

export interface HostExecutionStore extends RuntimeExecutionStore {
  readonly nextInput: () => ThreadInput | null;
  readonly finishPreflight: (head: ThreadInput, result: { firstContext: FirstExecutionContext; binding: WorkspaceBinding } | { error: ErrorInfo }, at: string) => ReturnType<RuntimeExecutionStore["claimNext"]>;
  readonly mutateInput: (threadId: string, inputId: string, action: QueueAction, steerRunId: string | undefined, at: string) => string;
  readonly finishSteer: (id: string, ok: boolean, at: string) => void;
  readonly recoverPreviousProcess: (at: IsoDateTime) => RestartCandidate[];
  readonly resumeThread: (threadId: string, commandId: string, prompt: string, at: string, pending: boolean) => ResumeResult;
  readonly enqueueRestart: (source: RestartCandidate, prompt: string, cutoff: string, limit: number, enabled: boolean) => "queued" | "skipped" | "limited";
}

export interface RuntimeStores {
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

export interface WorkspaceStore {
  readonly listProjects: () => Project[];
  readonly getProject: (id: ProjectId) => Project;
  readonly registerProject: (input: Omit<Project, "id" | "status">) => Project;
  readonly listSlots: (projectId: ProjectId) => WorktreeSlot[];
  readonly registerSlot: (input: Omit<WorktreeSlot, "id">) => WorktreeSlot;
  readonly resolveBinding: (binding: ThreadBinding) => WorkspaceBinding;
  readonly readBinding: (threadId: ThreadId) => WorkspaceBinding;
  readonly setBinding: (threadId: ThreadId, binding: ThreadBinding, at: IsoDateTime) => ThreadSummary;
  readonly rename: (threadId: ThreadId, title: string, at: IsoDateTime) => ThreadSummary;
  readonly settle: (threadId: ThreadId, at: IsoDateTime) => ThreadSummary;
  readonly unsettle: (threadId: ThreadId, at: IsoDateTime) => ThreadSummary;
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
  readonly read: (threadId: ThreadId, runId: RunId) => {
    readonly status: Run["status"];
    readonly attemptId: AttemptId | null;
    readonly delivery: CancelDelivery | null;
    readonly outcome: NativeTerminalObservation["outcome"] | null;
  };
  readonly request: (target: CancelTarget, at: IsoDateTime) => boolean;
  readonly recordDelivery: (target: CancelTarget, delivery: Exclude<CancelDelivery, "pending">, at: IsoDateTime) => void;
}
