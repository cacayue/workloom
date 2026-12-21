import { localDuration, type Point } from "./measurement.ts";

type Interval = [number, number];

function union(intervals: Interval[]) {
  let through = 0;
  let elapsed = 0;
  for (const [start, end] of intervals.sort(([a], [b]) => a - b)) {
    elapsed += Math.max(0, end - Math.max(start, through));
    through = Math.max(through, end);
  }
  return elapsed;
}

export function projectMeasurements(rows: readonly Point[]) {
  const points = new Map(rows.map(p => [p.generation + ":" + p.eventId, p]));
  const spans = new Map<string, { start?: Point; end?: Point }>();
  const groups = new Map<string, { generation: string; source: string; stage: string; intervals: Interval[] }>();
  const firstTokens = new Set<string>();
  for (const p of points.values()) {
    if (p.source === "provider" && p.stage === "first_token" && p.attemptId) firstTokens.add(p.attemptId);
    if (p.edge === "point") continue;
    const key = [p.generation, p.source, p.requestId, p.spanId, p.stage].join(":");
    const span = spans.get(key) ?? {};
    span[p.edge] = p;
    spans.set(key, span);
  }
  const events = Array.from(points, ([id, point]) => {
    const { generation, source, requestId, spanId, stage } = point;
    const key = [generation, source, requestId, spanId, stage].join(":");
    const span = spans.get(key);
    const duration = point.edge === "point" ? undefined : localDuration(span?.start, span?.end);
    if (point.edge === "end" && duration?.durationMs !== undefined && span?.start) {
      const groupKey = [generation, source, stage].join(":");
      const group = groups.get(groupKey) ?? { generation, source, stage, intervals: [] as Interval[] };
      group.intervals.push([span.start.monotonicMs, point.monotonicMs]);
      groups.set(groupKey, group);
    }
    const backfill = stage === "backfill" || duration?.gap === "settlement_backfill" ||
      ("delivery" in point && point.delivery === "snapshot");
    return { key: "point:" + id, point, evidence: backfill ? "backfill" : duration?.gap ? "unknown" : "measured",
      ...(point.edge === "start" ? { gap: duration?.gap } : duration) };
  });
  const timings = Array.from(groups.values(), ({ intervals, ...group }) => ({
    ...group, wallMs: union(intervals),
    ...(group.stage === "tool" ? { workMs: intervals.reduce((sum, [a, b]) => sum + b - a, 0) } : {}),
  }));
  return { events, timings, firstTokens };
}
