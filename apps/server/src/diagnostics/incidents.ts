import type { SessionDiagnosticEvent as Event } from "@workloom/contracts";

function fault({ point }: Event) {
  return point.kind === "desktop_failure" || point.kind === "host_resync" ||
    (point.kind === "host_close" && point.reason !== "peer_closed" && point.reason !== "shutdown");
}

function summarize(id: string, timeline: Event[]) {
  const first = timeline.find(fault)!;
  const desktop = timeline.find(e => e.point.kind === "desktop_failure");
  const host = timeline.find(e => e.point.source === "host" && (e.point.kind === "host_close" || e.point.kind === "host_resync") &&
    (!desktop || ("connectionId" in e.point && e.point.connectionId &&
      "connectionId" in desktop.point && desktop.point.connectionId === e.point.connectionId)));
  const ready = desktop && timeline.find(e => e.generation === desktop.generation && e.ordinal > desktop.ordinal &&
    e.point.kind === "desktop_recovery" && e.point.phase === "operable");
  const observed = desktop ?? first;
  const hostReason = host?.point.kind === "host_close" || host?.point.kind === "host_resync" ? host.point.reason : null;
  const gaps: string[] = [];
  if (!desktop) gaps.push("desktop_failure_missing");
  if ((!host || hostReason === "peer_closed") && desktop?.point.kind === "desktop_failure" && desktop.point.reason === "stream_error") gaps.push("host_cause_missing");
  if (!ready) gaps.push("recovery_unconfirmed");
  return {
    id, at: observed.utc,
    observedFailure: "reason" in observed.point ? observed.point.reason : observed.point.kind,
    cause: desktop ? "unknown" : hostReason ?? "unknown",
    hostObservation: host && { kind: host.point.kind, reason: hostReason, eventId: host.eventId },
    association: desktop && host ? "unique_connection_id_not_causation" : "single_source",
    unverified: [...(desktop ? ["desktop_root_cause"] : []), "message_completeness", "business_impact"],
    evidenceRefs: [...new Set([observed.eventId, ...(host ? [host.eventId] : []), ...(ready ? [ready.eventId] : [])])],
    recovery: ready ? "desktop_operable" : "unconfirmed",
    elapsedMs: ready && desktop && ready.monotonicMs >= desktop.monotonicMs ? Math.round(ready.monotonicMs - desktop.monotonicMs) : null,
    businessImpact: "unknown", gaps, timeline,
  };
}

// A repeated connection key cannot identify either stream reliably.
export function ambiguousConnections(events: Event[]) {
  const owners = new Map<string, string>();
  const conflicts = new Set<string>();
  for (const { point, generation } of events) {
    if (!("streamId" in point) || !point.connectionId) continue;
    const key = point.source + point.connectionId;
    const owner = generation + point.streamId;
    if (owners.has(key) && owners.get(key) !== owner) conflicts.add(point.connectionId);
    owners.set(key, owner);
  }
  return conflicts;
}

// Only a connection shared with a desktop incident can join two independently recorded streams.
export function incidents(events: Event[]) {
  const ordered = [...new Map(events.map(e => [e.point.source + e.generation + e.eventId, e])).values()]
    .sort((a,b) => Date.parse(a.utc) - Date.parse(b.utc) || a.ordinal - b.ordinal);
  const conflicts = ambiguousConnections(events);
  const links = new Map<string, string>();
  for (const { point } of ordered) {
    if (point.source === "desktop" && "streamId" in point && point.connectionId && point.incidentId && !conflicts.has(point.connectionId)) {
      links.set(point.connectionId, point.incidentId);
    }
  }
  const groups = new Map<string, Event[]>();
  for (const event of ordered) {
    const p = event.point;
    if (!("streamId" in p)) continue;
    const matched = p.connectionId && links.get(p.connectionId);
    // The connection that recovers A can fail later in B. Keep A's recovery in A.
    const local = p.incidentId ?? p.streamId;
    const id = p.source === "desktop" ? local : matched ?? local;
    const group = groups.get(id) ?? [];
    group.push(event);
    groups.set(id, group);
  }
  return [...groups].filter(([,group]) => group.some(fault))
    .map(([id, group]) => {
      const item = summarize(id, group);
      if (group.some(({ point }) => "connectionId" in point && point.connectionId && conflicts.has(point.connectionId))) {
        item.gaps.push("ambiguous_connection");
      }
      return item;
    }).sort((a,b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id));
}


export function incidentSummary(item: ReturnType<typeof incidents>[number]) {
  const { timeline, ...summary } = item;
  return { ...summary, eventCount: timeline.length };
}
