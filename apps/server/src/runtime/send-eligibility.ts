import type {
  Attempt,
  AttemptDispatch,
  AttemptRelease,
  DispatchLoss,
  NativeTerminalObservation,
  RunId,
  ThreadSendBlock,
} from "@workloom/contracts";

/** Server-side read of one Attempt; not part of the cross-end contract. */
export type AttemptAssessment =
  | { readonly kind: "active"; readonly phase: "dispatching" | "running" }
  | {
      readonly kind: "notStarted";
      readonly dispatch: Exclude<AttemptDispatch, { kind: "possiblyDelivered" }>;
    }
  | { readonly kind: "needsReconciliation"; readonly loss: DispatchLoss }
  | { readonly kind: "nativeTerminal"; readonly native: NativeTerminalObservation }
  | { readonly kind: "manuallyReleased"; readonly release: AttemptRelease };

export function assessAttempt({
  dispatch,
  native,
  release,
}: Pick<Attempt, "dispatch" | "native" | "release">): AttemptAssessment {
  if (native.kind === "terminal") {
    return { kind: "nativeTerminal", native };
  }
  if (release !== null) {
    return { kind: "manuallyReleased", release };
  }
  if (dispatch.kind !== "possiblyDelivered") {
    return { kind: "notStarted", dispatch };
  }
  if (dispatch.loss !== null) {
    return { kind: "needsReconciliation", loss: dispatch.loss };
  }
  return { kind: "active", phase: native.kind === "identified" ? "running" : "dispatching" };
}

/** Pass one Thread's state. The first unresolved Attempt takes precedence over an active Run. */
export function evaluateThreadSendBlock(input: {
  readonly activeRun: { readonly id: RunId; readonly status: "queued" | "running" } | null;
  readonly attempts: readonly Attempt[];
}): ThreadSendBlock | null {
  for (const attempt of input.attempts) {
    const assessment = assessAttempt(attempt);
    if (assessment.kind === "needsReconciliation") {
      return {
        kind: "needsReconciliation",
        runId: attempt.runId,
        attemptId: attempt.id,
        loss: assessment.loss,
      };
    }
  }

  const { activeRun } = input;
  return activeRun === null
    ? null
    : { kind: "threadBusy", runId: activeRun.id, status: activeRun.status };
}
