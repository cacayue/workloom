import {
  timelineItemKey, type Attempt, type PendingRequest, type Run, type RunTimelineEntry, type ServerProvider,
  type ThreadLiveSnapshot, type ThreadSnapshotWithHistory, type ThreadToolCall,
} from "@workloom/contracts";
import { groupRuns } from "./stream-merge";

export type ReviewActivity =
  | { kind: "tool"; key: string; at: string; tool?: ThreadToolCall | undefined }
  | { kind: "approval" | "question"; key: string; at: string; request: PendingRequest; pending: true }
  | { kind: "request" | "reply"; key: string; at: string };

function activities(timeline: readonly RunTimelineEntry[], tools: ReadonlyMap<string, ThreadToolCall>,
  requests: ReadonlyMap<string, PendingRequest>): ReviewActivity[] {
  const events = new Map<string, RunTimelineEntry>();
  for (const entry of timeline) {
    if (entry.kind === "reasoning") continue;
    const key = timelineItemKey(entry);
    const previous = events.get(key);
    if (!previous || entry.seq >= previous.seq) events.set(key, entry);
  }
  return [...events.values()].sort((a, b) => a.seq - b.seq).map(entry => {
    const common = { key: timelineItemKey(entry), at: entry.startedAt };
    switch (entry.kind) {
      case "tool_call": return { ...common, kind: "tool", tool: tools.get(entry.refId) };
      case "request": {
        const request = requests.get(entry.refId);
        return request
          ? { ...common, kind: request.kind === "approval" ? "approval" : "question", request, pending: true }
          : { ...common, kind: "request" };
      }
      case "assistant_message": return { ...common, kind: "reply" };
      default: throw new Error("Unexpected review timeline entry");
    }
  });
}

export type ReviewExecution = { run: Run; attempts: readonly Attempt[]; activity: ReviewActivity[]; pending: PendingRequest[]; offset: number };
type ReviewRound = { question: string; executions: ReviewExecution[] };

// Use only the authorized thread view. Missing earlier inputs are not reconstructed.
export function projectRunReview(snapshot: ThreadSnapshotWithHistory, live: ThreadLiveSnapshot | null = null) {
  const { attemptsByRun, toolsByRun, messagesByRun } = groupRuns(snapshot);
  const inputs = new Map(snapshot.inputs?.map(input => [input.id, input]));
  const byRun = new Map(snapshot.runs.map(run => [run.id, run]));
  const byInput = new Map(snapshot.runs.map(run => [run.inputId, run]));
  const ownerByRun = new Map<string, string>();
  const rounds = new Map<string, ReviewRound>();
  const current = live?.threadId === snapshot.thread.id ? live : null;
  const pending = new Map((current?.pendingRequests ?? snapshot.pendingRequests).map(item => [item.id, item]));

  const offset = snapshot.runsOffset ?? 0;
  for (const [index, run] of snapshot.runs.entries()) {
    const input = inputs.get(run.inputId);
    const continued = input?.deliveryMode === "steer" && input.targetRunId ? byRun.get(input.targetRunId) : undefined;
    const retried = input?.sourceKind === "user" && input.retryOfInputId ? byInput.get(input.retryOfInputId) : undefined;
    const predecessor = continued ?? retried;
    const owner = (predecessor && ownerByRun.get(predecessor.id)) ?? run.id;
    ownerByRun.set(run.id, owner);

    const active = current?.runId === run.id ? current : null;
    const tools = new Map(toolsByRun.get(run.id));
    for (const tool of active?.toolCalls ?? []) {
      if (run.status === "running" || !tools.has(tool.toolCallId)) tools.set(tool.toolCallId, tool);
    }
    const activity = activities([...(active?.timelineOrder ?? []), ...(snapshot.timelineByRun?.[run.id] ?? [])], tools, pending);
    const attempts = attemptsByRun.get(run.id) ?? [];
    const activeRequests = [...pending.values()].filter(request => attempts.some(attempt => attempt.id === request.attemptId));
    const execution = { run, activity, attempts, pending: activeRequests, offset: offset + index };
    const round = rounds.get(owner);
    if (round) round.executions.push(execution);
    else rounds.set(owner, {
      question: input?.prompt ?? messagesByRun.get(run.id)?.find(message => message.role === "user")?.text ?? "",
      executions: [execution],
    });
  }
  return { rounds: [...rounds.values()], throughSeq: snapshot.throughSeq, offset,
    partial: offset > 0 || offset + snapshot.runs.length < (snapshot.totalRuns ?? snapshot.runs.length) };
}

export function runReviewModel(run: ReviewExecution["run"], providers: readonly ServerProvider[]) {
  const selection = run.firstContext?.selection;
  return selection && (providers.find(item => item.instanceId === selection.instanceId)
    ?.models.find(model => model.slug === selection.model)?.name ?? selection.model);
}
