import { Collapsible } from "@base-ui/react/collapsible";
import type { TFunction } from "i18next";
import { Brain, Eye, FilePenLine, Terminal, Search, Globe, Wrench, ChevronRight } from "lucide-react";
import { Fragment, memo, type ReactNode, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { previewAttachment } from "./attachment-client";
import { MessageAttachments } from "./message-attachments";
import { SafeMarkdownImage } from "./safe-markdown-image";
import type { AttachmentRef } from "@workloom/contracts";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { timelineItemKey, type ModelSelection, type Attempt, type Run, type ServerProvider, type SessionNotice, type ThreadHistoryReasoning, type ThreadToolCall, type ThreadLiveSnapshot, type ThreadHistoryMessage, type ThreadSnapshotWithHistory } from "@workloom/contracts";
import { StatusDot } from "@/components/ui/badge";
import { Banner } from "@/components/ui/banner";
import { SelectionDivider } from "./selection-divider";

const runLabelKeys = { queued: "queued", running: "running", succeeded: "completed", failed: "runFailed", cancelled: "cancelled" } as const;
const nativeLabelKeys = { completed: "completed", interrupted: "interrupted", cancelled: "cancelled", failed: "runFailed" } as const;
const lossLabelKeys = { ackLost: "lossAckLost", streamLost: "lossStreamLost", hostRestart: "lossHostRestart" } as const;
const phaseKeys = { preparing: "phasePreparing", thinking: "phaseThinking", tool: "phaseTool", responding: "phaseResponding", waiting_request: "phaseWaitingRequest" } as const;

function recordedModel(providers: readonly ServerProvider[], selection: ModelSelection) {
  return providers.find(p => p.instanceId === selection.instanceId)?.models.find(m => m.slug === selection.model);
}

function attemptLabel(attempt: Attempt, t: TFunction<"workbench">) {
  if (attempt.native.kind === "terminal") return t(nativeLabelKeys[attempt.native.outcome]);
  if (attempt.dispatch.kind === "notSent") return t("attemptNotSent");
  if (attempt.dispatch.kind === "rejected") return t("attemptRejected");
  if (attempt.dispatch.loss) return t(lossLabelKeys[attempt.dispatch.loss.reason]);
  if (attempt.cancellation?.delivery === "rejected") return t("attemptStopRejected");
  if (attempt.cancellation?.delivery === "unconfirmed") return t("attemptStopUnconfirmed");
  return attempt.native.kind === "identified" ? t("attemptIdentified") : t("attemptWaitingAck");
}

function formatDuration(seconds: number, t: TFunction<"workbench">) {
  if (seconds < 60) return t("durationSeconds", { count: seconds });
  return t("durationMinutesSeconds", {
    minutes: t("durationMinutes", { count: Math.floor(seconds / 60) }),
    seconds: t("durationSeconds", { count: seconds % 60 }),
  });
}

function runElapsed(run: Run, t: TFunction<"workbench">) {
  if (!("finishedAt" in run) || !run.startedAt) return null;
  const seconds = Math.max(0, Math.round((Date.parse(run.finishedAt) - Date.parse(run.startedAt)) / 1000));
  return formatDuration(seconds, t);
}

const WorkingTime = memo(function WorkingTime({ start }: { start: string }) {
  const { t } = useTranslation("workbench");
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.floor((now - Date.parse(start)) / 1000));
  return <span className="whitespace-nowrap tabular-nums">{t("runElapsed", { duration: formatDuration(seconds, t) })}</span>;
});

