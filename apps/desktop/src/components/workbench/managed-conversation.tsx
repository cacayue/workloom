import { describeSelectionOverride } from "./preset-selection";
import type { ExecutionMentionRef, MemberDetailResponse, MemberDirectoryResponse, PresetRepairPath } from "@workloom/contracts";
import { useQuery } from "@tanstack/react-query";
import { type ComponentProps, useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Banner } from "@/components/ui/banner";
import { Conversation, type ConversationExecutionContext } from "@/features/thread/Threads";
import { threads } from "@/features/thread/api";
import {
  appendExecutionMentionChips,
  extractExecutionMentionRefs,
  findBrokenExecutionChips,
  removeExecutionMentionChip,
  replaceCrewExecutionChips,
  type BrokenExecutionChipInfo,
} from "@/features/thread/composer-ergonomics";
import type { ComposerFileCandidate, ComposerSkillCandidate } from "@/features/thread/composer-trigger";
import { DelegationContext } from "@/features/thread/delegation-context";
import type { MemberView } from "@/features/thread/delegation-member";
import { useDraftStore, type CrewMixSelection } from "@/features/thread/draft-store";
import {
  representativeTaskForMember,
  resolveSelectedMember,
} from "@/features/thread/member-projection";
import { formatApiFailure } from "@/features/thread/thread-failure";
import { clearView, getView, useThreadView } from "@/features/thread/thread-store";
import { refreshDelegations, useThreadStream } from "@/features/thread/use-thread-stream";
import { WorkingBoardWorkbench } from "./working-board";
import { DelegationWorkbench } from "./delegation-workbench";
import { BrokenMentionRepairBar, MainThreadPresetBar, TemporaryOverrideBanner } from "./execution-preset-bars";
import { ExecutionTeamDialog, type TeamModalSubview, type TeamModalTab } from "./execution-team-dialog";
import {
  useExecutionPresetsCatalog,
  useMainPresetResolution,
} from "./use-execution-presets";

