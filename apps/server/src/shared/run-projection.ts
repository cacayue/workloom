import { localDuration, type Point } from "./measurement.ts";

type Desktop = Extract<Point, { source: "desktop" }>;

function visibleLatency(points: Iterable<Point>) {
  const requests = new Map<string, { click?: Desktop; visible?: Desktop }>();
  for (const p of points) {
    if (p.source !== "desktop" || (p.stage !== "click" && p.stage !== "visible")) continue;
    const key = JSON.stringify([p.threadId, p.commandId, p.requestId]);
    const pair = requests.get(key) ?? {};
    if ((pair[p.stage]?.monotonicMs ?? Infinity) > p.monotonicMs) pair[p.stage] = p;
    requests.set(key, pair);
  }
  return Array.from(requests.values(), ({ click, visible }) => {
    const { requestId, commandId, generation } = (click ?? visible)!;
    const gap = !click ? "missing_click" : !visible ? "missing_visible"
      : click.generation !== visible.generation ? "clock_domain_changed"
      : visible.monotonicMs < click.monotonicMs ? "clock_reversed" : undefined;
    return { requestId, generation, ...(commandId && { commandId }),
      ...(visible?.runId && { runId: visible.runId }), ...(visible?.delivery && { delivery: visible.delivery }),
      ...(gap ? { gap } : { durationMs: visible!.monotonicMs - click!.monotonicMs }) };
  });
}

function spanKey(p: Point) {
  return JSON.stringify([p.generation, p.source, p.requestId, p.spanId, p.stage,
    "runId" in p && p.runId, "attemptId" in p && p.attemptId]);
}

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
  const groups = new Map<string, { generation: string; source: string; stage: string; runId?: string; attemptId?: string; intervals: Interval[] }>();
  const firstTokens = new Set<string>();
  for (const p of points.values()) {
    if (p.source === "provider" && p.stage === "first_token" && p.attemptId) firstTokens.add(p.attemptId);
    if (p.edge === "point") continue;
    const key = spanKey(p);
    const span = spans.get(key) ?? {};
    span[p.edge] = p;
    spans.set(key, span);
  }
  const events = Array.from(points, ([id, point]) => {
    const { generation, source, stage } = point;
    const key = spanKey(point);
    const span = spans.get(key);
    const duration = point.edge === "point" ? undefined : localDuration(span?.start, span?.end);
    if (point.edge === "end" && duration?.durationMs !== undefined && span?.start) {
      const runId = "runId" in point ? point.runId : undefined;
      const attemptId = "attemptId" in point ? point.attemptId : undefined;
      const interval: Interval = [span.start.monotonicMs, point.monotonicMs];
      const record = (source: string, stage: string) => {
        const groupKey = JSON.stringify([generation, runId, attemptId, source, stage]);
        const group = groups.get(groupKey) ?? { generation, ...(runId && { runId }), ...(attemptId && { attemptId }), source, stage, intervals: [] as Interval[] };
        group.intervals.push(interval);
        groups.set(groupKey, group);
      };
      record(source, stage);
      if ((runId || attemptId) && ((source === "provider" && stage === "tool") ||
          (source === "runtime" && (stage === "approval" || stage === "user_input")))) record("runtime", "combined_wait");
    }
    const backfill = stage === "backfill" || duration?.gap === "settlement_backfill" ||
      ("reason" in point && point.reason === "settled");
    return { key: "point:" + id, point, evidence: backfill ? "backfill" : duration?.gap ? "unknown" : "measured",
      ...(point.edge === "start" && !duration?.gap ? {} : duration) };
  });
  const timings = Array.from(groups.values(), ({ intervals, ...group }) => ({
    ...group, wallMs: union(intervals),
    ...(group.stage === "tool" ? { workMs: intervals.reduce((sum, [a, b]) => sum + b - a, 0) } : {}),
  }));
  return { events, timings, firstTokens, clickToVisible: visibleLatency(points.values()) };
}
