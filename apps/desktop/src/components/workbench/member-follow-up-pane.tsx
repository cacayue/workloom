import { runningRunId } from "@/features/thread/run-activity";
import {
  delegationPermissions,
  executionTargetKey,
  type DelegationMemberSummary,
  type DelegationResultView,
  type DelegationSummary,
  type MemberFollowUpPolicy,
  type MemberFollowUpPolicyRequest,
  type MemberFollowUpReceipt,
  type ModelSelection,
  type Project,
  type QueueAction,
  type RuntimeMode,
  type ServerProvider,
} from "@workloom/contracts";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiClientError } from "@/api/orpc-client";
import { usePanelNavigationSuppression } from "@/components/ui/motion";
import { Button } from "@/components/ui/button";
import { withSendClick } from "@/api/send-measurement";
import { composerAction } from "@/features/thread/composer-action";
import { DelegationMember, type MemberActions, type MemberView } from "@/features/thread/delegation-member";
import type { TurnArtifactItem } from "@/features/thread/turn-reading-layout";
import { memberReuseStatusMessage } from "@/features/thread/member-projection";
import { chipReferences, queuedDocument } from "@/features/thread/reference-clipboard";
import { CopyThreadReference } from "@/features/thread/thread-reference";
import { filesQuery } from "@/features/thread/api";
import { UnifiedComposer } from "@/features/thread/composer";
import { readyModels, resolveOptions, unsupportedOptions } from "@/features/thread/composer-options";
import { ConversationPane } from "@/features/thread/conversation/ConversationPane";
import { canReviseQueued, queuedInputs } from "@/features/thread/queue-actions";
import type { QueueTrayProps } from "@/features/thread/queue-tray";
import {
  formatFollowUpPolicyReason,
  formatFollowUpPolicySources,
  inputPermissionLabel,
} from "@/features/thread/permission-copy";
import { setQueueEdit, toggleFollowUp, updateMemberDraft, useDraftStore } from "@/features/thread/draft-store";
import type { ComposerSubmission, TiptapComposerProps } from "@/features/thread/tiptap-composer";
import type { DelegationRequests } from "@/lib/delegation-format";

// Closing a member tab must not release its in-flight command or retry identity.
export function useMemberSubmissions() {
  const [inFlight, setInFlight] = useState<ReadonlySet<string>>(new Set());
  const attempts = useRef(new Map<string, {
    prompt: string;
    expectedRunId: string | undefined;
    selectionKey: string;
    expectedRuntimeMode: RuntimeMode;
    commandId: string;
  }>());
  return { inFlight, setInFlight, attempts };
}

function providerCapabilityKey(provider: ServerProvider | undefined): string {
  if (!provider) return "missing";
  return JSON.stringify([
    provider.instanceId,
    provider.driver,
    provider.enabled,
    provider.installed,
    provider.availability,
    provider.status,
    provider.canEnforceReadOnly === true,
    provider.supportedRuntimeModes ?? [],
  ]);
}

