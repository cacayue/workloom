import type { TFunction } from "i18next";
import {
  timelineItemKey, type Attempt, type AttemptPlanSnapshot, type PendingRequest, type Run, type RunTimelineEntry, type ServerProvider,
  type ThreadLiveSnapshot, type ThreadSnapshotWithHistory, type ThreadToolCall,
} from "@workloom/contracts";
import { groupRuns, type AttributedToolCall } from "./stream-merge";
import { selectCurrentTaskPlanSnapshot } from "./task-progress/derive-task-progress";
import { failureFacts } from "./thread-failure";
import { elapsed } from "./run-evidence";

export type ReviewActivity =
  | { kind: "tool"; key: string; at: string; tool?: ThreadToolCall | undefined; attemptId?: string | undefined }
  | { kind: "approval" | "question"; key: string; at: string; request: PendingRequest; pending: true }
  | { kind: "request" | "reply"; key: string; at: string };

type ReviewTool = Pick<AttributedToolCall, "attemptId" | "call">;

// Timeline references use the raw provider ID; history has already been keyed by attempt.
// A repeated raw ID must not resolve to an arbitrary attempt.
export function reviewToolsByRef(entries: Iterable<ReviewTool>) {
  const tools = new Map<string, ReviewTool | null>();
  for (const entry of entries) {
    const id = entry.call.toolCallId;
    tools.set(id, tools.has(id) ? null : entry);
  }
  return tools;
}

