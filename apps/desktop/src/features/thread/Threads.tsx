import { MemberNotices, useMemberNotices } from "./member-notice";
import { useProjectLabels } from "./project-read-label";
import { MessageEntries } from "./message-entry";
import { ThreadStreamDisconnected } from "./use-thread-stream";
import { History } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { TurnActionMenu } from "./turn-reading-layout";
import { formatPreflightError, isThreadNotFound, isWorkspaceUnavailable } from "./thread-failure";
import { PendingOutcome, PersistentFeedback } from "./pending-outcome";
import { DirectoryReview, useRootReviews } from "./directory-review";
import { OperationCheck } from "./operation-check";
import { ConfirmDialog, DiagnosticAction, MessageDialog } from "@/components/ui/action-dialogs";
import { dismissResume, requestResume } from "./resume-command";
import { ThreadAccessRecheckError } from "./api";
import { ConversationReadFeedback } from "./conversation-read-feedback";
import { CopyThreadReference } from "./thread-reference";
import { ThreadLifecycleAction } from "./thread-lifecycle-action";
import { ConversationMotionSuppressed } from "./composer-primary-action";
import { usePanelNavigationSuppression } from "@/components/ui/motion";
import { memo, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { useQueries } from "@tanstack/react-query";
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
import { checkTurnRetry, settleTurnRetry } from "./use-turn-retry";
import { checkSubmission, editDraft, useDraftStore, settleReviewedCommand, type CrewMixSelection } from "./draft-store";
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
  const { layout, transcript, composer, queue, checks } = useConversationController(props);
  const { missing, t, tErr, error, projectsFailed, navigationKey, localDraft, thread, lifecycleTarget, isSettled, settling, pending, settleBlocked, changeLifecycle, project, fallbackProject, contextDisabled, selectProject } = layout;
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
  const state = queue.resumeState;
  const unresolved = state && "unresolved" in state ? state.unresolved : undefined;
  const guard = state && "guard" in state ? state.guard : undefined;
  const targetChanged = state?.status === "blocked" && state.reason === "resumeTargetChanged";
  const resumePending = !!unresolved || !!guard;
  const [lastWrite, markWrite] = useState<string>();
  const writing = sending ? (recoveryId ?? (state?.status === "pending" ? id + ":" + state.request.throughSeq : undefined)) : undefined;
  if (!props.model.active && lastWrite) markWrite(undefined);
  else if (props.model.active && writing && writing !== lastWrite) markWrite(writing);
  const folderFailure = failure?.kind === "promoteRejected" &&
    (failure.code === "Runtime:WorktreeUnavailable" || failure.code === "Workspace:InvalidPath");
  const composerMessage = failure?.kind === "stopUnconfirmed" || checks.bindingCheck ? null : recoveryId ? sending ? <output>{t("inputSending")}</output> : null
    : resumePending || folderFailure || failure?.params?.reason === "unauthenticated" ? null
    : commandId && failure?.kind !== "sendRejected" && failure?.kind !== "promoteRejected" ? <Banner tone="danger">
      {message || t("inspectReceipt")} <InspectionAction target={{ by: "command", id: commandId }} />
    </Banner> : message;
  const saving = localDraft ? sending : pending === "send";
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
  const banners = (error || projectsFailed || offline) ? (
    <>
      {denied ? <ConversationReadFeedback state={{ kind: "revoked" }} />
        : hostOffline ? <PersistentFeedback title={tErr("reconnect")} retryLabel={t("inspectRetry")} retry={() => refresh(true)} />
        : error && !(error.cause instanceof ThreadStreamDisconnected) && (!snapshot || error.cause instanceof ThreadAccessRecheckError)
          ? <ConversationReadFeedback state={{
            kind: "failed", stage: error.cause instanceof ThreadAccessRecheckError ? "access" : "snapshot", retry: () => refresh(true),
          }} />
          : error && <PersistentFeedback title={tErr("reconnect")} retryLabel={t("inspectRetry")} retry={() => refresh(true)}>
            <DiagnosticAction text="SSE · reconnect" />
          </PersistentFeedback>}
      {!hostOffline && !error && projectsFailed && <Banner role="alert" tone="amber">
        {t("projectsReadFailed")} <Button size="xs" onClick={() => void props.model.projectList.refetch()}>{t("attRetry")}</Button>
      </Banner>}
    </>
  ) : null;

  const rootReview = useRootReviews(state => project && state[project.id]);
  if (missing) return <div className="p-4"><Banner role="alert" tone="amber">{tErr("codeThreadNotFound")}</Banner></div>;
  const checkTarget = props.model.active && !denied && id && snapshot?.thread.id === id ? lifecycleTarget : null;
  const waiting = draft.acceptedInput && !snapshot?.inputs?.some(item => item.id === draft.acceptedInput?.id) &&
    !snapshot?.runs.some(run => run.inputId === draft.acceptedInput?.id) ? draft.acceptedInput : undefined;
  const head = queued[0];
  const failedHead = !edit && !thread?.archivedAt && (!thread?.readOnly || thread.canFollowUp) && thread?.queueState === "paused" && thread.queuePauseReason === "preflight_failed" &&
    head?.sourceKind === "user" && !head.targetRunId && head.lastPreflightError && head.lastPreflightError.code !== "Runtime:OutcomeUnknown" ? head : undefined;
  const queueBusy = !!(failedHead && draft.pendingRetries?.[failedHead.id]) || !!checks.queueChecks.length || !!pending || stopping || cooldown || !!activeRequests.length;
  const tray = thread && <>
    {failedHead && (
      <div className="mb-2 space-y-1.5" data-admission-state="not_executed">
        <AdmissionBubble prompt={failedHead.prompt} attachments={failedHead.attachments} />
        <div className="ml-auto max-w-[96%] space-y-2 rounded-lg border border-danger/30 bg-surface px-3 py-2.5 text-meta sm:max-w-[82%]">
          <div role="alert" className="text-danger [overflow-wrap:anywhere]">
            {t("laStateNotExecuted")} · {formatPreflightError(failedHead.lastPreflightError!, tErr) ?? tErr("codeClientHttp")}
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
    <QueueTray checkingInputs={checks.queueChecks.map(item => item.id)} wrapPromptOnMobile resumeKey={queue.resumeKey} items={toQueueTrayItems(failedHead ? queued.slice(1) : queued, ctx, t, tasks ?? snapshot?.delegations?.items)} queueState={thread.queueState} queuePauseReason={thread.queuePauseReason} canSteer={steerReady}
              renderDetails={inputId => <InspectionAction target={{ by: "input", id: inputId }} />}
              busy={queueBusy} editingInputId={edit?.inputId}
              heldRun={!!queue.held}
              onResumeQueue={resumePending ? undefined : queue.resumeQueue}
              onPromoteToSteer={key => void mutate(key, { kind: "promote_to_steer" })}
              onEdit={editQueued}
              onCancelEdit={cancelEdit}
              onReorder={(key, position) => void mutate(key, { kind: "reorder", position: failedHead ? position + 1 : position })}
              onCancel={key => void mutate(key, { kind: "cancel" })} />
  </>;
  return (
    <LiveRunInspection review={(target, page) => {
      if (target.by !== "command") return;
      const unresolved = { message: t("inputReviewUnknown"), hideDetails: true };
      if (!id) {
        if (localDraft?.pending?.commandId === target.id && !sending && !page?.entries.length) return unresolved;
        return;
      }
      const retry = Object.entries(draft.pendingRetries ?? {}).find(([, command]) => command.commandId === target.id);
      if (!retry && (draft.pendingCommand?.commandId !== target.id || sending)) return;
      if (!page || error || snapshot?.thread.id !== id) return unresolved;
      const command = facts(page, "command").find(row => row.command_id === target.id);
      if (facts(page, "rejection").length) return retry || command?.input_id ? unresolved : undefined;
      if (!command?.input_id) return unresolved;
      // Command facts omit the owner. Join the input to this thread's authorized snapshot.
      const input = snapshot.inputs?.find(item => item.threadId === id && item.id === command.input_id);
      const fact = facts(page, "input").find(row => row.id === command.input_id);
      if (!input || !fact || fact.status !== input.status || fact.delivery_mode !== input.deliveryMode) return unresolved;
      if (retry && (input.sourceKind !== "user" || input.retryOfInputId !== retry[0])) return unresolved;
      const queued = input.status === "queued" && fact.delivery === "queued" && !input.targetRunId;
      const delivered = input.status === "dispatched" && fact.delivery === "delivered";
      if (!queued && !delivered) return retry ? unresolved : undefined;
      return {
        message: t(queued ? "inputReviewQueued" : "inputReviewReceived"),
        onReturn: () => retry ? settleTurnRetry(id, retry[0], target.id) : settleReviewedCommand(id, target.id),
      };
    }} requests={activeRequests} threadId={id ?? localDraft?.reservedThreadId}
      revision={JSON.stringify([snapshot?.throughSeq, live?.phase, activeRequests.length, !!error])}>
    <MemberNotices value={noticesView.scope}>
    <ConversationMotion navigationKey={navigationKey} promoted={!!props.promoted}>
      <DirectoryReview.Provider value={{
        pending: !!rootReview,
        review: (source, next) => useRootReviews.setState({
          [source.id]: { owner: navigationKey, from: source.workspaceRoot, next, open: true },
        }),
      }}>
      {props.model.active && !denied && lifecycleTarget && project && rootReview &&
        <OperationCheck key={project.id} target={lifecycleTarget} label={t("directoryUnknown")} subject={project.name}
          requested={rootReview.open && rootReview.owner === navigationKey}
          dismiss={() => useRootReviews.setState({ [project.id]: { ...rootReview, open: false } })}
          check={async () => {
            const result = await props.model.projectList.refetch({ throwOnError: true });
            const current = result.data?.find(item => item.id === project.id);
            if (!current || current.workspaceRoot === rootReview.from) return;
            if (useRootReviews.getState()[project.id] !== rootReview) return;
            useRootReviews.setState({ [project.id]: undefined });
            if (current.workspaceRoot === rootReview.next && folderFailure && localDraft &&
                useDraftStore.getState().drafts[localDraft.id]?.failure === failure) editDraft(localDraft.id, {});
          }} />}
      {props.model.active && !denied && lifecycleTarget && checks.branchReview && (
        checks.branchReview.status === "rejected"
          ? <MessageDialog open title={t("branchRejected")} description={checks.branchReview.reason ?? t("branchRejected")}
              closeLabel={t("outcomeClose")} onClose={checks.branchReview.dismiss} />
          : <OperationCheck key={project?.id} target={lifecycleTarget} label={t("branchPending")} subject={checks.branchReview.branch}
              requested={checks.branchReview.open} dismiss={checks.branchReview.dismiss} check={checks.branchReview.check} />
      )}
      {checkTarget && id && <>
        {checks.bindingCheck && <OperationCheck key={id + ":binding"} target={checkTarget} label={t("pendingBind")}
          requested={checks.review === "binding"} dismiss={checks.dismiss} check={checks.checkBinding} />}
        {checks.stopCheck && <OperationCheck key={checks.stopCheck} target={checkTarget} label={t("pendingStop")}
          requested={checks.review === checks.stopCheck} dismiss={checks.dismiss} check={checks.checkSnapshot} />}
        {checks.queueChecks.map(input => <OperationCheck key={input.id} target={checkTarget} label={t("pendingQueueChange")}
          subject={input.prompt.slice(0, 72)} requested={checks.review === input.id} dismiss={checks.dismiss}
          check={checks.checkSnapshot} />)}
        {!sending && Object.entries(draft.pendingRetries ?? {}).map(([inputId, command]) =>
          <OperationCheck key={command.commandId} target={checkTarget} label={t("turnRetryPending")}
            subject={command.prompt.slice(0, 72)} requested={checks.review === command.commandId} dismiss={checks.dismiss}
            check={async () => { await checkTurnRetry(id, inputId, command.commandId); refresh(true); }} />)}
        <ConfirmDialog open={checks.confirmQueue} title={t("confirmQueueTitle")} description={t("confirmQueueBody")}
          cancelLabel={t("outcomeBack")} confirmLabel={t("queueResumeAll")} onCancel={checks.closeQueue}
          onConfirm={checks.releaseQueue} confirmDisabled={offline || !!pending || !!error || !!activeRequests.length} />
      </>}
      {props.model.active && !denied && lifecycleTarget && recoveryId && !sending &&
        <PendingOutcome key={recoveryId} target={lifecycleTarget} focus={lifecycleTarget.closest("header")?.querySelector("section") ?? null}
          first initialOpen={lastWrite === recoveryId} legacy={!original} folderLost={composer.bindingBlocked || !!slotInvalid || failure?.code === "Runtime:WorktreeUnavailable"}
          check={async () => {
            const owner = localDraft?.reservedThreadId ?? id;
            if (!owner) return false;
            const accepted = await checkSubmission(owner, recoveryId, localDraft?.id, props.actions.onPromoted);
            if (accepted && id) refresh(true);
            return accepted;
          }}
          continueOriginal={original && !composer.bindingBlocked && !composer.sendBlocked && !edit && !stopping && !offline
            ? async () => { await send(false); return false; } : undefined}>
      <div className="min-w-0 text-sm text-secondary">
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
        <LeaveRecovery key={recoveryId} threadId={id} draftId={localDraft?.id} commandId={recoveryId} disabled={!!pending || !!edit} />
      </div>
        </PendingOutcome>}
      {props.model.active && !denied && id && (targetChanged || state?.status === "accepted") &&
        <MessageDialog open onClose={() => dismissResume(id)} closeLabel={t("outcomeClose")}
          title={t(targetChanged ? "cannotResumeOriginal" : "resumeAccepted")}
          description={t(targetChanged ? "resumeTargetChanged" : "resumeReceiptOnly")} />}
      {props.model.active && !denied && lifecycleTarget && id && snapshot && resumePending && !recoveryId &&
        <PendingOutcome key={id + ":" + (unresolved?.throughSeq ?? guard?.throughSeq)} target={lifecycleTarget}
          focus={lifecycleTarget.closest("header")?.querySelector("section") ?? null} first={false} legacy={!unresolved?.replayable}
          resumeQueue={(unresolved?.target.kind ?? guard?.kind) === "paused_queue"}
          queuePaused={unresolved?.target.kind === "original_run" && unresolved.target.queueState === "paused"}
          initialOpen={!!unresolved && lastWrite === id + ":" + unresolved.throughSeq}
          check={async () => {
            refresh(true);
            return false;
          }}
          continueOriginal={unresolved?.replayable && !offline
            ? async () => {
              await requestResume(snapshot, unresolved.target, queued, { continueOriginal: true });
              refresh(true);
              return false;
            } : undefined} />}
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
                <AdmissionBubble prompt={localDraft.pending.prompt} attachments={localDraft.pending.attachments} />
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
              stopRun={activeRun?.status === "running" && !checks.stopCheck && !stopping && !activeRequests.length ? { id: activeRun.runId, stop: transcript.stop } : undefined} key={id} threadId={id} projectId={thread ? thread.projectId : snapshot?.thread.projectId} banners={banners} onForked={thread?.archivedAt ? undefined : onForked}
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
            onHistoryReload={() => refresh(true)} onRetry={thread?.archivedAt ? undefined : retryTurn}
            resumeControl={!offline && !denied && !resumePending ? transcript.turnResumeControl : undefined}
            providers={providers} notices={notices} live={live} snapshot={snapshot} isStopping={isStopping} pendingMessage={pendingMessage} error={error} offline={offline} accessDenied={denied} />
          </MessageEntries.Provider>
        }
        composerLead={
          <>
            {waiting && (
              <div className="mb-2 max-h-[30vh] overflow-auto" data-admission-state="saved_waiting">
                <AdmissionBubble prompt={waiting.prompt} attachments={waiting.attachments} attachmentNames={waiting.attachmentNames} />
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
            branchControl={{ ...branchControl, locked: !!checks.branchReview || (!!thread && !localDraft && !slotInvalid) }} key={edit?.inputId ?? id ?? localDraft?.reservedThreadId ?? localDraft?.id} attachments={attachments} changeAttachments={changeAttachments} projectsRead={projectsRead} projectsFailed={projectsFailed} projectsWaiting={props.model.projectsWaiting} retryProjects={() => void props.model.projectList.refetch()} thread={binding} projects={projects} project={project} slots={slots} slotsLoading={slotsRead.isPending}
            onProject={projectId => void selectProject(projectId)} onSlot={worktreeId => void selectSlot(worktreeId)}
            providers={providers} providersLoading={providersLoading} retryProviders={props.model.retryProviders} retryOptions={composer.retryOptions} selection={selection}
            onSelection={setSelection} inputLocked={!!localDraft?.pending}
            prompt={prompt} chipDoc={composer.chipDoc} rejectedId={typeof rejectedId === "string" ? rejectedId : undefined} onPrompt={setPrompt} onNativeEdit={composer.onNativeEdit}
            historyKey={id ?? localDraft?.reservedThreadId ?? localDraft?.id} promptHistory={promptHistory} olderPrompts={olderPrompts}
            action={action} tray={noticesView.slot ? createPortal(tray, noticesView.slot) : tray} contextDisabled={contextDisabled}
            sending={sending} onEscape={cancelEdit} onSubmit={send} runControl={composer.runControl}
            folderFailure={folderFailure && localDraft ? () => {
              if (useDraftStore.getState().drafts[localDraft.id]?.failure === failure) editDraft(localDraft.id, {});
            } : undefined} message={<>
              <DraftSaveWarning />
              {localDraft && !localDraft.pending && props.model.retrySettings &&
                <PersistentFeedback title={tErr("settingsReadFailed")} retryLabel={t("inspectRetry")} retry={props.model.retrySettings} />}
              {id && !edit && <RewindNoticeBar threadId={id} hasSavedDrafts={!!otherDrafts?.length} />}
              {composerMessage}
              {recoveryId && failure && failure.kind === "queueActionFailed" &&
                <ThreadFailureMessage failure={failure} />}
              {staleEdit && (draft.prompt || draft.attachments?.length) ? <output className="block">{t("editOccupied")}</output> : null}
              {!targetChanged && !resumePending && notice && notice.id === id && <output className="block text-amber">{notice.text}</output>}
              {!!otherDrafts?.length && !edit && <OtherDrafts drafts={otherDrafts} draftId={localDraft?.id}
                threadId={id} disabled={!!recoveryId || !!pending || sending} />}
            </>} worktreeIssue={worktreeIssue} workspaceInvalid={!!slotInvalid}
            keepWorkspaceRecovery={workspaceProbeFailed || chooserOpen}
            recovery={recoverable && !checks.bindingCheck && !recoveryId ? <WorkspaceRecovery targets={targets} probeFailed={workspaceProbeFailed}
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
      </DirectoryReview.Provider>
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
