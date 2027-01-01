import { desktopMeasurementBatch, RUNTIME_ERROR_CODES, type DesktopMeasurementPoint } from "@workloom/contracts";
import { z } from "zod";

// Only locally issued opaque correlation keys, never provider payloads or user labels.
const key = z.uuid();
// A caller-supplied non-UUID is not a diagnostic identifier. Keep the phase without that link.
const businessKey = key.optional().catch(undefined);
const links = {
  commandId: businessKey, threadId: businessKey, inputId: businessKey,
  runId: businessKey, attemptId: businessKey, operation: z.enum(["launch", "send"]).optional(),
  reason: z.enum([...Object.values(RUNTIME_ERROR_CODES), "settled", "interrupted", "started", "Crew:InvalidMembers", "Runtime:TargetBlocked", "command_conflict", "unknown", "failed", "cancelled",
    "completed", "rejected", "not_sent", "outcome_unknown"]).optional(),
};
const point = z.strictObject({
  eventVersion: z.literal(1),
  eventId: key,
  requestId: key,
  spanId: key,
  generation: key,
  monotonicMs: z.number().nonnegative(),
  receivedAtMs: z.int().nonnegative(),
  sourceAtMs: z.int().nonnegative().optional(),
  edge: z.enum(["start", "end", "point"]),
});

export const measurementPoint = z.discriminatedUnion("source", [
  desktopMeasurementBatch.element.extend({ receivedAtMs: z.int().nonnegative() }),
  point.extend({ source: z.literal("host"), stage: z.enum(["startup", "validation", "request", "approval", "admit_delegation_tx", "reconnect", "mcp"]) }),
  point.extend({ ...links, source: z.literal("runtime"), stage: z.enum(["claim_next_tx", "record_intent_tx", "record_settlement_tx", "settle_active_tx", "record_compaction_tx", "record_identity_tx",
    "invalid_input", "admission", "accepted", "rejected", "replay", "queued", "steer", "preflight", "preflight_paused", "scheduled",
    "session_open", "session_resume", "session_reuse", "context", "dispatch", "dispatch_failed", "compaction",
    "approval", "user_input", "member_wait", "settlement", "terminal", "backfill", "prepare", "isolate", "isolate_source", "isolate_checkout", "isolate_register", "resolve_model", "model_snapshot", "model_refresh", "prepare_workspace", "claim_attachments", "checkpoint_before", "checkpoint_after", "ledger", "intent", "steer_failed", "answer"]) }),
  point.extend({ ...links, source: z.literal("provider"), stage: z.enum(["activity", "first_token", "first_text", "tool"]) }),
  point.extend({ source: z.literal("persistence"), stage: z.enum(["write_wait", "commit"]) }),
]);

export type Point = z.infer<typeof measurementPoint>;

export type CaptureLoss = "queue_full" | "writer_unavailable" | "write_failed" | "expired" | "cleanup_failed";

// One span per occurrence. A shared request links processes but never aligns clocks.
export function localDuration(start: Point | undefined, end: Point | undefined) {
  if (!start) return { gap: "missing_start" } as const;
  if (!end) return { gap: "missing_end" } as const;
  if (start.edge !== "start" || end.edge !== "end" || start.requestId !== end.requestId ||
      start.spanId !== end.spanId || start.source !== end.source || start.stage !== end.stage) {
    return { gap: "unpaired" } as const;
  }
  if ("reason" in end && end.reason === "settled") return { gap: "settlement_backfill" } as const;
  if (start.generation !== end.generation) return { gap: "clock_domain_changed" } as const;
  if (end.monotonicMs < start.monotonicMs) return { gap: "clock_reversed" } as const;
  return { durationMs: end.monotonicMs - start.monotonicMs };
}

export interface TransportMeasurement {
  request(fn: () => void, key: unknown): void;
  desktop(points: readonly DesktopMeasurementPoint[]): void;
  prepareMcp(): () => void;
  start(phase: Pick<Extract<Point, { source: "host" }>, "source" | "stage">): () => void;
}
