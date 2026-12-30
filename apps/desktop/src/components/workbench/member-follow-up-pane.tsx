import { runningRunId } from "@/features/thread/run-activity";
import { delegationModes, delegationPermissions, executionTargetKey, type DelegationMemberSummary, type DelegationResultView, type DelegationSummary, type RuntimeMode, type ModelSelection, type Project, type QueueAction, type ServerProvider } from "@workloom/contracts";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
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
import { setQueueEdit, toggleFollowUp, updateMemberDraft, useDraftStore } from "@/features/thread/draft-store";
import type { ComposerSubmission, TiptapComposerProps } from "@/features/thread/tiptap-composer";
import type { DelegationRequests } from "@/lib/delegation-format";

// Closing a member tab must not release its in-flight command or retry identity.
export function useMemberSubmissions() {
  const [inFlight, setInFlight] = useState<ReadonlySet<string>>(new Set());
  const attempts = useRef(new Map<string, { prompt: string; expectedRunId: string | undefined; selectionKey: string; commandId: string }>());
  return { inFlight, setInFlight, attempts };
}

export function MemberFollowUpPane({
  submissions,
  switchedSelection, onSelection,
  evidence, deliverableArtifacts, headerSlot, offsets, onBack, returnFile, onSource, onReturnFile, onCancelMember, onQueueAction,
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
  submissions: ReturnType<typeof useMemberSubmissions>;
  switchedSelection: ModelSelection | undefined;
  onSelection: (selection: ModelSelection) => void;
  project: Project | undefined;
  providers: readonly ServerProvider[];
  results: Readonly<Record<string, DelegationResultView>>;
  conversations: Readonly<Record<string, MemberView>>;
  requests: DelegationRequests;
  headerSlot: HTMLDivElement | null;
  offsets: React.RefObject<Map<string, number>>;
  returnFile: { runId: string; path: string } | undefined;
  onSource: ((runId: string, path: string, line?: number) => void) | undefined;
  onReturnFile: () => void;
  onBack: () => void;
  evidence: React.ReactNode;
  deliverableArtifacts?: readonly TurnArtifactItem[] | undefined;
  selected: DelegationSummary;
  selectedMember?: DelegationMemberSummary | undefined;
  dock: React.ReactNode;
  onFollowUp?: MemberActions["onFollowUp"] | undefined;
  onResumeQueue?: MemberActions["onResumeQueue"] | undefined;
  onQueueAction?: ((thread: string, inputId: string, action: QueueAction) => Promise<boolean>) | undefined;
  onCancelMember?: ((id: string) => Promise<void>) | undefined;
  onInterrupt?: MemberActions["onInterrupt"] | undefined;
  onRetry?: MemberActions["onRetry"] | undefined;
}) {
  const { t } = useTranslation("workbench");
  const preference = useDraftStore(state => state.followUpBehavior);
  const scroll = useRef<HTMLDivElement>(null);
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
  const activeContext = view?.status === "ready" ? view.snapshot.runs.find(run => run.id === activeId)?.firstContext : undefined;
  const activeTarget = normalizeSelection(activeContext?.selection);
  const normalizedCurrent = normalizeSelection(currentSelection);
  const sameSteerTarget = !normalizedCurrent || (
    !!activeTarget && executionTargetKey(normalizedCurrent) === executionTargetKey(activeTarget)
  );
  const [choice, setChoice] = useState<{ id: string; mode: RuntimeMode }>();
  const originalMode = delegationPermissions(selected).runtimeMode;
  const permission = choice?.id === selected.id ? choice.mode : originalMode;
  const provider = providers.find(item => item.instanceId === currentSelection?.instanceId);
  const modes = provider ? delegationModes(provider) : [originalMode];
  const steerRunId = permission === originalMode && view?.status === "ready" && view.snapshot.thread.queueState !== "paused" &&
    activeContext && activeContext.policy.runtimeMode === delegationPermissions(selected).runtimeMode &&
    activeContext.policy.interactionMode === "default" && sameSteerTarget &&
    providers.some(provider => provider.instanceId === activeTarget?.instanceId && provider.supportsSteer)
      ? activeId : undefined;
  const [modelOwner, setModelOwner] = useState<string>();
  const { inFlight, setInFlight, attempts } = submissions;
  const sending = inFlight.has(thread);
  const awaitingResponse = visible.length > 0 || (view?.status === "ready" &&
    !!(view.live?.pendingRequests ?? view.snapshot.pendingRequests).length);
  const locked = sending || view?.status !== "ready" || view.snapshot.thread.id !== thread || awaitingResponse;

  const effectiveProviders = providers.filter(provider => {
    const modes = provider.supportedRuntimeModes;
    if (!modes?.includes(permission)) return false;
    if (permission === "read-only" && provider.canEnforceReadOnly !== true) return false;
    return true;
  });
  const targetUnavailable = selectedMember?.reuse.canFollowUp === false && selectedMember.reuse.reasonCode === "target_unavailable";
  const canShowComposer = targetUnavailable || ((selectedMember?.reuse.canFollowUp ?? delegationPermissions(selected).canFollowUp) &&
    (view?.status !== "ready" || view.snapshot.thread.canFollowUp !== false));
  const child = view?.status === "ready" ? view.snapshot.thread : undefined;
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
  const unavailableReason = needsTargetReselection && selectedMember
    ? memberReuseStatusMessage(selectedMember.reuse, t)
    : invalidSwitchedSelection
      ? t("modelUnavailable")
      : undefined;

  useLayoutEffect(() => {
    const node = scroll.current;
    if (!node || view?.status !== "ready") return;
    const positions = offsets.current;
    node.scrollTop = positions.get(selected.id) ?? 0;
    return () => { positions.set(selected.id, node.scrollTop); };
  }, [thread, selected.id, offsets, view?.status]);

  const [queueSlot, setQueueSlot] = useState<HTMLDivElement | null>(null);
  const [composerOpenFor, setComposerOpenFor] = useState<string | null>(null);
  const followUpTrigger = useRef<HTMLButtonElement>(null);
  const readOnly = historical || !onFollowUp || !canShowComposer;
  const recipientName = selectedMember?.displayName ?? selected.title ?? selected.handle;
  const mustShowComposer = Boolean(edit) || needsTargetReselection || invalidSwitchedSelection || awaitingResponse || Boolean(view?.status === "ready" && view.sendFailure);
  const showComposer = composerOpenFor === thread || mustShowComposer;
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
    if (!draftKey || !prompt.trim() || locked || changing || needsTargetReselection || invalidSwitchedSelection || !onFollowUp) return;
    if (edit) return changeQueue(edit.inputId, { kind: "edit", prompt, promptFragments: promptFragments ?? [] });
    const references = chipReferences(chipDoc);
    const action = composerAction({
      runState: child && runningRunId(child) ? "running" : undefined,
      stopping: false, cooldown: false, blocked: false, editing: false, prompt,
      steerCompatible: !!steerRunId && !references.length, preference,
      pausedQueue: child?.queueState === "paused", interrupted: false, settled: false,
    }, invert);
    const expectedRunId = action.mode === "steer" ? steerRunId ?? undefined : undefined;
    const selectionKey = JSON.stringify([permission, switchedSelection && executionTargetKey(switchedSelection), references]);
    setInFlight(previous => new Set(previous).add(thread));
    try {
      const last = attempts.current.get(thread);
      const commandId = last?.prompt === prompt && last.expectedRunId === expectedRunId && last.selectionKey === selectionKey ? last.commandId : crypto.randomUUID();
      attempts.current.set(thread, { prompt, expectedRunId, selectionKey, commandId });
      const accepted = await withSendClick(thread, commandId, last?.commandId === commandId, async click => onFollowUp({
        commandId,
        childThreadId: thread,
        ...(permission !== originalMode && { runtimeMode: permission }),
        prompt,
        ...(references.length && { references }),
        ...(switchedSelection && { selection: switchedSelection }),
        ...(expectedRunId ? { deliveryMode: "steer", expectedRunId } : { deliveryMode: "queue" }),
      }, click));
      if (accepted === false) return;
      setChoice(undefined);
      attempts.current.delete(thread);
    } finally {
      setInFlight(previous => {
        const next = new Set(previous);
        next.delete(thread);
        return next;
      });
    }
    if (useDraftStore.getState().memberDrafts[draftKey] === draft) updateMemberDraft(draftKey, "");
  }

  return (
    <ConversationPane active={false}
      conversation={
        <div ref={scroll} className="min-h-0 min-w-0 flex-1 scroll-pb-20 overflow-y-auto">
          <div className="mx-auto w-full max-w-[792px] space-y-4 px-4 py-5 text-sm leading-relaxed">

            <DelegationMember returnFile={returnFile} onSource={onSource} onReturnFile={onReturnFile}
              queueSlot={queueSlot} queueControls={queueControls} headerSlot={headerSlot} onCancelMember={onCancelMember}
              evidence={<>{evidence}{child && child.id === thread && <CopyThreadReference thread={child} projectName={project?.name} />}</>}
              deliverableArtifacts={deliverableArtifacts}
              historical={historical} key={selected.id} task={selected} member={selectedMember} view={view ?? { status: "loading" }}
              result={results[selected.id]} onResumeQueue={draftKey ? onResumeQueue : undefined} onInterrupt={onInterrupt} onRetry={onRetry ?? (() => {})} />
          </div>
        </div>
      }
      composerLead={<>
        {dock}
        {readOnly && queueTray}
        {!historical && (needsTargetReselection || invalidSwitchedSelection) && unavailableReason && (
          <output className="mx-auto block max-w-[792px] px-4 pb-1 text-center text-xs text-amber">
            {unavailableReason}
          </output>
        )}
      </>}
      composer={readOnly ?
        <p className="text-center text-sm text-muted">
          {!historical && selectedMember && !canShowComposer ? memberReuseStatusMessage(selectedMember.reuse, t) : t("delegationObserve")}
          <Button size="sm" onClick={onBack}>{t("delegationBack")}</Button>
        </p> : !showComposer ?
        <div className="mx-auto flex w-full max-w-[792px] items-center">
          <Button ref={followUpTrigger} type="button" variant="outline" size="sm" data-member-follow-up-trigger=""
            className="w-full justify-start text-secondary hover:text-primary"
            onClick={() => {
              setComposerOpenFor(thread);
              requestAnimationFrame(() => {
                scroll.current?.closest("[data-member-conversation]")?.querySelector<HTMLElement>("#member-message-input")?.focus();
              });
            }}>
            <span className="truncate">{draftText.trim().length > 0 ? t("memberFollowUpContinue", { name: recipientName }) : t("memberFollowUpTrigger", { name: recipientName })}</span>
          </Button>
        </div> :
        <div className="space-y-1.5">
          {!mustShowComposer && (
            <div className="mx-auto flex w-full max-w-[792px] justify-end">
              <Button type="button" variant="ghost" size="xs" data-member-follow-up-collapse=""
                onClick={() => {
                  setComposerOpenFor(null);
                  requestAnimationFrame(() => followUpTrigger.current?.focus({ preventScroll: true }));
                }}>
                {t("memberFollowUpCollapse")}
              </Button>
            </div>
          )}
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
          inputFeedback={awaitingResponse ? <span className="text-xs text-secondary">{t("memberRequestPending")}</span> : undefined}
          primary={{ mode: locked || changing || needsTargetReselection || invalidSwitchedSelection || !draftText.trim() ? "blocked" : edit ? "edit_save" : "send",
            ...(unavailableReason && { blockedReason: unavailableReason }),
          }}
          context={{
            project, projects: project ? [project] : [], projectsRead: true, selectedProjectId: project?.id ?? null,
            slots: [], slotsLoading: false, selectedSlotId: null, contextDisabled: true, sending: false,
            mode: permission, supported: modes, allowed: modes, permissionDisabled: locked || !!edit,
            onProject: () => {}, onSlot: () => {}, onMode: mode => setChoice({ id: selected.id, mode }),
          }}
        />
        </div>}
    />
  );
}
