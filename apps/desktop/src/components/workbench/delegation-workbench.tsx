import { runningRunId } from "@/features/thread/run-activity";
import { useBreakpoint } from "./use-overlay-focus";
import { useRightPanelStore } from "@/stores/right-panel-store";
import { ReviewOutlet } from "@/lib/review-slots";
import { createPortal } from "react-dom";
import { useContext } from "react";
import { delegationPermissions, executionTargetKey, type DelegationMemberSummary, type DelegationResultView, type DelegationSummary, type ModelSelection, type Project, type ServerProvider } from "@workloom/contracts";
import { useQuery } from "@tanstack/react-query";
import { Popover } from "@base-ui/react/popover";
import { Badge, StatusDot } from "@/components/ui/badge";
import { popoverSurfaceClass } from "@/components/ui/popover-surface";
import { ArrowLeft, ChevronRight, Users, X } from "lucide-react";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { withSendClick } from "@/api/send-measurement";
import { type AnswerDrafts, RuntimeRequestDock, RuntimeRequestView } from "@/features/thread/runtime-request-card";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { DelegationMember, type MemberActions, type MemberView } from "@/features/thread/delegation-member";
import {
  computeMemberIdentityMeta,
  taskSourceLabel,
  memberReuseStatusMessage,
  representativeTaskForMember,
  resolveSelectedMember,
} from "@/features/thread/member-projection";
import { chipReferences } from "@/features/thread/reference-clipboard";
import { CopyThreadReference } from "@/features/thread/thread-reference";
import { MemberTaskHeading, memberTaskIdentity } from "./member-task-reading";
import { filesQuery } from "@/features/thread/api";
import { UnifiedComposer } from "@/features/thread/composer";
import { readyModels, resolveOptions, unsupportedOptions } from "@/features/thread/composer-options";
import { DraftHeroLayout } from "@/features/thread/draft-hero-layout";
import { updateMemberDraft, useDraftStore } from "@/features/thread/draft-store";
import type { ComposerSubmission, TiptapComposerProps } from "@/features/thread/tiptap-composer";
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
  memberSelectionUnresolved?: boolean;
  decisionSurface?: {
    dock: (task?: DelegationSummary) => React.ReactNode;
    state: (task: DelegationSummary) => string | undefined;
    detail: (task: DelegationSummary, inspect: (id: string) => void, sourceLabel: string) => React.ReactNode;
  };
  titleInBar?: boolean | undefined;
  showHeader?: boolean | undefined;
  fullViewport?: boolean | undefined;
  renderParent: (dock: React.ReactNode, inspect: (id: string) => void) => React.ReactNode;
  onMemberChange?: (id: string | undefined) => void;
  onFollowUp?: MemberActions["onFollowUp"] | undefined;
  onResumeQueue?: MemberActions["onResumeQueue"] | undefined;
  onInterrupt?: MemberActions["onInterrupt"] | undefined;
  onRespond?: MemberActions["onRespond"] | undefined;
  onRetry?: MemberActions["onRetry"] | undefined;
  board?: { entry: (compact: boolean) => React.ReactNode; panel: React.ReactNode; close: () => void };
  selectedCrew?: SelectedCrewCardProps | undefined;
}