function RunRow({ live, run, attempts, stopping }: {
  live: ThreadLiveSnapshot | null; run: Run; attempts: readonly Attempt[]; stopping: boolean;
}) {
  const { t, i18n } = useTranslation("workbench");
  const hostRestarted = run.status === "cancelled" && attempts.some(a => a.dispatch.kind === "possiblyDelivered" && a.dispatch.loss?.reason === "hostRestart");
  const label = hostRestarted ? t("hostRestartInterrupted") : stopping ? t("interrupting") : t(runLabelKeys[run.status]);
  const elapsed = runElapsed(run, t);
  const context = run.firstContext;
  const formattedCreatedAt = useMemo(() => new Intl.DateTimeFormat(i18n.language, { dateStyle: "short", timeStyle: "medium" })
    .format(new Date(run.createdAt)), [i18n.language, run.createdAt]);
  return (
    <Collapsible.Root>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-secondary">
        <span className="inline-flex min-w-0 items-center gap-1.5">
          <StatusDot tone={run.status === "running" ? "sage" : run.status === "failed" ? "danger" : "muted"} pulse={run.status === "running" && !stopping} />
          <span className="min-w-0">
            {live && !stopping && !elapsed ? t(phaseKeys[live.phase]) : label}
            {elapsed && <span className="whitespace-nowrap">{t("runDuration", { duration: elapsed })}</span>}
            {!elapsed && (live || run.status === "running") && <WorkingTime start={live?.startedAt ?? ("startedAt" in run ? run.startedAt : undefined) ?? run.createdAt} />}
          </span>
        </span>
        <Collapsible.Trigger className="group inline-flex min-h-6 min-w-6 shrink-0 items-center gap-0.5 whitespace-nowrap text-muted hover:text-primary">{t("runDetails")}
          <ChevronRight className="size-3 shrink-0 group-data-[panel-open]:rotate-90" aria-hidden="true" />
        </Collapsible.Trigger>
      </div>
      {run.status === "failed" && <p data-i18n-preserve className="mt-1 whitespace-pre-wrap break-words text-xs text-danger">{run.error.message}</p>}
      <Collapsible.Panel className="mt-1 space-y-1 border-l border-hairline py-1 pl-3 font-mono-code text-[11px]/5 text-secondary">
        <p>{t("runIdLabel")} <span className="text-primary">{run.id}</span> · <time dateTime={run.createdAt}>{formattedCreatedAt}</time></p>
        {context && <p>{context.selection.instanceId} · {context.selection.model}
          {context.checkout?.branch && ` · ${context.checkout.branch}`}</p>}
        {context?.checkout && <p>{context.checkout.root}</p>}
        {attempts.map(attempt => <p key={attempt.id}>
          {t("attemptIdLabel")} <span className="text-primary">{attempt.id}</span> · {attemptLabel(attempt, t)}
        </p>)}
      </Collapsible.Panel>
    </Collapsible.Root>
  );
}

const toolIcons = { read: Eye, edit: FilePenLine, command: Terminal, search: Search, web: Globe, mcp: Wrench, other: Wrench };

function toolLabel(call: ThreadToolCall, t: TFunction<"workbench">) {
  if (!call.actionKind || (call.title && (!call.target || call.actionKind === "other"))) return call.title ?? call.name;
  const target = call.target ?? (call.name === "commandExecution" ? t("commandTarget") : call.name === "fileChange" ? t("fileTarget") : call.name);
  return t(`${call.actionKind}Action${call.status === "completed" ? "Completed" : "Active"}`, { target });
}

