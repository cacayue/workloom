import { Collapsible } from "@base-ui/react/collapsible";
import { useQuery } from "@tanstack/react-query";
import { threads } from "./api";
import { RunRow, RunDetails, ToolTimeline, runElapsed } from "./turn-run-details";
import { Brain, ChevronRight, GitBranch } from "lucide-react";
import { Fragment, memo, type ReactNode, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { CopyText } from "./code-block";
import { renderMessage, type DisplayMessage } from "./message-markdown";
import { TurnChangedFilesCard } from "./turn-changed-files-card";
import { aggregateChanges } from "./aggregate-changes";
import { AssistantTurnFooter, TurnProcessFold, RevealFold } from "./assistant-turn-footer";
import type { AttachmentRef, ThreadInput } from "@workloom/contracts";
import { timelineItemKey, type ModelSelection, type Attempt, type Run, type ServerProvider, type SessionNotice, type ThreadHistoryReasoning, type ThreadToolCall, type ThreadLiveSnapshot, type ThreadSnapshotWithHistory } from "@workloom/contracts";
import type { FindHit } from "./thread-find";
import { Banner } from "@/components/ui/banner";
import { CollapsiblePanel } from "@/components/ui/collapsible-panel";
import { SelectionDivider } from "./selection-divider";

function recordedModel(providers: readonly ServerProvider[], selection: ModelSelection) {
  return providers.find(p => p.instanceId === selection.instanceId)?.models.find(m => m.slug === selection.model);
}

function PendingConversationMessage({ runId, text, attachments = [] }: { runId: string; text: string; attachments?: readonly AttachmentRef[] | undefined }) {
  return renderMessage({ instance: "", messageId: runId, role: "user", text, attachments });
}

type ConversationProps = {
  onRetry?: ((input: ThreadInput) => void) | undefined;
  providers: readonly ServerProvider[];
  notices: readonly SessionNotice[];
  live: ThreadLiveSnapshot | null;
  snapshot: ThreadSnapshotWithHistory | undefined;
  isStopping: (run: Run) => boolean;
  pendingMessage: { runId: string; text: string; attachments?: readonly AttachmentRef[] } | undefined;
  error: unknown;
  onFork?: ((run: Run) => void) | undefined;
  hit?: FindHit | undefined;
};

export function ServerConversation(props: ConversationProps) {
  const { snapshot, pendingMessage, error } = props;
  const { t } = useTranslation("workbench");
  if (snapshot) return <ConversationStream {...props} snapshot={snapshot} />;
  if (pendingMessage) return <PendingConversationMessage {...pendingMessage} />;
  return !error && <output className="block my-auto text-center text-secondary">{t("loading")}</output>;
}

function groupRuns(snapshot: ThreadSnapshotWithHistory) {
  const { runs, history, attempts } = snapshot;
  const userInputs = new Map(snapshot.inputs?.filter(input => input.sourceKind === "user").map(input => [input.id, input.prompt]));
  const multiple = new Set(runs.flatMap(r => r.firstContext ? [JSON.stringify([r.firstContext.selection.instanceId, r.firstContext.selection.model])] : [])).size > 1;
  const runsByTurn = new Map<string, string>();
  const attemptsByRun = new Map<string, Attempt[]>();
  const turnKey = (instance: string, thread: string, turn: string) => JSON.stringify([instance, thread, turn]);
  for (const attempt of attempts) {
    const group = attemptsByRun.get(attempt.runId);
    if (group) group.push(attempt);
    else attemptsByRun.set(attempt.runId, [attempt]);
    if (attempt.native.kind !== "unobserved") runsByTurn.set(turnKey(attempt.instanceId, attempt.providerThreadId, attempt.native.turnId), attempt.runId);
  }


  const toolsByRun = new Map<string, Map<string, ThreadToolCall>>();

  const reasoningsByRun = new Map<string, Map<string, ThreadHistoryReasoning>>();
  function addReasoning(runId: string, item: ThreadHistoryReasoning) {
    const group = reasoningsByRun.get(runId) ?? new Map<string, ThreadHistoryReasoning>();
    group.set(item.reasoningId, item);
    reasoningsByRun.set(runId, group);
  }

  const messagesByRun = new Map<string, DisplayMessage[]>();
  const withoutRun: DisplayMessage[] = [];
  for (const entry of history ?? []) {
    if (entry.status !== "available") continue;
    const instance = entry.binding.instanceId;
    for (const call of entry.value.toolCalls) {
      const run = runsByTurn.get(turnKey(instance, entry.binding.providerThreadId, call.providerTurnId));
      if (!run) continue;
      const calls = toolsByRun.get(run) ?? new Map<string, ThreadToolCall>();
      calls.set(call.toolCallId, call);
      toolsByRun.set(run, calls);
    }
    for (const item of entry.value.reasonings ?? []) {
      const run = runsByTurn.get(turnKey(instance, entry.binding.providerThreadId, item.providerTurnId));
      if (run) addReasoning(run, item);
    }
    for (const message of entry.value.messages) {
      const runId = runsByTurn.get(turnKey(instance, entry.binding.providerThreadId, message.providerTurnId));
      const item = { ...message, streaming: false, threadId: snapshot.thread.id, instance };
      if (!runId) withoutRun.push(item);
      else {
        const group = messagesByRun.get(runId);
        if (group) group.push(item);
        else messagesByRun.set(runId, [item]);
      }
    }
  }

  return { userInputs, multiple, attemptsByRun, toolsByRun, reasoningsByRun, messagesByRun, withoutRun };
}

function ConversationStream({ providers, notices, live, snapshot, isStopping, pendingMessage, onRetry, onFork, hit }: ConversationProps & { snapshot: ThreadSnapshotWithHistory }) {
  const { t } = useTranslation("workbench");
  const { history, runs } = snapshot;
  const groups = useMemo(() => groupRuns(snapshot), [snapshot]);
  const origin = snapshot.systemMarkers?.find(({ marker }) => marker.markerKind === "branchOrigin")?.marker;
  return <>
    {origin?.markerKind === "branchOrigin" && <p role="note" className="flex items-center gap-2 text-xs text-muted before:h-px before:flex-1 before:bg-hairline after:h-px after:flex-1 after:bg-hairline">
      <a href={"?"+ new URLSearchParams({ threadId: origin.threadId, runId: origin.runId })} className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-subtle/60 px-2.5 py-1 text-secondary hover:text-primary">
        <GitBranch className="size-3" aria-hidden="true" />{origin.turnNumber ? t("branchOriginTurn", { title: origin.title, turn: origin.turnNumber }) : t("branchOrigin", { title: origin.title })}
      </a>
    </p>}
    {notices.map(n => <Banner key={n.noticeId} tone={n.level === "warning" ? "amber" : n.level === "error" ? "danger" : "neutral"} role={n.level === "info" ? "note" : "alert"}>
      <strong data-i18n-preserve>{n.title}</strong><p data-i18n-preserve className="whitespace-pre-wrap break-words">{n.message}</p>
    </Banner>)}
    {history?.map(entry => entry.status === "unavailable" && (
      <Banner key={entry.binding.instanceId} tone="amber" role="alert">
        {t("historyUnavailable", { instance: entry.binding.instanceId, message: entry.message })}
      </Banner>
    ))}
    {groups.withoutRun.map(m => <Fragment key={`${m.instance}:${m.messageId}`}><div data-find-item={m.role + "_message:" + m.messageId}>{renderMessage(m)}</div>
      {m.role === "assistant" && <CopyText text={m.text} label={t("streamCopyMessage")} />}
    </Fragment>)}
    {runs.map((run, index) => <ConversationTurn key={run.id} snapshot={snapshot} groups={groups} index={index}
      current={live?.runId === run.id ? live : null} stopping={isStopping(run)} providers={providers}
      pendingMessage={pendingMessage?.runId === run.id ? pendingMessage : undefined}
      onRetry={onRetry} onFork={onFork} hit={hit?.runId === run.id ? hit : undefined} />)}
    {pendingMessage && !runs.some(run => run.id === pendingMessage.runId) && <PendingConversationMessage {...pendingMessage} />}
  </>;
}

const ConversationTurn = memo(function ConversationTurn({ snapshot, groups, index, current, stopping, providers, pendingMessage, onRetry, onFork, hit }: {
  snapshot: ThreadSnapshotWithHistory; groups: ReturnType<typeof groupRuns>; index: number; current: ThreadLiveSnapshot | null;
  stopping: boolean; providers: readonly ServerProvider[]; pendingMessage: ConversationProps["pendingMessage"];
  onRetry: ConversationProps["onRetry"]; onFork: ConversationProps["onFork"]; hit: FindHit | undefined;
}) {
  const { t, i18n } = useTranslation("workbench");
  const { runs } = snapshot;
  const run = runs[index]!;
  const [expanded, setExpanded] = useState(false);
  const offset = (snapshot.runsOffset ?? 0) + index;
  const details = useQuery({ queryKey: ["turn-process", snapshot.thread.id, run.id],
    enabled: !!snapshot.deferredProcess?.includes(run.id) && (expanded || !!hit),
    queryFn: async ({ signal }) => {
      const result = await threads.snapshot(snapshot.thread.id, signal, true, { offset, limit: 1, details: true });
      if (result.runs[0]?.id !== run.id || result.history?.some(entry => entry.status === "unavailable")) throw new Error("Turn history unavailable");
      return groupRuns(result);
    },
    staleTime: Infinity, retry: false });
  const { toolsByRun, reasoningsByRun } = details.data ?? groups;
  const { userInputs, multiple, attemptsByRun, messagesByRun } = groups;
  const previousSelection = runs.slice(0, index).findLast(item => item.firstContext !== undefined)?.firstContext?.selection;
  const tools = new Map(toolsByRun.get(run.id));
  for (const call of current?.toolCalls ?? []) tools.set(call.toolCallId, call);
  const entries = Array.from(tools.values(), call => ({ runId: run.id, call }));
  const rootPrefix = run.firstContext?.checkout?.root ? `${run.firstContext.checkout.root.replace(/\/+$/, "")}/` : "";
  const rawPaths = entries.flatMap(({ call }) => call.detail?.files?.map(file => file.path) ?? (call.actionKind === "read" && call.target ? [call.target] : []));
  const paths = Array.from(new Set(rawPaths.flatMap(file => rootPrefix && file.startsWith(rootPrefix) ? [file, file.slice(rootPrefix.length)] : [file])));
  const messages = [...(messagesByRun.get(run.id) ?? [])];
  for (const message of current?.streamingMessages ?? []) {
    if (!current) continue;
    const index = messages.findIndex(m => m.instance === current.providerId && m.role === "assistant" && m.messageId === message.messageId);
    const item = { ...message, streaming: true, threadId: snapshot.thread.id, instance: current.providerId };
    if (index < 0) messages.push(item);
    else messages[index] = item;
  }
  const notice = snapshot.systemMarkers?.find(({ marker }) => marker.markerKind === "continuation_notice" && marker.inputId === run.inputId)?.marker;
  const sourceRunId = notice?.markerKind === "continuation_notice" ? notice.continuation.sourceRunId : undefined;
  const sentText = userInputs.get(run.inputId) ?? (pendingMessage?.runId === run.id ? pendingMessage.text : undefined);
  const promptIndex = sourceRunId === undefined ? -1 : messages.findIndex(message => message.role === "user");
  const continuationPrompt = promptIndex < 0 ? undefined : messages.splice(promptIndex, 1)[0]?.text;
  const firstReply = messages.findIndex(message => message.role === "assistant");
  const split = firstReply < 0 ? messages.length : firstReply;
  const order = new Map<string, number>();
  for (const entry of [...(snapshot.timelineByRun?.[run.id] ?? []), ...(current?.timelineOrder ?? [])])
    order.set(timelineItemKey(entry), entry.seq);
  const rows: { id: string; process: boolean; message?: DisplayMessage; node: ReactNode }[] = [];
  const reasons = new Map(reasoningsByRun.get(run.id));
  for (const item of current?.reasonings ?? []) reasons.set(item.reasoningId, item);
  for (const item of reasons.values()) rows.push({
    id: "reasoning:" + item.reasoningId, process: true, node: <RevealFold key={item.reasoningId} reveal={hit?.item === "reasoning:" + item.reasoningId}>
      <Collapsible.Trigger className="group min-h-6 min-w-6 flex max-w-full items-center gap-2 rounded-sm text-left text-xs text-secondary hover:text-primary">
        <Brain className="size-4 shrink-0" aria-hidden="true" /><span className="shrink-0">{item.streaming ? t("thinkingNow") : t("thinkingProcess")}</span>
        <ChevronRight className="size-3 shrink-0 motion-chevron group-data-[panel-open]:rotate-90" aria-hidden="true" />
        {item.text.trim() && <span data-i18n-preserve className="truncate">{item.text.trimStart().split("\n", 1)[0]}</span>}
      </Collapsible.Trigger>
      <CollapsiblePanel data-find-body data-i18n-preserve className="mt-2 whitespace-pre-wrap break-words border-l border-hairline pl-3 text-sm text-secondary">{item.text}</CollapsiblePanel>
    </RevealFold>
  });
  for (const call of tools.values()) rows.push({ id: "tool_call:" + call.toolCallId, process: true, node: <ToolTimeline reveal={hit?.item === "tool_call:" + call.toolCallId} calls={[call]} /> });
  const model = run.firstContext && (recordedModel(providers, run.firstContext.selection)?.name ?? run.firstContext.selection.model);
  for (const message of messages.slice(split)) rows.push({
    id: message.role + "_message:" + message.messageId, message,
    process: message.role === "assistant" && !/(?:^|\n)\s*(?:`{3,}|~{3,})(?:mermaid|html|htm)\b/i.test(message.text),
    node: renderMessage(message, paths, multiple ? model : undefined, hit?.item === message.role + "_message:" + message.messageId),
  });
  rows.sort((a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity));
  const answer = rows.findLast(row => row.message?.role === "assistant");
  const process = rows.filter(row => row !== answer && row.process);
  const duration = runElapsed(run, t);
  const input = snapshot.inputs?.find(input => input.id === run.inputId && input.sourceKind === "user");
  const attemptGroup = attemptsByRun.get(run.id) ?? [];
  const content = rows.flatMap(row => {
    if (row === process[0]) return [<TurnProcessFold key="process" running={!("finishedAt" in run)} count={process.length} duration={duration} onOpenChange={setExpanded} reveal={process.some(step => step.id === hit?.item)}>
      {details.isFetching && <output>{t("loading")}</output>}
      {details.isError && <button type="button" onClick={() => void details.refetch()}>{t("retryHistory")}</button>}
      {process.map(step => <div data-find-item={step.id} key={step.id}>{step.node}</div>)}
    </TurnProcessFold>];
    if (row !== answer && row.process) return [];
    return [<Fragment key={row.id}><div data-find-item={row.id}>{row.node}</div>
      {row === answer && row.message && <AssistantTurnFooter markdown={row.message.text} model={model} duration={duration}
        timestamp={new Date("finishedAt" in run ? run.finishedAt : run.createdAt).toLocaleString(i18n.language)}
        branchCount={snapshot.systemMarkers?.filter(({ marker }) => marker.markerKind === "branchCreated" && marker.runId === run.id).length ?? 0}
        onFork={onFork && "finishedAt" in run && attemptGroup.at(-1)?.native.kind === "terminal" && providers.some(p => p.instanceId === attemptGroup.at(-1)?.instanceId && p.supportsFork && p.enabled && p.installed) ? () => onFork(run) : undefined}
        forkReason={"finishedAt" in run && attemptGroup.at(-1)?.native.kind === "terminal" ? t("forkUnavailable") : t("forkIncomplete")}
        details={<RunDetails run={run} attempts={attemptGroup} />}
        onRetry={input && onRetry && "finishedAt" in run ? () => onRetry(input) : undefined} />}
    </Fragment>];
  });
  const previous = runs[index - 1];
  const created = new Date(run.createdAt);
  const previousTime = previous && new Date(previous.createdAt);
  const showTime = previousTime && (created.getTime() - previousTime.getTime() > 15 * 60_000 || previousTime.toDateString() !== created.toDateString());
  // Provider history can arrive after the Host confirms a steer. Match each echo only once.
  const userEchoes = messages.filter(message => message.role === "user").slice(1).map(message => message.text);
  const confirmedSteers = snapshot.inputs?.filter(input => {
    if (input.deliveryMode !== "steer" || input.status !== "dispatched" || input.targetRunId !== run.id) return false;
    const echo = userEchoes.indexOf(input.prompt);
    if (echo < 0) return true;
    userEchoes.splice(echo, 1);
    return false;
  });
  return <section key={run.id} data-run-id={run.id} className={index ? "space-y-3 border-t border-hairline/50 pt-7" : "space-y-3"}>
    {showTime && <div className="pb-2 text-center text-xs text-muted"><time dateTime={run.createdAt}>{created.toLocaleString(i18n.language, { month: "short", day: "numeric", weekday: "short", hour: "2-digit", minute: "2-digit" })}</time></div>}
    <SelectionDivider providers={providers} before={previousSelection} after={run.firstContext?.selection} />
    {sourceRunId !== undefined && <Collapsible.Root>
      <Collapsible.Trigger className="group flex min-h-6 items-center gap-1 rounded-sm text-left text-xs text-secondary hover:text-primary">
        {t("hostRestartAutoResumed")}
        <ChevronRight className="size-3 shrink-0 motion-chevron group-data-[panel-open]:rotate-90" aria-hidden="true" />
      </Collapsible.Trigger>
      <CollapsiblePanel className="mt-1 space-y-1 border-l border-hairline pl-3 text-xs text-secondary">
        <p>{t("restartSourceRun")} <code className="break-all">{sourceRunId}</code></p>
        {continuationPrompt && <p className="whitespace-pre-wrap break-words">{t("restartSystemPrompt")} <span data-i18n-preserve>{continuationPrompt}</span></p>}
      </CollapsiblePanel>
    </Collapsible.Root>}
    {messages.slice(0, split).map(m => <div key={m.messageId} data-find-item={m.role + "_message:" + m.messageId}>{renderMessage(m, paths, undefined, hit?.item === m.role + "_message:" + m.messageId)}</div>)}
    {sourceRunId === undefined && sentText !== undefined && !messages.some(message => message.role === "user") && <div data-find-item={"input:" + run.inputId}><PendingConversationMessage runId={run.id} text={sentText} attachments={snapshot.inputs?.find(i => i.id === run.inputId)?.attachments ?? pendingMessage?.attachments} /></div>}
    {(!answer || run.status !== "succeeded") && <RunRow hasAnswer={!!answer} live={current} run={run} attempts={attemptGroup} stopping={stopping} />}
    {content}
    {confirmedSteers?.map(item => <PendingConversationMessage key={item.id} runId={item.id} text={item.prompt} attachments={item.attachments} />)}
    <TurnChangedFilesCard {...aggregateChanges(run.id, entries)} />
  </section>;
});
