import {
  SESSION_DIAGNOSTIC_CONNECTION_QUERY,
} from "@workloom/contracts";
import { ZodError } from "zod";
import { ApiClientError } from "./orpc-client";
import type { DesktopDiagnosticMode, DesktopDiagnosticPoint } from "@/lib/desktop";

type DecodeField = "type" | "entry" | "seq" | "fromSeq" | "snapshot" | "throughSeq" | "unknown";
type FailureReason = Extract<DesktopDiagnosticPoint, { kind: "desktop_failure" }>["reason"];
type RecoveryPhase = Extract<DesktopDiagnosticPoint, { kind: "desktop_recovery" }>["phase"];
type RecoveryTrigger = NonNullable<Extract<DesktopDiagnosticPoint, { kind: "desktop_recovery" }>["trigger"]>;
type CloseReason = Extract<DesktopDiagnosticPoint, { kind: "desktop_close" }>["reason"];

const UUID_V4_LOWER = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const KNOWN_FIELDS = new Set<DecodeField>(["type", "entry", "seq", "fromSeq", "snapshot", "throughSeq"]);

export function newDiagnosticId(): string | undefined {
  try {
    if (!window.workloomDesktop?.recordDiagnostic) return undefined;
    const id = globalThis.crypto?.randomUUID?.();
    return id && UUID_V4_LOWER.test(id) ? id : undefined;
  } catch {
    return undefined;
  }
}

export function appendConnectionId(url: string, connectionId: string | undefined): string {
  if (!connectionId || !UUID_V4_LOWER.test(connectionId)) return url;
  const separator = url.includes("?") ? "&" : "?";
  return `${url}${separator}${SESSION_DIAGNOSTIC_CONNECTION_QUERY}=${connectionId}`;
}

export function classifyDecodeFailure(cause: unknown): { stage: "frame" | "event"; field: DecodeField } {
  if (cause instanceof SyntaxError) return { stage: "frame", field: "unknown" };
  if (cause instanceof ZodError) {
    const head = cause.issues[0]?.path[0];
    if (typeof head === "string" && KNOWN_FIELDS.has(head as DecodeField)) {
      return { stage: "event", field: head as DecodeField };
    }
    return { stage: "event", field: "unknown" };
  }
  return { stage: "frame", field: "unknown" };
}

export function classifySnapshotStatus(cause: unknown): number | undefined {
  if (cause instanceof ApiClientError && typeof cause.status === "number" && Number.isInteger(cause.status) && cause.status >= 100 && cause.status <= 599) {
    return cause.status;
  }
  return undefined;
}

export function createStreamDiagnostic(threadId: string) {
  const streamId = newDiagnosticId();
  function send(point: DesktopDiagnosticPoint, mode: DesktopDiagnosticMode) {
    try {
      window.workloomDesktop?.recordDiagnostic?.(point, mode, threadId);
    } catch {
      // Diagnostic delivery must never interfere with thread sync.
    }
  }
  let inIncident = false;

  const base = (connectionId: string | undefined) =>
    streamId
      ? {
          streamId,
          source: "desktop" as const,
          ...(connectionId && UUID_V4_LOWER.test(connectionId) && { connectionId }),
        }
      : undefined;

  return {
    open(connectionId: string | undefined, afterSeq: number) {
      const target = base(connectionId);
      if (!target || !Number.isInteger(afterSeq) || afterSeq < 0) return;
      send({ ...target, kind: "desktop_open", afterSeq }, "observe");
    },
    failure(
      connectionId: string | undefined,
      details: {
        reason: FailureReason;
        stage?: "frame" | "event" | "snapshot";
        field?: DecodeField;
        status?: number | undefined;
      },
    ) {
      const target = base(connectionId);
      if (!target) return;
      inIncident = true;
      send(
        {
          ...target,
          kind: "desktop_failure",
          reason: details.reason,
          ...(details.stage !== undefined && { stage: details.stage }),
          ...(details.field !== undefined && { field: details.field }),
          ...(details.status !== undefined && { status: details.status }),
        },
        "fault",
      );
    },
    watermark(connectionId: string | undefined, receivedSeq?: number, appliedSeq?: number) {
      const target = base(connectionId);
      if (!target) return;
      send(
        {
          ...target,
          kind: "desktop_watermark",
          ...(receivedSeq !== undefined && Number.isInteger(receivedSeq) && receivedSeq >= 0 && { receivedSeq }),
          ...(appliedSeq !== undefined && Number.isInteger(appliedSeq) && appliedSeq >= 0 && { appliedSeq }),
        },
        "observe",
      );
    },
    recovery(
      connectionId: string | undefined,
      phase: RecoveryPhase,
      details?: { trigger?: RecoveryTrigger | undefined; throughSeq?: number | undefined },
    ) {
      const target = base(connectionId);
      if (!target) return;
      const mode: DesktopDiagnosticMode = phase === "operable" && inIncident ? "finish" : "observe";
      if (phase === "operable") inIncident = false;
      send(
        {
          ...target,
          kind: "desktop_recovery",
          phase,
          ...(details?.trigger !== undefined && { trigger: details.trigger }),
          ...(details?.throughSeq !== undefined &&
            Number.isInteger(details.throughSeq) &&
            details.throughSeq >= 0 && { throughSeq: details.throughSeq }),
        },
        mode,
      );
    },
    close(connectionId: string | undefined, reason: CloseReason) {
      const target = base(connectionId);
      if (!target) return;
      send({ ...target, kind: "desktop_close", reason }, "observe");
    },
  };
}
