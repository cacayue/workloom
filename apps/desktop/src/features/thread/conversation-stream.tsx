import "./conversation-v3-prose.css";
import { RunJobs } from "./run-jobs";
import { isActiveRunStatus } from "./run-activity";
import { heldRunId } from "@/lib/thread-status";
import { Dialog } from "@/components/ui/dialog";
import { MessageTimes } from "./message-more";
import { HistoryImport } from "./history-import";
import { ConversationLoading } from "./conversation-loading";
import { ProcessTrace, type FocusStepRequest, type FocusStepTarget, type ProcessTraceEntry } from "./latest-process";
import { getRunExecutionOutcome, type LocateCallRequest, type RunExecutionOutcome } from "./execution-outcomes";
import { TaskProgressCard, type TaskRunStatus } from "./task-progress-card";
import { ProposalCard } from "./proposal-card";
import { PromptActions } from "./prompt-actions";
import { ThreadRewind } from "./thread-rewind";
import { useDraftStore } from "./draft-store";
import type { RetryInput } from "./use-turn-retry";
import { executionTargetKey, type ContinuationMeta, type ExecutionMentionMarkerEntry, executionMentionKey, extractExecutionRefsFromFragments } from "@workloom/contracts";
import { groupRuns, mergeTurn } from "./stream-merge";
import { Collapsible } from "@base-ui/react/collapsible";
import { replaceEqualDeep, useQuery, type UseQueryResult } from "@tanstack/react-query";
import { readTurnProcess } from "./api";
import { WorkingTime, RunRow, ToolTimeline, runElapsed } from "./turn-run-details";
import { ReplyCompletionLine } from "./reply-footer";
import { runReviewModel } from "./run-review-model";
import { Button } from "@/components/ui/button";
import { InspectionAction } from "./run-inspection";
import { ArrowUpRight, Brain, ChevronRight, CornerDownRight, Cpu, GitBranch, SlidersHorizontal, Sparkles, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { type TurnDelegation, useTurnDelegations } from "./delegation-context";
import { matchTask } from "./delegation-match";
import { DelegationConversation, TaskRows } from "./delegation-inline-card";
import { useContext, useEffect, Fragment, memo, type ReactNode, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { renderMessage, userMessageBubble, type DisplayMessage } from "./message-markdown";
import { resolveExactPromptFragments } from "./composer-review";
import { RunChangedFilesCard } from "./turn-changed-files-card";
import type { TurnDiffTreeCardProps } from "./turn-diff-tree-card";
import { aggregateChanges } from "./aggregate-changes";
import { AssistantTurnFooter, MessageActions, RevealFold } from "./assistant-turn-footer";
import type { AttachmentRef, PromptFragment, ThreadInput, ThreadToolCall } from "@workloom/contracts";
import type { Attempt, ModelSelection, Run, ServerProvider, SessionNotice, ThreadLiveSnapshot, ThreadSnapshotWithHistory } from "@workloom/contracts";
import type { FindHit } from "./thread-find";
import { Banner } from "@/components/ui/banner";
import { CollapsiblePanel } from "@/components/ui/collapsible-panel";
import { SelectionDivider } from "./selection-divider";

function ExecutionTurnBadges({ mainPresetName, executionMentions, fragments }: {
  fragments?: readonly PromptFragment[] | undefined;
  mainPresetName?: string | undefined;
  executionMentions?: readonly ExecutionMentionMarkerEntry[] | undefined;
}) {
  const { t } = useTranslation("workbench");
  const inline = new Set(extractExecutionRefsFromFragments(fragments ?? []).map(executionMentionKey));
  const remaining = executionMentions?.filter(entry => !inline.has(executionMentionKey(entry)));
  if (!mainPresetName && !remaining?.length) return null;
  return (
    <div className="ml-auto flex max-w-[85%] flex-wrap items-center justify-end gap-1.5 text-[11px] text-secondary">
      {mainPresetName && (
        <Badge tone="neutral">
          <span className="inline-flex max-w-[260px] items-center gap-1 py-0.5" title={mainPresetName}>
            <SlidersHorizontal className="size-3 shrink-0" aria-hidden="true" />
            <span className="truncate">{t("presetMainThreadLabel")}: {mainPresetName}</span>
          </span>
        </Badge>
      )}
      {remaining?.map(entry => {
        const id = entry.kind === "preset"
          ? entry.presetId
          : entry.kind === "crew"
            ? entry.crewId
            : entry.kind === "target"
              ? executionTargetKey(entry.target)
              : entry.childThreadId;
        const label = entry.label || (entry.kind === "target" ? `${entry.target.instanceId} / ${entry.target.model}` : id);
        const Icon = entry.kind === "preset" ? Sparkles : entry.kind === "crew" ? Users : entry.kind === "target" ? Cpu : CornerDownRight;
        const roleText = entry.kind === "preset"
          ? t("executionMentionRolePreset")
          : entry.kind === "crew"
            ? t("executionMentionRoleCrew")
            : entry.kind === "target"
              ? t("executionMentionRoleTarget")
              : t("executionMentionRoleMember");
        const full = `@${label} · ${roleText}`;
        return (
          <Badge key={`${entry.kind}:${id}`} tone="blue">
            <span data-i18n-preserve className="inline-flex max-w-[260px] items-center gap-1 py-0.5" title={full}>
              <Icon className="size-3 shrink-0" aria-hidden="true" />
              <span className="truncate">{full}</span>
            </span>
          </Badge>
        );
      })}
    </div>
  );
}

type PendingMessage = {
  inputId?: string;
  entryRunId?: string;
  threadId: string;
  runId: string;
  text: string;
  promptFragments?: readonly PromptFragment[] | undefined;
  attachments?: readonly AttachmentRef[] | undefined;
  executionMentions?: readonly ExecutionMentionMarkerEntry[] | undefined;
  mainPresetName?: string | undefined;
};

function buildMessageUrl(threadId: string, runId: string, inputId?: string): string | undefined {
  if (!threadId || !runId || typeof window === "undefined") return undefined;
  const url = new URL(window.location.href);
  url.search = new URLSearchParams({
    threadId,
    runId,
    ...(inputId ? { inputId } : {}),
  }).toString();
  url.hash = "";
  return url.href;
}

function PendingConversationMessage({ threadId, runId, inputId, entryRunId = runId, text, promptFragments, attachments = [], executionMentions, mainPresetName, sentAt, messageUrl, editAction, badges }: PendingMessage & {
  sentAt?: string | undefined;
  messageUrl?: string | undefined;
  editAction?: ReactNode;
  badges?: ReactNode;
}) {
  const { bubbleProps, body } = userMessageBubble({ instance: "", entryId: "user:" + entryRunId, messageId: runId, referenceInputId: inputId ?? null, role: "user", text, promptFragments, attachments, threadId });
  const resolvedBadges = badges ?? ((mainPresetName || executionMentions?.length)
    ? <ExecutionTurnBadges fragments={promptFragments} mainPresetName={mainPresetName} executionMentions={executionMentions} />
    : undefined);
  return (
    <PromptActions
      {...bubbleProps}
      sentAt={sentAt}
      copyText={text}
      messageUrl={messageUrl}
      editAction={editAction}
      badges={resolvedBadges}
    >
      {body}
    </PromptActions>
  );
}

export type TurnResumeControl = { sourceRunId: string; instructionOnly?: true; invoke: () => void };

type ConversationProps = {

  onOpenReview?: ((runId: string) => void) | undefined;
  onOpenDiff?: ((runId: string, path?: string) => void) | undefined;
  onRetry?: ((input: RetryInput) => void) | undefined;
  resumeControl?: TurnResumeControl | undefined;
  providers: readonly ServerProvider[];
  notices: readonly SessionNotice[];
  live: ThreadLiveSnapshot | null;
  snapshot: ThreadSnapshotWithHistory | undefined;
  isStopping: (run: Run) => boolean;
  pendingMessage: PendingMessage | undefined;
  error: unknown;
  offline?: boolean | undefined;
  onFork?: ((run: Run) => void) | undefined;
  hit?: FindHit | undefined;
  locateCallRequest?: LocateCallRequest | undefined;
  onReturnToReview?: ((runId: string) => void) | undefined;
};

function deriveHistoricalAttemptStatus(attempt: Attempt | undefined): TaskRunStatus {
  if (!attempt) return "stopped";
  if (attempt.native.kind === "terminal") {
    if (attempt.native.outcome === "completed") return "succeeded";
    if (attempt.native.outcome === "failed") return "failed";
    return "stopped";
  }
  if (attempt.dispatch.kind === "notSent" || attempt.dispatch.kind === "rejected") {
    return "failed";
  }
  if (attempt.dispatch.kind === "possiblyDelivered" && attempt.dispatch.loss) {
    return attempt.dispatch.loss.reason === "hostRestart" ? "stopped" : "failed";
  }
  return "stopped";
}

export function ConversationMessages({ messages, startedAt }: {
  messages: readonly DisplayMessage[]; startedAt?: string | undefined;
}) {
  const { t } = useTranslation("workbench");
  return messages.map(m => <Fragment key={m.instance + ":" + m.messageId}>
    {m.streaming && startedAt && <output className="block text-secondary text-sm">
      {t("progressElapsed")} <WorkingTime compact start={startedAt} />
    </output>}
    {(!m.streaming || m.text) && <div data-find-item={m.role + "_message:" + m.messageId}>{renderMessage(m)}</div>}
    {m.role === "assistant" && !m.streaming && <MessageActions markdown={m.text} />}
  </Fragment>);
}

export function ServerConversation(props: ConversationProps) {
  const { snapshot, pendingMessage, error } = props;
  if (snapshot) return <ConversationStream {...props} snapshot={snapshot} />;
  if (pendingMessage) return <PendingConversationMessage {...pendingMessage} />;
  return !error && <ConversationLoading className="block my-auto text-center text-secondary" />;
}

// Reuse only the exact immutable snapshot admitted by the stream. A replacement
// snapshot (including a different history page) owns a different grouping.
const groupedSnapshots = new WeakMap<ThreadSnapshotWithHistory, ReturnType<typeof groupTurns>>();

function groupTurns(snapshot: ThreadSnapshotWithHistory) {
  const groups = groupRuns(snapshot);
  const inputs = new Map(snapshot.inputs?.map(input => [input.id, input]));
  const steers = new Map<string, ThreadInput[]>();
  for (const input of snapshot.inputs ?? []) {
    if (input.deliveryMode !== "steer" || input.status !== "dispatched" || !input.targetRunId) continue;
    const group = steers.get(input.targetRunId);
    if (group) group.push(input); else steers.set(input.targetRunId, [input]);
  }
  const multiple = new Set(snapshot.runs.flatMap(r => r.firstContext ? [JSON.stringify([r.firstContext.selection.instanceId, r.firstContext.selection.model])] : [])).size > 1;
  const branches = new Map<string, number>();
  const targets = new Map<string, ModelSelection>();
  const sources = new Map<string, ContinuationMeta>();
  for (const { marker } of snapshot.systemMarkers ?? []) {
    if (marker.markerKind === "delegation_requested") targets.set(marker.inputId, marker.target);
    if (marker.markerKind === "branchCreated") branches.set(marker.runId, (branches.get(marker.runId) ?? 0) + 1);
    if (marker.markerKind === "continuation_notice") sources.set(marker.inputId, marker.continuation);
  }
  let previousSelection: ModelSelection | undefined;
  const visibleRuns = new Set(snapshot.runs.map(run => run.id));
  const held = heldRunId(snapshot.thread);
  const turns = snapshot.runs.map((run, index) => {
    const input = inputs.get(run.inputId);
    const value = { run, rewind: !snapshot.thread.activeRun && !snapshot.thread.readOnly && !snapshot.thread.archivedAt &&
      !snapshot.thread.settledAt && !snapshot.pendingRequests.length && !snapshot.inputs?.some(i => i.status === "queued")
      ? { throughSeq: snapshot.throughSeq, count: (snapshot.totalRuns ?? snapshot.runs.length) - (snapshot.runsOffset ?? 0) - index } : null, held: held === run.id, threadId: snapshot.thread.id, offset: (snapshot.runsOffset ?? 0) + index, index,
      previousTime: snapshot.runs[index - 1]?.createdAt, previousSelection, multiple, input, target: targets.get(run.inputId),
      fragments: input?.promptFragments,
      executionMentions: input?.executionMentions, mainPresetName: input?.mainPreset?.preset.presetName,
      messages: groups.messagesByRun.get(run.id) ?? [], tools: [...groups.toolsByRun.get(run.id)?.values() ?? []],
      toolEntries: [...groups.toolEntriesByRun.get(run.id)?.values() ?? []],
      reasons: [...groups.reasoningsByRun.get(run.id)?.values() ?? []], attemptGroup: groups.attemptsByRun.get(run.id) ?? [],
      deferred: snapshot.deferredProcess?.includes(run.id), timeline: snapshot.timelineByRun?.[run.id],
      attemptPlans: (groups.attemptsByRun.get(run.id) ?? []).flatMap(attempt => {
        const plan = snapshot.plansByAttempt?.[attempt.id];
        return plan ? [plan] : [];
      }),
      steers: steers.get(run.id), branchCount: branches.get(run.id) ?? 0, continuation: sources.get(run.inputId) };
    previousSelection = run.firstContext?.selection ?? previousSelection;
    return value;
  }).filter(({ run, input }) => {
    // A settled member steer has a result Run but shares the original native turn.
    // Keep its own row only when the target is outside this history window.
    return input?.deliveryMode !== "steer" || !input.targetRunId ||
      input.targetRunId === run.id || !visibleRuns.has(input.targetRunId);
  });
  return { turns, withoutRun: groups.withoutRun };
}

function ConversationStream({ providers, notices, live, snapshot, isStopping, pendingMessage, onOpenReview, onOpenDiff, onRetry, onFork, resumeControl, hit, offline, locateCallRequest, onReturnToReview }: ConversationProps & { snapshot: ThreadSnapshotWithHistory }) {
  const { t, i18n } = useTranslation("workbench");
  // A formatter captures the system time zone. Recreate it when reopening a thread.
  const times = useMemo(() => ({
    full: new Intl.DateTimeFormat(i18n.language, {
      year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric",
    }),
    divider: new Intl.DateTimeFormat(i18n.language, { month: "short", day: "numeric", weekday: "short", hour: "2-digit", minute: "2-digit" }),
    clock: new Intl.DateTimeFormat(i18n.language, { hour: "2-digit", minute: "2-digit", hour12: false }),
  }), [i18n.language, snapshot.thread.id]);
  const { history, runs } = snapshot;
  const delegations = useTurnDelegations();
  let groups = groupedSnapshots.get(snapshot);
  if (!groups) {
    groups = groupTurns(snapshot);
    groupedSnapshots.set(snapshot, groups);
  }
  const origin = snapshot.systemMarkers?.find(({ marker }) => marker.markerKind === "branchOrigin")?.marker;
  const sourceLink = origin?.markerKind === "branchOrigin" && (
    <a href={"?" + new URLSearchParams({ threadId: origin.threadId, runId: origin.runId })}
      className="inline-flex min-w-0 items-center gap-1.5 text-secondary hover:text-primary hover:underline">
      <GitBranch className="size-3 shrink-0" aria-hidden="true" />
      <span className="truncate">{origin.turnNumber ? t("branchOriginTurn", { title: origin.title, turn: origin.turnNumber }) : t("branchOrigin", { title: origin.title })}</span>
    </a>
  );
  return <MessageTimes.Provider value={times}>
    {snapshot.branchHistory?.messages.length ? <details key={snapshot.thread.id} className="group/history">
      <summary className="flex cursor-pointer items-center gap-2 text-xs text-secondary">
        {sourceLink}
        <span className="shrink-0">{t("branchHistory", { count: snapshot.branchHistory.messages.length })}</span>
        <ChevronRight className="size-3 shrink-0 group-open/history:rotate-90" aria-hidden="true" />
      </summary>
      {snapshot.branchHistory.messages.map((message, index) => <p key={index} data-i18n-preserve
        className={message.role === "user" ? "my-3 whitespace-pre-wrap break-words rounded-lg bg-subtle p-3" : "my-3 whitespace-pre-wrap break-words"}>{message.text}</p>)}
    </details> : sourceLink && <p className="flex text-xs">{sourceLink}</p>}
    {snapshot.branchHistory?.incomplete && <Banner tone="amber" role="alert">{t("branchGap")}</Banner>}
    {notices.filter(n => n.source !== "provider" || n.level !== "info").map(n => <Banner key={n.noticeId} tone={n.level === "warning" ? "amber" : n.level === "error" ? "danger" : "neutral"} role={n.level === "info" ? "note" : "alert"}>
      <strong data-i18n-preserve>{n.title}</strong><p data-i18n-preserve className="whitespace-pre-wrap break-words">{n.message}</p>
    </Banner>)}
    {history?.map(entry => entry.status === "available" && entry.value.conflicts?.length ? (
      <Banner key={JSON.stringify(entry.binding)} tone="amber" role="alert">
        {t("recordConflict", { instance: entry.binding.instanceId, count: entry.value.conflicts.length })}
      </Banner>
    ) : null)}
    {!snapshot.thread.projectId && !!snapshot.importBatches?.length && !snapshot.thread.readOnly && !snapshot.thread.activeRun && <HistoryImport key={snapshot.thread.id}
      threadId={snapshot.thread.id} batches={snapshot.importBatches} />}
    {history?.map(entry => (!snapshot.branchHistory || runs.length > 0) && entry.status === "unavailable" && (
      <Banner key={JSON.stringify(entry.binding)} tone="amber" role="alert">
        {t("historyUnavailable", { instance: entry.binding.instanceId, message: entry.message === "Local history unavailable" ? t("archiveGap") : entry.message })}
      </Banner>
    ))}
    <ConversationMessages messages={groups.withoutRun} />
    {groups.turns.map(turn => {
      const matchesResume = !offline && turn.run.status === "cancelled" && turn.run.id === resumeControl?.sourceRunId;
      return <ConversationTurn key={turn.run.id} turn={turn} team={delegations.get(turn.run.id)}
        current={live?.runId === turn.run.id ? live : null} stopping={isStopping(turn.run)} offline={offline} providers={providers}
        pendingMessage={pendingMessage?.runId === turn.run.id ? pendingMessage : undefined}
        runOutcome={getRunExecutionOutcome(snapshot.executionOutcomes, turn.run.id)}
        locateCallRequest={locateCallRequest?.ref.runId === turn.run.id ? locateCallRequest : undefined}
        onReturnToReview={locateCallRequest?.ref.runId === turn.run.id ? onReturnToReview : undefined}
        resumeControl={matchesResume ? resumeControl : undefined}
        onOpenReview={onOpenReview} onOpenDiff={onOpenDiff} onRetry={onRetry} onFork={onFork} hit={hit?.runId === turn.run.id ? hit : undefined} />;
    })}
    {pendingMessage && !runs.some(run => run.id === pendingMessage.runId) && <PendingConversationMessage {...pendingMessage} />}
  </MessageTimes.Provider>;
}


type TurnProps = {
  team: TurnDelegation | undefined;
  turn: ReturnType<typeof groupTurns>["turns"][number]; current: ThreadLiveSnapshot | null;
  stopping: boolean; offline?: boolean | undefined; providers: readonly ServerProvider[]; pendingMessage: ConversationProps["pendingMessage"];
  runOutcome?: RunExecutionOutcome | undefined;
  locateCallRequest?: LocateCallRequest | undefined;
  onReturnToReview?: ((runId: string) => void) | undefined;
  resumeControl?: TurnResumeControl | undefined;
  onOpenReview: ConversationProps["onOpenReview"];
  onOpenDiff: ConversationProps["onOpenDiff"]; onRetry: ConversationProps["onRetry"]; onFork: ConversationProps["onFork"]; hit: FindHit | undefined;
};

const ConversationTurn = memo(function ConversationTurn(props: TurnProps) {
  const [expanded, setExpanded] = useState(false);
  return props.turn.deferred
    ? <DeferredTurn {...props} expanded={expanded} setExpanded={setExpanded} />
    : <TurnBody {...props} expanded={expanded} setExpanded={setExpanded} />;
}, (a, b) => a.team === b.team && a.current === b.current && a.stopping === b.stopping && a.offline === b.offline && a.providers === b.providers &&
  a.pendingMessage === b.pendingMessage && a.runOutcome === b.runOutcome && a.locateCallRequest === b.locateCallRequest &&
  a.onReturnToReview === b.onReturnToReview && a.resumeControl === b.resumeControl &&
  a.onOpenReview === b.onOpenReview && a.onOpenDiff === b.onOpenDiff && a.onRetry === b.onRetry &&
  a.onFork === b.onFork && a.hit === b.hit && replaceEqualDeep(a.turn, b.turn) === a.turn);

type ExpandableTurn = TurnProps & { expanded: boolean; setExpanded: (open: boolean) => void };

function DeferredTurn(props: ExpandableTurn) {
  const { threadId, run, offset } = props.turn;
  const details = useQuery({ queryKey: ["turn-process", threadId, run.id],
    enabled: props.expanded || !!props.hit || !!props.locateCallRequest,
    queryFn: ({ signal }) => readTurnProcess(threadId, run.id, offset, signal),
    staleTime: Infinity, retry: false });
  return <TurnBody {...props} details={details} />;
}

function TurnBody({ turn, team, current, stopping, offline, providers, pendingMessage, runOutcome, locateCallRequest, onReturnToReview, resumeControl, onOpenReview, onOpenDiff, onRetry, onFork, hit, expanded, setExpanded, details }: ExpandableTurn & {
  details?: UseQueryResult<Awaited<ReturnType<typeof readTurnProcess>>>;
}) {
  const times = useContext(MessageTimes)!;
  const { t } = useTranslation("workbench");
  const hasRunReview = onOpenReview !== undefined;
  const { run, threadId, index, previousSelection, continuation, multiple, attemptGroup } = turn;
  const sourceRunId = continuation?.sourceRunId;
  const [focusStepRequest, setFocusStepRequest] = useState<FocusStepRequest | null>(null);
  const [resumeConfirmation, setResumeConfirmation] = useState<TurnResumeControl>();
  const resumeDialog = resumeConfirmation ?? resumeControl;
  const resumeTriggerRef = useRef<HTMLButtonElement>(null);
  const handledLocateSeq = useRef<number | null>(null);
  const locateStep = (stepNumber: number, target?: FocusStepTarget) => {
    setExpanded(true);
    setFocusStepRequest(prev => ({
      stepNumber,
      toolCallId: target?.toolCallId,
      attemptId: target?.attemptId,
      providerTurnId: target?.providerTurnId,
      importBatch: target?.importBatch,
      seq: (prev?.seq ?? 0) + 1,
    }));
  };
  useEffect(() => {
    if (!locateCallRequest || handledLocateSeq.current === locateCallRequest.seq) return;
    handledLocateSeq.current = locateCallRequest.seq;
    const { ref } = locateCallRequest;
    setExpanded(true);
    setFocusStepRequest(prev => ({
      stepNumber: 0,
      toolCallId: ref.toolCallId,
      attemptId: ref.attemptId,
      providerTurnId: ref.providerTurnId,
      importBatch: ref.importBatch ?? null,
      seq: (prev?.seq ?? 0) + 1,
    }));
  }, [locateCallRequest, setExpanded]);
  const runJobs = useContext(RunJobs);
  const { tools, toolEntries, messages, order, reasons } = mergeTurn(threadId, run,
    details?.data ? { ...turn, ...details.data } : turn, turn.timeline, current);
  const { delegation, tasks = [], rejected = [], boardView, proposals: turnProposals = [] } = team ?? {};
  const entries = Array.from(tools.values(), call => ({ runId: run.id, call }));
  const rootPrefix = run.firstContext?.checkout?.root ? `${run.firstContext.checkout.root.replace(/\/+$/, "")}/` : "";
  const rawPaths = entries.flatMap(({ call }) => call.detail?.files?.map(file => file.path) ?? (call.actionKind === "read" && call.target ? [call.target] : []));
  const paths = Array.from(new Set(rawPaths.flatMap(file => rootPrefix && file.startsWith(rootPrefix) ? [file, file.slice(rootPrefix.length)] : [file])));
  const input = turn.input?.sourceKind === "user" ? turn.input : undefined;
  // SSE may mount the active input before send() returns its run ID. Only
  // share the entrance, not the optimistic text, attachments or operation IDs.
  const [entryRunId] = useState(() => {
    const draft = useDraftStore.getState().threadInputs[threadId];
    const command = draft?.pendingCommand;
    return isActiveRunStatus(run.status) && command &&
      command.commandId === draft?.pendingMessage?.runId && input?.prompt === command.prompt
      ? command.commandId : run.id;
  });
  const retryPending = useDraftStore(state =>
    Boolean(input && state.threadInputs[threadId]?.pendingRetries?.[input.id]),
  );
  const suffix = turn.target && "\n\n@Agent " + JSON.stringify({ target: turn.target });
  const visiblePrompt = (text: string) => suffix && text.endsWith(suffix) ? text.slice(0, -suffix.length) : text;
  const turnInputsById = new Map<string, ThreadInput>();
  if (input) turnInputsById.set(input.id, input);
  for (const steer of turn.steers ?? []) {
    if (steer.sourceKind === "user" && steer.status === "dispatched" && steer.targetRunId === run.id) {
      turnInputsById.set(steer.id, steer);
    }
  }
  const recordedFor = (message: DisplayMessage) =>
    message.role === "user"
      ? resolveExactPromptFragments(turnInputsById.get(message.messageId), message.text, message.source === "external")
      : undefined;
  const sentText = input ? visiblePrompt(input.prompt) : pendingMessage?.text;
  const sentFragments = input
    ? resolveExactPromptFragments(input, sentText ?? "")
    : pendingMessage && sentText !== undefined
      ? resolveExactPromptFragments({ sourceKind: "user", prompt: pendingMessage.text, promptFragments: pendingMessage.promptFragments }, sentText)
      : undefined;
  const echo = messages.findIndex(message => message.role === "user");
  if (echo >= 0) {
    const message = messages[echo]!;
    if (turn.input?.sourceKind === "delegation_result" && message.text === turn.input.prompt) messages.splice(echo, 1);
    else messages[echo] = { ...message, entryId: "user:" + entryRunId, text: visiblePrompt(message.text) };
  }
  for (let i = 0; i < messages.length; i++) {
    const message = messages[i]!;
    const fragments = recordedFor(message);
    if (fragments) messages[i] = { ...message, promptFragments: fragments };
  }
  const promptIndex = sourceRunId === undefined ? -1 : messages.findIndex(message => message.role === "user");
  const continuationPrompt = promptIndex < 0 ? undefined : messages.splice(promptIndex, 1)[0]?.text;
  const firstReply = messages.findIndex(message => message.role === "assistant");
  const split = firstReply < 0 ? messages.length : firstReply;
  const rows: { id: string; key: string; process: boolean; prompt?: boolean; inputId?: string | undefined; call?: ThreadToolCall; attemptId?: string | undefined; spawn?: { turnId: string; task: typeof tasks[number] }; message?: DisplayMessage; node: ReactNode }[] = [];
  for (const item of reasons.values()) rows.push({
    id: "reasoning:" + item.reasoningId, key: "reasoning:" + item.reasoningId, process: true, node: <RevealFold key={item.reasoningId} reveal={hit?.item === "reasoning:" + item.reasoningId}>
      <Collapsible.Trigger className="group min-h-6 min-w-6 flex max-w-full items-center gap-2 rounded-sm text-left text-xs text-secondary hover:text-primary">
        <Brain className="size-4 shrink-0" aria-hidden="true" /><span className="shrink-0">{item.streaming ? t("thinkingNow") : t("thinkingProcess")}</span>
        <ChevronRight className="size-3 shrink-0 motion-chevron group-data-[panel-open]:rotate-90" aria-hidden="true" />
        {item.text.trim() && <span data-i18n-preserve className="truncate">{item.text.trimStart().split("\n", 1)[0]}</span>}
      </Collapsible.Trigger>
      <CollapsiblePanel data-find-body data-i18n-preserve className="mt-2 whitespace-pre-wrap break-words border-l border-hairline pl-3 text-sm text-secondary">{item.text}</CollapsiblePanel>
    </RevealFold>
  });
  for (const entry of toolEntries.values()) {
    const { call, attemptId, key } = entry;
    const task = matchTask(call, run.id, tasks);
    const id = "tool_call:" + call.toolCallId;
    const rowKey = "tool_call:" + key;
    rows.push(task ? { id, key: rowKey, process: false, spawn: { task, turnId: call.providerTurnId }, node: null }
      : { id, key: rowKey, process: true, call, attemptId, node: <ToolTimeline reveal={hit?.item === id} calls={[call]} /> });
  }
  const model = hasRunReview ? undefined : runReviewModel(run, providers);
  for (const message of messages.slice(split)) rows.push({
    id: message.role + "_message:" + message.messageId, key: message.role + "_message:" + message.messageId, message,
    process: false,
    node: null,
  });
  rows.sort((a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity));
  // User inputs have no timeline seq. Anchor each delivered steer before the
  // next assistant item without changing the order of tools or splitting a stream.
  const steerInputsByMessage = new Map<DisplayMessage, ThreadInput>();
  if (turn.steers?.length) {
    const starts = new Map<string, string>();
    for (const entry of [...(current?.timelineOrder ?? []), ...(turn.timeline ?? [])]) {
      if (entry.kind === "assistant_message") starts.set(entry.refId, entry.startedAt);
    }
    const hasPromptEcho = turn.input?.sourceKind !== "delegation_result" && promptIndex < 0;
    const echoes = messages.filter(m => m.role === "user").slice(hasPromptEcho ? 1 : 0);
    const ids = new Set(turn.steers.map(item => item.id));
    const legacy = echoes.filter(m => !ids.has(m.messageId));
    for (const item of [...turn.steers].sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))) {
      // Reserve exact matches before consuming repeated legacy prompts by text.
      let echo = echoes.find(m => m.messageId === item.id);
      if (!echo) {
        const index = legacy.findIndex(m => m.text === item.prompt);
        if (index >= 0) echo = legacy.splice(index, 1)[0];
      }
      if (echo) steerInputsByMessage.set(echo, item);
      const id = "user_message:" + item.id;
      const row = echo ? rows.find(r => r.message === echo) : {
        id, key: id, process: false, prompt: true, inputId: item.id,
        node: <PendingConversationMessage key={item.id} threadId={threadId} runId={item.id} inputId={item.id} text={item.prompt} promptFragments={resolveExactPromptFragments(item, item.prompt)} attachments={item.attachments} sentAt={item.createdAt} messageUrl={buildMessageUrl(threadId, run.id, item.id)} />,
      };
      if (!row) continue; // Already in the prompt prefix.
      row.prompt = true;
      row.inputId = item.id;
      if (echo) rows.splice(rows.indexOf(row), 1);
      const next = rows.findIndex(r => r.message?.role === "assistant" &&
        (starts.get(r.message.messageId) ?? "") >= item.updatedAt);
      rows.splice(next < 0 ? rows.length : next, 0, row);
    }
  }
  const unmatched = new Set(tasks);
  if (delegation) {
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i]!;
      if (!row.spawn) continue;
      const group = [row.spawn.task];
      while (rows[i + 1]?.spawn?.turnId === row.spawn.turnId) {
        group.push(rows.splice(i + 1, 1)[0]!.spawn!.task);
      }
      for (const task of group) unmatched.delete(task);
      row.node = <TaskRows {...delegation} tasks={group} />;
    }
  }
  const answer = rows.findLast(({ message }) => message?.role === "assistant" &&
    message.stage !== "plan" && message.stage !== "process" && message.complete !== false);
  if (run.status === "succeeded" && answer?.message?.stage === "answer" && answer.message.text.trim()) {
    for (const row of rows) {
      if (row === answer) break;
      const message = row.message;
      if (message?.role !== "assistant" || message.stage !== "process" || message.complete === false) continue;
      row.process = true;
      row.node = renderMessage(message, paths, undefined, hit?.item === row.id);
    }
  }
  const process = rows.filter(row => row.process);
  const duration = runElapsed(run, t);
  const running = run.status === "running" && !stopping && current?.phase !== "waiting_request" && !current?.pendingRequests.length;
  const approvalPending = run.status === "running" && ((current?.pendingRequests.length ?? 0) > 0 || current?.phase === "waiting_request");
  const match = process.find(step => step.id === hit?.item);
  const calls = [...tools.values()];
  const retry = input && onRetry && "finishedAt" in run ? () => {
    const retryMentions: ExecutionMentionMarkerEntry[] = [...(turn.executionMentions ?? [])];
    let legacyTargetAdded = false;
    if (turn.target) {
      const targetKey = executionTargetKey(turn.target);
      if (!retryMentions.some(entry => entry.kind === "target" && executionTargetKey(entry.target) === targetKey)) {
        retryMentions.push({ kind: "target", target: turn.target });
        legacyTargetAdded = true;
      }
    }
    const keepFragments = !legacyTargetAdded && Boolean(turn.fragments?.length);
    const { promptFragments: _droppedFragments, ...retryBase } = input;
    onRetry({
      ...retryBase,
      prompt: visiblePrompt(input.prompt),
      ...(retryMentions.length > 0 && { executionMentions: retryMentions }),
      ...(keepFragments && turn.fragments && { promptFragments: turn.fragments }),
    });
  } : undefined;
  const processEntries: ProcessTraceEntry[] = [];
  let stepCounter = 0;
  for (const step of process) {
    if (step.call) {
      stepCounter += 1;
      processEntries.push({
        id: step.key,
        kind: "call",
        stepNumber: stepCounter,
        call: step.call,
        attemptId: step.attemptId,
      });
    } else {
      processEntries.push({ id: step.key, kind: "reasoning", node: step.node });
    }
  }
  const activeAttemptId =
    run.status === "running" || (current && run.status === "queued")
      ? (current?.attemptId ?? attemptGroup.at(-1)?.id ?? run.id)
      : undefined;
  const callEntries = processEntries.filter(
    (entry): entry is Extract<ProcessTraceEntry, { kind: "call" }> => entry.kind === "call",
  );
  // Keep latest action anchored to the active attempt's most recent call so a late failure on an older attempt never overwrites it.
  const latestPool = callEntries
    .filter(entry => !activeAttemptId || entry.attemptId === activeAttemptId)
    .map(entry => entry.call);
  const latestCall = latestPool.findLast(call => call.status === "running");
  const latestActionText = latestCall
    ? (latestCall.title ?? latestCall.target ?? latestCall.name).replace(/\s+/g, " ")
    : "";
  const firstFailedForAttempt = (attemptId: string | undefined) => {
    if (!attemptId) return undefined;
    return callEntries.find(entry => entry.attemptId === attemptId && entry.call.status === "failed");
  };
  const attemptOrdinal = new Map(attemptGroup.map((attempt, idx) => [attempt.id, idx + 1]));
  const attemptById = new Map(attemptGroup.map(attempt => [attempt.id, attempt]));
  const activeSavedPlan = activeAttemptId
    ? turn.attemptPlans.find(item => item.attemptId === activeAttemptId)
    : undefined;
  const activePlan = activeAttemptId
    ? (current?.plan ?? activeSavedPlan?.plan ?? [])
    : [];
  const activeAllCompleted = activePlan.length > 0 && activePlan.every(item => item.status === "completed");
  const taskRunStatus: TaskRunStatus =
    run.status === "succeeded"
      ? "succeeded"
      : run.status === "failed"
        ? "failed"
        : run.status === "cancelled"
          ? "stopped"
          : run.status === "queued"
            ? "queued"
            : activeAllCompleted
              ? "finalizing"
              : "running";
  const finished = "finishedAt" in run;
  const liveLine = !finished;
  const currentStep = activePlan.find(item => item.status === "inProgress");
  const activity = finished ? "" : turn.held ? t("phaseHeld") : run.status === "queued" ? t("queued") : current?.phase === "preparing" ? t("phasePreparing")
    : taskRunStatus === "finalizing" ? t("taskProgressFinalizingNoPlan")
    : currentStep?.step || latestActionText
      || (current?.phase === "responding" ? t("phaseResponding") : t("phaseThinking"));
  const historicalPlans = activeAttemptId
    ? turn.attemptPlans.filter(item => item.attemptId !== activeAttemptId)
    : turn.attemptPlans;
  const showMultiAttemptLabel =
    attemptGroup.length > 1 || historicalPlans.length + (activeAttemptId ? 1 : 0) > 1;

  const records = hasRunReview ? [] : process.map(step => <div data-find-item={step.id} key={step.key}>{step.node}</div>);
  const singleLine = hasRunReview && run.status === "succeeded";
  const footerPlan = singleLine && historicalPlans.at(-1)?.attemptId === attemptGroup.at(-1)?.id
    ? historicalPlans.at(-1) : undefined;
  const settledPlan = hasRunReview && finished && historicalPlans.at(-1)?.attemptId === attemptGroup.at(-1)?.id
    ? historicalPlans.at(-1)?.plan
    : undefined;
  const historicalTasks = historicalPlans.filter(item => item !== footerPlan && item.plan !== settledPlan).map((savedPlan) => {
    const attempt = attemptById.get(savedPlan.attemptId);
    const attemptIndex = attemptOrdinal.get(savedPlan.attemptId);
    const attemptFailedEntry = firstFailedForAttempt(savedPlan.attemptId);
    return (
      <TaskProgressCard
        key={savedPlan.attemptId}
        attemptId={savedPlan.attemptId}
        plan={savedPlan.plan}
        planRevision={savedPlan.revision}
        runStatus={deriveHistoricalAttemptStatus(attempt)}
        approvalPending={false}
        latestActivity=""
        failedStepNumber={attemptFailedEntry?.stepNumber}
        onLocateFailure={
          attemptFailedEntry
            ? () =>
                locateStep(attemptFailedEntry.stepNumber, {
                  toolCallId: attemptFailedEntry.call.toolCallId,
                  attemptId: attemptFailedEntry.attemptId,
                  providerTurnId: attemptFailedEntry.call.providerTurnId,
                  importBatch: attemptFailedEntry.call.importBatch ?? null,
                })
            : undefined
        }
        historicalLabel={
          showMultiAttemptLabel && attemptIndex !== undefined
            ? t("taskProgressAttemptLabel", { index: attemptIndex })
            : undefined
        }
      />
    );
  });
  const cancelledBeforeExecution = run.status === "cancelled" && !run.startedAt && !attemptGroup.length && !calls.length;
  const fileCard = (frame?: TurnDiffTreeCardProps["frame"]) => finished && (cancelledBeforeExecution
    ? frame?.()
    : <RunChangedFilesCard
    context={run.firstContext} tools={calls} threadId={threadId} runId={run.id} duration={hasRunReview ? null : duration}
    compact={hasRunReview} frame={frame} {...aggregateChanges(run.id, entries)}
    onOpenDiff={path => onOpenDiff?.(run.id, path)} />);
  const actionRow = (text?: string, collapse?: ReactNode) => {
    if (!finished) return null;
    const actions = (diffShortcut?: (button: HTMLButtonElement) => void) => <AssistantTurnFooter
      retryPending={retryPending} retryInputId={input?.id} markdown={text} model={hasRunReview || multiple ? undefined : model}
      timestamp={singleLine ? undefined : times.full.format(new Date(run.finishedAt))}
      branchCount={turn.branchCount}
      onFork={onFork && attemptGroup.at(-1)?.native.kind === "terminal" && providers.some(p => p.instanceId === attemptGroup.at(-1)?.instanceId && p.supportsFork && p.enabled && p.installed) ? () => onFork(run) : undefined}
      forkReason={attemptGroup.at(-1)?.native.kind === "terminal" ? t("forkUnavailable") : t("forkIncomplete")}
      details={!hasRunReview && records.length > 0 && records}
      bodyAction={singleLine ? undefined : collapse}
      compact={singleLine}
      diffShortcut={diffShortcut}
      onOpenReview={onOpenReview ? () => onOpenReview(run.id) : undefined}
      onRetry={retry} />;
    if (!singleLine || !onOpenReview) return actions();
    return fileCard(files => <ReplyCompletionLine calls={calls}
      plan={footerPlan?.plan} finishedAt={run.finishedAt} bodyAction={collapse} actions={actions} files={files}
      onOpen={() => onOpenReview(run.id)} />);
  };
  const showTrace = !hasRunReview || !finished || processEntries.length > 0 || Boolean(settledPlan?.length) || turn.deferred
    || (runOutcome !== undefined && (runOutcome.outcomes.some(o => o.status === "blocked" || o.status === "unverified" || o.retrying) || runOutcome.counts.failedCalls > 0));
  const visibleRows = rows.filter(row => !row.process);
  const content = visibleRows.flatMap((row, rowIndex) => {
    const message = row.message;
    const assistant = message?.role === "assistant";
    const steer = message?.role === "user" ? steerInputsByMessage.get(message) : undefined;
    const node = steer && message ? (() => {
      const { bubbleProps, body } = userMessageBubble(message, paths, hit?.item === row.id);
      return <PromptActions {...bubbleProps} sentAt={steer.createdAt} copyText={message.text} messageUrl={buildMessageUrl(threadId, run.id, steer.id)}>{body}</PromptActions>;
    })() : message ? renderMessage(
      message, paths, multiple && !hasRunReview ? model : undefined, hit?.item === row.id,
      assistant ? { inputId: run.inputId, runId: run.id, delivery: message.streaming ? message.delivery : "snapshot" } : undefined,
      hasRunReview && assistant
        ? row === answer && finished ? { inlineFold: singleLine, actions: collapse => actionRow(message.text, collapse) } : {}
        : undefined,
    ) : row.node;
    const isPromptRow = Boolean(row.prompt || steer);
    const anchorInputId = steer?.id ?? row.inputId;
    const collapseGap = isPromptRow
      ? liveLine
        ? (showTrace || rowIndex < visibleRows.length - 1 ? "-mb-3" : undefined)
        : "mb-0"
      : undefined;
    return [<Fragment key={row.key}><div data-find-item={row.id} data-input-id={anchorInputId} tabIndex={isPromptRow ? -1 : undefined} className={collapseGap}>
      {message?.stage === "plan" && <span className="text-xs text-secondary">{t("recordPlan")}</span>}
      {finished && message?.complete === false && <output>{t("recordPartial")}</output>}
      {node}</div>
      {!hasRunReview && row === answer && message && actionRow(message.text)}
    </Fragment>];
  });
  const created = new Date(run.createdAt);
  const previousTime = turn.previousTime && new Date(turn.previousTime);
  const showTime = previousTime && (created.getTime() - previousTime.getTime() > 15 * 60_000 || previousTime.toDateString() !== created.toDateString());
  const rewind = input && turn.rewind && !offline && sourceRunId === undefined && "finishedAt" in run
    ? <ThreadRewind key={run.id + ":" + turn.rewind.throughSeq} editLabel={t("promptEdit")} input={input} run={run} attempts={attemptGroup} providers={providers} {...turn.rewind} />
    : undefined;
  const returnAction = onReturnToReview && (
    <Button
      size="xs"
      variant="ghost"
      data-return-review=""
      onClick={() => onReturnToReview(run.id)}
    >
      {t("outcomeReturnRunReview")}
    </Button>
  );
  const traceHeaderAction = returnAction;
  const trace = showTrace && <ProcessTrace
      headerAction={traceHeaderAction}
      compact
      threadId={threadId}
      runId={run.id}
      runOutcome={runOutcome}
      entries={processEntries}
      liveAttempt={current?.attemptId}
      runStatus={taskRunStatus}
      approvalPending={approvalPending}
      stopping={stopping}
      offline={offline}
      livePlan={liveLine ? activePlan : undefined}
      settledPlan={settledPlan}
      liveTool={liveLine ? latestCall : undefined}
      onOpenReview={onOpenReview ? () => onOpenReview(run.id) : undefined}
      latestActionText=""
      expanded={expanded || !!match}
      onExpandedChange={open => {
        setExpanded(open);
        if (!open) setFocusStepRequest(null);
      }}
      focusStepRequest={focusStepRequest}
      onFocusStep={locateStep}
      deferred={!!turn.deferred && !details?.data}
      loadingDetails={!!details?.isFetching}
      durationLabel={liveLine && !offline && !approvalPending && !stopping ? <>
        <span className="min-w-0 truncate" title={activity}>{activity}</span>
        <span className="ml-auto shrink-0 text-xs text-muted tabular-nums">
          {(run.status === "running" || (run.status === "queued" && !turn.held)) && <WorkingTime compact start={run.status === "queued" ? run.createdAt : run.startedAt} />}
        </span>
      </> : hasRunReview && finished ? (
        run.status === "cancelled"
          ? (duration ? `${t("cancelled")} · ${duration}` : t("cancelled"))
          : run.status === "failed"
            ? (duration ? `${t("runFailed")} · ${duration}` : t("runFailed"))
            : (duration ? `${t("progressWorked")} ${duration}` : t("reviewRunDone"))
      ) : offline && (running || run.status === "running")
        ? <>{t("processDisconnected")} {duration ?? (run.status === "running" && <WorkingTime compact start={run.startedAt ?? current?.startedAt ?? run.createdAt} />)}</>
        : running ? <>{t("progressElapsed")} <WorkingTime compact start={run.startedAt ?? current?.startedAt ?? run.createdAt} /></>
        : run.status === "succeeded" && duration ? <>{t("progressWorked")} {duration}</>
        : <RunRow labelOnly hasAnswer={!!answer} live={current} run={run} attempts={attemptGroup} stopping={stopping} executionOutcome={runOutcome} />}
      extraFooter={(details?.isFetching || details?.isError || match) && <>
        {details?.isFetching && <ConversationLoading />}
        {details?.isError && <button type="button" onClick={() => void details.refetch()}>{t("retryHistory")}</button>}
        {match && <div data-find-item={match.id}>{match.node}</div>}
      </>}
    />;
  return <section data-run-id={run.id} data-input-id={run.inputId} tabIndex={-1} className={index ? "group/turn space-y-3 pt-7" : "group/turn space-y-3"}>
    {showTime && <div className="pb-2 text-center text-xs text-muted"><time dateTime={run.createdAt}>{times.divider.format(created)}</time></div>}
    <SelectionDivider providers={providers} before={previousSelection} after={run.firstContext?.selection} />
    {sourceRunId !== undefined && <Collapsible.Root>
      <Collapsible.Trigger className="group flex min-h-6 items-center gap-1 rounded-sm text-left text-xs text-secondary hover:text-primary">
        {t(continuation?.kind === "manual_resume" ? "manuallyResumed" : "hostRestartAutoResumed")}
        <ChevronRight className="size-3 shrink-0 motion-chevron group-data-[panel-open]:rotate-90" aria-hidden="true" />
      </Collapsible.Trigger>
      <CollapsiblePanel className="mt-1 space-y-1 border-l border-hairline pl-3 text-xs text-secondary">
        <InspectionAction target={{ by: "run", id: sourceRunId }} caption={t("restartSourceRun")} />
        {continuationPrompt && <p className="whitespace-pre-wrap break-words">{t("restartSystemPrompt")} <span data-i18n-preserve>{continuationPrompt}</span></p>}
      </CollapsiblePanel>
    </Collapsible.Root>}
    {(() => {
      const prefixMessages = messages.slice(0, split);
      const firstPrimaryUserIndex = sourceRunId === undefined ? prefixMessages.findIndex(m => m.role === "user" && !steerInputsByMessage.has(m)) : -1;
      const showUnattachedPrompt = sourceRunId === undefined && sentText !== undefined && !messages.some(message => message.role === "user");
      const badges = sourceRunId === undefined && (turn.mainPresetName || turn.executionMentions?.length || pendingMessage?.mainPresetName || pendingMessage?.executionMentions?.length)
        ? (
          <ExecutionTurnBadges
            fragments={messages.find(message => message.role === "user")?.promptFragments ?? (echo < 0 ? sentFragments : undefined)}
            mainPresetName={turn.mainPresetName ?? pendingMessage?.mainPresetName}
            executionMentions={turn.executionMentions ?? pendingMessage?.executionMentions}
          />
        )
        : undefined;
      const badgesAttached = firstPrimaryUserIndex >= 0 || showUnattachedPrompt;
      return <>
        {prefixMessages.map((m, messageIndex) => {
          if (m.role !== "user") {
            return <div key={m.messageId} data-find-item={m.role + "_message:" + m.messageId}>{renderMessage(m, paths, undefined, hit?.item === m.role + "_message:" + m.messageId)}</div>;
          }
          const steer = steerInputsByMessage.get(m);
          const isPrimary = messageIndex === firstPrimaryUserIndex;
          const { bubbleProps, body } = userMessageBubble(m, paths, hit?.item === m.role + "_message:" + m.messageId);
          return <div key={m.messageId} data-find-item={m.role + "_message:" + m.messageId} data-input-id={steer?.id} tabIndex={steer ? -1 : undefined} className="mb-0">
            <PromptActions
              {...bubbleProps}
              sentAt={steer?.createdAt ?? (isPrimary ? input?.createdAt : undefined)}
              copyText={m.text}
              messageUrl={buildMessageUrl(threadId, run.id, steer?.id)}
              editAction={isPrimary ? rewind : undefined}
              badges={isPrimary ? badges : undefined}
            >
              {body}
            </PromptActions>
          </div>;
        })}
        {showUnattachedPrompt && (
          <div data-find-item={"input:" + run.inputId} className="mb-0">
            <PendingConversationMessage
              threadId={threadId}
              runId={run.id}
              inputId={run.inputId}
              entryRunId={entryRunId}
              text={sentText}
              promptFragments={sentFragments}
              attachments={turn.input?.attachments ?? pendingMessage?.attachments}
              sentAt={input?.createdAt}
              messageUrl={input ? buildMessageUrl(threadId, run.id) : undefined}
              editAction={rewind}
              badges={badges}
            />
          </div>
        )}
        {!badgesAttached && badges}
      </>;
    })()}
    <div className="v3-turn-prose min-w-0 max-w-full space-y-3 empty:hidden [overflow-wrap:anywhere]">
      {trace}
      {resumeControl && run.status === "cancelled" && (
        <div className="flex flex-wrap items-center gap-2 py-0.5">
          <button
            ref={resumeTriggerRef}
            type="button"
            data-run-control=""
            data-v3-resume=""
            onClick={() => setResumeConfirmation(resumeControl)}
            className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-md px-1.5 text-[13.5px] font-medium text-sage transition-colors hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue"
          >
            {t(resumeControl.instructionOnly ? "continueInstruction" : "resumeRun")}
          </button>
          {onOpenReview && (
            <button
              type="button"
              onClick={() => onOpenReview(run.id)}
              className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-md px-1.5 text-[13px] text-muted transition-colors hover:bg-hover hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue"
            >
              <span>{t("runDetails")}</span>
              <ArrowUpRight className="size-3.5 shrink-0" aria-hidden="true" />
            </button>
          )}
        </div>
      )}
      {delegation && rejected.length > 0 && <DelegationConversation {...delegation} tasks={tasks}
        events={rejected.map(record => ({ kind: "rejected", record }))} />}
      {content}
      {turnProposals.map(block => (
        <ProposalCard
          threadId={threadId}
          key={block.blockId}
          block={block}
          history={boardView?.proposalHistory?.[block.blockId]}
          responses={boardView?.proposalResponses}
          offline={offline}
          readOnly={delegation?.board?.readOnly}
          onRespond={delegation?.board?.onRespondProposal}
          onConflictRefresh={delegation?.board?.onConflictRefresh}
        />
      ))}
      {delegation && <TaskRows {...delegation} tasks={[...unmatched]
        .filter(task => !delegation.managesDecisions || !task.resultReady)
        .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))} />}
      {run.status === "failed" && <p role="alert" data-i18n-preserve className="whitespace-pre-wrap break-words border-l-2 border-danger pl-3 text-[13.5px] leading-6 text-danger">{run.error.message}</p>}
      {runJobs?.(threadId, run.id)}
      {historicalTasks}
    </div>
    {resumeDialog && run.status === "cancelled" && !offline && (
      <Dialog
        open={!!resumeConfirmation}
        title={t("resumeConfirmTitle")}
        finalFocus={() => resumeTriggerRef.current ?? true}
        onOpenChange={open => { if (!open) setResumeConfirmation(undefined); }}
      >
        <div className="space-y-3 text-sm text-secondary">
          <p className="leading-6 [overflow-wrap:anywhere]">
            {t(resumeDialog.instructionOnly ? "continueInstructionHint" : "resumeConfirmBody")}
          </p>
          {sentText && (
            <div className="rounded-lg bg-subtle px-3 py-2 text-xs text-primary">
              <p className="mb-1 text-muted">{t("resumeOriginalInstruction")}</p>
              <p data-i18n-preserve className="whitespace-pre-wrap [overflow-wrap:anywhere]">{sentText}</p>
            </div>
          )}
          <div className="flex items-center justify-end gap-2 pt-1">
            <Button variant="outline" size="md" onClick={() => setResumeConfirmation(undefined)}>
              {t("cancelRequest")}
            </Button>
            <Button
              variant="ink"
              size="md"
              onClick={() => {
                setResumeConfirmation(undefined);
                resumeConfirmation?.invoke();
              }}
            >
              {t("resumeConfirmAction")}
            </Button>
          </div>
        </div>
      </Dialog>
    )}
    {retryPending && <output className="block text-xs text-secondary">{t("turnRetryPending")} · {t("turnReplayHint")}</output>}
    {onOpenReview && !answer && run.status === "failed" && retry &&
      <div className="flex flex-wrap items-center gap-2">
        <Button size="xs" variant="outline" data-retry-input={input?.id} onClick={retry} aria-description={retryPending ? t("turnReplayHint") : undefined}>
          {t(retryPending ? "replayTurnRetry" : "retryTurn")}
        </Button>
        <Button size="xs" variant="ghost" onClick={() => onOpenReview(run.id)}>
          {t("runDetails")}<ArrowUpRight aria-hidden="true" className="size-3.5 text-secondary" />
        </Button>
      </div>}
    {singleLine ? !answer && actionRow() : hasRunReview ? (
      <div className="space-y-2 empty:hidden">
        {fileCard()}
      </div>
    ) : <div className="flex flex-wrap items-start gap-x-5 gap-y-2 empty:hidden">
      {fileCard()}
      <InspectionAction target={{ by: "run", id: run.id }} caption={t("runDetails")} />
    </div>}
  </section>;
}
