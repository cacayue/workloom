import type { ProviderSessionError } from "../host/errors.ts";
import type { HostInstructionBlock } from "./runtime-instructions.ts";
import type {
  ThreadHistoryReasoning, SessionNotice, AttemptId, ErrorInfo, IsoDateTime, ModelSelection, PendingRequest,
  ProviderInteractionMode, ProviderThreadId, ProviderTurnId,
  RuntimeRequestAnswer, RunId, RuntimeMode,
  RuntimeRequestId, ThreadId, ThreadToolCall,
} from "@workloom/contracts";

export interface ProviderRuntimePolicy {
  readonly runtimeMode: RuntimeMode;
  readonly interactionMode: ProviderInteractionMode;
  readonly cwd: string;
  readonly maxRuntimeMode?: RuntimeMode;
}

export interface ProviderSelectionTransitionInput {
  readonly current: ModelSelection;
  readonly requested: ModelSelection;
}

export type ProviderSelectionTransitionPlan =
  | { readonly kind: "unchanged" }
  | { readonly kind: "apply-in-place" }
  | { readonly kind: "reopen-session" }
  | { readonly kind: "unsupported"; readonly reason: ErrorInfo };

export interface ProviderOrchestrationMcpMount {
  readonly serverName: string;
  readonly endpointUrl: string;
  readonly bearerToken: string;
  readonly tools: readonly string[];
  readonly instructionFingerprint: string;
  /** Empty when resuming a native thread with the same instruction fingerprint. */
  readonly staticInstructions: string;
}

export interface ProviderOpenSessionInput {
  /** Individual confirmed read-only executions on the native thread being resumed. */
  readonly readOnlyWindows?: readonly { readonly from: string; readonly through: string }[];
  readonly orchestrationMcp?: ProviderOrchestrationMcpMount;
  readonly selection: ModelSelection;
  readonly policy: ProviderRuntimePolicy;
}

export interface ProviderEnsureThreadInput {
  readonly threadId: ThreadId;
}

export interface ProviderResumeThreadInput extends ProviderEnsureThreadInput {
  readonly providerThreadId: ProviderThreadId;
}

export interface ProviderReadThreadSnapshotInput extends ProviderResumeThreadInput {
  readonly expectedCwd?: string;
  readonly purpose?: "import";
}

export interface ProviderTurnRef extends ProviderResumeThreadInput {
  readonly runId: RunId;
  readonly attemptId: AttemptId;
  readonly providerTurnId: ProviderTurnId;
}

export interface ResolvedProviderAttachment {
  readonly id: string;
  readonly kind: "image" | "file";
  readonly source?: "pasted-text";
  readonly name: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly absPath: string;
}

export interface ProviderTurnInput extends Omit<ProviderTurnRef, "providerTurnId"> {
  /** Recheck Host authority after local preparation and before submitting the native prompt. */
  readonly authorizeStart?: () => ProviderSessionError | undefined;
  readonly prompt: string;
  readonly attachments?: readonly ResolvedProviderAttachment[];
  readonly skills?: readonly { name: string; path: string }[];
  readonly hostInstructions?: readonly HostInstructionBlock[];
}

export type ProviderInterruptInput = ProviderTurnRef;

export interface ProviderSteerInput extends ProviderTurnRef, Pick<ProviderTurnInput, "skills"> {
  readonly prompt: string;
  readonly attachments?: readonly ResolvedProviderAttachment[];
}

export type ProviderRuntimeRequestResponseInput = RuntimeRequestAnswer & { readonly requestId: RuntimeRequestId };

export type ProviderTurnTerminalOutcome =
  | { readonly status: "completed" | "interrupted" | "cancelled" }
  | { readonly status: "failed"; readonly error: ErrorInfo };

export type ProviderSessionReasoning = ThreadHistoryReasoning;
export type ProviderSessionNotice = SessionNotice;

export interface ProviderSessionMessage {
  readonly stage?: "plan" | "process" | "answer" | "unknown";
  readonly complete?: boolean;
  readonly revision?: number;
  readonly weakId?: boolean;
  readonly messageId: string;
  readonly providerTurnId: ProviderTurnId;
  readonly role: "user" | "assistant";
  readonly text: string;
}

export type ProviderSessionToolCall = ThreadToolCall;

export interface ProviderThreadSnapshot extends ProviderResumeThreadInput {
  readonly capturedAt: IsoDateTime;
  readonly title: string | null;
  readonly latestTurn: ({
    readonly providerTurnId: ProviderTurnId;
  } & ({ readonly status: "running" } | ProviderTurnTerminalOutcome)) | null;
  readonly reasonings?: readonly ProviderSessionReasoning[];
  readonly messages: readonly ProviderSessionMessage[];
  readonly toolCalls: readonly ProviderSessionToolCall[];
  readonly pendingRequests: readonly PendingRequest[];
}