import { z } from "zod";
import { errorInfoSchema } from "../shared/error.ts";
import type { DeepReadonly, DomainId } from "../shared/primitives.ts";
import { attemptUsageSchema } from "./usage.ts";

export type AttemptId = DomainId<"AttemptId">;

export const ATTEMPT_DISPATCH_KINDS = ["possiblyDelivered", "notSent", "rejected"] as const;
const dispatchKind = z.enum(ATTEMPT_DISPATCH_KINDS).enum;
export const DISPATCH_LOSS_REASONS = ["ackLost", "streamLost", "hostRestart"] as const;
const nonFailedOutcomes = ["completed", "cancelled", "interrupted"] as const;
const failedOutcome = "failed";
export const NATIVE_TERMINAL_OUTCOMES = [...nonFailedOutcomes, failedOutcome] as const;
export const CANCEL_DELIVERIES = ["pending", "acknowledged", "rejected", "unconfirmed"] as const;

const timestamp = z.iso.datetime({ offset: true });
const dispatchLossSchema = z.object({
  at: timestamp,
  reason: z.enum(DISPATCH_LOSS_REASONS),
});

const attemptDispatchSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal(dispatchKind.notSent), at: timestamp, error: errorInfoSchema }),
  z.object({ kind: z.literal(dispatchKind.rejected), at: timestamp, error: errorInfoSchema }),
  z.object({ kind: z.literal(dispatchKind.possiblyDelivered), loss: dispatchLossSchema.nullable() }),
]);

const nativeTerminalFields = {
  kind: z.literal("terminal"),
  turnId: z.string(),
  startedAt: timestamp.nullable(),
  observedAt: timestamp,
  // Actual Provider end time; null when it was not supplied.
  endedAt: timestamp.nullable(),
};
const nativeTerminalObservationSchema = z.discriminatedUnion("outcome", [
  z.object({ ...nativeTerminalFields, outcome: z.literal(failedOutcome), error: errorInfoSchema.exactOptional() }),
  z.object({ ...nativeTerminalFields, outcome: z.enum(nonFailedOutcomes), error: z.never().exactOptional() }),
]);

const attemptNativeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("unobserved") }),
  z.object({ kind: z.literal("identified"), turnId: z.string(), startedAt: timestamp.nullable() }),
  nativeTerminalObservationSchema,
]);


export const attemptSchema = z.object({
  id: z.string(),
  runId: z.string(),
  instanceId: z.string(),
  providerThreadId: z.string(),
  // When the Host recorded intent, not when the Provider started.
  dispatchedAt: timestamp,
  dispatch: attemptDispatchSchema,
  native: attemptNativeSchema,
  cancellation: z.object({
    requestedAt: timestamp,
    delivery: z.enum(CANCEL_DELIVERIES),
  }).exactOptional(),
  usage: attemptUsageSchema.exactOptional(),
});

/** Why the Host can no longer rely on this dispatch's result channel. */
export type DispatchLoss = DeepReadonly<z.infer<typeof dispatchLossSchema>>;
/** What the Host knows about whether startTurn reached the Provider. */
export type AttemptDispatch = DeepReadonly<z.infer<typeof attemptDispatchSchema>>;
export type NativeTerminalObservation = DeepReadonly<z.infer<typeof nativeTerminalObservationSchema>>;
/** Which native turn, if any, this dispatch has been attributed to. */
export type AttemptNative = DeepReadonly<z.infer<typeof attemptNativeSchema>>;
/** One Provider dispatch: Host intent, channel outcome, and native turn attribution. */
export type Attempt = DeepReadonly<z.infer<typeof attemptSchema>>;
