import { delegationPermissions, executionTargetKey, type DelegationMemberSummary, type DelegationResultView, type DelegationSummary, type ModelSelection, type Project, type ServerProvider } from "@workloom/contracts";
import { Popover } from "@base-ui/react/popover";
import { StatusDot } from "@/components/ui/badge";
import { popoverSurfaceClass } from "@/components/ui/popover-surface";
import { ArrowLeft, ChevronRight, Users, X } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { withSendClick } from "@/api/send-measurement";
import { type AnswerDrafts, RuntimeRequestDock, RuntimeRequestScope, RuntimeRequestView } from "@/features/thread/runtime-request-card";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { DelegationMember, type MemberActions, type MemberView } from "@/features/thread/delegation-member";
import {
  memberReuseStatusMessage,
  representativeTaskForMember,
  resolveSelectedMember,
} from "@/features/thread/member-projection";
import { UnifiedComposer } from "@/features/thread/composer";
import { readyModels, resolveOptions, unsupportedOptions } from "@/features/thread/composer-options";
import { DraftHeroLayout } from "@/features/thread/draft-hero-layout";
import type { TiptapComposerProps } from "@/features/thread/tiptap-composer";
import { type DelegationRequests, isDelegationActive, resolveDelegationDisplayState } from "@/lib/delegation-format";
import { SelectedCrewCard, type SelectedCrewCardProps } from "./selected-crew-card";

const EMPTY_TASKS: readonly DelegationSummary[] = [];
const EMPTY_MEMBERS: readonly DelegationMemberSummary[] = [];
const EMPTY_REQUESTS: DelegationRequests = [];
const EMPTY_RESULTS: Readonly<Record<string, DelegationResultView>> = {};
const EMPTY_CONVERSATIONS: Readonly<Record<string, MemberView>> = {};
const EMPTY_CANCELLING: ReadonlySet<string> = new Set();

export interface DelegationWorkbenchProps {
  title: string;
  project: Project | undefined;
  providers: readonly ServerProvider[];
  tasks?: readonly DelegationSummary[];
  members?: readonly DelegationMemberSummary[] | undefined;
  results?: Readonly<Record<string, DelegationResultView>>;
  conversations?: Readonly<Record<string, MemberView>>;
  cancellingIds?: ReadonlySet<string>;
  requests?: DelegationRequests;
  initialTask?: string | undefined;
  actionError?: React.ReactNode;
  showHeader?: boolean | undefined;
  fullViewport?: boolean | undefined;
  renderParent: (dock: React.ReactNode, inspect: (id: string) => void) => React.ReactNode;
  onMemberChange?: (id: string | undefined) => void;
  onFollowUp?: MemberActions["onFollowUp"] | undefined;
  onInterrupt?: MemberActions["onInterrupt"] | undefined;
  onRespond?: MemberActions["onRespond"] | undefined;
  onRetry?: MemberActions["onRetry"] | undefined;
  board?: { entry: (compact: boolean) => React.ReactNode; panel: React.ReactNode; close: () => void };
  selectedCrew?: SelectedCrewCardProps | undefined;
}