export function ManagedConversation(props: Omit<ComponentProps<typeof Conversation>, "stream">) {
  const { threadId, draftId, active, providers, projectList } = props.model;
  const stream = useThreadStream(threadId, active);
  const parent = stream.snapshot;
  const readSource = useCallback<ComponentProps<typeof WorkingBoardWorkbench>["board"]["readSource"]>(
    (source, signal) => threads.boardSource(threadId!, source, signal), [threadId],
  );
  const localDraft = useDraftStore(state => (draftId ? state.drafts[draftId] : undefined));
  const threadInput = useDraftStore(state => (threadId ? state.threadInputs[threadId] : undefined));
  const [taskId, setTaskId] = useState<string>();
  const [failure, setFailure] = useState<string | { childThreadId: string; commandId: string; message: string }>("");
  const [cancelling, setCancelling] = useState(new Set<string>());
  const { t } = useTranslation("errors");
  const { t: tWorkbench } = useTranslation("workbench");
  const rows = parent?.delegations?.items ?? [];
  const count = props.model.initialThread?.pendingRequestCount;
  const [revision, setRevision] = useState(0);
  const scopeKey = threadId ?? draftId ?? "root";
  const [teamModal, setTeamModal] = useState<{
    scopeKey: string;
    open: boolean;
    tab: TeamModalTab;
    subview: TeamModalSubview;
    presetId?: string | undefined;
    create?: boolean | undefined;
    repair?: PresetRepairPath | undefined;
  }>({
    scopeKey,
    open: false,
    tab: threadId ? "crew" : "presets",
    subview: "list",
  });
  if (teamModal.scopeKey !== scopeKey && teamModal.open) {
    setTeamModal({ scopeKey, open: false, tab: threadId ? "crew" : "presets", subview: "list" });
  }
  useEffect(() => {
    if (!threadId || !active || !getView(threadId)?.snapshot.delegations?.items.length) return;
    const controller = new AbortController();
    void refreshDelegations(threadId, controller.signal).catch(error => {
      if (!controller.signal.aborted) setFailure(error instanceof Error ? formatApiFailure(error, t) : t("reconnect"));
    });
    return () => controller.abort();
  }, [active, count, revision, threadId, t]);
  const memberDirectory = useQuery<MemberDirectoryResponse>({
    queryKey: ["delegation-members", threadId, revision, stream.delegationSeq, rows.length],
    enabled: !!(active && threadId && rows.length > 0),
    placeholderData: previous => (previous && previous.parentThreadId === threadId ? previous : undefined),
    queryFn: ({ signal }) => threads.members(threadId!, signal),
  });
  const baseMembers = rows.length > 0 ? (memberDirectory.data?.members ?? []) : [];
  const initialSelected = resolveSelectedMember(baseMembers, taskId);
  const member = initialSelected?.childThreadId;
  const selectionScope = active && threadId && member ? `${threadId}\0${member}` : null;
  const [authSession, setAuthSession] = useState(() => ({ scope: selectionScope, nonce: 1 }));
  if (authSession.scope !== selectionScope) {
    setAuthSession(prev => ({ scope: selectionScope, nonce: prev.nonce + 1 }));
  }
  const sessionNonce = authSession.scope === selectionScope ? authSession.nonce : authSession.nonce + 1;
  const cachedChild = useThreadView(member)?.snapshot;
  const memberDetail = useQuery<MemberDetailResponse>({
    queryKey: [
      "delegation-member-detail",
      threadId,
      member,
      sessionNonce,
      revision,
      stream.delegationSeq,
      cachedChild?.thread.activeRun?.status ?? null,
      cachedChild?.inputs?.length ?? 0,
    ],
    enabled: !!(active && threadId && member),
    staleTime: 0,
    gcTime: 0,
    retry: false,
    placeholderData: (previous, previousQuery) => (
      previous &&
      previous.member.childThreadId === member &&
      previousQuery?.queryKey[1] === threadId &&
      previousQuery?.queryKey[3] === sessionNonce
        ? previous
        : undefined
    ),
    queryFn: ({ signal }) => threads.memberDetail(threadId!, member!, signal),
  });
  const detailForSelected = memberDetail.data?.member.childThreadId === member ? memberDetail.data : undefined;
  const detailDenied = Boolean(
    active &&
    threadId &&
    member &&
    (memberDetail.isError || (detailForSelected !== undefined && detailForSelected.readable !== true)),
  );
  const authorizedChild = Boolean(
    active &&
    threadId &&
    member &&
    !memberDetail.isError &&
    detailForSelected?.readable === true,
  );
  const members = detailForSelected
    ? baseMembers.map(item => (item.childThreadId === detailForSelected.member.childThreadId ? detailForSelected.member : item))
    : baseMembers;
  const displayByChild = new Map(members.map(item => [item.childThreadId, item.displayName]));
  const tasks = rows.map(row => {
    const title = displayByChild.get(row.childThreadId);
    return row.followUpInputId && !row.title && title ? { ...row, title } : row;
  });
  const selectedMember = resolveSelectedMember(members, taskId);
  const selected = selectedMember ? representativeTaskForMember(selectedMember, tasks) : undefined;
  const canStreamChild = authorizedChild && !!selected && selected.childThreadId === member;
  useEffect(() => {
    if (detailDenied && member) clearView(member);
  }, [detailDenied, member]);
  const child = useThreadStream(canStreamChild ? member : undefined, canStreamChild);
  const result = useQuery({
    queryKey: ["delegation-result", threadId, selected?.id, selected?.boundRunId],
    enabled: !!(canStreamChild && selected?.resultReady && selected.boundRunId),
    queryFn: ({ signal }) => threads.delegationResult(threadId!, selected!.id, selected!.boundRunId!, signal),
  });
  const message = (error: unknown) => error instanceof Error ? formatApiFailure(error, t) : t("reconnect");
  const sendFailure = typeof failure !== "string" && failure.childThreadId === member ? failure : undefined;
  const actionError = typeof failure === "string" ? failure : "";
  const view: MemberView = memberDetail.isError
    ? { status: "error", message: message(memberDetail.error) }
    : detailForSelected && !detailForSelected.readable
      ? { status: "error", message: detailForSelected.member.reuse.reasonMessage ?? t("reconnect") }
      : !authorizedChild
        ? { status: "loading" }
        : child.error
          ? { status: "error", message: message(child.error.cause) }
          : child.snapshot
            ? { status: "ready", snapshot: child.snapshot, live: child.live ?? null, sendFailure }
            : { status: "loading" };
  const requests = tasks.flatMap(task => (task.pendingRequests ?? [])
    .filter(request => request.attemptId && request.attemptId === task.boundAttemptId)
    .map(request => ({ task, request })));
  const results = canStreamChild && selected && result.data ? { [selected.id]: result.data } : {};

  const activeProjectId = threadId
    ? (parent?.thread.projectId ?? props.model.initialThread?.projectId ?? null)
    : (localDraft?.binding.projectId ?? null);
  const activeProject = projectList.data?.find(item => item.id === activeProjectId);
  const emptyMix: CrewMixSelection = { baseCrewId: null, selectedPresetIds: [] };
  const activeCrewMix = (localDraft ? localDraft.crewMix : threadInput?.crewMix) ?? emptyMix;
  const activeCrewIds = useMemo(
    () => (activeCrewMix.baseCrewId ? [activeCrewMix.baseCrewId] : []),
    [activeCrewMix.baseCrewId],
  );

  const membersReady = !threadId || (Boolean(parent) && (rows.length === 0 || memberDirectory.isSuccess));
  const catalog = useExecutionPresetsCatalog({
    scopeProjectId: activeProjectId,
    providers,
    providersLoading: props.model.providersLoading,
    members: threadId ? members : [],
    membersReady,
    tasks: threadId ? tasks : [],
    requests: threadId ? requests : [],
    cancellingIds: cancelling,
    activeCrewIds,
    enabled: active,
  });

  const isChildThread = Boolean(parent?.thread.parentThreadId || parent?.thread.readOnly);
  const selectedCrewProps = !isChildThread && activeCrewMix.selectedPresetIds.length > 0
    ? {
      value: activeCrewMix,
      crews: catalog.crews,
      crewDetails: catalog.crewDetails,
      presets: catalog.presets,
      presetSummaries: catalog.presetSummaries,
    }
    : undefined;

  function useExecution(ctx: ConversationExecutionContext | null) {
    const mainPreset = ctx?.mainPresetId ? catalog.presets.find(p => p.id === ctx.mainPresetId) : undefined;
    const presetBaseline = mainPreset?.selection ?? ctx?.baselineSelection;
    const mainPresetResolution = useMainPresetResolution({
      mainPresetId: ctx?.mainPresetId ?? null,
      selection: ctx?.selection,
      baselineSelection: presetBaseline,
      mode: ctx?.mode ?? "approval-required",
      baselineMode: ctx?.baselineMode ?? "approval-required",
      providers: ctx?.providers ?? providers,
      targetCwd: ctx?.targetCwd ?? "",
      projectId: ctx?.project?.id ?? null,
      enabled: Boolean(ctx && ctx.active && ctx.isDraft && !ctx.isPending && ctx.targetCwdReady && ctx.mainPresetId),
    });

    if (!ctx) return undefined;
    const activeCtx = ctx;

    const hasPresetOverrideBase = activeCtx.isDraft ? Boolean(activeCtx.mainPresetId) : activeCtx.hasPresetBaseline;
    const overrideSummary = hasPresetOverrideBase && !activeCtx.isEditing
      ? describeSelectionOverride(
          presetBaseline,
          activeCtx.selection,
          activeCtx.baselineMode,
          activeCtx.mode,
          activeCtx.providers,
          tWorkbench,
        )
      : null;
    const invalidExecutionRefs = catalog.computeInvalidRefs(activeCtx.chipDoc);
    const brokenChips = findBrokenExecutionChips(activeCtx.chipDoc, invalidExecutionRefs);
    const modalOpen = teamModal.scopeKey === scopeKey && teamModal.open;
    const blocked = brokenChips.length > 0 || (activeCtx.isDraft && !!activeCtx.mainPresetId && mainPresetResolution.data?.status === "blocked");

    function handleRepairBroken(chip: BrokenExecutionChipInfo) {
      if (chip.kind === "preset") {
        const exists = catalog.presets.some(p => p.id === chip.id);
        setTeamModal({
          scopeKey,
          open: true,
          tab: "presets",
          subview: "preset-editor",
          presetId: exists ? chip.id : undefined,
          create: !exists,
          repair: { kind: "open_settings_presets", presetId: chip.id, reason: chip.reason ?? tWorkbench("executionMentionMissing") },
        });
      } else if (chip.kind === "crew") {
        setTeamModal({ scopeKey, open: true, tab: "crew", subview: "list" });
      } else {
        const updated = removeExecutionMentionChip(activeCtx.chipDoc, chip.kind, chip.id);
        activeCtx.setPrompt(updated.text, updated.doc);
      }
    }

    function mixRemovalKeys(mix: CrewMixSelection): Set<string> {
      const keys = new Set<string>();
      if (mix.baseCrewId) keys.add(`crew:${mix.baseCrewId}`);
      for (const id of mix.selectedPresetIds) keys.add(`preset:${id}`);
      return keys;
    }

    return {
      team: {
        open: modalOpen,
        active: !!ctx.mainPresetId || ctx.crewMix.selectedPresetIds.length > 0,
        badgeCount: ctx.crewMix.selectedPresetIds.length > 0 ? ctx.crewMix.selectedPresetIds.length : undefined,
        onOpen: () => setTeamModal({
          scopeKey,
          open: true,
          tab: ctx.isDraft ? "presets" : "crew",
          subview: "list",
        }),
      },
      presetMentions: catalog.presetMentions,
      crewMentions: catalog.crewMentions,
      memberMentions: ctx.isDraft ? [] : catalog.memberMentions,
      invalidExecutionRefs,
      blocked,
      forceFileQuery: modalOpen,
      headerLead: (
        <>
          {ctx.isDraft && (
            <MainThreadPresetBar
              providers={ctx.providers}
              selectedPreset={mainPreset}
              overrideSummary={overrideSummary}
              resolution={ctx.mainPresetId ? mainPresetResolution.data : undefined}
              onClearPreset={() => ctx.setMainPresetId(null)}
              onUndoOverride={() => ctx.undoOverride(mainPreset?.selection)}
              onEditPreset={presetId => setTeamModal({
                scopeKey,
                open: true,
                tab: "presets",
                subview: "preset-editor",
                presetId,
              })}
              onRepair={repair => setTeamModal({
                scopeKey,
                open: true,
                tab: "presets",
                subview: "preset-editor",
                presetId: repair.presetId,
                create: repair.presetId ? !catalog.presets.some(p => p.id === repair.presetId) : true,
                repair,
              })}
            />
          )}
          <BrokenMentionRepairBar
            brokenChips={brokenChips}
            onRepair={handleRepairBroken}
            onRemove={chip => {
              const updated = removeExecutionMentionChip(ctx.chipDoc, chip.kind, chip.id);
              ctx.setPrompt(updated.text, updated.doc);
            }}
          />
          {!ctx.isDraft && !ctx.isEditing && hasPresetOverrideBase && (
            <TemporaryOverrideBanner
              className="mb-2"
              overrideSummary={overrideSummary}
              onUndoOverride={() => ctx.undoOverride()}
            />
          )}
        </>
      ),
      renderPortal: ({ skills, files }: {
        readonly skills: readonly ComposerSkillCandidate[];
        readonly files: readonly ComposerFileCandidate[];
      }) => (
        <ExecutionTeamDialog
          open={modalOpen}
          onOpenChange={open => setTeamModal(prev => ({ ...prev, scopeKey, open }))}
          initialTab={teamModal.tab}
          initialSubview={teamModal.subview}
          initialPresetId={teamModal.presetId}
          initialCreate={teamModal.create}
          referencedCrewIds={extractExecutionMentionRefs(ctx.chipDoc)
            .filter((ref): ref is Extract<ExecutionMentionRef, { kind: "crew" }> => ref.kind === "crew")
            .map(ref => ref.crewId)}
          repairContext={teamModal.repair}
          presets={catalog.presets}
          presetSummaries={catalog.presetSummaries}
          crews={catalog.crews}
          crewDetails={catalog.crewDetails}
          onLoadCrew={catalog.loadCrewDetail}
          catalogStatus={catalog.catalogStatus}
          catalogError={catalog.catalogError}
          onRetryCatalog={catalog.retryCatalog}
          providers={ctx.providers}
          projects={ctx.projects}
          activeProjectId={ctx.project?.id ?? null}
          activeMainPresetId={ctx.mainPresetId}
          currentSelection={ctx.selection}
          skillCwd={ctx.targetCwd}
          availableSkills={skills}
          availableFiles={files}
          crewMix={ctx.crewMix}
          onCrewMixChange={next => {
            if (next.selectedPresetIds.length === 0 && ctx.crewMix.selectedPresetIds.length > 0) {
              const updated = replaceCrewExecutionChips(ctx.chipDoc, ctx.prompt, mixRemovalKeys(ctx.crewMix), []);
              ctx.setPrompt(updated.text, updated.doc);
            }
            ctx.setCrewMix(next);
          }}
          onSavePreset={catalog.savePreset}
          onDeletePreset={catalog.deletePreset}
          onSaveCrew={catalog.saveCrew}
          onDeleteCrew={catalog.deleteCrew}
          onApplyToMainThread={ctx.isDraft ? (presetId => {
            const preset = presetId ? catalog.presets.find(p => p.id === presetId) : undefined;
            ctx.setMainPresetId(presetId, preset?.selection);
          }) : undefined}
          onApplyToMessage={(payload, meta) => {
            const chips = payload.kind === "crew"
              ? [{
                kind: "crew" as const,
                label: payload.crew.name,
                value: payload.crew.id,
                status: payload.crew.invalidPresetIds?.length ? "unavailable" as const : "active" as const,
                ...(payload.crew.invalidPresetIds?.length && { reason: tWorkbench("crewInvalidMembers", { count: payload.crew.invalidPresetIds.length }) }),
              }]
              : payload.presets.map(p => ({
                kind: "preset" as const,
                label: p.name,
                value: p.id,
                status: p.available ? "active" as const : "unavailable" as const,
                ...(p.unavailableReason && { reason: p.unavailableReason }),
              }));
            const updated = meta?.fromCrew
              ? replaceCrewExecutionChips(ctx.chipDoc, ctx.prompt, mixRemovalKeys(meta.previousMix ?? ctx.crewMix), chips)
              : appendExecutionMentionChips(ctx.chipDoc, ctx.prompt, chips);
            ctx.setPrompt(updated.text, updated.doc);
          }}
        />
      ),
    };
  }
  async function cancel(id: string) {
    if (!threadId || cancelling.has(id)) return;
    setFailure("");
    setCancelling(previous => new Set(previous).add(id));
    try {
      await threads.cancelDelegation(threadId, id);
      setRevision(value => value + 1);
    } catch (error) {
      setFailure(message(error));
    } finally {
      setCancelling(previous => {
        const next = new Set(previous);
        next.delete(id);
        return next;
      });
    }
  }
  if (!threadId) {
    return (
      <DelegationWorkbench
        title={tWorkbench("untitled")}
        providers={providers}
        project={activeProject}
        selectedCrew={selectedCrewProps}
        renderParent={() => <Conversation {...props} stream={stream} useExecution={useExecution} />}
      />
    );
  }
  const workbench: Omit<ComponentProps<typeof DelegationWorkbench>, "board"> = {
    title: parent?.thread.title ?? "", providers,
    project: activeProject, tasks, members, requests, results,
    conversations: member ? { [member]: view } : {}, cancellingIds: cancelling,
    selectedCrew: selectedCrewProps,
    actionError: (actionError || result.error || memberDirectory.error) &&
      <Banner role="alert" tone="amber">{actionError || message(result.error ?? memberDirectory.error)}</Banner>,
    onMemberChange: id => { setFailure(""); setTaskId(id); },
    onRetry: () => {
      if (member) clearView(member);
      setAuthSession(prev => ({ scope: selectionScope, nonce: prev.nonce + 1 }));
      void memberDirectory.refetch();
    },
    onRespond: async (id, requestId, body) => {
      await threads.respondRequest(id, requestId, body);
      setRevision(value => value + 1);
      if (id === member) child.refresh(true);
    },
    onInterrupt: async (delegationId, expectedRunId) => {
      setFailure("");
      try {
        const outcome = await threads.interruptDelegation(threadId, delegationId, {
          expectedRunId,
          requestKey: crypto.randomUUID(),
        });
        setRevision(value => value + 1);
        child.refresh(true);
        return outcome;
      } catch (error) {
        setFailure(message(error));
        return undefined;
      }
    },
    onFollowUp: async (command, click) => {
      setFailure("");
      try {
        const response = await threads.followUp(threadId, command, click);
        if (response.kind === "accepted") {
          setRevision(value => value + 1);
          child.refresh(true);
          return true;
        }
        setFailure(t("sendCommandConflict"));
      } catch (error) {
        setFailure({ childThreadId: command.childThreadId, commandId: command.commandId,
          message: error instanceof Error ? formatApiFailure(error, t, "memberFollowUp") : t("reconnect") });
        void memberDetail.refetch();
      }
      return false;
    },
    renderParent: (dock, onInspect) => <DelegationContext.Provider value={{
      items: tasks, notDispatched: parent?.delegations?.notDispatched ?? [], dock,
      members, results, requests, cancellingIds: cancelling, onCancel: cancel, onInspect,
    }}>
      <Conversation {...props} stream={stream} useExecution={useExecution} />
    </DelegationContext.Provider>,
  };
  if (isChildThread || parent?.thread.archivedAt || props.model.initialThread?.archivedAt) return <DelegationWorkbench {...workbench} />;
  return <WorkingBoardWorkbench {...workbench} board={{
    parentThreadId: threadId, view: stream.board, retry: stream.retryBoard, readSource,
  }} />;
}
