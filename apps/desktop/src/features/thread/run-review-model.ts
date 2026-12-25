import type { TFunction } from "i18next";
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

export type ReviewExecution = { members: NonNullable<ThreadSnapshotWithHistory["delegations"]>["items"]; busy: string[]; reply: string; run: Run; attempts: readonly Attempt[]; activity: ReviewActivity[]; pending: PendingRequest[]; offset: number };
type ReviewRound = { question: string; source: "reviewNotice" | "reviewResume" | "reviewSteer" | "reviewRetryInput" | null; executions: ReviewExecution[] };

// Use only the authorized thread view. Missing earlier inputs are not reconstructed.
export function projectRunReview(snapshot: ThreadSnapshotWithHistory, live: ThreadLiveSnapshot | null = null, matchHistoricalCalls = false) {
  const { attemptsByRun, toolsByRun, messagesByRun } = groupRuns(snapshot);
  const inputs = new Map(snapshot.inputs?.map(input => [input.id, input]));
  const byRun = new Map(snapshot.runs.map(run => [run.id, run]));
  const byInput = new Map(snapshot.runs.map(run => [run.inputId, run]));
  const ownerByRun = new Map<string, string>();
  const rounds = new Map<string, ReviewRound>();
  const current = live?.threadId === snapshot.thread.id ? live : null;
  const pending = new Map((current?.pendingRequests ?? snapshot.pendingRequests).map(item => [item.id, item]));

  const members = snapshot.delegations?.items.filter(member => member.parentThreadId === snapshot.thread.id) ?? [];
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
      const key = matchHistoricalCalls && active ? active.attemptId + "\0" + tool.toolCallId : tool.toolCallId;
      if (run.status === "running" || !tools.has(key)) tools.set(key, tool);
    }
    // Timeline refs carry the provider's raw call ID, while history is keyed by attempt.
    // A raw ID shared by two attempts cannot safely identify either call.
    const byRef = matchHistoricalCalls ? uniqueToolRefs(tools) : tools;
    const activity = activities([...(active?.timelineOrder ?? []), ...(snapshot.timelineByRun?.[run.id] ?? [])], byRef, pending);
    const attempts = attemptsByRun.get(run.id) ?? [];
    const activeRequests = [...pending.values()].filter(request => attempts.some(attempt => attempt.id === request.attemptId));
    const messages = messagesByRun.get(run.id) ?? [];
    const reply = reviewExcerpt(messages.findLast(message => message.role === "assistant")?.text ?? "");
    const busy = members.filter(member => member.parentRunId === run.id && member.status === "running").map(member => reviewExcerpt(member.title ?? member.role ?? ""));
    const execution = { members, busy, reply, run, activity, attempts, pending: activeRequests, offset: offset + index };
    const round = rounds.get(owner);
    if (round) round.executions.push(execution);
    else rounds.set(owner, {
      source: input?.sourceKind === "delegation_result" ? "reviewNotice" : input?.sourceKind === "continuation" ? "reviewResume"
        : input?.deliveryMode === "steer" ? "reviewSteer" : input?.retryOfInputId ? "reviewRetryInput" : null,
      question: input?.sourceKind === "delegation_result"
        ? input.delegationResults.map(result => members.find(member => member.id === result.delegationId && member.boundRunId === result.boundRunId)?.title).filter(Boolean).join("、")
        : input?.sourceKind === "continuation" ? "" : input?.prompt ?? messages.find(message => message.role === "user")?.text ?? "",
      executions: [execution],
    });
  }
  return { rounds: [...rounds.values()], throughSeq: snapshot.throughSeq, offset,
    partial: offset > 0 || offset + snapshot.runs.length < (snapshot.totalRuns ?? snapshot.runs.length) };
}

function uniqueToolRefs(tools: ReadonlyMap<string, ThreadToolCall>) {
  const byRef = new Map<string, ThreadToolCall>();
  const ambiguous = new Set<string>();
  for (const tool of tools.values()) {
    const ref = tool.toolCallId;
    if (ambiguous.has(ref)) continue;
    if (byRef.has(ref)) {
      byRef.delete(ref);
      ambiguous.add(ref);
    } else byRef.set(ref, tool);
  }
  return byRef;
}

export function runReviewModel(run: ReviewExecution["run"], providers: readonly ServerProvider[]) {
  const selection = run.firstContext?.selection;
  return selection && (providers.find(item => item.instanceId === selection.instanceId)
    ?.models.find(model => model.slug === selection.model)?.name ?? selection.model);
}

export function reviewExcerpt(text: string) {
  const line = text.trim().split("\n")[0]!.replace(/\b[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\b/gi, "").trim();
  if (/(\[full-access\]|\/bin\/(?:ba)?sh\b|\bagent_[a-z_]+\b|^\x60{3})/.test(line)) return "";
  return line.length > 140 ? line.slice(0, 139) + "…" : line;
}

export function reviewHeading(round: ReviewRound, t: TFunction<"workbench">) {
  const title = round.question.replace(/\b[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\b/gi, "").trim();
  if (/^\[(?:full-access|read-only|auto|approval-required)\].*:\s*(?:completed|failed|cancelled)$/s.test(title)) return t("reviewNotice");
  return [round.source && t(round.source), reviewExcerpt(title)].filter(Boolean).join(" · ") || t("reviewPromptUnavailable");
}
