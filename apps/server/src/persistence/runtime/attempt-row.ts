import type { AttemptNative, Attempt, ErrorInfo } from "@workloom/contracts";
import type { attempts } from "./schema.ts";

type Row = typeof attempts.$inferSelect;

function errorInfo(message: string, code: string | null, params?: ErrorInfo["params"] | null): ErrorInfo {
  return { message, ...(code !== null && { code }), ...(params && { params }) };
}

function nativeFromRow(row: Row): AttemptNative {
  if (row.providerTurnId === null) return { kind: "unobserved" };
  const turn = { turnId: row.providerTurnId, startedAt: row.nativeStartedAt };
  if (row.nativeOutcome === null) return { kind: "identified", ...turn };
  const terminal = { kind: "terminal" as const, ...turn, observedAt: row.nativeTerminalObservedAt!, endedAt: row.nativeEndedAt };
  return row.nativeOutcome === "failed" && row.nativeErrorMessage !== null
    ? { ...terminal, outcome: "failed", error: errorInfo(row.nativeErrorMessage, row.nativeErrorCode) }
    : { ...terminal, outcome: row.nativeOutcome };
}

export function rowToAttempt(row: Row): Attempt {
  return {
    id: row.id, runId: row.runId, instanceId: row.instanceId, providerThreadId: row.providerThreadId,
    dispatchedAt: row.dispatchedAt,
    dispatch: row.dispatchKind === "possiblyDelivered"
      ? { kind: row.dispatchKind, loss: row.lossReason === null ? null : { reason: row.lossReason, at: row.lostAt! } }
      : { kind: row.dispatchKind, at: row.dispatchDecidedAt!, error: errorInfo(row.dispatchErrorMessage!, row.dispatchErrorCode, row.dispatchErrorParamsJson) },
    native: nativeFromRow(row),
    ...(row.cancelDelivery === null ? {} : {
      cancellation: { requestedAt: row.cancelRequestedAt!, delivery: row.cancelDelivery },
    }),
    ...(row.usageJson === null ? {} : { usage: row.usageJson }),
  };
}

export function attemptToRow(attempt: Attempt, binding: Pick<Row, "providerSessionId" | "correlationKey">): Row {
  const { dispatch, native, cancellation, usage, ...identity } = attempt;
  const decision = dispatch.kind === "possiblyDelivered" ? null : dispatch;
  const loss = dispatch.kind === "possiblyDelivered" ? dispatch.loss : null;
  const terminal = native.kind === "terminal" ? native : null;
  return {
    ...identity, ...binding, cancelRequestedAt: cancellation?.requestedAt ?? null,
    cancelDelivery: cancellation?.delivery ?? null, dispatchKind: dispatch.kind, dispatchDecidedAt: decision?.at ?? null,
    dispatchErrorCode: decision?.error.code ?? null, dispatchErrorMessage: decision?.error.message ?? null,
    dispatchErrorParamsJson: decision?.error.params ?? null,
    lostAt: loss?.at ?? null, lossReason: loss?.reason ?? null,
    providerTurnId: native.kind === "unobserved" ? null : native.turnId,
    nativeStartedAt: native.kind === "unobserved" ? null : native.startedAt,
    nativeOutcome: terminal?.outcome ?? null, nativeEndedAt: terminal?.endedAt ?? null,
    nativeTerminalObservedAt: terminal?.observedAt ?? null, nativeErrorCode: terminal?.error?.code ?? null,
    nativeErrorMessage: terminal?.error?.message ?? null,
    usageJson: usage ?? null,
  };
}
