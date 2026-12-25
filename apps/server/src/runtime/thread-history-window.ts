import type { ThreadSnapshotWithHistory } from "@workloom/contracts";

export function nativeTurnKey(binding: { instanceId: string; providerThreadId: string }, turnId: string) {
  return JSON.stringify([binding.instanceId, binding.providerThreadId, turnId]);
}

export type HistoryWindow = { limit: number; offset?: number; details?: boolean };

export function windowTranscript(snapshot: ThreadSnapshotWithHistory, window: HistoryWindow): ThreadSnapshotWithHistory {
  const totalRuns = snapshot.runs.length;
  const runsOffset = Math.min(totalRuns, window.offset ?? Math.max(0, totalRuns - window.limit));
  const runs = snapshot.runs.slice(runsOffset, runsOffset + window.limit);
  const visible = new Set(runs.map(r => r.id));
  const visibleInputs = new Set(runs.map(r => r.inputId));
  const byAttempt = new Map(snapshot.attempts.map(a => [a.id, a.runId]));
  const byTurn = new Map<string, string | undefined>();
  for (const a of snapshot.attempts) {
    if (a.native.kind === "unobserved") continue;
    const key = nativeTurnKey(a, a.native.turnId);
    byTurn.set(key, byTurn.has(key) ? undefined : a.runId);
  }
  const inputs = new Map(snapshot.inputs?.map(i => [i.id, i]));
  const summaries = new Map(snapshot.runs.map(run => [run.id, {
    runId: run.id, createdAt: run.createdAt, status: "finishedAt" in run ? "completed" as const : "running" as const,
    steps: 0, promptSummary: inputs.get(run.inputId)?.prompt.trimStart().slice(0, 50) ?? "", answerSnippet: "",
  }]));
  // An inherited prefix belongs to the source Run ledger. Its divider links there; do not mount it again.
  const branched = snapshot.systemMarkers?.some(e => e.marker.markerKind === "branchOrigin");
  const deferred = new Set<string>();
  const history = snapshot.history?.map(entry => {
    if (entry.status !== "available") return entry;
    const { binding, value } = entry;
    const idOf = (item: { providerTurnId: string; attemptId?: string }) => item.attemptId
      ? byAttempt.get(item.attemptId) : byTurn.get(nativeTurnKey(binding, item.providerTurnId));
    const keep = (id: string | undefined) => id ? visible.has(id) : !branched && runsOffset === 0;
    const defer = (id: string | undefined) => {
      if (!id || window.details || summaries.get(id)?.status !== "completed") return false;
      deferred.add(id);
      return true;
    };
    const messages = value.messages.filter(m => {
      const id = idOf(m);
      const summary = id && summaries.get(id);
      if (summary && m.role === "assistant") summary.answerSnippet = m.text.trimStart().slice(0, 90);
      else if (summary && !summary.promptSummary) summary.promptSummary = m.text.trimStart().slice(0, 50);
      return keep(id);
    });
    const reasonings = value.reasonings?.flatMap(item => {
      const id = idOf(item);
      const summary = id && summaries.get(id);
      if (summary) summary.steps++;
      return !keep(id) ? [] : [item.text && defer(id) ? { ...item, text: "" } : item];
    });
    const toolCalls = value.toolCalls.flatMap(item => {
      const id = idOf(item);
      const summary = id && summaries.get(id);
      if (summary) summary.steps++;
      if (!keep(id)) return [];
      if (!item.detail || !defer(id)) return [item];
      // Keep the dispatch identity available before the process fold is opened.
      if (item.name === "agent_spawn" && item.status === "completed" && item.detail.output) {
        return [{ ...item, detail: { output: item.detail.output } }];
      }
      const { detail, ...brief } = item;
      return [{ ...brief, ...(detail.files && { detail: { files: detail.files } }) }];
    });
    return { ...entry, value: { ...value, messages, toolCalls, ...(reasonings && { reasonings }) } };
  }) ?? null;
  return { ...snapshot, runs,
    ...(snapshot.inputs && { inputs: snapshot.inputs.filter(i => i.status === "queued" || visibleInputs.has(i.id) || (i.targetRunId !== null && visible.has(i.targetRunId))) }),
    attempts: snapshot.attempts.filter(a => visible.has(a.runId)), history,
    timelineByRun: Object.fromEntries(Object.entries(snapshot.timelineByRun ?? {}).filter(([id]) => visible.has(id))),
    ...(snapshot.plansByAttempt && {
      plansByAttempt: Object.fromEntries(Object.entries(snapshot.plansByAttempt).filter(([, item]) => visible.has(item.runId))),
    }),
    ...(snapshot.requestDecisions && {
      requestDecisions: snapshot.requestDecisions.filter(item => visible.has(item.runId)),
    }),
    outline: [...summaries.values()], totalRuns, runsOffset, deferredProcess: [...deferred] };
}