function ToolTimeline({ calls }: { calls: ThreadToolCall[] }) {
  const { t } = useTranslation("workbench");
  if (!calls.length) return null;
  const rows = calls.map(call => {
    const Icon = toolIcons[call.actionKind ?? "other"];
    const detail = call.detail;
    const body = [detail?.command, detail?.inputSummary, detail?.output, detail?.diff,
      detail?.additions !== undefined && `+${detail.additions}`, detail?.deletions !== undefined && `−${detail.deletions}`,
      detail?.exitCode !== undefined && t("exitCode", { code: detail.exitCode })].filter(Boolean).join("\n");
    const summary = toolLabel(call, t).replace(/\s+/g, " ");
    const content = <>
      <Icon aria-hidden="true" className={`size-4 shrink-0 ${call.status === "running" ? "motion-safe:animate-pulse" : ""}`} />
      <span data-i18n-preserve className="min-w-0 truncate" title={summary}>{summary}</span>
      {call.status === "running" && <span className="sr-only">{t("running")}</span>}
      {(call.status === "failed" || call.status === "declined") && <span className="shrink-0 text-danger">{call.status === "failed" ? t("toolFailed") : t("toolDeclined")}</span>}
    </>;
    return body ? <Collapsible.Root key={call.toolCallId}>
      <Collapsible.Trigger className="group min-h-6 min-w-6 flex max-w-full items-center gap-2 rounded-sm py-0.5 text-left hover:text-primary">
        {content}
        <ChevronRight className="size-3 shrink-0 group-data-[panel-open]:rotate-90" aria-hidden="true" />
      </Collapsible.Trigger>
      <Collapsible.Panel>
        <pre data-i18n-preserve className="my-1 max-h-64 overflow-auto rounded-md bg-subtle p-2 font-mono-code text-[12px]">{body}</pre>
      </Collapsible.Panel>
    </Collapsible.Root> : <div key={call.toolCallId} className="flex max-w-full items-center gap-2 py-0.5">{content}</div>;
  });
  const failed = calls.filter(call => call.status === "failed" || call.status === "declined").length;
  return <section aria-label={t("toolOperations")} className="space-y-1 text-[13px] text-secondary">
    {calls.length > 3 && calls.every(call => call.status !== "running")
      ? <Collapsible.Root>
          <Collapsible.Trigger className="group min-h-6 min-w-6 inline-flex max-w-full items-center gap-1.5 rounded-sm py-0.5 text-left hover:text-primary">
            <span>{t("toolsSummary", { count: calls.length })}{failed > 0 && t("toolsFailed", { count: failed })}</span>
            <ChevronRight className="size-3 shrink-0 group-data-[panel-open]:rotate-90" aria-hidden="true" />
          </Collapsible.Trigger>
          <Collapsible.Panel className="mt-1 space-y-1 border-l border-hairline pl-3">{rows}</Collapsible.Panel>
        </Collapsible.Root>
      : rows}
  </section>;
}

