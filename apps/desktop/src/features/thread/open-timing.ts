// DevTools User Timing only. A sidebar navigation owns one trace, including retries.
let trace: { id: string; run?: string; seen: Set<string>; sequence: number } | undefined;
let sequence = 0;

export function startOpenTiming(id: string | undefined, cached: boolean) {
  if (!import.meta.env.DEV) return;
  trace = id ? { id, seen: new Set(), sequence: ++sequence } : undefined;
  if (id) markOpen(id, cached ? "click.cached" : "click.cold");
}

export function markOpen(id: string, stage: string, repeat = false, connectionId?: string) {
  if (trace?.id !== id || (!repeat && trace.seen.has(stage))) return;
  trace.seen.add(stage);
  performance.mark("thread-open:" + trace.sequence + ":" + stage, { detail: connectionId ?? null });
}

export function targetReply(id: string, run: string | undefined) {
  if (trace?.id === id && run) trace.run = run;
}

export function observeOpenReply(id: string, run: string) {
  const current = trace;
  if (current?.id !== id || current.run !== run || current.seen.has("visible")) return;
  markOpen(id, "commit");
  return () => {
    if (trace === current && current.run === run) markOpen(id, "visible");
  };
}
