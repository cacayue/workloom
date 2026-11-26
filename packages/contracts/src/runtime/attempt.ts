import type { ProviderInstanceId } from "../provider/provider-instance.ts";
import type { ProviderThreadId, ProviderTurnId } from "../provider/provider-session.ts";
import type { ErrorInfo } from "../shared/error.ts";
import type { IsoDateTime } from "../shared/primitives.ts";
import type { RunId } from "./run.ts";

export type AttemptId = string;

/** Why the Host can no longer rely on this dispatch's result channel. */
export interface DispatchLoss {
  readonly at: IsoDateTime;
  readonly reason: "ackLost" | "streamLost" | "hostRestart";
}

/** What the Host knows about whether startTurn reached the Provider. */
export type AttemptDispatch =
  | { readonly kind: "notSent"; readonly at: IsoDateTime; readonly error: ErrorInfo }
  | { readonly kind: "rejected"; readonly at: IsoDateTime; readonly error: ErrorInfo }
  | { readonly kind: "possiblyDelivered"; readonly loss: DispatchLoss | null };

export type NativeTerminalObservation = {
  readonly kind: "terminal";
  readonly turnId: ProviderTurnId;
  readonly startedAt: IsoDateTime | null;
  readonly observedAt: IsoDateTime;
  /** Actual Provider end time; null when it was not supplied. */
  readonly endedAt: IsoDateTime | null;
} & (
  | { readonly outcome: "failed"; readonly error?: ErrorInfo }
  | { readonly outcome: "completed" | "cancelled" | "interrupted"; readonly error?: never }
);

/** Which native turn, if any, this dispatch has been attributed to. */
export type AttemptNative =
  | { readonly kind: "unobserved" }
  | {
      readonly kind: "identified";
      readonly turnId: ProviderTurnId;
      readonly startedAt: IsoDateTime | null;
    }
  | NativeTerminalObservation;

export interface AttemptRelease {
  readonly at: IsoDateTime;
  readonly actorId: string;
}

/** One Provider dispatch: Host intent, channel outcome, and native turn attribution. */
export interface Attempt {
  readonly id: AttemptId;
  readonly runId: RunId;
  readonly instanceId: ProviderInstanceId;
  readonly providerThreadId: ProviderThreadId;
  /** When the Host recorded intent, not when the Provider started. */
  readonly dispatchedAt: IsoDateTime;
  readonly dispatch: AttemptDispatch;
  readonly native: AttemptNative;
  /** Manual release clears the send block without changing dispatch or native facts. */
  readonly release: AttemptRelease | null;
}
