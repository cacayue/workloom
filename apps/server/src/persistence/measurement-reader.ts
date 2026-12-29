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
        if (Object.values(parsed.data).includes(undefined)) { gaps.add("invalid_point"); continue; }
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

// Only a validated Runtime observation can bind a Host request to an authorized
// object. Never join a client-supplied request ID across generations or owners.
export function transportMeasurements(directory: string | undefined, now: number,
  matched: { id: number; point: Point }[], gaps: Set<string>) {
  const bindings = new Map<string, Set<number>>();
  const trusted = new Map(matched.map(({ id, point }) => [id, point]));
  for (const { id, point } of matched) {
    if (point.source !== "runtime" || !point.threadId ||
        !["admission", "answer", "rejected", "accepted", "replay", "queued"].includes(point.stage)) continue;
    const key = point.generation + ":" + point.requestId;
    const ids = bindings.get(key) ?? new Set<number>();
    ids.add(id);
    bindings.set(key, ids);
  }
  let expiry = now + day;
  if (!directory || !bindings.size) return expiry;
  try {
    using db = new DatabaseSync(join(directory, "measurements.db"), { readOnly: true });
    const groups = new Map<string, { valid: boolean; runtime: Point[]; rows: typeof matched }>();
    const query = db.prepare(`SELECT id, stored, event_version eventVersion, generation, event_id eventId,
      request_id requestId, span_id spanId, source, stage, edge, monotonic_ms monotonicMs, received_ms receivedAtMs
      FROM points WHERE stored > ? AND source IN ('runtime','host','persistence')
      AND generation || ':' || request_id IN (SELECT value FROM json_each(?)) ORDER BY id`);
    for (const { id, stored, ...fields } of query.iterate(now - day, JSON.stringify([...bindings.keys()]))) {
      const key = fields.generation + ":" + fields.requestId;
      const ids = bindings.get(key)!;
      const group = groups.get(key) ?? { valid: true, runtime: [] as Point[], rows: [] as typeof matched };
      groups.set(key, group);
      if (fields.source === "runtime") {
        const binding = trusted.get(Number(id));
        if (!binding || binding.eventId !== fields.eventId) group.valid = false;
        else group.runtime.push(binding);
        ids.delete(Number(id));
        continue;
      }
      const parsed = measurementPoint.safeParse(fields);
      if (!parsed.success) { group.valid = false; gaps.add("unsupported_point"); continue; }
      expiry = Math.min(expiry, Number(stored) + day);
      group.rows.push({ id: Number(id), point: parsed.data });
    }
    if (groups.size !== bindings.size) gaps.add("transport_unresolved");
    for (const [key, group] of groups) {
      // A second request may have lost its start. Require one complete envelope
      // and reject conflicting spans even when only their end survived.
      const edges = group.rows.filter(({ point }) => point.source === "host" && point.stage === "request");
      const start = edges[0]?.point;
      const end = edges[1]?.point;
      // The authorized observations must themselves belong to this envelope.
      const outside = (point: Point) => !start || !end ||
        point.monotonicMs < start.monotonicMs || point.monotonicMs > end.monotonicMs;
      if (!group.valid || bindings.get(key)!.size || edges.length !== 2 ||
          start?.edge !== "start" || end?.edge !== "end" || start.spanId !== end.spanId ||
          group.runtime.some(outside) || group.rows.some(({ point }) => outside(point)))
        gaps.add("transport_unresolved");
      else matched.push(...group.rows);
    }
  } catch {
    gaps.add("measurement_unavailable");
  }
  return expiry;
}
