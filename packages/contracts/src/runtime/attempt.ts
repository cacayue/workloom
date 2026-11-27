import { z } from "zod";
import { errorInfoSchema } from "../shared/error.ts";
import type { DeepReadonly } from "../shared/primitives.ts";

export type AttemptId = string;

const timestamp = z.iso.datetime({ offset: true });
export const dispatchLossSchema = z.object({
  at: timestamp,
  reason: z.enum(["ackLost", "streamLost", "hostRestart"]),
});

const attemptDispatchSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("notSent"), at: timestamp, error: errorInfoSchema }),
  z.object({ kind: z.literal("rejected"), at: timestamp, error: errorInfoSchema }),
  z.object({ kind: z.literal("possiblyDelivered"), loss: dispatchLossSchema.nullable() }),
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
  z.object({ ...nativeTerminalFields, outcome: z.literal("failed"), error: errorInfoSchema.exactOptional() }),
  z.object({ ...nativeTerminalFields, outcome: z.enum(["completed", "cancelled", "interrupted"]), error: z.never().exactOptional() }),
]);

const attemptNativeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("unobserved") }),
  z.object({ kind: z.literal("identified"), turnId: z.string(), startedAt: timestamp.nullable() }),
  nativeTerminalObservationSchema,
]);

export const attemptReleaseSchema = z.object({ at: timestamp, actorId: z.string() });

export const attemptSchema = z.object({
  id: z.string(),
  runId: z.string(),
  instanceId: z.string(),
  providerThreadId: z.string(),
  // When the Host recorded intent, not when the Provider started.
  dispatchedAt: timestamp,
  dispatch: attemptDispatchSchema,
  native: attemptNativeSchema,
  // Manual release clears the send block without changing dispatch or native facts.
  release: attemptReleaseSchema.nullable(),
  cancellation: z.object({
    requestedAt: timestamp,
    delivery: z.enum(["pending", "acknowledged", "rejected", "unconfirmed"]),
  }).exactOptional(),
});

/** Why the Host can no longer rely on this dispatch's result channel. */
export type DispatchLoss = DeepReadonly<z.infer<typeof dispatchLossSchema>>;
/** What the Host knows about whether startTurn reached the Provider. */
export type AttemptDispatch = DeepReadonly<z.infer<typeof attemptDispatchSchema>>;
export type NativeTerminalObservation = DeepReadonly<z.infer<typeof nativeTerminalObservationSchema>>;
/** Which native turn, if any, this dispatch has been attributed to. */
export type AttemptNative = DeepReadonly<z.infer<typeof attemptNativeSchema>>;
export type AttemptRelease = DeepReadonly<z.infer<typeof attemptReleaseSchema>>;
/** One Provider dispatch: Host intent, channel outcome, and native turn attribution. */
export type Attempt = DeepReadonly<z.infer<typeof attemptSchema>>;