export function DelegationWorkbench(props: DelegationWorkbenchProps) {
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
  const {
    title,
    tasks = EMPTY_TASKS,
    members: list = EMPTY_MEMBERS,
    requests = EMPTY_REQUESTS,
    results = EMPTY_RESULTS,
    conversations = EMPTY_CONVERSATIONS,
    cancellingIds = EMPTY_CANCELLING,
  } = props;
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
      return <RuntimeRequestView key={key} threadId={task.childThreadId} saved={answers.get(key)}
        onDraft={value => setAnswers(previous => new Map(previous).set(key, value))}
        source={task.title ?? task.role ?? task.handle} request={request}
        onRespond={async answer => { await props.onRespond?.(task.childThreadId, request.id, answer); }} />;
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
    const state = resolveDelegationDisplayState(task, t, "member", requests, cancellingIds.has(task.id), member.reuse.canFollowUp);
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

  return <RuntimeRequestScope><div ref={container} className={`relative flex min-w-0 overflow-hidden bg-surface text-primary ${props.fullViewport ? "h-dvh" : "h-full"}`}>
    <section aria-label={title} className={(selected || reading) && narrow ? "hidden" : "flex min-w-0 flex-1 flex-col"}>
      {(props.showHeader || (board && narrow) || list.length > 0 && (narrow || !!selected || !!pending.length)) && <header className="flex min-h-10 shrink-0 items-center gap-1 border-b border-hairline bg-canvas px-3 py-1">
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
        {props.renderParent((!selected || !narrow) && dock, switchTo)}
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
      {selected && (
        <MemberFollowUpPane
          project={props.project}
          providers={props.providers}
          results={results}
          conversations={conversations}
          requests={requests}
          selected={selected}
          selectedMember={selectedMember}
          dock={narrow && dock}
          onFollowUp={props.onFollowUp}
          onInterrupt={props.onInterrupt}
          onRetry={props.onRetry}
        />
      )}
    </section>
  </div></RuntimeRequestScope>;
}

function MemberFollowUpPane({
  project,
  providers,
  results,
  conversations,
  requests,
  selected,
  selectedMember,
  dock,
  onFollowUp,
  onInterrupt,
  onRetry,
}: {
  project: Project | undefined;
  providers: readonly ServerProvider[];
  results: Readonly<Record<string, DelegationResultView>>;
  conversations: Readonly<Record<string, MemberView>>;
  requests: DelegationRequests;
  selected: DelegationSummary;
  selectedMember?: DelegationMemberSummary | undefined;
  dock: React.ReactNode;
  onFollowUp?: MemberActions["onFollowUp"] | undefined;
  onInterrupt?: MemberActions["onInterrupt"] | undefined;
  onRetry?: MemberActions["onRetry"] | undefined;
}) {
  const { t } = useTranslation("workbench");
  const [drafts, setDrafts] = useState<Record<string, { text: string; doc?: TiptapComposerProps["chipDoc"] }>>({});
  const [selectionDrafts, setSelectionDrafts] = useState<Record<string, ModelSelection | undefined>>({});
  const [steerTargets, setSteerTargets] = useState<Record<string, string | undefined>>({});
  const scroll = useRef<HTMLDivElement>(null);
  const offsets = useRef(new Map<string, number>());
  const thread = selected.childThreadId;
  const view = conversations[thread];
  const draft = drafts[thread] ?? { text: "" };
  const baseSelection = selected.actualTarget ?? selectedMember?.actualTarget ?? selected.requestedTarget;
  const currentSelection = selectionDrafts[thread] ?? baseSelection;
  const visible = requests.filter(({ task }) => task.childThreadId === thread);
  const normalizeSelection = (selection: ModelSelection | null | undefined) => {
    if (!selection) return undefined;
    const provider = providers.find(item => item.instanceId === selection.instanceId);
    const model = provider && readyModels(provider).find(item => item.slug === selection.model);
    return resolveOptions(selection, model);
  };
  const activeRunSelection = view?.status === "ready"
    ? view.snapshot.runs.find(run => run.id === selected.boundRunId)?.firstContext?.selection
    : undefined;
  const activeTarget = normalizeSelection(activeRunSelection ?? selected.actualTarget);
  const normalizedCurrent = normalizeSelection(currentSelection);
  const sameSteerTarget = !normalizedCurrent || (
    !!activeTarget && executionTargetKey(normalizedCurrent) === executionTargetKey(activeTarget)
  );
  const steerRunId = selected.status === "running" && view?.status === "ready" &&
    sameSteerTarget &&
    view.snapshot.thread.activeRun?.runId === selected.boundRunId &&
    providers.some(provider => provider.instanceId === activeTarget?.instanceId && provider.supportsSteer)
      ? selected.boundRunId : null;
  const pinned = steerTargets[thread];
  const mode = pinned ? "steer" : "queue";
  const stale = !!pinned && pinned !== steerRunId;
  function setMode(value: "queue" | "steer") {
    setSteerTargets(previous => ({ ...previous, [thread]: value === "steer" ? steerRunId ?? undefined : undefined }));
  }
  const [modelOpen, setModelOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const attempts = useRef(new Map<string, { prompt: string; expectedRunId: string | undefined; selectionKey: string; commandId: string }>());
  const locked = sending || view?.status !== "ready" || visible.length > 0;
  const permission = delegationPermissions(selected).runtimeMode;
  const effectiveProviders = providers.filter(provider => {
    const modes = provider.supportedRuntimeModes;
    if (modes && !modes.includes(permission)) return false;
    if (permission === "read-only" && provider.canEnforceReadOnly === false) return false;
    return true;
  });
  const targetUnavailable = selectedMember?.reuse.canFollowUp === false && selectedMember.reuse.reasonCode === "target_unavailable";
  const canShowComposer = (selectedMember?.reuse.canFollowUp ?? delegationPermissions(selected).canFollowUp) || targetUnavailable;
  const switchedSelection = selectionDrafts[thread];
  const hasValidReplacement = !!switchedSelection && effectiveProviders.some(provider => {
    if (provider.instanceId !== switchedSelection.instanceId || provider.availability === "unavailable") return false;
    const model = readyModels(provider).find(item => item.slug === switchedSelection.model);
    return !!model && unsupportedOptions(switchedSelection, model).length === 0;
  });
  const needsTargetReselection = targetUnavailable && !hasValidReplacement;
  const invalidSwitchedSelection = !!switchedSelection && !hasValidReplacement;
  const unavailableReason = targetUnavailable && selectedMember
    ? memberReuseStatusMessage(selectedMember.reuse, t)
    : invalidSwitchedSelection
      ? t("modelUnavailable")
      : undefined;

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
    if (!prompt.trim() || locked || needsTargetReselection || invalidSwitchedSelection || !onFollowUp) return;
    if (stale || (invert && !steerRunId)) return;
    const expectedRunId = invert ? (pinned ? undefined : steerRunId ?? undefined) : pinned;
    const selectionKey = switchedSelection ? executionTargetKey(switchedSelection) : "";
    setSending(true);
    try {
      const last = attempts.current.get(thread);
      const commandId = last?.prompt === prompt && last.expectedRunId === expectedRunId && last.selectionKey === selectionKey ? last.commandId : crypto.randomUUID();
      attempts.current.set(thread, { prompt, expectedRunId, selectionKey, commandId });
      const accepted = await withSendClick(thread, commandId, last?.commandId === commandId, async click => onFollowUp({
        commandId,
        childThreadId: thread,
        prompt,
        ...(switchedSelection && { selection: switchedSelection }),
        ...(expectedRunId ? { deliveryMode: "steer", expectedRunId } : { deliveryMode: "queue" }),
      }, click));
      if (accepted === false) {
        if (invert && expectedRunId) setMode("steer");
        return;
      }
      attempts.current.delete(thread);
      setMode("queue");
    } finally {
      setSending(false);
    }
    updateDraft("");
  }

  return (
    <DraftHeroLayout active={false}
      conversation={
        <div ref={scroll} className="min-h-0 min-w-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-[792px] space-y-4 px-4 py-5 text-sm leading-relaxed">
            <DelegationMember key={thread} task={selected} member={selectedMember} view={view ?? { status: "loading" }}
              result={results[selected.id]} onInterrupt={onInterrupt} onRetry={onRetry ?? (() => {})} />
          </div>
        </div>
      }
      composerLead={<>
        {dock}
        {(needsTargetReselection || invalidSwitchedSelection) && unavailableReason && (
          <output className="mx-auto block max-w-[792px] px-4 pb-1 text-center text-xs text-amber">
            {unavailableReason}
          </output>
        )}
      </>}
      composer={!canShowComposer ?
        <p className="text-center text-sm text-muted">
          {selectedMember ? memberReuseStatusMessage(selectedMember.reuse, t) : t("delegationObserve")}
        </p> :
        <UnifiedComposer key={thread}
          editor={{
            inputId: "member-message-input",
            value: draft.text, initialText: draft.text, chipDoc: draft.doc, projectName: project?.name,
            disabled: locked, fileState: { status: "unbound" }, onChange: updateDraft, onSubmit: (text, invert) => submit(!!invert, text),
          }}
          picker={{
            providers: effectiveProviders, emptyLabel: t("delegationActualUnknown"),
            selection: currentSelection ?? undefined,
            open: modelOpen, setOpen: setModelOpen,
            onChange: next => {
              setSelectionDrafts(previous => ({ ...previous, [thread]: next }));
              const normalizedNext = normalizeSelection(next);
              if (!activeTarget || !normalizedNext || executionTargetKey(normalizedNext) !== executionTargetKey(activeTarget)) {
                setMode("queue");
              }
            },
            disabled: locked, loading: false,
            capabilities: { preference: mode, changePreference: setMode, restore: value => value },
          }}
          delivery={(steerRunId || stale) && <SegmentedControl disabled={sending} aria-label={t("delegationSendMode")} size="sm" value={mode} onValueChange={setMode}
            options={[{ value: "queue", label: t("delegationQueue") }, { value: "steer", disabled: stale,
              label: stale ? t("delegationSteerExpired") : t("delegationSteer") }]} />}
          primary={{ mode: locked || stale || needsTargetReselection || invalidSwitchedSelection || !draft.text.trim() ? "blocked" : mode,
            ...(stale
              ? { blockedReason: t("delegationSteerExpired") }
              : (needsTargetReselection || invalidSwitchedSelection) && unavailableReason
                ? { blockedReason: unavailableReason }
                : {}),
            canSteer: !!steerRunId, onAction: submit }}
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
