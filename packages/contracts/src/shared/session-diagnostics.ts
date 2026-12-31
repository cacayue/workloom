import { z } from "zod";

export const SESSION_DIAGNOSTIC_SCHEMA_VERSION = 1;
export const SESSION_DIAGNOSTIC_CONNECTION_QUERY = "connectionId";
export const SESSION_DIAGNOSTIC_MAX_EVENT_BYTES = 4096;
export const sessionDiagnosticIdSchema = z.uuid({ version: "v4" }).regex(/^[0-9a-f-]+$/);
const size = z.int().nonnegative();
const stream = {
  streamId: sessionDiagnosticIdSchema,
  connectionId: sessionDiagnosticIdSchema.exactOptional(),
  incidentId: sessionDiagnosticIdSchema.exactOptional(),
};
const point = <const K extends string, const S extends "host" | "desktop", T extends z.ZodRawShape>(
  kind: K, source: S, fields: T,
) => z.strictObject({ ...stream, ...fields, kind: z.literal(kind), source: z.literal(source) });
const health = <const K extends string, T extends z.ZodRawShape>(kind: K, fields: T) =>
  z.strictObject({ ...fields, kind: z.literal(kind), source: z.enum(["host", "desktop"]) });

export const sessionDiagnosticPointSchema = z.discriminatedUnion("kind", [
  point("host_open", "host", { afterSeq: size, throughSeq: size }),
  point("host_replay", "host", { afterSeq: size, throughSeq: size, frames: size }),
  point("host_delivery", "host", {
    count: size, queuedPeak: size, bufferedBytesPeak: size, sentThroughSeq: size.exactOptional(),
    combinedFromSeq: size.exactOptional(), combinedThroughSeq: size.exactOptional(),
  }),
  point("host_ready", "host", { throughSeq: size }),
  point("host_resync", "host", { reason: z.enum(["cursor_ahead", "replay_limit_exceeded", "input_hydration_unavailable"]) }),
  point("host_close", "host", {
    reason: z.enum(["buffer_limit", "queue_limit", "write_failed", "access_revoked", "read_invalidated", "delivery_failed", "peer_closed", "shutdown"]),
    queued: size, bufferedBytes: size, limit: size.exactOptional(), failure: z.enum(["sync_throw", "response_error"]).exactOptional(),
  }),
  point("desktop_open", "desktop", { afterSeq: size }),
  point("desktop_failure", "desktop", {
    reason: z.enum(["stream_error", "decode_error", "sequence_gap", "snapshot_error", "resync_required"]),
    stage: z.enum(["frame", "event", "snapshot"]).exactOptional(),
    field: z.enum(["type", "entry", "seq", "fromSeq", "snapshot", "throughSeq", "unknown"]).exactOptional(),
    status: z.int().min(100).max(599).exactOptional(),
  }),
  point("desktop_watermark", "desktop", { receivedSeq: size.exactOptional(), appliedSeq: size.exactOptional() }),
  point("desktop_recovery", "desktop", {
    phase: z.enum(["retry", "snapshot_returned", "sync_ready", "requests_checked", "operable"]),
    trigger: z.enum(["manual", "stream_error", "resync", "snapshot_error"]).exactOptional(), throughSeq: size.exactOptional(),
  }),
  point("desktop_close", "desktop", { reason: z.enum(["switch", "access_revoked", "shutdown", "reconnect"]) }),
  health("capture_start", {}),
  health("capture_stop", { dropped: size, preludeEvicted: size, expiredSegments: size }),
  health("capture_checkpoint", {
    dropped: size, preludeEvicted: size, expiredSegments: size, lastWriteAtMs: size.exactOptional(),
  }),
]);

export const sessionDiagnosticEventSchema = z.strictObject({
  schemaVersion: z.literal(SESSION_DIAGNOSTIC_SCHEMA_VERSION),
  eventId: sessionDiagnosticIdSchema,
  generation: sessionDiagnosticIdSchema,
  ordinal: size.positive(),
  utc: z.iso.datetime(),
  monotonicMs: z.number().nonnegative(),
  build: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("development") }),
    z.strictObject({ kind: z.literal("release"), id: sessionDiagnosticIdSchema }),
    z.strictObject({ kind: z.literal("unknown") }),
  ]),
  point: sessionDiagnosticPointSchema,
});

export type SessionDiagnosticPoint = z.infer<typeof sessionDiagnosticPointSchema>;
export type SessionDiagnosticEvent = z.infer<typeof sessionDiagnosticEventSchema>;
export type SessionDiagnosticBuild = SessionDiagnosticEvent["build"];
export type SessionDiagnosticSource = SessionDiagnosticPoint["source"];
export type SessionDiagnosticStreamPoint = Extract<SessionDiagnosticPoint, { streamId: string }>;