function activities(timeline: readonly RunTimelineEntry[], tools: ReadonlyMap<string, ReviewTool | null>,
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
      case "tool_call": {
        const matched = tools.get(entry.refId);
        return {
          ...common,
          kind: "tool",
          tool: matched?.call,
          ...(matched?.attemptId !== undefined && { attemptId: matched.attemptId }),
        };
      }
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

// dispatchedAt records Host intent. Only a native turn confirms provider delivery.
function attemptFacts({ id, runId, instanceId, dispatch, native, cancellation }: Attempt) {
  const loss = dispatch.kind === "possiblyDelivered" ? dispatch.loss?.reason : undefined;
  const delivery = native.kind !== "unobserved" ? "delivered"
    : dispatch.kind === "possiblyDelivered" ? "unknown" : dispatch.kind;
  const error = native.kind === "terminal" && native.outcome === "failed" ? native.error
    : dispatch.kind !== "possiblyDelivered" ? dispatch.error : undefined;
  return {
    attemptId: id, runId, instanceId, delivery, loss,
    outcome: native.kind === "terminal" ? native.outcome : undefined,
    cancellation: cancellation?.delivery,
    ...(error && { failure: failureFacts(error) }),
  } as const;
}

export type ReviewExecution = {
  delivery: "notSent" | "unknown" | "delivered" | "rejected";
  attemptFacts: readonly ReturnType<typeof attemptFacts>[];
  failure?: ReturnType<typeof failureFacts>;
  plansByAttempt?: Readonly<Record<string, AttemptPlanSnapshot>> | undefined;
  members: NonNullable<ThreadSnapshotWithHistory["delegations"]>["items"]; busy: string[]; reply: string; run: Run; attempts: readonly Attempt[]; activity: ReviewActivity[]; pending: PendingRequest[]; offset: number };
type ReviewRound = { question: string; source: "reviewNotice" | "reviewResume" | "reviewSteer" | "reviewRetryInput" | null; executions: ReviewExecution[] };

// Use only the authorized thread view. Missing earlier inputs are not reconstructed.
export function projectRunReview(snapshot: ThreadSnapshotWithHistory, live: ThreadLiveSnapshot | null = null) {
  const { historyIssues, attemptsByRun, toolEntriesByRun, messagesByRun } = groupRuns(snapshot);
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
    const tools = reviewToolsByRef(toolEntriesByRun.get(run.id)?.values() ?? []);
    if (active) {
      for (const call of active.toolCalls ?? []) {
        const id = call.toolCallId;
        const previous = tools.get(id);
        if (previous === null || (previous && previous.attemptId !== active.attemptId)) tools.set(id, null);
        else if (!previous || run.status === "running") tools.set(id, { call, attemptId: active.attemptId });
      }
    }
    const activity = activities([...(active?.timelineOrder ?? []), ...(snapshot.timelineByRun?.[run.id] ?? [])], tools, pending);
    const attempts = attemptsByRun.get(run.id) ?? [];
    const plansByAttempt: Record<string, AttemptPlanSnapshot> = {};
    for (const attempt of attempts) {
      const savedPlan = selectCurrentTaskPlanSnapshot({
        threadId: snapshot.thread.id,
        runId: run.id,
        attemptId: attempt.id,
        live: active && active.attemptId === attempt.id ? active : null,
        plansByAttempt: snapshot.plansByAttempt,
      });
      if (savedPlan) {
        plansByAttempt[attempt.id] = savedPlan;
      }
    }
    const activeRequests = [...pending.values()].filter(request => attempts.some(attempt => attempt.id === request.attemptId));
    const messages = messagesByRun.get(run.id) ?? [];
    const reply = reviewExcerpt(messages.findLast(message => message.role === "assistant")?.text ?? "");
    const busy = members.filter(member => member.parentRunId === run.id && member.status === "running").map(member => reviewExcerpt(member.title ?? member.role ?? ""));
    const observations = attempts.map(attemptFacts);
    const delivery = observations.at(-1)?.delivery ??
      (run.status === "failed" && run.error.params?.dispatch === "notSent" ? "notSent" : "unknown");
    const execution: ReviewExecution = { members, busy, reply, run, activity, attempts, pending: activeRequests, offset: offset + index,
      attemptFacts: observations, delivery,
      ...(Object.keys(plansByAttempt).length > 0 && { plansByAttempt }),
      ...(run.status === "failed" && { failure: failureFacts(run.error) }),
    };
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
  return { historyIssues, rounds: [...rounds.values()], throughSeq: snapshot.throughSeq, offset,
    partial: offset > 0 || offset + snapshot.runs.length < (snapshot.totalRuns ?? snapshot.runs.length) };
}

export function runReviewModel(run: ReviewExecution["run"], providers: readonly ServerProvider[]) {
  const selection = run.firstContext?.selection;
  return selection && (providers.find(item => item.instanceId === selection.instanceId)
    ?.models.find(model => model.slug === selection.model)?.name ?? selection.model);
}

export function runCaption({ run, pending }: ReviewExecution, t: TFunction<"workbench">) {
  const start = "startedAt" in run ? run.startedAt : undefined;
  return {
    start,
    duration: "finishedAt" in run && start ? elapsed(Date.parse(run.finishedAt) - Date.parse(start)) : undefined,
    status: t(run.status === "failed" ? "runFailed" : run.status === "succeeded" ? "completed"
      : run.status === "cancelled" ? "cancelled" : pending.some(item => item.kind === "approval") ? "phaseWaitingApproval"
        : pending.length ? "phaseWaitingAnswer" : run.status === "queued" ? "queued" : "running"),
  };
}

export function reviewExcerpt(text: string) {
  const line = text.trim().split("\n")[0]!.replace(/\b[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\b/gi, "").trim();
  if (/(\[full-access\]|\/bin\/(?:ba)?sh\b|\bagent_[a-z_]+\b|^\x60{3})/.test(line)) return "";
  return line.length > 140 ? line.slice(0, 139) + "…" : line;
}

export function reviewHeading(round: ReviewRound, t: TFunction<"workbench">) {
  const title = round.question.replace(/\b[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\b/gi, "").trim();
  let topic = reviewExcerpt(title);
  // Only recover a complete prose sentence before an agent instruction, never a member or reply excerpt.
  if (!topic && round.source !== "reviewNotice" && /\bagent_[a-z_]+\b/.test(title.split("\n")[0]!)) {
    const sentence = title.match(/^[\p{L}\p{N} ,，、-]+(?:[。！？!?]|\.(?=\s))/u)?.[0];
    if (sentence && !sentence.includes("--")) topic = reviewExcerpt(sentence);
  }
  return [round.source && t(round.source), topic].filter(Boolean).join(" · ")
    || t(round.question.trim() ? "reviewTechnicalContent" : "reviewPromptUnavailable");
}
