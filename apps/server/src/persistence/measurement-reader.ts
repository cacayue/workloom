import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { measurementPoint, type Point } from "../shared/measurement.ts";

export function readMeasurements(directory: string | undefined, now: number) {
  const gaps = new Set<string>();
  const rows: { id: number; point: Point }[] = [];
  if (!directory) return { rows, gaps: new Set(["measurement_disabled"]) };
  try {
    using db = new DatabaseSync(join(directory, "measurements.db"), { readOnly: true });
    if (db.prepare("PRAGMA user_version").get()?.user_version !== 4)
      return { rows, gaps: new Set(["unsupported_storage"]) };
    for (const { id, links, ...fields } of db.prepare(`SELECT id, links, event_version eventVersion,
      generation, event_id eventId, request_id requestId, span_id spanId, source, stage, edge,
      monotonic_ms monotonicMs, received_ms receivedAtMs, source_ms sourceAtMs
      FROM points WHERE stored > ? ORDER BY id`).iterate(now - 86_400_000)) {
      if (fields.sourceAtMs === null) delete fields.sourceAtMs;
      const parsed = measurementPoint.safeParse({ ...(links ? JSON.parse(String(links)) : {}), ...fields });
      if (parsed.success) rows.push({ id: Number(id), point: parsed.data });
      else gaps.add("unsupported_point");
    }
  } catch {
    return { rows: [], gaps: new Set(["measurement_unavailable"]) };
  }
  return { rows, gaps };
}
