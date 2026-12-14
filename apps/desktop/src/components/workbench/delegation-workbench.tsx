import { delegationPermissions, type DelegationResultView, type DelegationSummary, type DelegationTarget, type ModelSelection, type Project, type ServerProvider } from "@workloom/contracts";
import { Popover } from "@base-ui/react/popover";
import { StatusDot } from "@/components/ui/badge";
import { popoverSurfaceClass } from "@/components/ui/popover-surface";
import { useBreakpoint } from "./use-overlay-focus";
import { ArrowLeft, ChevronRight, Users, X } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { type AnswerDrafts, RuntimeRequestDock, RuntimeRequestView } from "@/features/thread/runtime-request-card";
import { SegmentedControl } from "@/components/ui/segmented-control";
import type { ComposerAgentCandidate, ComposerFileSearchState } from "@/features/thread/composer-trigger";
import { DelegationConversation, type DelegationEvent } from "@/features/thread/delegation-inline-card";
import { DelegationMember, type MemberActions, type MemberView } from "@/features/thread/delegation-member";
import { DelegationTargetChip } from "@/features/thread/delegation-target-chip";
import { UnifiedComposer } from "@/features/thread/composer";
import { DraftHeroLayout } from "@/features/thread/draft-hero-layout";
import type { TiptapComposerProps } from "@/features/thread/tiptap-composer";
import { type DelegationRequests, isDelegationActive, resolveDelegationDisplayState } from "@/lib/delegation-format";

interface Props extends MemberActions {
  title: string;
  project: Project;
  providers: readonly ServerProvider[];
  model: ModelSelection;
  tasks: readonly DelegationSummary[];
  events: readonly DelegationEvent[];
  results: Readonly<Record<string, DelegationResultView>>;
  conversations: Readonly<Record<string, MemberView>>;
  cancellingIds: ReadonlySet<string>;
  onCancel: (id: string) => void;
  onSend: (text: string, target: DelegationTarget | undefined, selection: ModelSelection) => void;
  agents: readonly ComposerAgentCandidate[];
  fileState: ComposerFileSearchState;
  initialTask?: string | undefined;
  requests: DelegationRequests;
  initialText?: string | undefined;
  initialAgent?: ComposerAgentCandidate | undefined;
}

