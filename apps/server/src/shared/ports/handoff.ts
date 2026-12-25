/** The Host must check the current grant, not just ownership when a transfer was recorded. */
export type HandoffAccess = (threadId: string, attemptId: string) => boolean;

export interface HandoffBinding {
  threadId: string;
  attemptId: string;
  instanceId: string;
  providerThreadId: string;
  providerSessionId: string;
}

interface HandoffSource {
  messageId: string;
  version: number;
  omitted: boolean;
}

export interface HandoffReference extends HandoffSource {
  attemptId: string;
  orderSeq: number;
}

/** Never persist native errors or the delivered material. */
export const HANDOFF_FAILURES = ["rejected", "timeout", "interrupted", "unavailable", "denied", "unsupported", "transport", "unknown"] as const;
type HandoffFailure = typeof HANDOFF_FAILURES[number];

export interface HandoffInput {
  id: string;
  sourceAttemptId: string;
  targetAttemptId: string;
  mode: "summary" | "delta";
  at: string;
  result: "sent" | "failed" | "unknown";
  failureReason: HandoffFailure | null;
  sources: readonly HandoffSource[];
}

/** A target receipt covers only the listed references in this exact transfer. */
export interface HandoffReceipt {
  id: string;
  handoffId: string;
  targetAttemptId: string;
  providerSessionId: string;
  at: string;
  result: "received" | "failed" | "unknown";
  failureReason: HandoffFailure | null;
  received: readonly string[];
}

interface HandoffRecord extends HandoffInput {
  source: HandoffBinding;
  target: HandoffBinding;
  sources: readonly HandoffReference[];
  receipts: readonly HandoffReceipt[];
  unavailable: readonly string[];
}

type SourcePosition = Pick<HandoffReference, "messageId" | "version" | "orderSeq">;
export interface HandoffPosition {
  through: SourcePosition | null;
  gaps: readonly (SourcePosition & { reason: "missing" | "unconfirmed" | "revised" | "omitted" | "unacknowledged" })[];
}

export class HandoffError extends Error {
  readonly code: "unavailable" | "invalid" | "conflict";
  constructor(code: HandoffError["code"]) {
    super(code);
    this.code = code;
  }
}

export interface HandoffStore {
  record(input: HandoffInput, canRead: HandoffAccess): "recorded" | "replay";
  receive(receipt: HandoffReceipt, canRead: HandoffAccess): "recorded" | "replay";
  forAttempt(targetAttemptId: string, canRead: HandoffAccess): readonly HandoffRecord[];
  position(sourceAttemptId: string, targetAttemptId: string, canRead: HandoffAccess): HandoffPosition;
}