function MessageBody({ text, threadId }: { text: string; threadId: string }) {
  return <div data-i18n-preserve className="space-y-2 [&_a]:underline [&_blockquote]:border-l-2 [&_blockquote]:border-hairline [&_blockquote]:pl-3
    [&_code]:rounded-sm [&_code]:bg-subtle [&_code]:px-1 [&_code]:font-mono-code [&_code]:text-[0.92em]
    [&_h1]:text-lg [&_h2]:text-base [&_:is(h1,h2,h3,h4,h5,h6)]:font-semibold [&_li]:my-0.5
    [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5
    [&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:bg-subtle [&_pre]:p-2.5 [&_pre_code]:px-0
    [&_table]:block [&_table]:overflow-x-auto [&_:is(th,td)]:border [&_:is(th,td)]:border-hairline [&_:is(th,td)]:px-2">
    <Markdown components={{ img: ({ src, alt }) => <SafeMarkdownImage threadId={threadId} src={typeof src === "string" ? src : ""} alt={alt ?? ""} />, h1: "h2", h2: "h3", h3: "h4", h4: "h5", h5: "h6" }} skipHtml remarkPlugins={[remarkGfm]}>{text}</Markdown>
  </div>;
}

type DisplayMessage = Pick<ThreadHistoryMessage, "messageId" | "role" | "text"> & { instance: string; attachments?: readonly AttachmentRef[]; threadId?: string };

function renderMessage({ messageId, instance, role, text, attachments, threadId = "" }: DisplayMessage, modelName?: string) {
  return <div key={`${instance}:${messageId}`} className={role === "user" ? "ml-auto w-fit max-w-[80%] rounded-xl bg-subtle px-3 py-2" : "space-y-1.5"}>
    {role === "assistant" && modelName && <p className="font-mono-code text-[11px] text-secondary">{modelName}</p>}
    <MessageBody text={text} threadId={threadId} />
    {role === "user" && !!attachments?.length && <MessageAttachments items={attachments.map(previewAttachment)} />}
  </div>;
}

export function DraftConversation({ projectName, fallbackProject, contextDisabled, onSelectProject, onStarterPrompt }: {
  projectName: string | undefined;
  fallbackProject: { id: string; name: string } | undefined;
  contextDisabled: boolean;
  onSelectProject: (projectId: string | null) => void;
  onStarterPrompt: (text: string) => void;
}) {
  const { t } = useTranslation("workbench");
  const starterPrompts = projectName
    ? [
        { key: "branch", text: t("starterProjectBranch", { project: projectName }) },
        { key: "structure", text: t("starterProjectStructure", { project: projectName }) },
        { key: "debug", text: t("starterProjectDebug") },
      ]
    : [
        { key: "design", text: t("starterGeneralDesign") },
        { key: "compare", text: t("starterGeneralCompare") },
        { key: "error", text: t("starterGeneralError") },
      ];

  return (
  <div className="my-auto space-y-5 py-10 text-center">
    <div className="space-y-1.5">
      <h1 className="text-[20px]/7 font-semibold tracking-tight text-primary">
        {projectName ? t("draftHeadingInProject", { project: projectName }) : t("draftHeading")}
      </h1>
      {projectName ? (
        <button type="button" disabled={contextDisabled} onClick={() => onSelectProject(null)}
          className="text-[12px] text-muted transition-colors hover:text-primary disabled:opacity-50">
          {t("draftSwitchGeneral")}
        </button>
      ) : fallbackProject && (
        <button type="button" disabled={contextDisabled} onClick={() => onSelectProject(fallbackProject.id)}
          className="text-[12px] text-muted transition-colors hover:text-primary disabled:opacity-50">
          {t("draftBindProject", { project: fallbackProject.name })}
        </button>
      )}
    </div>
    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
      {starterPrompts.map(({ key, text }) => (
        <button key={key} type="button" onClick={() => onStarterPrompt(text)}
          className="rounded-md border border-hairline bg-surface px-3 py-1.5 text-[12px] text-primary transition-colors hover:border-strong hover:bg-hover">
          {text}
        </button>
      ))}
    </div>
  </div>
  );
}

export function PendingConversationMessage({ runId, text, attachments = [] }: { runId: string; text: string; attachments?: readonly AttachmentRef[] | undefined }) {
  return renderMessage({ instance: "", messageId: runId, role: "user", text, attachments });
}

export function ConversationStream({ providers, notices, live, snapshot, isStopping, pendingMessage }: {
  providers: readonly ServerProvider[];
  live: ThreadLiveSnapshot | null;
  notices: readonly SessionNotice[];
  snapshot: ThreadSnapshotWithHistory;
  isStopping: (run: Run) => boolean;
  pendingMessage: { runId: string; text: string; attachments?: readonly AttachmentRef[] } | undefined;
}) {
  const { t } = useTranslation("workbench");
  const { runs, attempts, history } = snapshot;
  const userInputs = new Map(snapshot.inputs?.filter(input => input.sourceKind === "user").map(input => [input.id, input.prompt]));
  const multiple = new Set(runs.flatMap(r => r.firstContext ? [JSON.stringify([r.firstContext.selection.instanceId, r.firstContext.selection.model])] : [])).size > 1;
  const runsByTurn = new Map<string, string>();
  const attemptsByRun = new Map<string, Attempt[]>();
  const turnKey = (instance: string, turn: string) => `${instance}\0${turn}`;
  for (const attempt of attempts) {
    const group = attemptsByRun.get(attempt.runId);
    if (group) group.push(attempt);
    else attemptsByRun.set(attempt.runId, [attempt]);
    if (attempt.native.kind !== "unobserved") runsByTurn.set(turnKey(attempt.instanceId, attempt.native.turnId), attempt.runId);
  }

  for (const message of live?.streamingMessages ?? []) if (live) runsByTurn.set(turnKey(live.providerId, message.providerTurnId), live.runId);
  const toolsByRun = new Map<string, Map<string, ThreadToolCall>>();
  for (const call of live?.toolCalls ?? []) if (live) runsByTurn.set(turnKey(live.providerId, call.providerTurnId), live.runId);
  const reasoningsByRun = new Map<string, Map<string, ThreadHistoryReasoning>>();
  function addReasoning(runId: string, item: ThreadHistoryReasoning) {
    const group = reasoningsByRun.get(runId) ?? new Map<string, ThreadHistoryReasoning>();
    group.set(item.reasoningId, item);
    reasoningsByRun.set(runId, group);
  }
  for (const item of live?.reasonings ?? []) if (live) runsByTurn.set(turnKey(live.providerId, item.providerTurnId), live.runId);
  const messagesByRun = new Map<string, DisplayMessage[]>();
  const withoutRun: DisplayMessage[] = [];
  for (const entry of history ?? []) {
    if (entry.status !== "available") continue;
    const instance = entry.binding.instanceId;
    for (const call of entry.value.toolCalls) {
      const run = runsByTurn.get(turnKey(instance, call.providerTurnId));
      if (!run) continue;
      const calls = toolsByRun.get(run) ?? new Map<string, ThreadToolCall>();
      calls.set(call.toolCallId, call);
      toolsByRun.set(run, calls);
    }
    for (const item of entry.value.reasonings ?? []) {
      const run = runsByTurn.get(turnKey(instance, item.providerTurnId));
      if (run) addReasoning(run, item);
    }
    for (const message of entry.value.messages) {
      const runId = runsByTurn.get(turnKey(instance, message.providerTurnId));
      const item = { ...message, threadId: snapshot.thread.id, instance };
      if (!runId) withoutRun.push(item);
      else {
        const group = messagesByRun.get(runId);
        if (group) group.push(item);
        else messagesByRun.set(runId, [item]);
      }
    }
  }

  if (live) for (const item of live.reasonings ?? []) addReasoning(live.runId, item);
  return <>
    {notices.map(n => <Banner key={n.noticeId} tone={n.level === "warning" ? "amber" : n.level === "error" ? "danger" : "neutral"} role={n.level === "info" ? "note" : "alert"}>
      <strong data-i18n-preserve>{n.title}</strong><p data-i18n-preserve className="whitespace-pre-wrap break-words">{n.message}</p>
    </Banner>)}
    {history?.map(entry => entry.status === "unavailable" && (
      <Banner key={entry.binding.instanceId} tone="amber" role="alert">
        {t("historyUnavailable", { instance: entry.binding.instanceId, message: entry.message })}
      </Banner>
    ))}
    {withoutRun.map(m => renderMessage(m))}
    {runs.map((run, index) => {
      const previousSelection = runs.slice(0, index).findLast(item => item.firstContext !== undefined)?.firstContext?.selection;
      const current = live?.runId === run.id ? live : null;
      const tools = toolsByRun.get(run.id) ?? new Map<string, ThreadToolCall>();
      for (const call of current?.toolCalls ?? []) tools.set(call.toolCallId, call);
      const messages = [...(messagesByRun.get(run.id) ?? [])];
      for (const message of current?.streamingMessages ?? []) {
        if (!current) continue;
        const index = messages.findIndex(m => m.instance === current.providerId && m.role === "assistant" && m.messageId === message.messageId);
        const item = { ...message, threadId: snapshot.thread.id, instance: current.providerId };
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
      const rows: { id: string; process: boolean; node: ReactNode }[] = [];
      for (const item of reasoningsByRun.get(run.id)?.values() ?? []) rows.push({
        id: "reasoning:" + item.reasoningId, process: true, node: <Collapsible.Root key={item.reasoningId}>
          <Collapsible.Trigger className="group min-h-6 min-w-6 flex max-w-full items-center gap-2 rounded-sm text-left text-xs text-secondary hover:text-primary">
            <Brain className="size-4 shrink-0" aria-hidden="true" /><span className="shrink-0">{item.streaming ? t("thinkingNow") : t("thinkingProcess")}</span>
            <ChevronRight className="size-3 shrink-0 group-data-[panel-open]:rotate-90" aria-hidden="true" />
            {item.text.trim() && <span data-i18n-preserve className="truncate">{item.text.trimStart().split("\n", 1)[0]}</span>}
          </Collapsible.Trigger>
          <Collapsible.Panel data-i18n-preserve className="mt-2 whitespace-pre-wrap break-words border-l border-hairline pl-3 text-sm text-secondary">{item.text}</Collapsible.Panel>
        </Collapsible.Root>
      });
      for (const call of tools.values()) rows.push({ id: "tool_call:" + call.toolCallId, process: true, node: <ToolTimeline calls={[call]} /> });
      for (const message of messages.slice(split)) rows.push({ id: message.role + "_message:" + message.messageId, process: false, node: renderMessage(message, multiple && run.firstContext ? recordedModel(providers, run.firstContext.selection)?.name ?? run.firstContext.selection.model : undefined) });
      rows.sort((a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity));
      const content: ReactNode[] = [];
      for (let i = 0; i < rows.length;) {
        const first = rows[i++]!;
        if (!first.process) { content.push(first.node); continue; }
        const group = [first];
        while (rows[i]?.process) group.push(rows[i++]!);
        if (group.length === 1) { content.push(<Fragment key={first.id}>{first.node}</Fragment>); continue; }
        const active = !("finishedAt" in run);
        content.push(<Collapsible.Root key={first.id + active} defaultOpen={active}>
          <Collapsible.Trigger className="group min-h-6 min-w-6 flex items-center gap-1.5 text-xs text-secondary hover:text-primary">
            {t("processSteps", { count: group.length })} <ChevronRight className="size-3 group-data-[panel-open]:rotate-90" aria-hidden="true" />
          </Collapsible.Trigger>
          <Collapsible.Panel className="mt-2 space-y-2 border-l border-hairline pl-3">
            {group.map(row => <Fragment key={row.id}>{row.node}</Fragment>)}
          </Collapsible.Panel>
        </Collapsible.Root>);
      }
      // Provider history can arrive after the Host confirms a steer. Match each echo only once.
      const userEchoes = messages.filter(message => message.role === "user").slice(1).map(message => message.text);
      const confirmedSteers = snapshot.inputs?.filter(input => {
        if (input.deliveryMode !== "steer" || input.status !== "dispatched" || input.targetRunId !== run.id) return false;
        const echo = userEchoes.indexOf(input.prompt);
        if (echo < 0) return true;
        userEchoes.splice(echo, 1);
        return false;
      });
      return <Fragment key={run.id}>
        <SelectionDivider providers={providers} before={previousSelection} after={run.firstContext?.selection} />
        {sourceRunId !== undefined && <Collapsible.Root>
          <Collapsible.Trigger className="group flex min-h-6 items-center gap-1 rounded-sm text-left text-xs text-secondary hover:text-primary">
            {t("hostRestartAutoResumed")}
            <ChevronRight className="size-3 shrink-0 group-data-[panel-open]:rotate-90" aria-hidden="true" />
          </Collapsible.Trigger>
          <Collapsible.Panel className="mt-1 space-y-1 border-l border-hairline pl-3 text-xs text-secondary">
            <p>{t("restartSourceRun")} <code className="break-all">{sourceRunId}</code></p>
            {continuationPrompt && <p className="whitespace-pre-wrap break-words">{t("restartSystemPrompt")} <span data-i18n-preserve>{continuationPrompt}</span></p>}
          </Collapsible.Panel>
        </Collapsible.Root>}
        {messages.slice(0, split).map(m => renderMessage(m))}
        {sourceRunId === undefined && sentText !== undefined && !messages.some(message => message.role === "user") && <PendingConversationMessage runId={run.id} text={sentText} attachments={snapshot.inputs?.find(i => i.id === run.inputId)?.attachments ?? pendingMessage?.attachments} />}
        <RunRow live={current} run={run} attempts={attemptsByRun.get(run.id) ?? []} stopping={isStopping(run)} />
        {content}
        {confirmedSteers?.map(item => <PendingConversationMessage key={item.id} runId={item.id} text={item.prompt} attachments={item.attachments} />)}
      </Fragment>;
    })}
    {pendingMessage && !runs.some(run => run.id === pendingMessage.runId) && <PendingConversationMessage {...pendingMessage} />}
  </>;
}
