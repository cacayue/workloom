import { delegationPermissions, type DelegationResultView, type DelegationSummary, type DelegationTarget, type PendingRequest } from "@workloom/contracts";
import { ArrowLeft, Users } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { RuntimeRequestView } from "@/features/thread/runtime-request-card";
import { SegmentedControl } from "@/components/ui/segmented-control";
import type { ComposerAgentCandidate, ComposerFileSearchState } from "@/features/thread/composer-trigger";
import { DelegationConversation, type DelegationEvent } from "@/features/thread/delegation-inline-card";
import { DelegationMember, type MemberActions, type MemberView } from "@/features/thread/delegation-member";
import { DelegationTargetChip } from "@/features/thread/delegation-target-chip";
import { TiptapComposer } from "@/features/thread/tiptap-composer";
import { formatDelegationTarget, isDelegationActive, resolveDelegationDisplayState } from "@/lib/delegation-format";

interface Props extends MemberActions {
  title: string;
  project: string;
  model: string;
  tasks: readonly DelegationSummary[];
  events: readonly DelegationEvent[];
  results: Readonly<Record<string, DelegationResultView>>;
  conversations: Readonly<Record<string, MemberView>>;
  cancellingIds: ReadonlySet<string>;
  onCancel: (id: string) => void;
  onSend: (text: string, target: DelegationTarget | undefined) => void;
  agents: readonly ComposerAgentCandidate[];
  fileState: ComposerFileSearchState;
  initialTask?: string | undefined;
  requests: readonly { task: DelegationSummary; request: PendingRequest }[];
  initialText?: string | undefined;
  initialAgent?: ComposerAgentCandidate | undefined;
}