export function DelegationWorkbench(props: Props) {
  const { t } = useTranslation("workbench");
  const [viewport] = useState(() => window.matchMedia("(width < 1024px)"));
  const narrow = useBreakpoint(viewport);
  const [selectedId, setSelectedId] = useState(props.initialTask);
  const [expanded, setExpanded] = useState(false);
  const inbox = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const { tasks, requests, title } = props;
  const members = new Map<string, DelegationSummary>();
  for (const task of tasks) {
    const current = members.get(task.childThreadId);
    if (!current || Date.parse(task.createdAt) > Date.parse(current.createdAt)) members.set(task.childThreadId, task);
  }
  const list = [...members.values()];
  const selectedThread = tasks.find(row => row.id === selectedId)?.childThreadId;
  const selected = selectedThread ? members.get(selectedThread) : undefined;
  const active = list.filter(task => isDelegationActive(task.status));
  const history = list.filter(task => !isDelegationActive(task.status));
  const pending = selected && narrow ? requests.filter(item => item.task.childThreadId === selected.childThreadId) : requests;
  const [answers, setAnswers] = useState(() => new Map<string, AnswerDrafts>());
  const requestKey = ({ task, request }: DelegationRequests[number]) =>
    JSON.stringify([task.childThreadId, request.attemptId, request.id]);
  if (answers.size && [...answers.keys()].some(key => !requests.some(item => requestKey(item) === key))) {
    setAnswers(new Map([...answers].filter(([key]) => requests.some(item => requestKey(item) === key))));
  }
  const dock = pending.length > 0 && <RuntimeRequestDock ref={inbox}>
    {pending.map(item => {
      const { task, request } = item;
      const key = requestKey(item);
      return <RuntimeRequestView key={key} saved={answers.get(key)}
        onDraft={value => setAnswers(previous => new Map(previous).set(key, value))}
        source={task.title ?? task.role ?? task.handle} request={request}
        onRespond={answer => props.onRespond(task.childThreadId, request.id, answer)} />;
    })}
  </RuntimeRequestDock>;
  const pendingButton = pending.length > 0 && <Button size="sm" className="text-amber" onClick={() => {
    inbox.current?.scrollTo({ top: 0 });
    inbox.current?.focus({ preventScroll: true });
  }}>{t("delegationPending", { count: pending.length })}</Button>;
  const floating = !narrow && !selected && list.length > 0;

  function switchTo(id?: string) {
    setExpanded(false);
    setSelectedId(id);
    requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }));
  }

  function memberRow(task: DelegationSummary) {
    const state = resolveDelegationDisplayState(task, t, "member", requests, props.cancellingIds.has(task.id));
    const name = task.title ?? task.role ?? task.handle;
    return <button key={task.id} type="button" aria-current={selected?.id === task.id}
      className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2 py-2 text-left text-[13px] hover:bg-hover aria-current:bg-active"
      onClick={() => switchTo(task.id)}>
      <StatusDot tone={state.dotTone} pulse={state.pulse} />
      <span data-i18n-preserve className="min-w-0 flex-1 truncate" title={name}>{name}</span>
      <span className={`shrink-0 text-xs ${state.textClass}`}>{state.label}</span>
    </button>;
  }
  const membersCard = <nav aria-label={t("delegationListHeading")} className="p-2">
    <h2 className="flex items-center gap-2 px-2 py-1.5 text-[13px] font-medium text-secondary">
      <Users className="size-4" aria-hidden="true" />
      {active.length ? t("delegationRunningCount", { count: active.length }) : t("delegationListHeading")}
    </h2>
    {active.map(memberRow)}
    {history.length > 0 && <details open={!active.length} className="group/history">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg px-2 py-2 text-[13px] text-secondary hover:bg-hover">
        <ChevronRight className="size-3.5 group-open/history:rotate-90" aria-hidden="true" />
        {t("delegationHistory")} · {history.length}
      </summary>
      {history.map(memberRow)}
    </details>}
  </nav>;
  const picker = !floating && list.length > 0 && <Popover.Root open={expanded} onOpenChange={setExpanded}>
    <Popover.Trigger render={<Button size="sm" />}>
      <Users aria-hidden="true" />{t("delegationListHeading")} · {list.length}
    </Popover.Trigger>
    <Popover.Portal>
      <Popover.Positioner align="end" sideOffset={6} collisionPadding={12} className="z-30">
        <Popover.Popup className={popoverSurfaceClass("max-h-[65dvh] w-[280px] max-w-[calc(100vw-24px)] overflow-y-auto rounded-2xl")}>
          {membersCard}
        </Popover.Popup>
      </Popover.Positioner>
    </Popover.Portal>
  </Popover.Root>;

  return <main className="relative flex h-dvh min-w-0 overflow-hidden bg-surface text-primary">
    <section aria-label={title} className={selected && narrow ? "hidden" : "flex min-w-0 flex-1 flex-col"}>
      <header className="flex min-h-10 shrink-0 items-center gap-1 border-b border-hairline bg-canvas px-3 py-1">
        <h1 ref={!selected ? heading : null} tabIndex={-1} data-i18n-preserve className="min-w-0 flex-1 truncate px-1 text-sm font-medium">{title}</h1>
        {(!selected || !narrow) && pendingButton}
        {!selected && !floating && picker}
      </header>
      <div className={floating ? "relative flex min-h-0 flex-1 flex-col pr-[304px]" : "flex min-h-0 flex-1 flex-col"}>
        <ConversationPane {...props} onInspect={switchTo} dock={(!selected || !narrow) && dock} />
        {floating && <aside className="absolute right-3 top-3 z-20 max-h-[calc(100%-24px)] w-[280px] overflow-y-auto rounded-2xl border border-hairline bg-surface">
          {membersCard}
        </aside>}
      </div>
    </section>
    <section hidden={!selected} aria-label={selected?.title ?? t("delegationListHeading")}
      className={selected ? "flex min-w-0 flex-1 flex-col border-hairline lg:w-[42%] lg:max-w-[680px] lg:flex-none lg:border-l" : "hidden"}>
      {selected && <header className="flex min-h-10 shrink-0 items-center gap-1 border-b border-hairline bg-canvas px-3 py-1">
        {narrow && <Button size="icon" aria-label={t("delegationBack")} onClick={() => switchTo()}><ArrowLeft /></Button>}
        <h2 ref={heading} tabIndex={-1} data-i18n-preserve className="min-w-0 flex-1 truncate text-sm font-medium">
          {selected.title ?? selected.role ?? selected.handle}
        </h2>
        {narrow && pendingButton}
        {picker}
        {!narrow && <Button size="icon" aria-label={t("delegationBack")} onClick={() => switchTo()}><X /></Button>}
      </header>}
      <ConversationPane {...props} selected={selected} member onInspect={switchTo} dock={narrow && dock} />
    </section>
  </main>;
}

