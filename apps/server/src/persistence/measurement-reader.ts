import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { measurementPoint, type Point } from "../shared/measurement.ts";

const day = 86_400_000;
type Scope = { thread: string; whole: boolean; commands: string[]; inputs: string[]; runs: string[]; attempts: string[] };

// A rejected send has no receipt. Resolve only its owner before checking access.
export function rejectionOwner(directory: string | undefined, command: string, now: number) {
  if (!directory) return;
  try {
    using db = new DatabaseSync(join(directory, "measurements.db"), { readOnly: true });
    if (db.prepare("PRAGMA user_version").get()?.user_version !== 4) return;
    const owners = db.prepare(`SELECT DISTINCT json_extract(links,'$.threadId') owner FROM points
      WHERE stored > ? AND source='runtime' AND stage='rejected' AND event_version=1
      AND CASE WHEN json_valid(links) THEN json_extract(links,'$.commandId')=? END LIMIT 2`).all(now - day, command);
    if (owners.length === 1) return owners[0]?.owner;
  } catch {
    return;
  }
}

export function readMeasurements(directory: string | undefined, now: number, target: Scope) {
  const gaps = new Set<string>();
  const rows: { id: number; point: Point }[] = [];
  let expires = now + day;
  if (!directory) return { rows, gaps: new Set(["measurement_disabled"]), expires };
  try {
    using db = new DatabaseSync(join(directory, "measurements.db"), { readOnly: true });
    if (db.prepare("PRAGMA user_version").get()?.user_version !== 4)
      return { rows, gaps: new Set(["unsupported_storage"]), expires };
    // A request ID is supplied by the client. It cannot grant access to unscoped transport spans.
    const query = db.prepare(`SELECT id, stored, links, event_version eventVersion,
      generation, event_id eventId, request_id requestId, span_id spanId, source, stage, edge,
      monotonic_ms monotonicMs, received_ms receivedAtMs, source_ms sourceAtMs
      FROM points WHERE stored > ? AND CASE WHEN json_valid(links) THEN
        (json_extract(links,'$.threadId') IS NULL OR json_extract(links,'$.threadId') = ?) AND (
        (? AND json_extract(links,'$.threadId') = ?) OR
        json_extract(links,'$.commandId') IN (SELECT value FROM json_each(?)) OR
        json_extract(links,'$.inputId') IN (SELECT value FROM json_each(?)) OR
        json_extract(links,'$.runId') IN (SELECT value FROM json_each(?)) OR
        json_extract(links,'$.attemptId') IN (SELECT value FROM json_each(?)))
      END ORDER BY id`);
    for (const { id, stored, links, ...fields } of query.iterate(now - day, target.thread, Number(target.whole), target.thread,
      ...[target.commands, target.inputs, target.runs, target.attempts].map(ids => JSON.stringify(ids)))) {
      if (fields.sourceAtMs === null) delete fields.sourceAtMs;
      try {
        const parsed = measurementPoint.safeParse({ ...JSON.parse(String(links)), ...fields });
        if (!parsed.success) { gaps.add("unsupported_point"); continue; }
        expires = Math.min(expires, Number(stored) + day);
        rows.push({ id: Number(id), point: parsed.data });
      } catch {
        gaps.add("invalid_point");
      }
    }
  } catch {
    return { rows: [], gaps: new Set(["measurement_unavailable"]), expires };
  }
  return { rows, gaps, expires };
}
