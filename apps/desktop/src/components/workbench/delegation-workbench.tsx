import { delegationPermissions, type DelegationMemberSummary, type DelegationResultView, type DelegationSummary, type DelegationTarget, type ModelSelection, type Project, type ServerProvider } from "@workloom/contracts";
import { Popover } from "@base-ui/react/popover";
import { StatusDot } from "@/components/ui/badge";
import { popoverSurfaceClass } from "@/components/ui/popover-surface";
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
import {
  memberReuseStatusMessage,
  projectDelegationMembers,
  representativeTaskForMember,
  resolveSelectedMember,
} from "@/features/thread/member-projection";
import { UnifiedComposer, type UnifiedComposerTeamTrigger } from "@/features/thread/composer";
import { DraftHeroLayout } from "@/features/thread/draft-hero-layout";
import type { TiptapComposerProps } from "@/features/thread/tiptap-composer";
import { type DelegationRequests, isDelegationActive, resolveDelegationDisplayState } from "@/lib/delegation-format";
import { SelectedCrewCard, type SelectedCrewCardProps } from "./crew-popover";

interface Props extends MemberActions {
  title: string;
  project: Project | undefined;
  providers: readonly ServerProvider[];
  model: ModelSelection | undefined;
  tasks: readonly DelegationSummary[];
  members?: readonly DelegationMemberSummary[] | undefined;
  events: readonly DelegationEvent[];
  results: Readonly<Record<string, DelegationResultView>>;
  conversations: Readonly<Record<string, MemberView>>;
  cancellingIds: ReadonlySet<string>;
  onCancel: (id: string) => void;
  actionError?: React.ReactNode;
  renderParent?: (dock: React.ReactNode, inspect: (id: string) => void) => React.ReactNode;
  onMemberChange?: (id: string | undefined) => void;
  onSend?: (text: string, target: DelegationTarget | undefined, selection: ModelSelection) => void;
  agents: readonly ComposerAgentCandidate[];
  fileState: ComposerFileSearchState;
  initialTask?: string | undefined;
  requests: DelegationRequests;
  initialText?: string | undefined;
  initialAgent?: ComposerAgentCandidate | undefined;
  team?: UnifiedComposerTeamTrigger;
  board?: { entry: (compact: boolean) => React.ReactNode; panel: React.ReactNode; close: () => void };
  selectedCrew?: SelectedCrewCardProps | undefined;
}

