import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { SESSION_DIAGNOSTIC_MAX_EVENT_BYTES, SESSION_DIAGNOSTIC_SCHEMA_VERSION,
  sessionDiagnosticEventSchema, type SessionDiagnosticEvent } from "@workloom/contracts";

export type Capture = { events: SessionDiagnosticEvent[]; gaps: string[] };

// Each segment is bounded by the writer. A partial last line may be an in-flight write.
export async function readDiagnostics(directory: string): Promise<Capture> {
  const events: SessionDiagnosticEvent[] = [];
  const gaps = new Set<string>();
  for (const source of ["host", "desktop"] as const) {
    const root = join(directory, source);
    const entries = await readdir(root, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
      return [];
    });
    const before = events.length;
    const last = new Map<string, SessionDiagnosticEvent>();
    for (const entry of entries) {
      if (!entry.isFile() || !/^\d{13}-[0-9a-f-]{36}-\d+\.jsonl$/.test(entry.name)) continue;
      const path = join(root, entry.name);
      const data = await (async () => {
        if ((await stat(path)).size > 256 * 1024) return undefined;
        return readFile(path, "utf8");
      })().catch((error: NodeJS.ErrnoException) => {
        if (error.code !== "ENOENT") throw error;
        return undefined;
      });
      if (data === undefined) {
        gaps.add(source + ":segment_unavailable");
        continue;
      }
      const lines = data.split("\n");
      if (lines.pop()) gaps.add(source + ":partial_tail");
      for (const line of lines) {
        try {
          if (Buffer.byteLength(line) > SESSION_DIAGNOSTIC_MAX_EVENT_BYTES) throw new Error();
          const value = JSON.parse(line);
          if (typeof value?.schemaVersion === "number" && value.schemaVersion !== SESSION_DIAGNOSTIC_SCHEMA_VERSION) {
            gaps.add(source + ":unknown_version");
            continue;
          }
          const event = sessionDiagnosticEventSchema.parse(value);
          if (event.point.source !== source) throw new Error();
          const prior = last.get(event.generation);
          if (!prior || prior.ordinal < event.ordinal) last.set(event.generation, event);
          if ("dropped" in event.point && event.point.dropped > 0) gaps.add(source + ":dropped");
          events.push(event);
        } catch {
          gaps.add(source + ":invalid_line");
        }
      }
    }
    const latest = Math.max(...Array.from(last.values(), e => Date.parse(e.utc)));
    for (const event of last.values()) {
      if (event.point.kind !== "capture_stop" && Date.parse(event.utc) < latest) {
        gaps.add(source + ":unclosed_generation");
      }
      if (event.point.kind !== "capture_stop" && Date.now() - Date.parse(event.utc) > 120_000) {
        gaps.add(source + ":no_recent_checkpoint");
      }
    }
    if (events.length === before) gaps.add(source + ":no_evidence");
  }
  return { events, gaps: [...gaps] };
}
