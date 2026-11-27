import type { IsoDateTime } from "../shared/primitives.ts";
import type { AttemptId, DispatchLoss } from "./attempt.ts";
import type { RunId } from "./run.ts";
import type { ThreadId } from "./thread.ts";

/** Only these user-controlled fields contribute to the payload fingerprint. */
export interface SendCommandPayload {
  readonly threadId: ThreadId;
  readonly prompt: string;
}

export interface SendCommandInput extends SendCommandPayload {
  /** Authorization scope; the Host must check it before receipt lookup. */
  readonly scope: string;
  readonly commandId: string;
}

export interface CommandReceipt {
  readonly scope: string;
  readonly commandId: string;
  readonly threadId: ThreadId;
  readonly runId: RunId;
  readonly acceptedAt: IsoDateTime;
}

export type ThreadSendBlock =
  | { readonly kind: "threadBusy"; readonly runId: RunId; readonly status: "queued" | "running" }
  | {
      readonly kind: "needsReconciliation";
      readonly runId: RunId;
      readonly attemptId: AttemptId;
      readonly loss: DispatchLoss;
    };

export type AcceptSendResult =
  | { readonly kind: "accepted"; readonly receipt: CommandReceipt }
  | { readonly kind: "commandConflict" }
  | ThreadSendBlock;
