import { MaterialPortal } from "@/components/ui/material-portal";
import { useBreakpoint } from "./use-overlay-focus";
import { useRightPanelStore } from "@/stores/right-panel-store";
import { ReviewOutlet } from "@/lib/review-slots";
import { createPortal } from "react-dom";
import { useContext, useImperativeHandle } from "react";
import type { DelegationMemberSummary, DelegationResultView, DelegationSummary, MemberFollowUpPolicy, MemberFollowUpPolicyRequest, MemberFollowUpReceipt, ModelSelection, Project, QueueAction, ServerProvider } from "@workloom/contracts";
import { Popover } from "@base-ui/react/popover";
import { Badge, StatusDot } from "@/components/ui/badge";
import { popoverSurfaceClass } from "@/components/ui/popover-surface";
import { ArrowLeft, ChevronRight, History, Users, X } from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { TurnActionMenu, type TurnArtifactItem } from "@/features/thread/turn-reading-layout";
import { type AnswerDrafts, RuntimeRequestDock, RuntimeRequestView } from "@/features/thread/runtime-request-card";
import type { MemberActions, MemberView } from "@/features/thread/delegation-member";
import { computeMemberIdentityMeta, taskSourceLabel, representativeTaskForMember, resolveSelectedMember } from "@/features/thread/member-projection";
import { memberTaskIdentity } from "./member-task-reading";
import { type DelegationRequests, isDelegationActive, resolveDelegationDisplayState } from "@/lib/delegation-format";
import { SelectedCrewCard, type SelectedCrewCardProps } from "./selected-crew-card";
import { MemberFollowUpPane, useMemberSubmissions } from "./member-follow-up-pane";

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
  externalRoster?: React.Ref<(childThreadId: string) => void>;
  members?: readonly DelegationMemberSummary[] | undefined;
  results?: Readonly<Record<string, DelegationResultView>>;
  conversations?: Readonly<Record<string, MemberView>>;
  cancellingIds?: ReadonlySet<string>;
  requests?: DelegationRequests;
  initialTask?: string | undefined;
  actionError?: React.ReactNode;
  memberSelectionUnresolved?: boolean;
  decisionSurface?: {
    dock: (task?: DelegationSummary, excluded?: DelegationSummary) => React.ReactNode;
    state: (task: DelegationSummary) => string | undefined;
    detail: (task: DelegationSummary, inspect: (id: string) => void, sourceLabel: string) => React.ReactNode;
    artifacts?: ((task: DelegationSummary, sourceLabel: string) => readonly TurnArtifactItem[]) | undefined;
  };
  titleInBar?: boolean | undefined;
  headerActionSlot?: HTMLElement | null | undefined;
  showHeader?: boolean | undefined;
  fullViewport?: boolean | undefined;
  renderParent: (dock: React.ReactNode, inspect: (id: string) => void) => React.ReactNode;
  onMemberChange?: (id: string | undefined) => void;
  parentRevision?: number | string | undefined;
  onPreviewFollowUpPolicy?: ((childThreadId: string, body: MemberFollowUpPolicyRequest, signal: AbortSignal) => Promise<MemberFollowUpPolicy>) | undefined;
  onReadFollowUpReceipt?: ((childThreadId: string, commandId: string, signal?: AbortSignal) => Promise<MemberFollowUpReceipt>) | undefined;
  onFollowUp?: MemberActions["onFollowUp"] | undefined;
  onResume?: MemberActions["onResume"] | undefined;
  onQueueAction?: ((thread: string, inputId: string, action: QueueAction) => Promise<boolean>) | undefined;
  onCancelMember?: ((id: string) => Promise<void>) | undefined;
  onInterrupt?: MemberActions["onInterrupt"] | undefined;
  onRespond?: MemberActions["onRespond"] | undefined;
  onRetry?: MemberActions["onRetry"] | undefined;
  board?: { entry: (compact: boolean) => React.ReactNode; panel: React.ReactNode; close: () => void };
  historyControl?: { count: number; content: React.ReactNode } | undefined;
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
  const submissions = useMemberSubmissions();
  const [selectionDrafts, setSelectionDrafts] = useState<Record<string, ModelSelection | undefined>>({});
  const [returnFile, setReturnFile] = useState<{ task: string; runId: string; path: string }>();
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
  const active = list.filter(member => isDelegationActive(member.latestStatus) ||
    member.tasks.some(task => isDelegationActive(task.status)));
  const activeIds = new Set(active.map(member => member.childThreadId));
  const history = list.filter(member => !activeIds.has(member.childThreadId));
  const pending = selected && narrow ? requests.filter(item => item.task.childThreadId === selected.childThreadId) : requests;
  const [answers, setAnswers] = useState(() => new Map<string, AnswerDrafts>());
  const requestKey = ({ task, request }: DelegationRequests[number]) =>
    JSON.stringify([task.childThreadId, request.attemptId, request.id]);
  if (answers.size && [...answers.keys()].some(key => !requests.some(item => requestKey(item) === key))) {
    setAnswers(new Map([...answers].filter(([key]) => requests.some(item => requestKey(item) === key))));
  }
  const dock = props.decisionSurface ? props.decisionSurface.dock(undefined, showingMember ? selected : undefined) : pending.length > 0 && <RuntimeRequestDock ref={inbox}>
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
  const internalRoster = !props.externalRoster && list.length > 0;
  const floating = !target && !rosterHidden && !narrow && !showingMember && !reading && (internalRoster || hasConfirmedCrew || !!board);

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

  useImperativeHandle(props.externalRoster, () => switchTo);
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
  const waiting = new Set(requests.map(item => item.task.childThreadId));
  const runningCount = active.filter(member => !waiting.has(member.childThreadId)).length;
  const failedCount = history.filter(member => member.latestStatus === "failed").length;
  const picker = !floating && internalRoster && <Popover.Root open={expanded} onOpenChange={setExpanded}>
    <Popover.Trigger data-member-picker="" render={<Button size="sm" />}>
      <Users aria-hidden="true" />{t("delegationListHeading")} · {list.length}
      {runningCount > 0 && <span className="hidden text-secondary sm:inline">{t("memberRunning", { count: runningCount })}</span>}
      {waiting.size > 0 && <span className="text-amber">{t("delegationPending", { count: waiting.size })}</span>}
      {failedCount > 0 && <span className="hidden text-danger sm:inline">{t("memberFailures", { count: failedCount })}</span>}
    </Popover.Trigger>
    <MaterialPortal as={Popover.Portal}>
      <Popover.Positioner align="end" sideOffset={6} collisionPadding={12} className="z-30">
        <Popover.Popup className={popoverSurfaceClass("max-h-[65dvh] w-[280px] max-w-[calc(100vw-24px)] overflow-y-auto [scrollbar-width:none] rounded-2xl")}>
          {membersCard}
        </Popover.Popup>
      </Popover.Positioner>
    </MaterialPortal>
  </Popover.Root>;

  const setMemberThread = review?.setMemberThread;
  const memberThread = outlet && !activeMemberTab ? target?.threadKey : undefined;
  useLayoutEffect(() => {
    if (!memberThread || !setMemberThread) return;
    setMemberThread(memberThread);
    return () => setMemberThread(null);
  }, [memberThread, setMemberThread]);
  useLayoutEffect(() => {
    if (outlet && activeMemberTab?.id) heading.current?.focus({ preventScroll: true });
  }, [outlet, activeMemberTab?.id]);
  const [headerSlot, setHeaderSlot] = useState<HTMLDivElement | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const historyTrigger = useRef<HTMLButtonElement>(null);
  const hasHistory = Boolean(props.historyControl && props.historyControl.count > 0);
  const historyMenu = hasHistory && props.historyControl && (
    <TurnActionMenu
      triggerRef={historyTrigger}
      ariaLabel={t("sessionMoreActions")}
      align="end"
      dataTriggerAttr="data-session-more-trigger"
      items={[
        {
          id: "session-history",
          label: `${t("sessionHistoryTitle")} · ${props.historyControl.count}`,
          icon: <History className="size-3.5 text-secondary" aria-hidden="true" />,
          onSelect: () => setHistoryOpen(true),
        },
      ]}
    />
  );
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
      {outlet && selectedIdentity && <header className="flex min-h-10 shrink-0 items-center gap-1 border-b border-hairline px-2">
        <Button size="iconSm" data-member-back="" aria-label={t("delegationBack")} onClick={() => switchTo()}><ArrowLeft /></Button>
        <h2 data-member-return="" data-overlay-initial-focus="" ref={heading} tabIndex={-1} data-i18n-preserve
          className="min-w-0 flex-1 truncate text-sm font-medium" title={selectedIdentity.title}>{selectedIdentity.title}</h2>
        <div ref={setHeaderSlot} className="flex items-center gap-1" />
      </header>}
      {selected && props.actionError}
      {selected && selectedIdentity && (
        <MemberFollowUpPane
          submissions={submissions}
          evidence={props.decisionSurface?.detail(selected, switchTo, selectedIdentity.title)}
          deliverableArtifacts={props.decisionSurface?.artifacts?.(selected, selectedIdentity.title)}
          project={props.project}
          providers={props.providers}
          results={results}
          conversations={conversations}
          requests={requests}
          selected={selected}
          selectedMember={selectedMember}
          dock={props.decisionSurface ? props.decisionSurface.dock(selected) : narrow && dock}
          onQueueAction={props.onQueueAction}
          onCancelMember={props.onCancelMember}
          onBack={() => switchTo()}
          returnFile={returnFile?.task === selected.id ? returnFile : undefined}
          onSource={activeMemberTab && target ? (runId, path, line) => {
            setReturnFile({ task: selected.id, runId, path });
            useRightPanelStore.getState().openFileTab(target.threadKey, path, line, selected.childThreadId,
              { originRunId: runId, originTabId: activeMemberTab.id, staticPreview: true });
          } : undefined}
          onReturnFile={() => setReturnFile(undefined)}
          switchedSelection={selectionDrafts[selected.childThreadId]}
          onSelection={value => setSelectionDrafts(previous => ({ ...previous, [selected.childThreadId]: value }))}
          headerSlot={headerSlot}
          parentRevision={props.parentRevision}
          onPreviewFollowUpPolicy={props.onPreviewFollowUpPolicy}
          onReadFollowUpReceipt={props.onReadFollowUpReceipt}
          onFollowUp={props.onFollowUp}
          onResume={props.onResume}
          onInterrupt={props.onInterrupt}
          onRetry={props.onRetry}
        />
      )}
    </section>
  );
  return <>
  {props.headerActionSlot && historyMenu && createPortal(historyMenu, props.headerActionSlot)}
  <div ref={container} inert={historyOpen} className={`workspace-clear relative flex min-w-0 overflow-hidden bg-surface text-primary ${props.fullViewport ? "h-dvh" : "h-full"}`}>
    {props.showHeader && !props.titleInBar && narrow && (showingMember || reading) && <h1 className="sr-only">{title}</h1>}
    <section ref={parent} onClickCapture={props.decisionSurface ? event => {
      if (!showingMember && event.target instanceof Element) decisionOrigin.current = event.target.closest("button");
    } : undefined} tabIndex={-1} aria-label={title} className={((showingMember && !outlet) || reading) && narrow ? "hidden" : "flex min-w-0 flex-1 flex-col"}>
      {(props.showHeader || (board && (narrow || !floating)) || list.length > 0 && ((narrow && internalRoster) || reading || (showingMember && !!outlet) || (showingMember && !props.titleInBar) || (!props.decisionSurface && !!pending.length))) && <header className="workspace-clear flex min-h-10 shrink-0 items-center justify-end gap-1 border-b border-hairline bg-canvas px-3 py-1">
        {!props.titleInBar && <h1 ref={!showingMember ? heading : null} tabIndex={-1} data-i18n-preserve className="min-w-0 flex-1 truncate px-1 text-sm font-medium">{title}</h1>}
        {(!showingMember || !narrow) && pendingButton}
        {(narrow || !floating) && board && board.entry(true)}
        {props.decisionSurface && !narrow && !showingMember && internalRoster && !board && !hasConfirmedCrew ?
          <Button size="sm" data-member-picker="" aria-expanded={!rosterHidden} onClick={() => hideRoster(!rosterHidden)}>
            <Users aria-hidden />{t("delegationListHeading")} · {list.length}
          </Button> : (!showingMember || outlet) && !floating && picker}
        {!props.headerActionSlot && historyMenu}
      </header>}
      <div className={floating ? "relative flex min-h-0 flex-1 flex-col pr-[304px]" : "flex min-h-0 flex-1 flex-col"}>
        {!showingMember && props.actionError}
        {narrow && !showingMember && hasConfirmedCrew && props.selectedCrew && (
          <SelectedCrewCard compact {...props.selectedCrew} />
        )}
        {props.renderParent((!showingMember || !narrow) && dock, switchTo)}
        {floating && <aside className="workspace-popup absolute right-3 top-3 z-20 max-h-[calc(100%-24px)] w-[280px] overflow-y-auto [scrollbar-width:none] rounded-2xl border border-hairline bg-surface">
          {hasConfirmedCrew && props.selectedCrew && <SelectedCrewCard {...props.selectedCrew} />}
          {board && board.entry(false)}
          {internalRoster && membersCard}
        </aside>}
      </div>
    </section>
    {reading && <div className={narrow ? "min-w-0 flex-1" : "w-[42%] max-w-[620px] shrink-0 border-l border-hairline"}>{reading}</div>}
    {outlet ? createPortal(memberPane, outlet) : memberPane}
  </div>
  {hasHistory && props.historyControl && (
    <Dialog open={historyOpen} onOpenChange={setHistoryOpen} title={t("sessionHistoryTitle")}
      description={t("sessionHistoryHint")} size="md"
      finalFocus={() => historyTrigger.current?.isConnected ? historyTrigger.current : true}>
      {props.historyControl.content}
    </Dialog>
  )}
  </>;
}