export function MemberFollowUpPane({
  submissions,
  switchedSelection, onSelection,
  evidence, deliverableArtifacts, headerSlot, onBack, returnFile, onSource, onReturnFile, onCancelMember, onQueueAction,
  project,
  providers,
  results,
  conversations,
  requests,
  selected,
  selectedMember,
  followUpPolicy,
  parentRevision,
  onPreviewFollowUpPolicy,
  onReadFollowUpReceipt,
  dock,
  onFollowUp,
  onResume,
  onInterrupt,
  onRetry,
}: {
  submissions: ReturnType<typeof useMemberSubmissions>;
  switchedSelection: ModelSelection | undefined;
  onSelection: (selection: ModelSelection) => void;
  project: Project | undefined;
  providers: readonly ServerProvider[];
  results: Readonly<Record<string, DelegationResultView>>;
  conversations: Readonly<Record<string, MemberView>>;
  requests: DelegationRequests;
  headerSlot: HTMLDivElement | null;
  returnFile: { runId: string; path: string } | undefined;
  onSource: ((runId: string, path: string, line?: number) => void) | undefined;
  onReturnFile: () => void;
  onBack: () => void;
  evidence: React.ReactNode;
  deliverableArtifacts?: readonly TurnArtifactItem[] | undefined;
  selected: DelegationSummary;
  selectedMember?: DelegationMemberSummary | undefined;
  followUpPolicy?: MemberFollowUpPolicy | undefined;
  parentRevision?: number | string | undefined;
  onPreviewFollowUpPolicy?: ((childThreadId: string, body: MemberFollowUpPolicyRequest, signal: AbortSignal) => Promise<MemberFollowUpPolicy>) | undefined;
  onReadFollowUpReceipt?: ((childThreadId: string, commandId: string, signal?: AbortSignal) => Promise<MemberFollowUpReceipt>) | undefined;
  dock: React.ReactNode;
  onFollowUp?: MemberActions["onFollowUp"] | undefined;
  onResume?: MemberActions["onResume"] | undefined;
  onQueueAction?: ((thread: string, inputId: string, action: QueueAction) => Promise<boolean>) | undefined;
  onCancelMember?: ((id: string) => Promise<void>) | undefined;
  onInterrupt?: MemberActions["onInterrupt"] | undefined;
  onRetry?: MemberActions["onRetry"] | undefined;
}) {
  const { t } = useTranslation("workbench");
  const preference = useDraftStore(state => state.followUpBehavior);
  const scroll = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const thread = selected.childThreadId;
  const historical = !!evidence && !!selectedMember && selectedMember.latestDelegationId !== selected.id;
  const view = conversations[thread];
  const baseSelection = selected.actualTarget ?? selectedMember?.actualTarget ?? selected.requestedTarget;
  const currentSelection = switchedSelection ?? baseSelection;
  const visible = requests.filter(({ task }) => task.childThreadId === thread);
  const normalizeSelection = (selection: ModelSelection | null | undefined) => {
    if (!selection) return undefined;
    const provider = providers.find(item => item.instanceId === selection.instanceId);
    const model = provider && readyModels(provider).find(item => item.slug === selection.model);
    return resolveOptions(selection, model);
  };
  const activeId = view?.status === "ready" ? runningRunId(view.snapshot.thread) : undefined;
  const activeRun = view?.status === "ready" ? view.snapshot.runs.find(run => run.id === activeId) : undefined;
  const activeContext = activeRun?.firstContext;
  const activeTarget = normalizeSelection(activeContext?.selection);
  const normalizedCurrent = normalizeSelection(currentSelection);
  const sameSteerTarget = !normalizedCurrent || (
    !!activeTarget && executionTargetKey(normalizedCurrent) === executionTargetKey(activeTarget)
  );
  const [choice, setChoice] = useState<{ id: string; mode: RuntimeMode }>();
  const manualMode = choice?.id === selected.id ? choice.mode : undefined;
  const followParentActive = manualMode === undefined;
  const latestRun = view?.status === "ready" ? view.snapshot.runs.at(-1) : undefined;
  const latestRunId = latestRun?.id;
  const child = view?.status === "ready" ? view.snapshot.thread : undefined;
  const targetUnavailable = selectedMember?.reuse.canFollowUp === false && selectedMember.reuse.reasonCode === "target_unavailable";
  const canShowComposer = targetUnavailable || ((selectedMember?.reuse.canFollowUp ?? delegationPermissions(selected).canFollowUp) &&
    (view?.status !== "ready" || view.snapshot.thread.canFollowUp !== false));
  const readOnly = historical || !onFollowUp || !canShowComposer;

  const hasLivePreview = Boolean(onPreviewFollowUpPolicy);
  const previewBody: MemberFollowUpPolicyRequest = {
    ...(switchedSelection && { selection: switchedSelection }),
    ...(manualMode !== undefined && { runtimeMode: manualMode }),
  };
  const switchedSelectionKey = switchedSelection ? executionTargetKey(switchedSelection) : "";
  const currentProvider = providers.find(item => item.instanceId === currentSelection?.instanceId);
  const capabilityKey = providerCapabilityKey(currentProvider);
  const previewQuery = useQuery({
    queryKey: [
      "member-follow-up-policy",
      selected.parentThreadId,
      thread,
      selected.id,
      switchedSelectionKey,
      manualMode ?? "follow",
      latestRunId ?? "",
      child?.projectId ?? "",
      child?.worktreeId ?? "",
      parentRevision ?? 0,
      capabilityKey,
    ],
    queryFn: ({ signal }) => onPreviewFollowUpPolicy!(thread, previewBody, signal),
    enabled: Boolean(hasLivePreview && !readOnly && child && child.id === thread),
    staleTime: 0,
    retry: false,
  });

  // Consume ONLY the authoritative Host preview (or isomorphic Story fixture) bound to this exact request key.
  // Never fall back to last run mode or infer ceilings/downgrades locally.
  const activePolicy: MemberFollowUpPolicy | undefined = hasLivePreview
    ? (previewQuery.isSuccess && !previewQuery.isFetching ? previewQuery.data : undefined)
    : followUpPolicy;
  const policyState: "pending" | "failed" | undefined = hasLivePreview && !readOnly
    ? previewQuery.isError
      ? "failed"
      : (previewQuery.isPending || previewQuery.isFetching || !child || child.id !== thread)
        ? "pending"
        : undefined
    : (!followUpPolicy && !readOnly ? "failed" : undefined);

  const policyReady = activePolicy?.status === "ready";
  const policyBlocked = activePolicy?.status === "blocked";
  const missingParentEvidence = policyBlocked && (
    activePolicy.blockedReason === "parent_policy_missing" ||
    activePolicy.blockedReason === "original_identity_unknown" ||
    activePolicy.allowedRuntimeModes.length === 0
  );
  const supportedModes = activePolicy?.supportedRuntimeModes ?? [];
  const allowedModes = activePolicy?.allowedRuntimeModes ?? [];
  const ceilingMode = activePolicy?.ceilingRuntimeMode;
  const effectiveMode = policyReady ? activePolicy.effectiveRuntimeMode : undefined;
  const normalizedSwitched = normalizeSelection(switchedSelection);
  const normalizedPreviewTarget = policyReady ? normalizeSelection(activePolicy.selection) : undefined;
  const previewSelectionMismatch = Boolean(
    policyReady && normalizedSwitched && normalizedPreviewTarget &&
    executionTargetKey(normalizedSwitched) !== executionTargetKey(normalizedPreviewTarget),
  );
  const displayMode: RuntimeMode = manualMode ?? effectiveMode ?? allowedModes[0] ?? supportedModes[0] ?? "approval-required";
  const followParentEffective = followParentActive ? effectiveMode : undefined;
  const followSourceLines = activePolicy ? formatFollowUpPolicySources(activePolicy.sources, t) : undefined;
  const blockedMessage = policyBlocked ? formatFollowUpPolicyReason(activePolicy.blockedReason, t) : undefined;
  const hasLegacySource = Boolean(activePolicy?.sources.some(source => source.kind === "legacy_continuation"));

  // Manual mode changes must queue; steering never changes permissions.
  const runningEffectiveMode = activeRun?.continuationRuntimeMode ?? activeContext?.policy.runtimeMode;
  const steerRunId = followParentActive && policyReady && !activeRun?.continuationBlocked &&
    view?.status === "ready" && view.snapshot.thread.queueState !== "paused" &&
    activeContext && runningEffectiveMode === effectiveMode &&
    activeContext.policy.interactionMode === "default" && sameSteerTarget &&
    providers.some(provider => provider.instanceId === activeTarget?.instanceId && provider.supportsSteer)
    ? activeId : undefined;

  const [receiptError, setReceiptError] = useState<{ thread: string; message: string }>();
  const activeReceiptError = receiptError?.thread === thread ? receiptError.message : undefined;
  const [modelOwner, setModelOwner] = useState<string>();
  const { inFlight, setInFlight, attempts } = submissions;
  const sending = inFlight.has(thread);
  const awaitingResponse = visible.length > 0 || (view?.status === "ready" &&
    !!(view.live?.pendingRequests ?? view.snapshot.pendingRequests).length);
  const locked = sending || view?.status !== "ready" || view.snapshot.thread.id !== thread || awaitingResponse || Boolean(policyState);

  const effectiveProviders = providers.filter(provider => {
    if (!targetUnavailable || !effectiveMode) return true;
    const modes = provider.supportedRuntimeModes;
    if (!modes?.includes(effectiveMode)) return false;
    if (effectiveMode === "read-only" && provider.canEnforceReadOnly !== true) return false;
    return true;
  });

  const draftKey = child && child.id === thread && canShowComposer && onFollowUp && !historical
    ? JSON.stringify([child.projectId, child.worktreeId, selected.parentThreadId, thread])
    : undefined;
  const fileScope = child?.projectId ? draftKey : undefined;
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
  const queued = queuedInputs(view?.status === "ready" ? view.snapshot : undefined)
    .filter(item => item.sourceKind === "user" && canReviseQueued(item));
  const editing = useDraftStore(state => state.edits[thread]);
  const edit = editing && queued.some(item => item.id === editing.inputId) ? editing : undefined;
  const saved = useDraftStore(state => draftKey ? state.memberDrafts[draftKey] : undefined);
  useLayoutEffect(() => {
    if (!draftKey || !editing || edit || view?.status !== "ready") return;
    if (editing.prompt !== editing.originalPrompt) {
      if (saved?.prompt) return;
      updateMemberDraft(draftKey, editing.prompt, editing.chipDoc);
    }
    setQueueEdit(thread);
  }, [draftKey, editing, edit, saved, thread, view?.status]);
  const draft = edit ?? saved;
  const draftText = draft?.prompt ?? "";
  const hasValidReplacement = !!switchedSelection && effectiveProviders.some(provider => {
    if (provider.instanceId !== switchedSelection.instanceId || provider.availability === "unavailable") return false;
    const model = readyModels(provider).find(item => item.slug === switchedSelection.model);
    return !!model && unsupportedOptions(switchedSelection, model).length === 0;
  });
  const needsTargetReselection = targetUnavailable && !hasValidReplacement;
  const invalidSwitchedSelection = !!switchedSelection && !hasValidReplacement;
  const unavailableReason = policyState === "failed"
    ? t("policyReadFailed")
    : previewSelectionMismatch
      ? t("policyReasonPreviewChanged")
      : policyBlocked
        ? blockedMessage
      : needsTargetReselection && selectedMember
        ? memberReuseStatusMessage(selectedMember.reuse, t)
        : invalidSwitchedSelection
          ? t("modelUnavailable")
          : undefined;
  const sendBlockedByPolicy = Boolean(policyState) || !policyReady || !effectiveMode || previewSelectionMismatch;

  const historicalTask = historical ? selected.id : undefined;
  // Suppress the entrance of restored messages, not subsequent live replies.
  const opening = usePanelNavigationSuppression(JSON.stringify([selected.id, view?.status]));
  useLayoutEffect(() => {
    atBottom.current = true;
  }, [thread, historicalTask, view?.status]);
  useLayoutEffect(() => {
    const node = scroll.current;
    if (node && atBottom.current && view?.status === "ready") node.scrollTop = node.scrollHeight;
  }, [thread, historicalTask, view?.status, latestRunId]);

  const [queueSlot, setQueueSlot] = useState<HTMLDivElement | null>(null);
  const queueTray = !historical && <div ref={setQueueSlot} />;

  function updateDraft(text: string, doc?: TiptapComposerProps["chipDoc"]) {
    if (edit) setQueueEdit(thread, { ...edit, prompt: text, chipDoc: doc });
    else if (draftKey) updateMemberDraft(draftKey, text, doc);
  }

  const [changing, setChanging] = useState(false);
  async function changeQueue(id: string, action: QueueAction) {
    if (locked || changing || !onQueueAction || !draftKey || !queued.some(item => item.id === id)) return;
    setChanging(true);
    try {
      if (await onQueueAction(thread, id, action) && action.kind !== "reorder" && useDraftStore.getState().edits[thread]?.inputId === id)
        setQueueEdit(thread);
    } finally {
      setChanging(false);
    }
  }
  const queueControls: Partial<QueueTrayProps> = draftKey && onQueueAction ? {
    busy: locked || changing,
    canSteer: !!steerRunId,
    editingInputId: edit?.inputId,
    onCancelEdit: () => setQueueEdit(thread),
    onCancel: id => void changeQueue(id, { kind: "cancel" }),
    onReorder: (id, position) => void changeQueue(id, { kind: "reorder", position }),
    onPromoteToSteer: id => void changeQueue(id, { kind: "promote_to_steer" }),
    onEdit: id => {
      const item = queued.find(row => row.id === id);
      if (!item || edit || locked) return;
      setQueueEdit(thread, {
        inputId: id, prompt: item.prompt, originalPrompt: item.prompt,
        chipDoc: queuedDocument(item.prompt, item.references, item.executionMentions, item.promptFragments),
      });
      requestAnimationFrame(() => {
        if (useDraftStore.getState().edits[thread]?.inputId === id)
          scroll.current?.closest("[data-member-conversation]")?.querySelector<HTMLElement>("#member-message-input")?.focus();
      });
    },
  } : {};

  async function submit({ prompt, chipDoc, promptFragments }: ComposerSubmission, invert: boolean) {
    if (!draftKey || !prompt.trim() || locked || changing || needsTargetReselection || invalidSwitchedSelection || sendBlockedByPolicy || !effectiveMode || !onFollowUp) return;
    if (edit) return changeQueue(edit.inputId, { kind: "edit", prompt, promptFragments: promptFragments ?? [] });
    const references = chipReferences(chipDoc);
    const action = composerAction({
      runState: child && runningRunId(child) ? "running" : undefined,
      stopping: false, cooldown: false, blocked: false, editing: false, prompt,
      steerCompatible: !!steerRunId && !references.length, preference,
      pausedQueue: child?.queueState === "paused", interrupted: false, settled: false,
    }, invert);
    const expectedRunId = action.mode === "steer" ? steerRunId ?? undefined : undefined;
    const selectionKey = JSON.stringify([followParentActive ? "follow" : manualMode, switchedSelection && executionTargetKey(switchedSelection), references]);
    const submittedTaskId = selected.id;
    const submittedThread = thread;
    const submittedDraftKey = draftKey;
    const submittedDraft = draft;
    setReceiptError(prev => (prev?.thread === submittedThread ? undefined : prev));
    setInFlight(previous => new Set(previous).add(submittedThread));
    try {
      const last = attempts.current.get(submittedThread);
      const isSameBaseAttempt = Boolean(
        last &&
        last.prompt === prompt &&
        last.expectedRunId === expectedRunId &&
        last.selectionKey === selectionKey,
      );
      const isSameExactAttempt = isSameBaseAttempt && last!.expectedRuntimeMode === effectiveMode;
      // Check the prior command receipt before ANY resend, even if previewed expectedRuntimeMode drifted.
      // Never mutate the payload of an existing commandId or duplicate an already-accepted send.
      let reuseCommandId = isSameExactAttempt;
      if (isSameBaseAttempt && onReadFollowUpReceipt && last) {
        try {
          await onReadFollowUpReceipt(submittedThread, last.commandId);
          setChoice(prev => (prev?.id === submittedTaskId ? undefined : prev));
          if (attempts.current.get(submittedThread)?.commandId === last.commandId) {
            attempts.current.delete(submittedThread);
          }
          if (useDraftStore.getState().memberDrafts[submittedDraftKey] === submittedDraft) {
            updateMemberDraft(submittedDraftKey, "");
          }
          setReceiptError(prev => (prev?.thread === submittedThread ? undefined : prev));
          if (hasLivePreview) void previewQuery.refetch();
          return;
        } catch (error) {
          if (!(error instanceof ApiClientError && error.status === 404)) {
            setReceiptError({
              thread: submittedThread,
              message: error instanceof Error ? `${t("inputReviewUnknown")} · ${error.message}` : t("inputReviewUnknown"),
            });
            return;
          }
          // Verified 404 (not accepted): reuse commandId ONLY if expectedRuntimeMode is unchanged;
          // otherwise allocate a fresh commandId so we never send a modified payload under the old ID.
          reuseCommandId = isSameExactAttempt;
        }
      }
      const commandId = reuseCommandId && last ? last.commandId : crypto.randomUUID();
      attempts.current.set(submittedThread, {
        prompt,
        expectedRunId,
        selectionKey,
        expectedRuntimeMode: effectiveMode,
        commandId,
      });
      const accepted = await withSendClick(submittedThread, commandId, reuseCommandId, async click => onFollowUp({
        commandId,
        childThreadId: submittedThread,
        expectedRuntimeMode: effectiveMode,
        ...(manualMode !== undefined && { runtimeMode: manualMode }),
        prompt,
        ...(references.length && { references }),
        ...(switchedSelection && { selection: switchedSelection }),
        ...(expectedRunId ? { deliveryMode: "steer", expectedRunId } : { deliveryMode: "queue" }),
      }, click));
      if (accepted === false) {
        if (hasLivePreview) void previewQuery.refetch();
        return;
      }
      setChoice(prev => (prev?.id === submittedTaskId ? undefined : prev));
      if (attempts.current.get(submittedThread)?.commandId === commandId) {
        attempts.current.delete(submittedThread);
      }
      setReceiptError(prev => (prev?.thread === submittedThread ? undefined : prev));
    } finally {
      setInFlight(previous => {
        const next = new Set(previous);
        next.delete(submittedThread);
        return next;
      });
    }
    if (useDraftStore.getState().memberDrafts[submittedDraftKey] === submittedDraft) {
      updateMemberDraft(submittedDraftKey, "");
    }
    if (hasLivePreview) void previewQuery.refetch();
  }

  const leadNotice = !historical && (unavailableReason || (hasLegacySource ? t("policyLegacyConverted") : undefined));
  const modeLabelShort = (mode: RuntimeMode) => t(inputPermissionLabel(mode, true) as "runtimeRead");
  const followParentTriggerLabel = policyBlocked
    ? t("policyFollowBlockedTrigger")
    : followParentEffective
      ? `${t("policyFollowParent")} · ${modeLabelShort(followParentEffective)}`
      : undefined;
  const followParentMenuHint = policyBlocked
    ? blockedMessage
    : followParentEffective
      ? t("policyFollowParentMemberHint", { mode: modeLabelShort(followParentEffective) })
      : t("policyFollowParentMemberNoModeHint");
  const activeRunIsSteerable = Boolean(
    activeContext && !missingParentEvidence &&
    providers.some(item => item.instanceId === activeTarget?.instanceId && item.supportsSteer) &&
    activeContext.policy.interactionMode === "default",
  );

  return (
    <ConversationPane active={false}
      conversation={
        <div ref={scroll} data-motion-suppressed={opening ? "true" : undefined} className="min-h-0 min-w-0 flex-1 scroll-pb-20 overflow-y-auto [scrollbar-width:none]"
          onScroll={({ currentTarget }) => {
            atBottom.current = currentTarget.scrollHeight - currentTarget.clientHeight - currentTarget.scrollTop <= 1;
          }}>
          <div className="mx-auto w-full min-w-0 max-w-[792px] space-y-4 px-4 py-5 text-sm leading-relaxed">

            <DelegationMember returnFile={returnFile} onSource={onSource} onReturnFile={onReturnFile}
              queueSlot={queueSlot} queueControls={queueControls} headerSlot={headerSlot} onCancelMember={onCancelMember}
              evidence={<>{evidence}{child && child.id === thread && <CopyThreadReference thread={child} projectName={project?.name} />}</>}
              deliverableArtifacts={deliverableArtifacts}
              historical={historical} key={selected.id} task={selected} member={selectedMember} view={view ?? { status: "loading" }}
              result={results[selected.id]} onResume={draftKey ? onResume : undefined} onInterrupt={onInterrupt} onRetry={onRetry ?? (() => {})} />
          </div>
        </div>
      }
      composerLead={<>
        {dock}
        {readOnly && queueTray}
        {!historical && activeReceiptError && (
          <output role="alert" className="mx-auto flex max-w-[792px] flex-wrap items-center justify-center gap-2 px-4 pb-1 text-center text-xs text-amber">
            <span>{activeReceiptError}</span>
            <Button size="xs" variant="ghost" disabled={locked || !!edit} onClick={() => void submit({ prompt: draftText, chipDoc: draft?.chipDoc }, false)}>
              {t("decisionRetry")}
            </Button>
          </output>
        )}
        {leadNotice && (
          <output className="mx-auto block max-w-[792px] px-4 pb-1 text-center text-xs text-amber">
            {leadNotice}
          </output>
        )}
      </>}
      composer={readOnly ?
        <p className="text-center text-sm text-muted">
          {!historical && selectedMember && !canShowComposer ? memberReuseStatusMessage(selectedMember.reuse, t) : t("delegationObserve")}
          <Button size="sm" onClick={onBack}>{t("delegationBack")}</Button>
        </p> :
        <UnifiedComposer key={edit?.inputId ?? draftKey ?? thread}
          editor={{
            queueTray,
            inputId: "member-message-input",
            value: draftText, initialText: draftText, chipDoc: draft?.chipDoc, projectName: project?.name,
            selectionOwner: draft, inputLabel: t("delegationRecipient", { name: selectedMember?.displayName ?? selected.title ?? selected.handle }),
            ...(edit && { onEscape: () => setQueueEdit(thread) }),
            disabled: !draftKey || (!!edit && changing), onChange: updateDraft, onSubmit: submit,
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
            open: modelOwner === thread, setOpen: open => setModelOwner(open ? thread : undefined),
            onChange: onSelection,
            disabled: locked || !!edit, loading: false,
            capabilities: { preference, changePreference: toggleFollowUp, restore: value => value },
          }}
          inputFeedback={
            awaitingResponse ? <span className="text-xs text-secondary">{t("memberRequestPending")}</span>
              : policyState === "failed" && hasLivePreview ? <Button size="xs" variant="ghost" onClick={() => void previewQuery.refetch()}>{t("decisionRetry")}</Button>
                : undefined
          }
          primary={{ mode: locked || changing || needsTargetReselection || invalidSwitchedSelection || sendBlockedByPolicy || !draftText.trim() ? "blocked" : edit ? "edit_save" : "send",
            ...(unavailableReason && { blockedReason: unavailableReason }),
          }}
          context={{
            project, projects: project ? [project] : [], projectsRead: true, selectedProjectId: project?.id ?? null,
            slots: [], slotsLoading: false, selectedSlotId: null, contextDisabled: true, sending: false,
            policyState,
            mode: displayMode, supported: supportedModes, allowed: allowedModes, permissionDisabled: sending || view?.status !== "ready" || awaitingResponse || !!edit,
            permissionMenu: {
              ceilingMode,
              allowFollowParent: !missingParentEvidence,
              followParentSelected: followParentActive,
              followParentDisabled: followParentActive && policyBlocked,
              followParentLabel: followParentTriggerLabel,
              followParentHint: followParentMenuHint,
              missingParentEvidence,
              manualOverride: !followParentActive && !missingParentEvidence,
              effectiveMode: !missingParentEvidence ? effectiveMode : undefined,
              sourceLines: followSourceLines,
              explicitSelected: !followParentActive,
              showSameSelectionHint: true,
              footerNote: !followParentActive && !missingParentEvidence
                ? t("policyFollowParentResetHint")
                : undefined,
              statusNote: activeRunIsSteerable
                ? t("policySteerLocked")
                : policyBlocked && !missingParentEvidence
                  ? blockedMessage
                  : undefined,
              onFollowParent: () => setChoice(prev => (prev?.id === selected.id ? undefined : prev)),
            },
            onProject: () => {},
            onSlot: () => {},
            onMode: mode => setChoice(prev => {
              if (prev?.id === selected.id && prev.mode === mode) return prev;
              return { id: selected.id, mode };
            }),
          }}
        />
        }
    />
  );
}
