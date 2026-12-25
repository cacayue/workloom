import type { ConversationInsightsPage, ConversationInsightSample } from "@workloom/contracts";

type Entry = ConversationInsightsPage["entries"][number];
type WindowSample = Extract<ConversationInsightSample, { kind: "window" }>;
type Compaction = Extract<ConversationInsightSample, { kind: "compaction" }>;
type Boundary = "reviewSessionChanged" | "reviewSessionModelChanged" | "reviewSessionBasisChanged";

export type HistoryPoint = {
  seq: number;
  time: number;
  sample: WindowSample | Compaction;
  boundary: Boundary | null;
  modelChanged: boolean;
};

function compactionKey(sample: Compaction) {
  return JSON.stringify([sample.provider, sample.generation, sample.eventKey]);
}

function compare(newer: WindowSample, older: WindowSample): Boundary | null {
  if (newer.provider !== older.provider || newer.generation !== older.generation) return "reviewSessionChanged";
  if (newer.model !== older.model) return "reviewSessionModelChanged";
  if (newer.basis !== older.basis || newer.version !== older.version ||
    newer.precision !== older.precision ||
    (newer.used !== null && older.used !== null && newer.capacity !== older.capacity)) return "reviewSessionBasisChanged";
  return null;
}

export function sessionHistory(pages: readonly ConversationInsightsPage[]) {
  const bySeq = new Map<number, Entry>();
  for (const page of pages) {
    for (const entry of page.entries) {
      if (!bySeq.has(entry.seq)) bySeq.set(entry.seq, entry);
    }
  }
  const ordered = [...bySeq.values()].sort((a, b) => a.seq - b.seq);
  const completed = new Set(ordered.flatMap(({ sample }) =>
    sample.kind === "compaction" && sample.phase === "completed" ? [compactionKey(sample)] : []));
  const gaps = [...new Set(pages.flatMap(page => page.gaps))];
  const lost = gaps.includes("collector_loss");
  const points: HistoryPoint[] = [];
  const segments: HistoryPoint[][] = [];
  let previous: WindowSample | undefined;
  let segment: HistoryPoint[] = [];
  for (const { seq, sample } of ordered) {
    if (sample.kind === "usage") continue;
    const time = Date.parse(sample.at);
    if (sample.kind === "compaction") {
      // Even a start hidden by its matching completion breaks the measured series.
      segment = [];
      if (sample.phase !== "started" || !completed.has(compactionKey(sample))) {
        points.push({ seq, time, sample, boundary: null, modelChanged: false });
      }
      continue;
    }
    const boundary = previous ? compare(sample, previous) : null;
    const point = { seq, time, sample, boundary,
      modelChanged: previous?.model != null && sample.model !== null && previous.model !== sample.model };
    points.push(point);
    previous = sample;
    const last = segment.at(-1);
    if (boundary || (last && time <= last.time)) segment = [];
    if (sample.used === null) {
      segment = [];
    } else if (!lost) {
      // The Host reports collection loss for the thread, without a time range.
      if (!segment.length) segments.push(segment);
      segment.push(point);
    }
  }
  return { points, segments, gaps, lost };
}