export function DelegationWorkbench(props: Props) {
  const { t } = useTranslation("workbench");
  const container = useRef<HTMLDivElement>(null);
  const [narrow, setNarrow] = useState(() => window.innerWidth < 1024);
  useLayoutEffect(() => {
    const node = container.current;
    if (!node) return;
    const observer = new ResizeObserver(() => setNarrow(node.clientWidth < 1024));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const [selectedId, setSelectedId] = useState(props.initialTask);
  const [expanded, setExpanded] = useState(false);
  const inbox = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const { tasks, requests, title } = props;
  const list = props.members ?? projectDelegationMembers(tasks[0]?.parentThreadId ?? "", tasks, props.conversations);
  const selectedMember = resolveSelectedMember(list, selectedId);
  const selected = selectedMember ? representativeTaskForMember(selectedMember, tasks) : undefined;
  const active = list.filter(member => isDelegationActive(member.latestStatus));
  const history = list.filter(member => !isDelegationActive(member.latestStatus));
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
  const hasConfirmedCrew = Boolean(props.selectedCrew && props.selectedCrew.value.selectedPresetIds.length > 0);
  const board = !selected && props.board;
  const reading = board && board.panel;
  const floating = !narrow && !selected && !reading && (list.length > 0 || hasConfirmedCrew || !!board);

  function switchTo(id?: string) {
    props.board?.close();
    setExpanded(false);
    setSelectedId(id);
    props.onMemberChange?.(id);
  }
  useLayoutEffect(() => {
    if (selectedId || heading.current?.closest("section")?.contains(document.activeElement)) heading.current?.focus({ preventScroll: true });
  }, [selectedId]);

  function memberRow(member: DelegationMemberSummary) {
    const task = representativeTaskForMember(member, tasks);
    if (!task) return null;
    const state = resolveDelegationDisplayState(task, t, "member", requests, props.cancellingIds.has(task.id), member.reuse.canFollowUp);
    const name = member.displayName;
    return <button key={member.childThreadId} type="button" aria-current={selectedMember?.childThreadId === member.childThreadId}
      className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2 py-2 text-left text-[13px] hover:bg-hover aria-current:bg-active"
      onClick={() => switchTo(member.childThreadId)}>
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

  return <div ref={container} className={`relative flex min-w-0 overflow-hidden bg-surface text-primary ${props.renderParent ? "h-full" : "h-dvh"}`}>
    <section aria-label={title} className={(selected || reading) && narrow ? "hidden" : "flex min-w-0 flex-1 flex-col"}>
      {(!props.renderParent || (board && narrow) || list.length > 0 && (narrow || !!selected || !!pending.length)) && <header className="flex min-h-10 shrink-0 items-center gap-1 border-b border-hairline bg-canvas px-3 py-1">
        <h1 ref={!selected ? heading : null} tabIndex={-1} data-i18n-preserve className="min-w-0 flex-1 truncate px-1 text-sm font-medium">{title}</h1>
        {(!selected || !narrow) && pendingButton}
        {narrow && board && board.entry(true)}
        {!selected && !floating && picker}
      </header>}
      <div className={floating ? "relative flex min-h-0 flex-1 flex-col pr-[304px]" : "flex min-h-0 flex-1 flex-col"}>
        {!selected && props.actionError}
        {narrow && !selected && hasConfirmedCrew && props.selectedCrew && (
          <SelectedCrewCard compact {...props.selectedCrew} />
        )}
        {props.renderParent ? props.renderParent((!selected || !narrow) && dock, switchTo) :
          <ConversationPane {...props} onInspect={switchTo} dock={(!selected || !narrow) && dock} />}
        {floating && <aside className="absolute right-3 top-3 z-20 max-h-[calc(100%-24px)] w-[280px] overflow-y-auto rounded-2xl border border-hairline bg-surface">
          {hasConfirmedCrew && props.selectedCrew && <SelectedCrewCard {...props.selectedCrew} />}
          {board && board.entry(false)}
          {list.length > 0 && membersCard}
        </aside>}
      </div>
    </section>
    {reading && <div className={narrow ? "min-w-0 flex-1" : "w-[42%] max-w-[620px] shrink-0 border-l border-hairline"}>{reading}</div>}
    <section hidden={!selected} aria-label={selectedMember?.displayName ?? t("delegationListHeading")}
      className={!selected ? "hidden" : narrow ? "flex min-w-0 flex-1 flex-col" : "flex w-[42%] max-w-[680px] flex-none flex-col border-l border-hairline"}>
      {selected && <header className="flex min-h-10 shrink-0 items-center gap-1 border-b border-hairline bg-canvas px-3 py-1">
        {narrow && <Button size="icon" aria-label={t("delegationBack")} onClick={() => switchTo()}><ArrowLeft /></Button>}
        <h2 ref={heading} tabIndex={-1} data-i18n-preserve className="min-w-0 flex-1 truncate text-sm font-medium">
          {selectedMember?.displayName ?? selected.title ?? selected.role ?? selected.handle}
        </h2>
        {narrow && pendingButton}
        {picker}
        {!narrow && <Button size="icon" aria-label={t("delegationBack")} onClick={() => switchTo()}><X /></Button>}
      </header>}
      {selected && props.actionError}
      <ConversationPane {...props} selected={selected} selectedMember={selectedMember} member onInspect={switchTo} dock={narrow && dock} />
    </section>
  </div>;
}

function ConversationPane({
  project, providers, model, tasks, events, agents, fileState, results, conversations, cancellingIds,
  onCancel, onFollowUp, onRetry, onSend, initialAgent, selected, selectedMember, onInspect, member, dock,
  requests, team, initialText = "",
}: Props & {
  selected?: DelegationSummary | undefined;
  selectedMember?: DelegationMemberSummary | undefined;
  member?: boolean;
  dock: React.ReactNode;
  onInspect: (id: string) => void;
}) {
  const { t } = useTranslation("workbench");
  const [agent, setAgent] = useState(initialAgent);
  const [drafts, setDrafts] = useState<Record<string, { text: string; doc?: TiptapComposerProps["chipDoc"] }>>({ root: { text: initialText } });
  const [steerTargets, setSteerTargets] = useState<Record<string, string | undefined>>({});
  const scroll = useRef<HTMLDivElement>(null);
  const offsets = useRef(new Map<string, number>());
  const view = selected && conversations[selected.childThreadId];
  const thread = selected?.childThreadId ?? "root";
  const draft = drafts[thread] ?? { text: "" };
  const visible = selected ? requests.filter(({ task }) => task.childThreadId === thread) : requests;
  const steerRunId = selected?.status === "running" && view?.status === "ready" &&
    view.snapshot.thread.activeRun?.runId === selected.boundRunId &&
    providers.some(provider => provider.instanceId === selected.actualTarget?.instanceId && provider.supportsSteer)
      ? selected.boundRunId : null;
  const pinned = steerTargets[thread];
  const mode = pinned ? "steer" : "queue";
  const stale = !!pinned && pinned !== steerRunId;
  function setMode(value: "queue" | "steer") {
    setSteerTargets(previous => ({ ...previous, [thread]: value === "steer" ? steerRunId ?? undefined : undefined }));
  }
  const [selection, setSelection] = useState(model);
  const [modelOpen, setModelOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const attempts = useRef(new Map<string, { prompt: string; expectedRunId: string | undefined; commandId: string }>());
  const locked = sending || !!selected && (view?.status !== "ready" || visible.length > 0);
  const permission = selected ? delegationPermissions(selected).runtimeMode : "approval-required";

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
  async function submit(invert: boolean, prompt = draft.text) {
    if (!prompt.trim() || locked) return;
    if (selected) {
      if (stale || (invert && !steerRunId)) return;
      const expectedRunId = invert ? (pinned ? undefined : steerRunId ?? undefined) : pinned;
      setSending(true);
      try {
        const last = attempts.current.get(thread);
        const commandId = last?.prompt === prompt && last.expectedRunId === expectedRunId ? last.commandId : crypto.randomUUID();
        attempts.current.set(thread, { prompt, expectedRunId, commandId });
        const accepted = await onFollowUp({ commandId, childThreadId: thread, prompt,
          ...(expectedRunId ? { deliveryMode: "steer", expectedRunId } : { deliveryMode: "queue" }) });
        if (accepted === false) {
          if (invert && expectedRunId) setMode("steer");
          return;
        }
        attempts.current.delete(thread);
        setMode("queue");
      } finally {
        setSending(false);
      }
    } else {
      if (!selection || !onSend) return;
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
            {selected ? <DelegationMember key={thread} task={selected} member={selectedMember} view={view ?? { status: "loading" }}
              result={results[selected.id]} onRetry={onRetry} /> :
              <DelegationConversation requests={requests} events={events} tasks={tasks} results={results} cancellingIds={cancellingIds}
                onInspect={onInspect} onCancel={onCancel} />}
          </div>
        </div>
      }
      composerLead={dock}
      composer={selected && !(selectedMember?.reuse.canFollowUp ?? delegationPermissions(selected).canFollowUp) ?
        <p className="text-center text-sm text-muted">
          {selectedMember ? memberReuseStatusMessage(selectedMember.reuse, t) : t("delegationObserve")}
        </p> :
        <UnifiedComposer key={thread} team={member ? undefined : team}
          editor={{
            inputId: member ? "member-message-input" : "message-input",
            value: draft.text, initialText: draft.text, chipDoc: draft.doc, projectName: project?.name,
            disabled: locked, fileState, onChange: updateDraft, onSubmit: (text, invert) => submit(!!invert, text),
            ...(!selected && { agents, onSelectAgent: setAgent }),
            delegationBanner: !selected && agent && <DelegationTargetChip target={agent.selection} driver={agent.driver}
              displayLabel={[agent.instanceLabel, agent.modelLabel, agent.optionLabel].filter(Boolean).join(" · ")}
              onClear={() => setAgent(undefined)} />,
          }}
          picker={{
            providers, emptyLabel: selected ? t("delegationActualUnknown") : undefined, selection: selected ? selected.actualTarget ?? selectedMember?.actualTarget ?? undefined : selection,
            open: modelOpen, setOpen: setModelOpen, onChange: setSelection, disabled: !!selected, loading: false,
            capabilities: { preference: mode, changePreference: setMode, restore: value => value },
          }}
          delivery={(steerRunId || stale) && <SegmentedControl disabled={sending} aria-label={t("delegationSendMode")} size="sm" value={mode} onValueChange={setMode}
            options={[{ value: "queue", label: t("delegationQueue") }, { value: "steer", disabled: stale,
              label: stale ? t("delegationSteerExpired") : t("delegationSteer") }]} />}
          primary={{ mode: locked || stale || !draft.text.trim() ? "blocked" : selected ? mode : "send",
            ...(stale && { blockedReason: t("delegationSteerExpired") }), canSteer: !!steerRunId, onAction: submit }}
          context={{
            project, projects: project ? [project] : [], projectsRead: true, selectedProjectId: project?.id ?? null,
            slots: [], slotsLoading: false, selectedSlotId: null, contextDisabled: true, sending: false,
            mode: permission, supported: [permission], allowed: [permission],
            onProject: () => {}, onSlot: () => {}, onMode: () => {},
          }}
        />}
    />
  );
}