export function DelegationWorkbench({
  title, project, model, tasks, events, agents, fileState, results, conversations, cancellingIds,
  onCancel, onFollowUp, onRespond, onRetry, onSend, initialTask, initialAgent,
  requests, initialText = "",
}: Props) {
  const { t } = useTranslation("workbench");
  const [selectedId, setSelectedId] = useState(initialTask);
  const [expanded, setExpanded] = useState(false);
  const [agent, setAgent] = useState(initialAgent);
  const [drafts, setDrafts] = useState<Record<string, string>>({ root: initialText });
  const [mode, setMode] = useState<"queue" | "steer">("queue");
  const scroll = useRef<HTMLDivElement>(null);
  const offsets = useRef(new Map<string, number>());
  const heading = useRef<HTMLHeadingElement>(null);
  const inbox = useRef<HTMLDivElement>(null);
  const members = new Map<string, DelegationSummary>();
  for (const task of tasks) {
    const current = members.get(task.childThreadId);
    if (!current || Date.parse(task.createdAt) > Date.parse(current.createdAt)) members.set(task.childThreadId, task);
  }
  const list = [...members.values()];
  const selectedThread = tasks.find(row => row.id === selectedId)?.childThreadId;
  const selected = selectedThread ? members.get(selectedThread) : undefined;
  const view = selected && conversations[selected.childThreadId];
  const thread = selected?.childThreadId ?? "root";
  const draft = drafts[thread] ?? "";
  const active = list.filter(task => isDelegationActive(task.status));
  const history = list.filter(task => !isDelegationActive(task.status));
  const visible = selected ? requests.filter(({ task }) => task.childThreadId === thread) : requests;
  const canSteer = selected?.status === "running" && view?.status === "ready" &&
    view.snapshot.thread.activeRun?.runId === selected.boundRunId;
  const target = selected?.actualTarget;
  const modelLabel = selected ? target ? formatDelegationTarget(target) : t("delegationActualUnknown") : model;

  function switchTo(id?: string) {
    offsets.current.set(thread, scroll.current?.scrollTop ?? 0);
    setSelectedId(id);
    setExpanded(false);
    setMode("queue");
    requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }));
  }
  useLayoutEffect(() => {
    if (scroll.current) scroll.current.scrollTop = offsets.current.get(thread) ?? 0;
  }, [thread]);
  function updateDraft(value: string) {
    setDrafts(previous => ({ ...previous, [thread]: value }));
  }

  return <main className="flex h-dvh min-w-0 flex-col overflow-hidden bg-surface text-primary">
    <header className="flex min-h-10 shrink-0 items-center gap-1 border-b border-hairline bg-canvas px-3 py-1">
      {selected && <Button size="icon" aria-label={t("delegationBack")} title={title} onClick={() => switchTo()}>
        <ArrowLeft aria-hidden="true" />
      </Button>}
      <h1 ref={heading} tabIndex={-1} data-i18n-preserve className="min-w-0 flex-1 truncate px-1 text-sm font-medium">
        {selected ? selected.title ?? selected.role ?? selected.handle : title}
      </h1>
      {visible.length > 0 && <Button size="sm" className="text-amber" onClick={() => {
        inbox.current?.scrollIntoView({ block: "start" });
        inbox.current?.focus({ preventScroll: true });
      }}>{t("delegationPending", { count: visible.length })}</Button>}
      {list.length > 0 && <Button size="sm" aria-expanded={expanded} aria-controls="members" onClick={() => setExpanded(!expanded)}>
        <Users aria-hidden="true" />
        {active.length ? t("delegationRunningCount", { count: active.length }) : t("delegationListHeading")}
      </Button>}
    </header>
    {expanded && <nav id="members" aria-label={t("delegationListHeading")} className="max-h-[33dvh] shrink-0 overflow-y-auto border-b border-hairline bg-canvas p-2">
      <div className="mx-auto max-w-[800px]">
        {[active, history].map((group, index) => group.length > 0 && <section key={index}>
          <h2 className="px-2 py-1 text-xs text-muted">{t(index ? "delegationHistory" : "delegationActive")}</h2>
          {group.map(task => {
            const state = resolveDelegationDisplayState(task, t);
            return <button key={task.id} type="button" aria-current={thread === task.childThreadId}
              className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-hover aria-current:bg-active"
              onClick={() => switchTo(task.id)}>
              <span data-i18n-preserve className="min-w-0 flex-1 truncate">{task.title ?? task.role ?? task.handle}</span>
              <span className={state.textClass}>{state.label}</span>
            </button>;
          })}
        </section>)}
      </div>
    </nav>}
    <div ref={scroll} className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-[800px] space-y-4 px-4 py-5 text-sm leading-relaxed">
        {selected ? <DelegationMember key={thread} task={selected} view={view ?? { status: "loading" }}
          result={results[selected.id]} onRetry={onRetry} /> :
          <DelegationConversation events={events} tasks={tasks} results={results} cancellingIds={cancellingIds}
            onInspect={switchTo} onCancel={onCancel} />}
        {visible.length > 0 && <div tabIndex={-1} ref={inbox} className="space-y-3">
          {visible.map(({ task, request }) => <RuntimeRequestView
            key={JSON.stringify([task.childThreadId, request.attemptId, request.id])}
            source={task.title ?? task.role ?? task.handle} request={request}
            onRespond={answer => onRespond(task.childThreadId, request.id, answer)} />)}
        </div>}
      </div>
    </div>
    <footer className="shrink-0 p-3">
      {selected && !delegationPermissions(selected).canFollowUp ?
        <p className="text-center text-sm text-muted">{t("delegationObserve")}</p> :
        <TiptapComposer key={thread} value={draft} initialText={draft} projectName={project}
          disabled={!!selected && (view?.status !== "ready" || visible.length > 0)}
          {...(!selected && { agents, onSelectAgent: setAgent })}
          fileState={fileState} onChange={updateDraft}
          footerRight={<>
            {canSteer && <SegmentedControl aria-label={t("delegationSendMode")} size="sm" value={mode} onValueChange={setMode}
              options={[{ value: "queue", label: t("delegationQueue") }, { value: "steer", label: t("delegationSteer") }]} />}
            <span data-i18n-preserve title={modelLabel} className="min-w-0 truncate px-2 text-xs text-secondary">{modelLabel}</span>
          </>}
          onSubmit={prompt => {
            if (selected) onFollowUp({ commandId: crypto.randomUUID(), childThreadId: thread, prompt, deliveryMode: canSteer ? mode : "queue" });
            else {
              onSend(prompt, agent?.selection);
              setAgent(undefined);
            }
            updateDraft("");
          }}
          delegationBanner={!selected && agent && <DelegationTargetChip target={agent.selection} driver={agent.driver}
            displayLabel={[agent.instanceLabel, agent.modelLabel, agent.optionLabel].filter(Boolean).join(" · ")}
            onClear={() => setAgent(undefined)} />} />}
    </footer>
  </main>;
}
