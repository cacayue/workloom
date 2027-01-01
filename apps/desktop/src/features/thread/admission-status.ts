import {
  threadsContract,
  type AcceptSendResult,
  type CommandReceipt,
  type ErrorInfo,
  type Run,
} from "@workloom/contracts";

/**
 * Plan B display states for a single user message across admission and execution.
 * `cancelled` is the terminal pre-launch cancellation outcome.
 */
export type AdmissionDisplayState =
  | "saving"
  | "saved_waiting"
  | "starting"
  | "running"
  | "stopping"
  | "not_executed"
  | "unknown_outcome"
  | "cancelled";

type NativeLaunchStage = "not_started" | "preparing" | "confirmed_started";

export interface AdmissionRecord {
  readonly commandId: string;
  readonly threadId: string;
  readonly prompt: string;
  readonly receipt: CommandReceipt | null;
  readonly revision: number;
  readonly persistence: "local_only" | "committed";
  readonly inputStatus: "queued" | "dispatched" | "cancelled" | null;
  readonly nativeLaunch: NativeLaunchStage;
  readonly runStatus: Run["status"] | null;
  readonly stopRequested?: boolean | undefined;
  readonly outcomeUnknown: boolean;
  readonly preflightError: ErrorInfo | null;
  readonly retryOfInputId: string | null;
  readonly supersededByInputId: string | null;
  readonly submissionCount: number;
  readonly attachmentNames: readonly string[];
  readonly modelLabel: string;
  readonly providerDriver: string;
  readonly assistantText?: string | undefined;
}

export interface AdmissionCapabilities {
  readonly state: AdmissionDisplayState;
  readonly superseded: boolean;
  readonly canCancel: boolean;
  readonly canRetryInPlace: boolean;
  readonly canRevise: boolean;
  readonly canReconcile: boolean;
  readonly canStop: boolean;
  readonly autoResendBlocked: boolean;
  readonly releasesPausedQueue: false;
}

export function parseAcceptSendResult(payload: unknown): AcceptSendResult {
  const schema = threadsContract.send["~orpc"].outputSchema;
  if (!schema) throw new Error("threadsContract.send outputSchema is missing");
  return schema.parse(payload);
}

/**
 * Maps facts confirmed by local state + Host receipt + native launch into the
 * honest Plan B display state. Never fabricates a Run or reports "running"
 * before native turn confirmation.
 */
function deriveAdmissionState(record: AdmissionRecord): AdmissionDisplayState {
  if (record.inputStatus === "cancelled") return "cancelled";
  if (record.outcomeUnknown) return "unknown_outcome";
  if (record.persistence !== "committed" || record.receipt === null) return "saving";
  if (record.preflightError !== null && record.nativeLaunch !== "confirmed_started") {
    return "not_executed";
  }
  if (record.nativeLaunch === "confirmed_started" && record.runStatus === "running" && record.receipt.runId !== null) {
    return record.stopRequested ? "stopping" : "running";
  }
  if (record.nativeLaunch === "preparing") return "starting";
  return "saved_waiting";
}

export function deriveAdmissionCapabilities(record: AdmissionRecord): AdmissionCapabilities {
  const state = deriveAdmissionState(record);
  const superseded = record.supersededByInputId !== null;
  return {
    state,
    superseded,
    canCancel: !superseded && (state === "saved_waiting" || state === "not_executed"),
    canRetryInPlace: !superseded && state === "not_executed",
    canRevise: !superseded && state === "not_executed",
    canReconcile: !superseded && (state === "saving" || state === "unknown_outcome"),
    canStop: !superseded && state === "running",
    autoResendBlocked: state === "unknown_outcome" || state === "starting" || state === "stopping" || superseded,
    releasesPausedQueue: false,
  };
}

/**
 * Deduplicates incoming records by `inputId` (when committed) or `commandId`.
 * Stale revisions are ignored so out-of-order events never regress state or
 * duplicate messages.
 */
export function mergeAdmissionRecord(
  current: readonly AdmissionRecord[],
  incoming: AdmissionRecord,
): { readonly records: readonly AdmissionRecord[]; readonly applied: boolean } {
  const incomingKey = incoming.receipt?.inputId ?? null;
  const matchIndex = current.findIndex(item => {
    if (item.commandId === incoming.commandId) return true;
    if (incomingKey !== null && item.receipt?.inputId === incomingKey) return true;
    return false;
  });

  if (matchIndex < 0) {
    return { records: [...current, incoming], applied: true };
  }

  const existing = current[matchIndex]!;
  if (incoming.revision <= existing.revision) {
    return { records: current, applied: false };
  }

  const next = current.slice();
  next[matchIndex] = incoming;
  return { records: next, applied: true };
}