export function DelegationWorkbench(props: DelegationWorkbenchProps) {
  const { t } = useTranslation("workbench");
  const review = useContext(ReviewOutlet);
  const container = useRef<HTMLDivElement>(null);
  const [compact, setNarrow] = useState(() => window.innerWidth < 1024);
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
  const parent = useRef<HTMLElement>(null);
  const decisionOrigin = useRef<HTMLElement | null>(null);
  const [rosterHidden, hideRoster] = useState(false);
  const previousId = useRef(selectedId);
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
  const target = review?.target;
  const panel = useRightPanelStore(state => target && state.byThreadId[target.threadKey]);
  const activeTab = panel?.tabs.find(item => item.id === panel.activeTabId) ?? panel?.tabs[0];
  const activeMemberTab = panel?.open && activeTab?.kind === "member" ? activeTab : undefined;
  const identityByChild = useMemo(() => computeMemberIdentityMeta(list, tasks), [list, tasks]);
  const effectiveSelectedId = target ? (activeMemberTab?.delegationId ?? activeMemberTab?.childThreadId) : selectedId;
  const selectedMember = resolveSelectedMember(list, effectiveSelectedId);
  const selected = selectedMember ? (props.decisionSurface && tasks.find(task => task.id === effectiveSelectedId &&
    task.childThreadId === selectedMember.childThreadId)) || representativeTaskForMember(selectedMember, tasks) : undefined;
  const selectedIdentity = selected && selectedMember &&
    memberTaskIdentity(selectedMember, identityByChild.get(selectedMember.childThreadId)!, selected);
  if (props.decisionSurface && !target && selectedId && !selected && !props.memberSelectionUnresolved) setSelectedId(undefined);
  const showingMember = !!selected;
  const outlet = target && selected && target.threadKey === selected.parentThreadId ? target.node : null;
  const [overlayQuery] = useState(() => window.matchMedia("(width < 1024px)"));
  const overlay = useBreakpoint(overlayQuery);
  const narrow = outlet ? overlay : compact;
  const active = list.filter(member => isDelegationActive(member.latestStatus));
  const history = list.filter(member => !isDelegationActive(member.latestStatus));
  const pending = selected && narrow ? requests.filter(item => item.task.childThreadId === selected.childThreadId) : requests;
  const [answers, setAnswers] = useState(() => new Map<string, AnswerDrafts>());
  const requestKey = ({ task, request }: DelegationRequests[number]) =>
    JSON.stringify([task.childThreadId, request.attemptId, request.id]);
  if (answers.size && [...answers.keys()].some(key => !requests.some(item => requestKey(item) === key))) {
    setAnswers(new Map([...answers].filter(([key]) => requests.some(item => requestKey(item) === key))));
  }
  const dock = props.decisionSurface ? props.decisionSurface.dock(narrow ? selected : undefined) : pending.length > 0 && <RuntimeRequestDock ref={inbox}>
    {pending.map(item => {
      const { task, request } = item;
      const key = requestKey(item);
      return <RuntimeRequestView key={key} saved={answers.get(key)}
        onDraft={value => setAnswers(previous => new Map(previous).set(key, value))}
        source={taskSourceLabel(task, tasks)} request={request}
        onRespond={async answer => { await props.onRespond?.(task.childThreadId, request.id, answer); }} />;
    })}
  </RuntimeRequestDock>;
  const pendingButton = !props.decisionSurface && pending.length > 0 && <Button size="sm" className="text-amber" onClick={() => {
    inbox.current?.scrollTo({ top: 0 });
    inbox.current?.focus({ preventScroll: true });
  }}>{t("delegationPending", { count: pending.length })}</Button>;
  const hasConfirmedCrew = Boolean(props.selectedCrew && props.selectedCrew.value.selectedPresetIds.length > 0);
  const board = !showingMember && props.board;
  const reading = board && board.panel;
  const floating = !target && !rosterHidden && !narrow && !showingMember && !reading && (list.length > 0 || hasConfirmedCrew || !!board);

  // Sync active right-panel member tab selection back to container so streams/details load lazily.
  const onMemberChangeRef = useRef(props.onMemberChange);
  useLayoutEffect(() => {
    onMemberChangeRef.current = props.onMemberChange;
  }, [props.onMemberChange]);
  const lastNotifiedMemberRef = useRef<string | undefined>(selectedId);
  useLayoutEffect(() => {
    if (!target) {
      lastNotifiedMemberRef.current = selectedId;
      return;
    }
    if (effectiveSelectedId !== lastNotifiedMemberRef.current) {
      lastNotifiedMemberRef.current = effectiveSelectedId;
      onMemberChangeRef.current?.(effectiveSelectedId);
    }
  }, [target, effectiveSelectedId, selectedId]);

  // Restored tabs and open "latest" tabs can outlive the task that supplied their label.
  const threadKey = target?.threadKey;
  useLayoutEffect(() => {
    if (!threadKey || !panel) return;
    const changed = new Map<string, { title: string; subtitle: string | undefined }>();
    for (const tab of panel.tabs) {
      if (tab.kind !== "member") continue;
      const member = list.find(item => item.childThreadId === tab.childThreadId);
      if (!member) continue;
      const task = tab.delegationId
        ? member.tasks.find(item => item.delegationId === tab.delegationId)
        : { handle: member.latestHandle };
      if (!task) continue;
      const { title, subtitle } = memberTaskIdentity(member, identityByChild.get(tab.childThreadId)!, task);
      if (tab.title !== title || tab.subtitle !== subtitle) changed.set(tab.id, { title, subtitle });
    }
    if (changed.size) useRightPanelStore.getState().renameMemberTabs(threadKey, changed);
  }, [threadKey, panel, list, identityByChild]);

  function switchTo(id?: string) {
    props.board?.close();
    setExpanded(false);
    if (target) {
      if (!id) {
        useRightPanelStore.getState().setPanelOpen(target.threadKey, false);
        setSelectedId(undefined);
        props.onMemberChange?.(undefined);
        return;
      }
      const member = resolveSelectedMember(list, id);
      if (member) {
        const meta = identityByChild.get(member.childThreadId)!;
        const explicitTask = tasks.find(task => task.id === id && task.childThreadId === member.childThreadId);
        const isHistorical = Boolean(explicitTask && explicitTask.id !== member.latestDelegationId);
        const { title, subtitle } = memberTaskIdentity(member, meta, explicitTask ?? { handle: member.latestHandle });
        useRightPanelStore.getState().openMemberTab(target.threadKey, member.childThreadId, title, {
          subtitle,
          ...(isHistorical && explicitTask ? { delegationId: explicitTask.id, historical: true } : {}),
        });
        setSelectedId(isHistorical && explicitTask ? explicitTask.id : member.childThreadId);
        props.onMemberChange?.(isHistorical && explicitTask ? explicitTask.id : member.childThreadId);
        return;
      }
    }
    setSelectedId(id);
    props.onMemberChange?.(id);
  }
  useLayoutEffect(() => {
    if (effectiveSelectedId) heading.current?.focus({ preventScroll: true });
    else if (previousId.current) {
      const source = decisionOrigin.current;
      const trigger = source?.isConnected && parent.current?.contains(source) && source.checkVisibility() ? source :
        parent.current?.querySelector<HTMLButtonElement>("[data-member-picker]") ?? heading.current ?? parent.current;
      // The shell removes inert when the member outlet detaches.
      requestAnimationFrame(() => {
        if (!previousId.current && trigger?.isConnected) trigger.focus({ preventScroll: true });
      });
      decisionOrigin.current = null;
    }
    previousId.current = effectiveSelectedId;
  }, [effectiveSelectedId]);

  function memberRow(member: DelegationMemberSummary) {
    const task = representativeTaskForMember(member, tasks);
    if (!task) return null;
    const state = resolveDelegationDisplayState(task, t, "member", requests, cancellingIds.has(task.id), member.reuse.canFollowUp);
    const meta = identityByChild.get(member.childThreadId);
    const name = meta?.displayName ?? member.displayName;
    const decision = props.decisionSurface?.state(task);
    return <button key={member.childThreadId} type="button" data-member-row={member.childThreadId}
      aria-current={selectedMember?.childThreadId === member.childThreadId}
      className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-2 text-left text-[13px] hover:bg-hover aria-current:bg-active"
      onClick={() => switchTo(member.childThreadId)}>
      <StatusDot tone={decision ? "muted" : state.dotTone} pulse={!decision && state.pulse} />
      <span data-i18n-preserve className="min-w-0 flex-1 truncate" title={meta?.tabTitle ?? name}>{name}</span>
      {meta?.duplicated && meta.disambiguator && (
        <Badge tone="neutral"><span data-i18n-preserve>{meta.disambiguator}</span></Badge>
      )}
      <span className={`shrink-0 text-xs ${decision ? "max-w-[48%] text-secondary" : state.textClass}`}>{decision ?? state.label}</span>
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
    <Popover.Trigger data-member-picker="" render={<Button size="sm" />}>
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

  const setMemberThread = review?.setMemberThread;
  const memberThread = outlet && !activeMemberTab ? target?.threadKey : undefined;
  useLayoutEffect(() => {
    if (!memberThread || !setMemberThread) return;
    setMemberThread(memberThread);
    return () => setMemberThread(null);
  }, [memberThread, setMemberThread]);
  useLayoutEffect(() => {
    if (outlet && activeMemberTab) heading.current?.focus({ preventScroll: true });
  }, [outlet, activeMemberTab?.id]);
  const memberPane = (
    <section hidden={!showingMember} data-member-conversation="" aria-label={selectedIdentity?.title ?? t("delegationListHeading")}
      className={outlet ? "flex min-h-0 min-w-0 flex-1 flex-col" : !showingMember ? "hidden" : narrow ? "flex min-w-0 flex-1 flex-col" : "flex w-[42%] max-w-[680px] flex-none flex-col border-l border-hairline"}>
      {showingMember && !outlet && <header className="flex min-h-10 shrink-0 items-center gap-1 border-b border-hairline bg-canvas px-3 py-1">
        {narrow && <Button size="icon" data-member-back="" aria-label={t("delegationBack")} onClick={() => switchTo()}><ArrowLeft /></Button>}
        <h2 data-member-return="" data-overlay-initial-focus={panel?.open ? undefined : ""} ref={heading} tabIndex={-1} data-i18n-preserve className="min-w-0 flex-1 truncate text-sm font-medium">
          {selectedIdentity?.title}
        </h2>
        {narrow && pendingButton}
        {picker}
        {!narrow && <Button size="icon" data-member-back="" aria-label={t("delegationBack")} onClick={() => switchTo()}><X /></Button>}
      </header>}
      {outlet && selectedIdentity && <MemberTaskHeading ref={heading} identity={selectedIdentity} />}
      {selected && props.actionError}
      {selected && selectedIdentity && (
        <MemberFollowUpPane
          evidence={props.decisionSurface?.detail(selected, switchTo, selectedIdentity.title)}
          project={props.project}
          providers={props.providers}
          results={results}
          conversations={conversations}
          requests={requests}
          selected={selected}
          selectedMember={selectedMember}
          dock={narrow && dock}
          onFollowUp={props.onFollowUp}
          onResumeQueue={props.onResumeQueue}
          onInterrupt={props.onInterrupt}
          onRetry={props.onRetry}
        />
      )}
    </section>
  );
  return <div ref={container} className={`relative flex min-w-0 overflow-hidden bg-surface text-primary ${props.fullViewport ? "h-dvh" : "h-full"}`}>
    {props.showHeader && !props.titleInBar && narrow && (showingMember || reading) && <h1 className="sr-only">{title}</h1>}
    <section ref={parent} onClickCapture={props.decisionSurface ? event => {
      if (!showingMember && event.target instanceof Element) decisionOrigin.current = event.target.closest("button");
    } : undefined} tabIndex={-1} aria-label={title} className={((showingMember && !outlet) || reading) && narrow ? "hidden" : "flex min-w-0 flex-1 flex-col"}>
      {(props.showHeader || (board && (narrow || !floating)) || list.length > 0 && (narrow || reading || (showingMember && !props.titleInBar) || (!props.decisionSurface && !!pending.length))) && <header className="flex min-h-10 shrink-0 items-center justify-end gap-1 border-b border-hairline bg-canvas px-3 py-1">
        {!props.titleInBar && <h1 ref={!showingMember ? heading : null} tabIndex={-1} data-i18n-preserve className="min-w-0 flex-1 truncate px-1 text-sm font-medium">{title}</h1>}
        {(!showingMember || !narrow) && pendingButton}
        {(narrow || !floating) && board && board.entry(true)}
        {props.decisionSurface && !narrow && !showingMember && !!list.length && !board && !hasConfirmedCrew ?
          <Button size="sm" data-member-picker="" aria-expanded={!rosterHidden} onClick={() => hideRoster(!rosterHidden)}>
            <Users aria-hidden />{t("delegationListHeading")} · {list.length}
          </Button> : !showingMember && !floating && picker}
      </header>}
      <div className={floating ? "relative flex min-h-0 flex-1 flex-col pr-[304px]" : "flex min-h-0 flex-1 flex-col"}>
        {!showingMember && props.actionError}
        {narrow && !showingMember && hasConfirmedCrew && props.selectedCrew && (
          <SelectedCrewCard compact {...props.selectedCrew} />
        )}
        {props.renderParent((!showingMember || !narrow) && dock, switchTo)}
        {floating && <aside className="absolute right-3 top-3 z-20 max-h-[calc(100%-24px)] w-[280px] overflow-y-auto rounded-2xl border border-hairline bg-surface">
          {hasConfirmedCrew && props.selectedCrew && <SelectedCrewCard {...props.selectedCrew} />}
          {board && board.entry(false)}
          {list.length > 0 && membersCard}
        </aside>}
      </div>
    </section>
    {reading && <div className={narrow ? "min-w-0 flex-1" : "w-[42%] max-w-[620px] shrink-0 border-l border-hairline"}>{reading}</div>}
    {outlet ? createPortal(memberPane, outlet) : memberPane}
  </div>;
}


function MemberFollowUpPane({
  evidence,
  project,
  providers,
  results,
  conversations,
  requests,
  selected,
  selectedMember,
  dock,
  onFollowUp,
  onResumeQueue,
  onInterrupt,
  onRetry,
}: {
  project: Project | undefined;
  providers: readonly ServerProvider[];
  results: Readonly<Record<string, DelegationResultView>>;
  conversations: Readonly<Record<string, MemberView>>;
  requests: DelegationRequests;
  evidence: React.ReactNode;
  selected: DelegationSummary;
  selectedMember?: DelegationMemberSummary | undefined;
  dock: React.ReactNode;
  onFollowUp?: MemberActions["onFollowUp"] | undefined;
  onResumeQueue?: MemberActions["onResumeQueue"] | undefined;
  onInterrupt?: MemberActions["onInterrupt"] | undefined;
  onRetry?: MemberActions["onRetry"] | undefined;
}) {
  const { t } = useTranslation("workbench");
  const [selectionDrafts, setSelectionDrafts] = useState<Record<string, ModelSelection | undefined>>({});
  const [steerTargets, setSteerTargets] = useState<Record<string, string | undefined>>({});
  const scroll = useRef<HTMLDivElement>(null);
  const offsets = useRef(new Map<string, number>());
  const thread = selected.childThreadId;
  const historical = !!evidence && !!selectedMember && selectedMember.latestDelegationId !== selected.id;
  const view = conversations[thread];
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
    !!selected.boundRunId && runningRunId(view.snapshot.thread) === selected.boundRunId &&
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
  const locked = sending || view?.status !== "ready" || view.snapshot.thread.id !== thread || visible.length > 0;
  const permission = delegationPermissions(selected).runtimeMode;
  const effectiveProviders = providers.filter(provider => {
    const modes = provider.supportedRuntimeModes;
    if (!modes?.includes(permission)) return false;
    if (permission === "read-only" && provider.canEnforceReadOnly !== true) return false;
    return true;
  });
  const targetUnavailable = selectedMember?.reuse.canFollowUp === false && selectedMember.reuse.reasonCode === "target_unavailable";
  const canShowComposer = (selectedMember?.reuse.canFollowUp ?? delegationPermissions(selected).canFollowUp) || targetUnavailable;
  const child = view?.status === "ready" ? view.snapshot.thread : undefined;
  const draftKey = child && child.id === thread && canShowComposer && onFollowUp && !historical
    ? JSON.stringify([child.projectId, child.worktreeId, selected.parentThreadId, thread])
    : undefined;
  const fileScope = !locked && child?.projectId ? draftKey : undefined;
  const [search, setSearch] = useState<{ scope: string; query: string } | null>(null);
  if (search && search.scope !== fileScope) setSearch(null);
  const queryFiles = useCallback((query: string) => {
    if (fileScope) setSearch({ scope: fileScope, query });
  }, [fileScope, setSearch]);
  const query = search && search.scope === fileScope ? search.query : null;
  const files = useQuery({
    ...filesQuery(child?.projectId ?? "", child?.worktreeId ?? null, query ?? ""),
    enabled: query !== null,
    retry: false,
  });
  const draft = useDraftStore(state => draftKey ? state.memberDrafts[draftKey] : undefined);
  const draftText = draft?.prompt ?? "";
  const references = chipReferences(draft?.chipDoc);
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
    node.scrollTop = positions.get(selected.id) ?? 0;
    return () => { positions.set(selected.id, node.scrollTop); };
  }, [thread, selected.id]);

  const [queuedInput, setQueuedInput] = useState<string>();
  const receipt = view?.status === "ready" && view.snapshot.inputs?.some(input =>
    input.id === queuedInput && input.status === "queued");
  useLayoutEffect(() => {
    if (!receipt || !scroll.current) return;
    scroll.current.scrollTop = scroll.current.scrollHeight;
    setQueuedInput(undefined);
  }, [receipt]);

  function updateDraft(text: string, doc?: TiptapComposerProps["chipDoc"]) {
    if (pinned && chipReferences(doc).length) setMode("queue");
    if (draftKey) updateMemberDraft(draftKey, text, doc);
  }

  async function submit({ prompt, chipDoc }: ComposerSubmission, invert: boolean) {
    if (!draftKey || !prompt.trim() || locked || needsTargetReselection || invalidSwitchedSelection || !onFollowUp) return;
    if (stale || (invert && !steerRunId)) return;
    const references = chipReferences(chipDoc);
    if (references.length && (invert || pinned)) return;
    const expectedRunId = invert ? (pinned ? undefined : steerRunId ?? undefined) : pinned;
    const selectionKey = JSON.stringify([switchedSelection && executionTargetKey(switchedSelection), references]);
    setSending(true);
    try {
      const last = attempts.current.get(thread);
      const commandId = last?.prompt === prompt && last.expectedRunId === expectedRunId && last.selectionKey === selectionKey ? last.commandId : crypto.randomUUID();
      attempts.current.set(thread, { prompt, expectedRunId, selectionKey, commandId });
      const accepted = await withSendClick(thread, commandId, last?.commandId === commandId, async click => onFollowUp({
        commandId,
        childThreadId: thread,
        prompt,
        ...(references.length && { references }),
        ...(switchedSelection && { selection: switchedSelection }),
        ...(expectedRunId ? { deliveryMode: "steer", expectedRunId } : { deliveryMode: "queue" }),
      }, click));
      if (accepted === false) {
        if (invert && expectedRunId) setMode("steer");
        return;
      }
      if (!expectedRunId) setQueuedInput(accepted.inputId);
      attempts.current.delete(thread);
      setMode("queue");
    } finally {
      setSending(false);
    }
    if (useDraftStore.getState().memberDrafts[draftKey] === draft) updateMemberDraft(draftKey, "");
  }

  return (
    <DraftHeroLayout active={false}
      conversation={
        <div ref={scroll} className="min-h-0 min-w-0 flex-1 scroll-pb-20 overflow-y-auto">
          <div className="mx-auto w-full max-w-[792px] space-y-4 px-4 py-5 text-sm leading-relaxed">
            {evidence}
            {child && child.id === thread && <CopyThreadReference thread={child} projectName={project?.name} />}
            <DelegationMember historical={historical} key={selected.id} task={selected} member={selectedMember} view={view ?? { status: "loading" }}
              result={results[selected.id]} onResumeQueue={onResumeQueue} onInterrupt={onInterrupt} onRetry={onRetry ?? (() => {})} />
          </div>
        </div>
      }
      composerLead={<>
        {dock}
        {!historical && (needsTargetReselection || invalidSwitchedSelection) && unavailableReason && (
          <output className="mx-auto block max-w-[792px] px-4 pb-1 text-center text-xs text-amber">
            {unavailableReason}
          </output>
        )}
      </>}
      composer={historical || !onFollowUp ? null : !canShowComposer ?
        <p className="text-center text-sm text-muted">
          {selectedMember ? memberReuseStatusMessage(selectedMember.reuse, t) : t("delegationObserve")}
        </p> :
        <>
        <p className="px-4 pb-1 text-xs text-secondary [overflow-wrap:anywhere]">{t("delegationRecipient", { name: selectedMember?.displayName ?? selected.title ?? selected.handle })}</p>
        <UnifiedComposer key={draftKey ?? thread}
          editor={{
            inputId: "member-message-input",
            value: draftText, initialText: draftText, chipDoc: draft?.chipDoc, projectName: project?.name,
            disabled: locked, onChange: updateDraft, onSubmit: submit,
            ...(fileScope && {
              onQueryFiles: queryFiles,
              onCloseFiles: () => setSearch(null),
              onRetryFiles: () => void files.refetch(),
            }),
            fileState: !fileScope ? { status: "unbound" } : query === null || files.isPending ? { status: "loading" } :
              files.isError ? { status: "error", message: files.error.message } : files.data.items.length ? { status: "ready", items: files.data.items } : { status: "empty" },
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
            className="h-auto max-w-full flex-wrap [&_[role=radio]]:min-h-6 [&_.truncate]:whitespace-normal"
            options={[{ value: "queue", label: t("delegationQueue") }, { value: "steer", disabled: stale || !!references.length,
              label: stale ? t("delegationSteerExpired") : t("delegationSteer") }]} />}
          primary={{ mode: locked || stale || needsTargetReselection || invalidSwitchedSelection || !draftText.trim() ? "blocked" : mode,
            ...(stale
              ? { blockedReason: t("delegationSteerExpired") }
              : (needsTargetReselection || invalidSwitchedSelection) && unavailableReason
                ? { blockedReason: unavailableReason }
                : {}),
            canSteer: !!steerRunId && !references.length }}
          context={{
            project, projects: project ? [project] : [], projectsRead: true, selectedProjectId: project?.id ?? null,
            slots: [], slotsLoading: false, selectedSlotId: null, contextDisabled: true, sending: false,
            mode: permission, supported: [permission], allowed: [permission],
            onProject: () => {}, onSlot: () => {}, onMode: () => {},
          }}
        /></>}
    />
  );
}
