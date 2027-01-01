import { MemberNotices, useMemberNotices } from "./member-notice";
import { useProjectLabels } from "./project-read-label";
import { MessageEntries } from "./message-entry";
import { ThreadStreamDisconnected } from "./use-thread-stream";
import { isThreadNotFound, isWorkspaceUnavailable } from "./thread-failure";
import { ThreadAccessRecheckError } from "./api";
import { ConversationReadFeedback } from "./conversation-read-feedback";
import { CopyThreadReference } from "./thread-reference";
import { ThreadLifecycleAction } from "./thread-lifecycle-action";
import { ConversationMotionSuppressed } from "./composer-primary-action";
import { usePanelNavigationSuppression } from "@/components/ui/motion";
import { memo, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { useQueries } from "@tanstack/react-query";
import { History } from "lucide-react";
import { apiQuery } from "@/api/orpc-client";
import type { JSONContent } from "@tiptap/core";
import type { CitationFragment, ModelSelection, Project, RuntimeMode, RuntimeRequestDecisionRecord, ServerProvider } from "@workloom/contracts";
import { CitationRuntimeContext } from "./citation-context";
import { extractPromptFragments } from "./composer-ergonomics";
import type { ComposerFocusHandle } from "./tiptap-composer";
import { useThreadCitations, type CitationNavigationCommand } from "./use-thread-citations";
import { DelegationContext } from "./delegation-context";
import { createPortal } from "react-dom";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { TurnActionMenu } from "./turn-reading-layout";
import { TranscriptReader } from "./transcript-reader";
import { ConversationPane } from "@/features/thread/conversation/ConversationPane";
import { PendingInstanceSwitchDivider } from "./selection-divider";
import { DecisionReceiptHistory } from "./decision-receipt-history";
import {
  type DecisionReceiptItem,
  decisionKey,
  filterActivePendingRequests,
  mergeDecisionRecords,
} from "./decision-receipt-lifecycle";
import { DecisionReceiptRow, RuntimeRequestCard, RuntimeRequestDock } from "./runtime-request-card";
import { AdmissionBubble } from "./launch-admission-view";
import { QueueTray } from "./queue-tray";
import { DraftSaveWarning, LeaveRecovery, OtherDrafts, RewindNoticeBar } from "./recovery-exit";
import { FrozenTarget } from "./project-input";
import { InspectionAction } from "./run-inspection";
import { LiveRunInspection } from "./live-run-inspection";
import { ConnectedComposer, type ConnectedComposerExecution } from "./composer";
import { facts } from "./run-evidence";
import { settleReviewedCommand, type CrewMixSelection } from "./draft-store";
import { WorkspaceRecovery } from "./workspace-recovery";
import { toQueueTrayItems, usableSlot } from "./composer-options";
import { isAccessDenied } from "@/api/member-access";
import { ThreadFailureMessage } from "./thread-failure-message";
import { useConversationController } from "./use-conversation-controller";

// Releasing entrance suppression after paint should only update the article and primary action.
function ConversationMotion({ navigationKey, promoted, children }: { navigationKey: string; promoted: boolean; children: ReactNode }) {
  const suppressed = usePanelNavigationSuppression(navigationKey) && !promoted;
  return <article data-motion-suppressed={suppressed ? "true" : undefined} className="group/conversation flex h-full min-h-0 min-w-0 flex-col">
    <ConversationMotionSuppressed.Provider value={suppressed}>{children}</ConversationMotionSuppressed.Provider>
  </article>;
}

export interface ConversationExecutionContext {
  readonly active: boolean;
  readonly isDraft: boolean;
  readonly isEditing: boolean;
  readonly isPending: boolean;
  readonly hasPresetBaseline: boolean;
  readonly targetCwdReady: boolean;
  readonly project: Project | undefined;
  readonly projects: readonly Project[];
  readonly providers: readonly ServerProvider[];
  readonly targetCwd: string;
  readonly selection: ModelSelection | undefined;
  readonly baselineSelection: ModelSelection | undefined;
  readonly mode: RuntimeMode;
  readonly baselineMode: RuntimeMode;
  readonly mainPresetId: string | null;
  readonly crewMix: CrewMixSelection;
  readonly prompt: string;
  readonly chipDoc: JSONContent | undefined;
  readonly setMainPresetId: (presetId: string | null, presetSelection?: ModelSelection, presetRuntimeMode?: RuntimeMode) => void;
  readonly setCrewMix: (next: CrewMixSelection) => void;
  readonly setPrompt: (text: string, doc?: JSONContent) => void;
  readonly undoOverride: (presetSelection?: ModelSelection, presetRuntimeMode?: RuntimeMode) => void;
}

type ConversationProps = Parameters<typeof useConversationController>[0] & {
  promoted?: boolean;
  useExecution?: ((ctx: ConversationExecutionContext | null) => ConnectedComposerExecution | undefined) | undefined;
};

function DecisionDock() {
  return useContext(DelegationContext)?.dock;
}

export function Conversation(props: ConversationProps) {
  const delegation = useContext(DelegationContext);
  return <ConversationBody {...props} tasks={delegation?.items} managesDecisions={delegation?.managesDecisions} />;
}

// A member stream update may change the dock without changing the parent controller's inputs.
const ConversationBody = memo(function ConversationBody({ tasks, managesDecisions, ...props }: ConversationProps & {
  tasks: NonNullable<React.ContextType<typeof DelegationContext>>["items"] | undefined;
  managesDecisions: boolean | undefined;
}) {
  const { layout, transcript, composer, queue } = useConversationController(props);
  const { missing, t, tErr, error, projectsFailed, renderReconnectError, navigationKey, localDraft, thread, lifecycleTarget, isSettled, settling, pending, settleBlocked, changeLifecycle, project, fallbackProject, contextDisabled, selectProject } = layout;
  const { id, onForked, prompt, retryTurn, providers, notices, live, snapshot, isStopping, pendingMessage, requests, requestsReady, refresh, lastContextRun } = transcript;
  const { mainPresetId, hasPresetBaseline, setMainPresetId, crewMix, setCrewMix, baselineSelection, baselineMode, undoOverride, selection, branchControl, selectSlot, slotInvalid, workspaceProbeFailed, edit, attachments, changeAttachments, projectsRead, binding, projects, slots, slotsRead, bind, providersLoading, setMode, setSelection, setPrompt, promptHistory, olderPrompts, action, cancelEdit, sending, send, failure, composerHint, staleEdit, draft, notice, worktreeIssue, mode, supported, allowed } = composer;
  const { queued, ctx, steerReady, stopping, cooldown, activeRun, mutate, editQueued } = queue;
  const noticesView = useMemberNotices(snapshot?.inputs, tasks ?? snapshot?.delegations?.items,
    thread?.queueState === "active" && queued.length === 1 ? queued[0] : undefined);
  const composerEditorRef = useRef<ComposerFocusHandle | null>(null);
  const citationJumpRef = useRef<((cmd: CitationNavigationCommand) => void) | null>(null);
  const draftCitations = useMemo(
    () => extractPromptFragments(composer.chipDoc).filter((f): f is CitationFragment => f.kind === "citation"),
    [composer.chipDoc],
  );
  const sentCitations = useMemo(
    () => (snapshot?.inputs ?? []).flatMap(input =>
      input.sourceKind === "user"
        ? (input.promptFragments ?? []).filter((f): f is CitationFragment => f.kind === "citation")
        : [],
    ),
    [snapshot?.inputs],
  );
  const citations = useThreadCitations({
    threadId: id,
    citationSupported: composer.citationSupported,
    readOnly: Boolean(thread?.archivedAt || thread?.readOnly || localDraft),
    draftCitations,
    sentCitations,
    onJumpToSource: req => citationJumpRef.current?.(req),
  });
  const chosenSlot = slots.find(slot => slot.id === binding?.worktreeId);
  const targetCwd = binding?.worktreeId ? (chosenSlot?.checkoutPath ?? "") : binding?.projectId ? (project?.workspaceRoot ?? "") : "";
  const targetCwdReady = !binding?.projectId || !!targetCwd;
  const isRootThread = !thread?.parentThreadId && !thread?.readOnly;
  const executionContext: ConversationExecutionContext | null = isRootThread && !thread?.archivedAt
    ? {
      active: props.model.active,
      isDraft: Boolean(localDraft),
      isEditing: Boolean(edit),
      isPending: Boolean(localDraft?.pending),
      hasPresetBaseline: hasPresetBaseline && !composer.policyState,
      targetCwdReady,
      project,
      projects,
      providers,
      targetCwd,
      selection,
      baselineSelection,
      mode,
      baselineMode,
      mainPresetId,
      crewMix,
      prompt,
      chipDoc: composer.chipDoc,
      setMainPresetId,
      setCrewMix,
      setPrompt,
      undoOverride,
    }
    : null;
  const execution = props.useExecution?.(executionContext);
  const recoverable = !localDraft && isRootThread && !!thread && !thread.archivedAt && !edit &&
    (!contextDisabled || pending === "bind");
  const [chooserThread, setChooserThread] = useState<string>();
  const chooserOpen = !!id && chooserThread === id;
  const { labels } = useProjectLabels(projects);
  const availableProjects = projects.filter(item => item.status === "active");
  const roots = useQueries({ queries: chooserOpen && recoverable ? availableProjects.map(item =>
    apiQuery.projects.gitOverview.queryOptions({ input: { params: { projectId: item.id } }, retry: false })) : [] });
  const targets = recoverable ? availableProjects.flatMap((item, index) => {
    const root = roots[index];
    return [
      ...(root?.isSuccess ? [{ id: JSON.stringify([item.id, null]), project: labels.get(item.id)!, path: item.workspaceRoot,
        branch: root.data.branch, binding: { projectId: item.id, worktreeId: null } }] : []),
      ...(item.id === project?.id && slotsRead.isSuccess ? slots.filter(slot => usableSlot(slot, item)).map(slot => ({
        id: JSON.stringify([item.id, slot.id]), project: labels.get(item.id)!, path: slot.checkoutPath, branch: slot.git?.branch ?? null,
        binding: { projectId: item.id, worktreeId: slot.id },
      })) : []),
    ];
  }) : [];
  const rejectedId = failure?.params?.referenceId;
  const unavailable = composer.chipDoc?.content?.some(block => block.content?.some(node => node.attrs?.kind === "thread" && node.attrs?.status === "unavailable"));
  const retryMatch = failure?.kind === "sendUnconfirmed" && failure.commandId
    ? Object.entries(draft.pendingRetries ?? {}).find(([, cmd]) => cmd.commandId === failure.commandId)
    : undefined;
  const retryRecovery = retryMatch ? { inputId: retryMatch[0], command: retryMatch[1] } : undefined;
  const resolved = failure?.kind === "sendUnconfirmed" && failure.commandId !== draft.pendingCommand?.commandId && !retryRecovery;
  const bindingFailure = failure?.kind === "bindContext" && chooserOpen && recoverable;
  const failedRoots = roots.filter(root => root.isError && !isWorkspaceUnavailable(root.error));
  const slotsFailed = !!project && slotsRead.isError && !isWorkspaceUnavailable(slotsRead.error);
  const sameWorkspaceSendFailure = slotInvalid && failure?.kind === "sendRejected" && failure.code === "Runtime:WorktreeUnavailable";
  const message = resolved || bindingFailure || sameWorkspaceSendFailure ? composerHint : rejectedId || unavailable ? t("referenceWarning") : failure ? <ThreadFailureMessage failure={failure} /> : composerHint;
  const commandId = resolved || sameWorkspaceSendFailure || failure?.params?.inspection === "unavailable" ? undefined : failure?.commandId ?? (!sending && (localDraft?.pending?.commandId ?? (!failure && draft.pendingCommand?.commandId)));
  const otherDrafts = (localDraft ?? draft).savedDrafts;
  const original = localDraft?.pending ?? draft.pendingCommand;
  const recoveryId = original?.commandId ?? composer.recoveryId;
  const saving = localDraft ? sending : pending === "send";
  const composerMessage = recoveryId && saving ? <output>{t("laStateSaving")}</output> : recoveryId ? <>
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-secondary">
      <output>{t("inputUnknown")}</output>
      <InspectionAction target={{ by: "command", id: recoveryId }} caption={t("inputCheck")} />
      <details className="min-w-0">
        <summary className="cursor-pointer text-primary">{t("inputRecovery")}</summary>
        {original && <>
          <p className="max-h-24 overflow-auto whitespace-pre-wrap break-all" data-i18n-preserve>{original.prompt}</p>
          <FrozenTarget selection={original.selection} mode={original.policy?.runtimeMode} attachments={original.attachments} />
        </>}
        {composer.recoveryId && <p data-i18n-preserve>{t("inputOriginalTarget")} · {draft.pendingBinding
          ? draft.pendingBinding.projectId === null ? t("noProject")
            : [labels.get(draft.pendingBinding.projectId) ?? draft.pendingBinding.projectId,
              slots.find(item => item.id === draft.pendingBinding?.worktreeId)?.checkoutPath ?? draft.pendingBinding.worktreeId ?? t("mainDirectory")].join(" / ")
          : t("inputMissingBinding")}</p>}
        {composer.bindingBlocked || composer.unverified === recoveryId
          ? <output className="block text-amber">{t("inputBindingBlocked")}</output> : <p>{t("inputFrozen")}</p>}
        {original && !composer.bindingBlocked && <Button size="sm" disabled={composer.sendBlocked || !!edit || stopping} onClick={() => void send(false)}>{t("inputReplay")}</Button>}
        <LeaveRecovery key={recoveryId} threadId={id} draftId={localDraft?.id} commandId={recoveryId} disabled={!!pending || !!edit}
          onDiscarded={() => composer.clearCommandFailure(recoveryId)} />
      </details>
    </div>
  </> : retryRecovery ? <>
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-secondary">
      <output>{t("inputUnknown")}</output>
      <InspectionAction target={{ by: "command", id: retryRecovery.command.commandId }} caption={t("inputCheck")} />
      <details className="min-w-0">
        <summary className="cursor-pointer text-primary">{t("inputRecovery")}</summary>
        <p className="max-h-24 overflow-auto whitespace-pre-wrap break-all" data-i18n-preserve>{retryRecovery.command.prompt}</p>
        <FrozenTarget selection={retryRecovery.command.selection} mode={retryRecovery.command.policy?.runtimeMode} attachments={retryRecovery.command.attachments} />
        <p>{t("inputFrozen")}</p>
        <LeaveRecovery key={retryRecovery.command.commandId} threadId={id} draftId={undefined}
          retryInputId={retryRecovery.inputId} commandId={retryRecovery.command.commandId}
          disabled={!!pending || !!edit} onDiscarded={() => composer.clearCommandFailure(retryRecovery.command.commandId)} />
      </details>
    </div>
  </> : commandId && (failure?.kind === "sendRejected" || failure?.kind === "promoteRejected") ? <>
    <div className="flex flex-wrap items-center gap-x-3">
      <output className="text-amber">{tErr(failure.kind)}</output>
      <InspectionAction target={{ by: "command", id: commandId }} caption={t("inputCheck")} />
      <details><summary className="cursor-pointer">{t("inspectInspect")}</summary>{message}</details>
    </div>
  </> : commandId ? <>
    <Banner tone="danger"><div className="flex items-center justify-between gap-2">
      <div className="min-w-0">{message || t("inspectReceipt")}</div>
      <InspectionAction target={{ by: "command", id: commandId }} />
    </div></Banner>
  </> : message;
  const [localDecisions, setLocalDecisions] = useState<{ threadId: string; items: Map<string, RuntimeRequestDecisionRecord> } | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const historyTrigger = useRef<HTMLButtonElement>(null);
  const currentLocalDecisions = id && localDecisions?.threadId === id ? localDecisions.items : undefined;
  const mergedDecisions = id && (snapshot?.requestDecisions?.length || currentLocalDecisions?.size)
    ? mergeDecisionRecords(id, snapshot?.requestDecisions, currentLocalDecisions)
    : undefined;
  const activeRequests = id ? filterActivePendingRequests(requests, snapshot?.requestReviews, mergedDecisions) : requests;
  const historyItems: DecisionReceiptItem[] = id && mergedDecisions?.length
    ? mergedDecisions.map(decision => ({
      key: decisionKey(id, decision.attemptId, decision.requestId),
      requestId: decision.requestId,
      sourceLabel: t("decisionSourceMain"),
      sourceKind: "main",
      outcome: decision.outcome,
      promptSummary: decision.promptSummary,
    }))
    : [];
  const standaloneHistory = !managesDecisions && historyItems.length > 0;
  const historyMenu = standaloneHistory && (
    <TurnActionMenu
      triggerRef={historyTrigger}
      ariaLabel={t("sessionMoreActions")}
      align="end"
      dataTriggerAttr="data-session-more-trigger"
      items={[
        {
          id: "session-history",
          label: `${t("sessionHistoryTitle")} · ${historyItems.length}`,
          icon: <History className="size-3.5 text-secondary" aria-hidden="true" />,
          onSelect: () => setHistoryOpen(true),
        },
      ]}
    />
  );
  const hostOffline = !!props.model.hostOffline;
  const denied = isAccessDenied(error?.cause) || isThreadNotFound(error?.cause);
  const offline = hostOffline || (!!error && !denied);
  const banners = (error || projectsFailed || hostOffline) ? (
    <>
      {denied ? <ConversationReadFeedback state={{ kind: "revoked" }} />
        : hostOffline ? <Banner role="alert" tone="amber">{tErr("reconnect")}</Banner>
        : error && !(error.cause instanceof ThreadStreamDisconnected) && (!snapshot || error.cause instanceof ThreadAccessRecheckError)
          ? <ConversationReadFeedback state={isAccessDenied(error.cause) ? { kind: "revoked" } : {
            kind: "failed", stage: error.cause instanceof ThreadAccessRecheckError ? "access" : "snapshot", retry: () => refresh(true),
          }} />
          : error && <Banner role="alert" tone="amber">{renderReconnectError ? renderReconnectError(error.cause) : tErr("reconnect")}</Banner>}
      {!hostOffline && projectsFailed && <Banner role="alert" tone="amber">{t("projectsReadFailed")}</Banner>}
    </>
  ) : null;

  if (missing) return <div className="p-4"><Banner role="alert" tone="amber">{tErr("codeThreadNotFound")}</Banner></div>;
  const waiting = draft.acceptedInput && !snapshot?.inputs?.some(item => item.id === draft.acceptedInput?.id) &&
    !snapshot?.runs.some(run => run.inputId === draft.acceptedInput?.id) ? draft.acceptedInput : undefined;
  const head = queued[0];
  const failedHead = !edit && !thread?.archivedAt && (!thread?.readOnly || thread.canFollowUp) && thread?.queueState === "paused" && thread.queuePauseReason === "preflight_failed" &&
    head?.sourceKind === "user" && !head.targetRunId && head.lastPreflightError ? head : undefined;
  const queueBusy = !!pending || stopping || cooldown || !!activeRequests.length;
  const tray = thread && <>
    {failedHead && (
      <div className="mb-2 space-y-1.5" data-admission-state="not_executed">
        <AdmissionBubble prompt={failedHead.prompt} attachmentNames={failedHead.attachments.map(file => file.name)} />
        <div className="ml-auto max-w-[96%] space-y-2 rounded-lg border border-danger/30 bg-surface px-3 py-2.5 text-meta sm:max-w-[82%]">
          <div role="alert" className="text-danger [overflow-wrap:anywhere]">
            {t("laStateNotExecuted")} · {failedHead.lastPreflightError?.message}
          </div>
          <p>{t("laDescNotExecuted")}</p>
          <div className="flex flex-wrap items-center gap-1.5">
            <InspectionAction target={{ by: "input", id: failedHead.id }} caption={t("laActionDetails")} />
            <Button size="xs" variant="ink" disabled={queueBusy} onClick={() => {
              void mutate(failedHead.id, { kind: "retry" });
              document.getElementById("message-input")?.focus();
            }}>{t("laActionRetry")}</Button>
            <Button size="xs" variant="outline" disabled={queueBusy} onClick={() => editQueued(failedHead.id)}>{t("laActionRevise")}</Button>
            <Button size="xs" variant="danger" disabled={queueBusy} onClick={() => void mutate(failedHead.id, { kind: "cancel" })}>{t("laActionCancel")}</Button>
          </div>
        </div>
      </div>
    )}
    <QueueTray wrapPromptOnMobile resumeKey={queue.resumeKey} items={toQueueTrayItems(failedHead ? queued.slice(1) : queued, ctx, t, tasks ?? snapshot?.delegations?.items)} queueState={thread.queueState} queuePauseReason={thread.queuePauseReason} canSteer={steerReady}
              renderDetails={inputId => <InspectionAction target={{ by: "input", id: inputId }} />}
              busy={queueBusy} editingInputId={edit?.inputId}
              heldRun={!!queue.held}
              onResumeQueue={queue.resumeQueue}
              onPromoteToSteer={key => void mutate(key, { kind: "promote_to_steer" })}
              onEdit={editQueued}
              onCancelEdit={cancelEdit}
              onReorder={(key, position) => void mutate(key, { kind: "reorder", position: failedHead ? position + 1 : position })}
              onCancel={key => void mutate(key, { kind: "cancel" })} />
  </>;
  return (
    <LiveRunInspection review={(target, page) => {
      if (!id || target.by !== "command" || draft.pendingCommand?.commandId !== target.id || sending) return;
      const unresolved = { message: t("inputReviewUnknown") };
      if (!page || error || snapshot?.thread.id !== id) return unresolved;
      const command = facts(page, "command").find(row => row.command_id === target.id);
      if (!command?.input_id || facts(page, "rejection").length) return unresolved;
      // Command facts omit the owner. Join the input to this thread's authorized snapshot.
      const input = snapshot.inputs?.find(item => item.threadId === id && item.id === command.input_id);
      const fact = facts(page, "input").find(row => row.id === command.input_id);
      if (!input || !fact || fact.status !== input.status || fact.delivery_mode !== input.deliveryMode) return unresolved;
      const queued = input.status === "queued" && fact.delivery === "queued" && !input.targetRunId;
      const delivered = input.status === "dispatched" && fact.delivery === "delivered";
      if (!queued && !delivered) return unresolved;
      return {
        message: t(queued ? "inputReviewQueued" : "inputReviewReceived"),
        onReturn: () => settleReviewedCommand(id, target.id),
      };
    }} requests={activeRequests} threadId={id ?? localDraft?.reservedThreadId}
      revision={JSON.stringify([snapshot?.throughSeq, live?.phase, activeRequests.length, !!error])}>
    <MemberNotices value={noticesView.scope}>
    <ConversationMotion navigationKey={navigationKey} promoted={!!props.promoted}>
      {!localDraft && !props.model.titleInBar && <h1 className="sr-only">{thread?.title ?? t("untitled")}</h1>}
      {thread && (!isRootThread || thread.archivedAt) && (
        <CopyThreadReference thread={thread} projectName={project?.name} />
      )}
      {thread && !thread.archivedAt && lifecycleTarget && createPortal(
        <>
          <ThreadLifecycleAction title={thread.title} settled={isSettled} disabled={settling || !!pending || !!error}
            blocked={settleBlocked} onChange={() => void changeLifecycle()} />
          {historyMenu}
        </>,
        lifecycleTarget,
      )}
      {thread && !thread.archivedAt && isSettled && (
        <div className="shrink-0 border-b border-hairline px-4 py-1 sm:px-6">
          <div className="mx-auto flex max-w-[760px] flex-wrap items-center gap-x-2 text-xs text-secondary">
            <span role="note">{t("settledAutoReopen")}</span>
          </div>
        </div>
      )}
      <div inert={historyOpen} className="flex min-h-0 min-w-0 flex-1 flex-col">
      <CitationRuntimeContext.Provider value={citations.runtime}>
      <ConversationPane
        active={Boolean(localDraft)}
        launchMessage={localDraft?.pending && (
              <div className="mb-2 max-h-[30vh] overflow-auto" data-admission-state={saving ? "saving" : "unknown_outcome"}>
                <AdmissionBubble prompt={localDraft.pending.prompt} attachmentNames={(localDraft.pending.attachments ?? []).map(file => file.name)} />
              </div>
            )}
        continuityId={localDraft ? localDraft.reservedThreadId : id}
        banners={banners}
        projectName={project && labels.get(project.id)}
        fallbackProject={!binding?.projectId && fallbackProject ? { id: fallbackProject.id, name: labels.get(fallbackProject.id)! } : undefined}
        contextDisabled={contextDisabled}
        onSelectProject={projectId => void selectProject(projectId)}
        conversation={
          <MessageEntries.Provider value={layout.entries}>
            <TranscriptReader
              outputScope={props.model.active && !denied && !offline && targetCwdReady && !thread?.archivedAt && !thread?.readOnly
                ? JSON.stringify([id, binding?.projectId, binding?.worktreeId, targetCwd, snapshot?.bindings]) : undefined}
              stopRun={activeRun?.status === "running" && !stopping && !activeRequests.length ? { id: activeRun.runId, stop: transcript.stop } : undefined} key={id} threadId={id} projectId={thread ? thread.projectId : snapshot?.thread.projectId} banners={banners} onForked={thread?.archivedAt ? undefined : onForked}
              citationViewportRef={citations.viewportRef}
              citationSupported={composer.citationSupported}
              citationReadOnly={Boolean(thread?.archivedAt || thread?.readOnly || localDraft)}
              lookupCitationBody={citations.lookupBody}
              citationJumpRef={citationJumpRef}
              onCitationJumpResult={citations.handleNavigationResult}
              onInsertCitation={(fragment, options) => composerEditorRef.current?.insertCitation?.(fragment, options) ?? false}
              onInsertPlainQuote={text => composerEditorRef.current?.insertPlainQuote?.(text) ?? false}
              citationReturnVisible={Boolean(citations.returnOrigin)}
              onCitationReturn={citations.returnToOrigin}
              citationNotice={citations.notice}
              onCitationNotice={citations.setNotice}
            onRetry={thread?.archivedAt ? undefined : retryTurn}
            resumeControl={!offline && !denied ? transcript.turnResumeControl : undefined}
            providers={providers} notices={notices} live={live} snapshot={snapshot} isStopping={isStopping} pendingMessage={pendingMessage} error={error} offline={offline} accessDenied={denied} />
          </MessageEntries.Provider>
        }
        composerLead={
          <>
            {waiting && (
              <div className="mb-2 max-h-[30vh] overflow-auto" data-admission-state="saved_waiting">
                <AdmissionBubble prompt={waiting.prompt} attachmentNames={waiting.attachmentNames} />
                <output className="block text-right text-meta text-secondary">{t("laStateSavedWaiting")}</output>
              </div>
            )}
            <DecisionDock />
            {!managesDecisions && (activeRequests.length > 0 || !!snapshot?.requestReviews?.length) && (
              <RuntimeRequestDock pendingApproval={activeRequests.some(request => request.kind === "approval")}>
                {snapshot?.requestReviews?.map(review => (
                  <DecisionReceiptRow key={id ? decisionKey(id, review.attemptId, review.requestId) : JSON.stringify([review.attemptId, review.requestId])}
                    requestId={review.requestId} sourceLabel={t("decisionSourceMain")} outcome={review.state} />
                ))}
                {activeRequests.length > 1 && (
                  <p className="px-1 text-xs font-medium text-secondary">
                    {t("decisionPendingTotal", { count: activeRequests.length })}
                  </p>
                )}
                {id && activeRequests.map(request => (
                  <RuntimeRequestCard
                    key={JSON.stringify([id, request.attemptId, request.id])}
                    threadId={id}
                    request={request}
                    sourceLabel={t("decisionSourceMain")}
                    sourceKind="main"
                    offline={offline}
                    disabled={!requestsReady}
                    refresh={refresh}
                    onResolved={decision => {
                      const key = decisionKey(id, decision.attemptId, decision.requestId);
                      setLocalDecisions(prev => {
                        const next = prev?.threadId === id ? new Map(prev.items) : new Map<string, RuntimeRequestDecisionRecord>();
                        next.set(key, decision);
                        return { threadId: id, items: next };
                      });
                    }}
                  />
                ))}
              </RuntimeRequestDock>
            )}
            <PendingInstanceSwitchDivider providers={providers} from={lastContextRun?.firstContext?.selection} to={selection} />
          </>
        }
        composer={thread?.archivedAt ? (
          <div className="flex flex-wrap items-center justify-center gap-2 text-center text-sm text-secondary">
            <span>{t("referenceArchived")} · {t("referenceReadonly")}</span>
            {isRootThread && props.model.initialThread?.archivedAt && (
              <>
                {project?.status === "archived" ? <span>{t("restoreProjectFirst")}</span> :
                <Button size="sm" variant="outline" aria-label={t("namedAction", { action: t("restoreThread"), title: thread.title })}
                  disabled={settling || !!error || !snapshot || (!!thread.projectId && !project)}
                  onClick={() => void changeLifecycle()}>
                  {t("restoreThread")}
                </Button>}
                {props.actions.onDelete && (
                  <Button size="sm" variant="danger" aria-label={t("namedAction", { action: t("deleteThreadAction"), title: thread.title })}
                    disabled={settling}
                    onClick={() => void props.actions.onDelete?.(thread)}>
                    {t("deleteThreadAction")}
                  </Button>
                )}
              </>
            )}
          </div>
        ) :
          <ConnectedComposer editorRef={composerEditorRef} draftSession={localDraft ?? (id && !edit ? draft : undefined)} previousMode={composer.previousMode} permissionMenu={composer.permissionMenu} frozenAttachments={original?.attachments} unconfirmed={!!recoveryId && !edit} allowTargetMentions={isRootThread}
            execution={execution}
            branchControl={{ ...branchControl, locked: !!thread && !localDraft && !slotInvalid }} key={edit?.inputId ?? id ?? localDraft?.reservedThreadId ?? localDraft?.id} attachments={attachments} changeAttachments={changeAttachments} projectsRead={projectsRead} projectsFailed={projectsFailed} projectsWaiting={props.model.projectsWaiting} retryProjects={() => void props.model.projectList.refetch()} thread={binding} projects={projects} project={project} slots={slots} slotsLoading={slotsRead.isPending}
            onProject={projectId => void selectProject(projectId)} onSlot={worktreeId => void selectSlot(worktreeId)}
            providers={providers} providersLoading={providersLoading} retryProviders={props.model.retryProviders} retryOptions={composer.retryOptions} selection={selection}
            onSelection={setSelection} inputLocked={!!localDraft?.pending}
            prompt={prompt} chipDoc={composer.chipDoc} rejectedId={typeof rejectedId === "string" ? rejectedId : undefined} onPrompt={setPrompt} onNativeEdit={composer.onNativeEdit}
            historyKey={id ?? localDraft?.reservedThreadId ?? localDraft?.id} promptHistory={promptHistory} olderPrompts={olderPrompts}
            action={action} tray={noticesView.slot ? createPortal(tray, noticesView.slot) : tray} contextDisabled={contextDisabled}
            sending={sending} onEscape={cancelEdit} onSubmit={send} runControl={composer.runControl}
            message={<>
              <DraftSaveWarning />
              {id && !edit && <RewindNoticeBar threadId={id} hasSavedDrafts={!!otherDrafts?.length} />}
              {composerMessage}
              {recoveryId && failure && (failure.kind === "resumeUnconfirmed" || failure.kind === "queueActionFailed" || failure.kind === "stopUnconfirmed") &&
                <ThreadFailureMessage failure={failure} />}
              {staleEdit && (draft.prompt || draft.attachments?.length) ? <output className="block">{t("editOccupied")}</output> : null}
              {notice && notice.id === id && <output className="block text-amber">{notice.text}</output>}
              {!!otherDrafts?.length && !edit && <OtherDrafts drafts={otherDrafts} draftId={localDraft?.id}
                threadId={id} disabled={!!recoveryId || !!pending || sending} />}
            </>} worktreeIssue={worktreeIssue} workspaceInvalid={!!slotInvalid}
            keepWorkspaceRecovery={workspaceProbeFailed || chooserOpen}
            recovery={recoverable && !recoveryId ? <WorkspaceRecovery targets={targets} probeFailed={workspaceProbeFailed}
              pending={pending === "bind"} onChooserChange={open => setChooserThread(open ? id : undefined)}
              targetsLoading={roots.some(root => root.isFetching) || (!!project && slotsRead.isFetching)}
              retryTargets={failedRoots.length || slotsFailed ? () => {
                for (const root of failedRoots) void root.refetch();
                if (slotsFailed) void slotsRead.refetch();
              } : undefined}
              error={bindingFailure && failure ? <ThreadFailureMessage failure={failure} /> : undefined}
              onConfirm={async choice => {
                const editor = document.getElementById("message-input");
                if (!await bind(choice.binding, true)) return false;
                requestAnimationFrame(() => { if (editor?.isConnected) editor.focus(); });
                return true;
              }} /> : undefined}
            mode={mode} policyState={composer.policyState} supported={supported} allowed={allowed} onMode={setMode} />
        }
      />
      </CitationRuntimeContext.Provider>
      </div>
      {standaloneHistory && (
        <Dialog open={historyOpen} onOpenChange={setHistoryOpen} title={t("sessionHistoryTitle")}
          description={t("sessionHistoryHint")} size="md"
          finalFocus={() => historyTrigger.current?.isConnected ? historyTrigger.current : true}>
          <DecisionReceiptHistory items={historyItems} embedded />
        </Dialog>
      )}
    </ConversationMotion>
    </MemberNotices>
    </LiveRunInspection>
  );
});