function ConversationPane({
  project, providers, model, tasks, events, agents, fileState, results, conversations, cancellingIds,
  onCancel, onFollowUp, onRetry, onSend, initialAgent, selected, onInspect, member, dock,
  requests, initialText = "",
}: Props & {
  selected?: DelegationSummary | undefined;
  member?: boolean;
  dock: React.ReactNode;
  onInspect: (id: string) => void;
}) {
  const { t } = useTranslation("workbench");
  const [agent, setAgent] = useState(initialAgent);
  const [drafts, setDrafts] = useState<Record<string, { text: string; doc?: TiptapComposerProps["chipDoc"] }>>({ root: { text: initialText } });
  const [mode, setMode] = useState<"queue" | "steer">("queue");
  const scroll = useRef<HTMLDivElement>(null);
  const offsets = useRef(new Map<string, number>());
  const view = selected && conversations[selected.childThreadId];
  const thread = selected?.childThreadId ?? "root";
  const draft = drafts[thread] ?? { text: "" };
  const visible = selected ? requests.filter(({ task }) => task.childThreadId === thread) : requests;
  const canSteer = selected?.status === "running" && view?.status === "ready" &&
    view.snapshot.thread.activeRun?.runId === selected.boundRunId;
  const [selection, setSelection] = useState(model);
  const [modelOpen, setModelOpen] = useState(false);
  const locked = !!selected && (view?.status !== "ready" || visible.length > 0);
  const permission = selected ? selected.writeScope === "read-only" ? "read-only" : "auto" : "approval-required";
  const delivery = (invert: boolean) => canSteer && (mode === "steer") !== invert ? "steer" : "queue";

  useLayoutEffect(() => {
    const node = scroll.current;
    if (!node) return;
    const positions = offsets.current;
    node.scrollTop = positions.get(thread) ?? 0;
    return () => { positions.set(thread, node.scrollTop); };
  }, [thread]);
  function updateDraft(text: string, doc?: TiptapComposerProps["chipDoc"]) {
    setDrafts(previous => ({ ...previous, [thread]: { text, doc } }));
  }
  function submit(invert: boolean, prompt = draft.text) {
    if (!prompt.trim() || locked) return;
    if (selected) {
      onFollowUp({ commandId: crypto.randomUUID(), childThreadId: thread, prompt, deliveryMode: delivery(invert) });
    } else {
      onSend(prompt, agent?.selection, selection);
      setAgent(undefined);
    }
    updateDraft("");
  }

  if (member && !selected) return null;
  return (
    <DraftHeroLayout active={false}
      conversation={
        <div ref={scroll} className="min-h-0 min-w-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-[792px] space-y-4 px-4 py-5 text-sm leading-relaxed">
            {selected ? <DelegationMember key={thread} task={selected} view={view ?? { status: "loading" }}
              result={results[selected.id]} onRetry={onRetry} /> :
              <DelegationConversation requests={requests} events={events} tasks={tasks} results={results} cancellingIds={cancellingIds}
                onInspect={onInspect} onCancel={onCancel} />}
          </div>
        </div>
      }
      composerLead={dock}
      composer={selected && !delegationPermissions(selected).canFollowUp ?
        <p className="text-center text-sm text-muted">{t("delegationObserve")}</p> :
        <UnifiedComposer key={thread}
          editor={{
            inputId: member ? "member-message-input" : "message-input",
            value: draft.text, initialText: draft.text, chipDoc: draft.doc, projectName: project.name,
            disabled: locked, fileState, onChange: updateDraft, onSubmit: (text, invert) => submit(!!invert, text),
            ...(!selected && { agents, onSelectAgent: setAgent }),
            delegationBanner: !selected && agent && <DelegationTargetChip target={agent.selection} driver={agent.driver}
              displayLabel={[agent.instanceLabel, agent.modelLabel, agent.optionLabel].filter(Boolean).join(" · ")}
              onClear={() => setAgent(undefined)} />,
          }}
          picker={{
            providers, emptyLabel: selected ? t("delegationActualUnknown") : undefined, selection: selected ? selected.actualTarget ?? undefined : selection,
            open: modelOpen, setOpen: setModelOpen, onChange: setSelection, disabled: !!selected, loading: false,
            capabilities: { preference: mode, changePreference: setMode, restore: value => value },
          }}
          delivery={canSteer && <SegmentedControl aria-label={t("delegationSendMode")} size="sm" value={mode} onValueChange={setMode}
            options={[{ value: "queue", label: t("delegationQueue") }, { value: "steer", label: t("delegationSteer") }]} />}
          primary={{ mode: locked || !draft.text.trim() ? "blocked" : selected ? delivery(false) : "send",
            canSteer, onAction: submit }}
          context={{
            project, projects: [project], projectsRead: true, selectedProjectId: project.id,
            slots: [], slotsLoading: false, selectedSlotId: null, contextDisabled: true, sending: false,
            mode: permission, supported: [permission], allowed: [permission],
            onProject: () => {}, onSlot: () => {}, onMode: () => {},
          }}
        />}
    />
  );
}
