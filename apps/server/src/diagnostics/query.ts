import { join } from "node:path";
import type { DiagnosticQuery } from "../mcp/orchestration-handlers.ts";
import { ambiguousConnections, incidents, incidentSummary } from "./incidents.ts";
import { readDiagnostics } from "./read.ts";

// The caller supplies Host-observed links for its own authorized thread only.
// A client-provided incident ID is a selector, never an access grant.
export async function queryDiagnostics(stateDir: string,
  links: { streamId: string; connectionId: string | undefined }[] | undefined, query: DiagnosticQuery) {
  if (!links?.length) return { gap: links ? "association_unavailable" : "capture_disabled" };
  const streams = new Set(links.map(link => link.streamId));
  const connections = new Set(links.map(link => link.connectionId));
  const capture = await readDiagnostics(join(stateDir, "diagnostics"));
  const conflicts = ambiguousConnections(capture.events);
  for (const { point } of capture.events) {
    if (point.source === "host" && "streamId" in point && !streams.has(point.streamId) && point.connectionId) {
      connections.delete(point.connectionId);
    }
  }
  const events = capture.events.filter(({ point }) => "streamId" in point &&
    (point.source === "host" ? streams.has(point.streamId) : !!point.connectionId && !conflicts.has(point.connectionId) && connections.has(point.connectionId)));
  const gaps = capture.gaps.length ? ["capture_incomplete"] : [];
  if (!events.length) gaps.push("no_thread_evidence");
  if (query.name === "diagnostics_status") return { gaps, records: events.length, scope: "current_host_session" };
  const all = incidents(events);
  if (query.name === "diagnostics_list_incidents") {
    const { cursor, limit } = query.args;
    const start = cursor ? all.findIndex(i => i.id === cursor) + 1 : 0;
    if (cursor && !start) return { gap: "cursor_reset" };
    const page = all.slice(start, start + limit);
    return { gaps, incidents: page.map(incidentSummary),
      nextCursor: start + limit < all.length ? page.at(-1)?.id : null };
  }
  const { id, offset } = query.args;
  const item = all.find(i => i.id === id);
  if (!item) return { gap: "incident_unavailable" };
  return { gaps, incident: { ...item, timeline: item.timeline.slice(offset, offset + 50) },
    nextOffset: offset + 50 < item.timeline.length ? offset + 50 : null };
}
