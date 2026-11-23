import type {
  AttemptId, ErrorInfo, IsoDateTime, ModelSelection, ProviderApprovalDecision,
  ProviderInteractionMode, ProviderThreadId, ProviderTurnId,
  ProviderUserInputAnswers, RunId, RuntimeMode, RuntimeRequest,
  RuntimeRequestId, ThreadId,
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

export interface ProviderOpenSessionInput {
  readonly selection: ModelSelection;
  readonly policy: ProviderRuntimePolicy;
}

export interface ProviderEnsureThreadInput {
  readonly threadId: ThreadId;
}

export interface ProviderResumeThreadInput extends ProviderEnsureThreadInput {
  readonly providerThreadId: ProviderThreadId;
}

export type ProviderReadThreadSnapshotInput = ProviderResumeThreadInput;

export interface ProviderTurnRef extends ProviderResumeThreadInput {
  readonly runId: RunId;
  readonly attemptId: AttemptId;
  readonly providerTurnId: ProviderTurnId;
}

export interface ProviderTurnInput extends Omit<ProviderTurnRef, "providerTurnId"> {
  readonly prompt: string;
}

export type ProviderInterruptInput = ProviderTurnRef;

export interface ProviderSteerInput extends ProviderTurnRef {
  readonly prompt: string;
}

export type ProviderRuntimeRequestResponseInput = {
  readonly requestId: RuntimeRequestId;
} & (
  | { readonly kind: "approval"; readonly decision: ProviderApprovalDecision }
  | { readonly kind: "user_input"; readonly answers: ProviderUserInputAnswers }
);

export type ProviderTurnTerminalOutcome =
  | { readonly status: "completed" | "interrupted" | "cancelled" }
  | { readonly status: "failed"; readonly error: ErrorInfo };

export interface ProviderSessionMessage {
  readonly messageId: string;
  readonly providerTurnId: ProviderTurnId;
  readonly role: "user" | "assistant";
  readonly text: string;
}

export interface ProviderSessionToolCall {
  readonly toolCallId: string;
  readonly providerTurnId: ProviderTurnId;
  readonly name: string;
  readonly status: "running" | "completed" | "failed";
}

export interface ProviderThreadSnapshot extends ProviderResumeThreadInput {
  readonly capturedAt: IsoDateTime;
  readonly title: string | null;
  readonly latestTurn: ({
    readonly providerTurnId: ProviderTurnId;
  } & ({ readonly status: "running" } | ProviderTurnTerminalOutcome)) | null;
  readonly messages: readonly ProviderSessionMessage[];
  readonly toolCalls: readonly ProviderSessionToolCall[];
  readonly pendingRequests: readonly (RuntimeRequest & { readonly status: "pending" })[];
}