import { useShallow } from "zustand/react/shallow";
import { sameDelegationBinding } from "@/lib/delegation-binding";
import { DelayedFeedback } from "@/components/ui/delayed-feedback";
import { describeSelectionOverride } from "./preset-selection";
import { ApiClientError } from "@/api/orpc-client";
import { RUNTIME_ERROR_CODES, type ExecutionMentionRef, type MemberDirectoryResponse, type PresetRepairPath } from "@workloom/contracts";
import { MemberDecisions, type DecisionProps } from "./member-decisions";
import { queuedInputs, requestMemberCancel, requestQueueAction } from "@/features/thread/queue-actions";
import { currentRequests } from "@/features/thread/use-conversation-controller";
import { useQuery, useQueries, useQueryClient } from "@tanstack/react-query";
import { type ComponentProps, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Banner } from "@/components/ui/banner";
import { Conversation, type ConversationExecutionContext } from "@/features/thread/Threads";
import { heldRunId } from "@/lib/thread-status";
import { selectCurrentTaskPlanSnapshot, type FloatingTaskProgress } from "@/features/thread/task-progress/derive-task-progress";
import { isAttemptCancelPending } from "@/features/thread/use-conversation-controller";
import { presetsApi, threads } from "@/features/thread/api";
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
import { TeamPicker } from "./team-picker";
import { defaultCrew, useThreadSettings } from "@/features/thread/thread-settings";
import { useUiStore } from "@/stores/ui-store";
import { preferDraftCrew, updateThreadInput, useDraftStore, type CrewMixSelection } from "@/features/thread/draft-store";
import {
  representativeTaskForMember,
  resolveSelectedMember,
} from "@/features/thread/member-projection";
import { noRestrictedReads, useRightPanelStore } from "@/stores/right-panel-store";
import type { SendClick } from "@/api/send-measurement";
import { MemberTaskRead } from "@/features/thread/member-mutation";
import { PersistentFeedback } from "@/features/thread/pending-outcome";
import { MemberSubmissionError, submitMemberFollowUp, type MemberSubmission } from "@/features/thread/member-submission";
import { isSendRejected, formatApiFailure, isThreadRevoked } from "@/features/thread/thread-failure";
import { isAccessDenied, isMemberDetailDenied, isMemberReadRejected } from "@/api/member-access";
import { clearView, clearViewCache, currentThread, getView } from "@/features/thread/thread-store";
import { ReviewOutlet } from "@/lib/review-slots";
import { useMemberReading } from "@/features/thread/use-member-reading";
import { refreshDelegations, useThreadStream } from "@/features/thread/use-thread-stream";
import { reconcileInterrupt, requestInterrupt } from "@/features/thread/interrupt-command";
import { requestResume } from "@/features/thread/resume-command";
import type { WorkingBoardWorkbench } from "./working-board";
import { BrokenMentionRepairBar, MainThreadPresetBar, TemporaryOverrideBanner } from "./execution-preset-bars";
import { ExecutionTeamDialog, type TeamModalSubview, type TeamModalTab } from "./execution-team-dialog";
import {
  useExecutionPresetsCatalog,
  useMainPresetResolution,
} from "./use-execution-presets";

function useMemberDirectory(kind: "delegation-members" | "member-roster", {
  threadId, revision, sequence, count, active, revoke,
}: {
  threadId: string | undefined;
  revision: number;
  sequence: number | undefined;
  count: number;
  active: boolean;
  revoke: (id: string) => void;
}) {
  const read = kind === "member-roster" ? threads.memberRoster : threads.members;
  const query = useQuery<MemberDirectoryResponse>({
    queryKey: [kind, threadId, revision, sequence, count],
    enabled: !!(active && threadId && count > 0),
    retry: (attempt, error) => !isAccessDenied(error) && attempt < 2,
    placeholderData: previous => previous?.parentThreadId === threadId ? previous : undefined,
    queryFn: ({ signal }) => read(threadId!, signal),
  });
  // A roster refresh must not replay a previous denial from the slower @ catalog.
  const fresh = query.isSuccess && !query.isPlaceholderData ? query.data : undefined;
  useLayoutEffect(() => {
    if (!fresh || fresh.parentThreadId !== threadId) return;
    for (const item of fresh.members) {
      if (item.reuse.reasonCode === "caller_not_authorized") revoke(item.childThreadId);
    }
  }, [threadId, fresh, query.dataUpdatedAt, revoke]);
  return query;
}

type ConversationProps = Omit<ComponentProps<typeof Conversation>, "stream">;

export function ManagedConversation(props: ConversationProps) {
  const parent = useParentConversation(props);
  return <MemberSession parentState={parent} />;
}

function useParentConversation(props: ConversationProps) {
  const { threadId, draftId, active, providers, projectList } = props.model;
  const client = useQueryClient();
  const stream = useThreadStream(threadId, active);
  const restricted = useRightPanelStore(state => (threadId && state.restrictedReads[threadId]) || noRestrictedReads);
  const revoke = useCallback((id: string) => {
    if (threadId) useRightPanelStore.getState().revokeThreadRead(threadId, id);
  }, [threadId]);
  const [failedChecks, setFailedChecks] = useState(new Set<symbol>());
  const [checkingAccess, setCheckingAccess] = useState(false);
  const parentDenied = !!threadId && (restricted.has(threadId) || isThreadRevoked(stream.error?.cause));
  useEffect(() => {
    for (const id of restricted.keys()) clearView(id, client);
  }, [restricted, client]);
  const parent = stream.snapshot;
  const current = currentThread(parent, props.model.initialThread);
  const canManage = active && !parentDenied && !!parent && !!current && !current.readOnly && !current.parentThreadId && !current.archivedAt &&
    !props.model.initialThread?.readOnly && !props.model.initialThread?.archivedAt && !parent?.thread.archivedAt && !parent?.thread.readOnly;
  const readSource = useCallback<NonNullable<ComponentProps<typeof WorkingBoardWorkbench>["board"]>["readSource"]>(
    (source, signal) => threads.boardSource(threadId!, source, signal), [threadId],
  );
  const { retryBoard, retryDelegations } = stream;
  const respondProposal = useMemo(
    () => (threadId && canManage
      ? async (blockId: string, body: Parameters<typeof threads.respondProposal>[2]) => {
          const record = await threads.respondProposal(threadId, blockId, body);
          retryBoard();
          return record;
        }
      : undefined),
    [threadId, canManage, retryBoard],
  );
  const localDraft = useDraftStore(state => (draftId ? state.drafts[draftId] : undefined));
  // Only the accepted reservation can continue this local editor.
  const [reservation] = useState(localDraft?.reservedThreadId);
  const threadInput = useDraftStore(state => (threadId ? state.threadInputs[threadId] : undefined));
  const [failure, setFailure] = useState<{ childThreadId: string; commandId: string; message: string } | null>(null);
  const [cancelling, setCancelling] = useState(new Set<string>());
  const { t } = useTranslation("errors");
  const { t: tWorkbench } = useTranslation("workbench");
  const rows = useMemo(() => parent?.delegations?.items ?? [], [parent?.delegations?.items]);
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
  }>();
  if (teamModal && teamModal.scopeKey !== scopeKey) setTeamModal(undefined);
  useEffect(() => {
    if (!threadId || !active || !getView(threadId)?.snapshot.delegations?.items.length) return;
    retryDelegations();
  }, [active, count, revision, threadId, retryDelegations]);
  const directoryScope = { threadId, revision, sequence: stream.delegationSeq, count: rows.length, active, revoke };
  const memberDirectory = useMemberDirectory("delegation-members", directoryScope);
  const roster = useMemberDirectory("member-roster", directoryScope);
  const directoryDenied = isAccessDenied(roster.error) || isAccessDenied(memberDirectory.error);
  const catalogMembers = useMemo(() => !parentDenied && !directoryDenied && rows.length > 0
    ? (memberDirectory.data?.members ?? []).filter(item => !restricted.has(item.childThreadId) && item.reuse.reasonCode !== "caller_not_authorized")
    : [], [parentDenied, directoryDenied, rows.length, memberDirectory.data, restricted]);
  const baseMembers = useMemo(() => !parentDenied && !directoryDenied && rows.length > 0
    ? (roster.data?.members ?? []).filter(item => !restricted.has(item.childThreadId) && item.reuse.reasonCode !== "caller_not_authorized")
    : [], [parentDenied, directoryDenied, rows.length, roster.data, restricted]);
  const directoryPending = !parentDenied && !directoryDenied &&
    (!parent || (rows.length > 0 && (roster.isPending || roster.isPlaceholderData)));
  const activeProjectId = threadId
    ? (parent?.thread.projectId ?? props.model.initialThread?.projectId ?? null)
    : (localDraft?.binding.projectId ?? null);
  const activeProject = projectList.data?.find(item => item.id === activeProjectId);
  const emptyMix: CrewMixSelection = { baseCrewId: null, selectedPresetIds: [] };
  const activeCrewMix = (localDraft ? localDraft.crewMix : threadInput?.crewMix) ?? emptyMix;
  const settings = useThreadSettings();
  const preferred = (localDraft ?? threadInput)?.preferredCrewId ?? null;
  const activeCrewIds = useMemo(
    () => [activeCrewMix.baseCrewId, preferred].filter(id => id !== null),
    [activeCrewMix.baseCrewId, preferred],
  );

  // The composer follows the full directory, never the open member's stream.
  const catalogTasks = useMemo(() => {
    const ids = new Set(catalogMembers.map(item => item.childThreadId));
    return rows.filter(task => ids.has(task.childThreadId));
  }, [catalogMembers, rows]);
  const requests = useMemo(() => catalogTasks.flatMap(task => (task.pendingRequests ?? [])
    .filter(request => request.attemptId && request.attemptId === task.boundAttemptId)
    .map(request => ({ task, request }))), [catalogTasks]);
  const membersReady = !threadId || (Boolean(parent) && (rows.length === 0 || memberDirectory.isSuccess));
  const catalog = useExecutionPresetsCatalog({
    scopeProjectId: activeProjectId,
    providers,
    providersLoading: props.model.providersLoading,
    members: catalogMembers,
    membersReady,
    tasks: catalogTasks,
    requests,
    cancellingIds: cancelling,
    activeCrewIds,
    enabled: active,
  });

  const preferredTeam = preferred ? catalog.crewDetails[preferred] : undefined;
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
    const modalOpen = teamModal?.scopeKey === scopeKey && teamModal.open;
    const blocked = brokenChips.length > 0 || (activeCtx.isDraft && !!activeCtx.mainPresetId && (mainPreset?.runtimeModeReselectionRequired === true || mainPresetResolution.data?.status === "blocked"));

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
      browseSkills: !!modalOpen,
      teamPicker: <TeamPicker key={JSON.stringify([scopeKey, activeProjectId])} projectId={activeProjectId}
          crews={catalog.crews} presets={catalog.presetSummaries} current={preferred} defaults={defaultCrew(settings, activeProjectId)}
          status={catalog.catalogStatus} retry={catalog.retryCatalog}
          onChoose={preferredCrewId => {
            if (localDraft) preferDraftCrew(localDraft.id, preferredCrewId);
            else if (threadId) updateThreadInput(threadId, input => ({ ...input, preferredCrewId }));
          }}
          onManage={subview => setTeamModal({ scopeKey, open: true, tab: "crew", subview })}
          onSettings={() => useUiStore.getState().openSettings({ section: "workspace", ...(activeProjectId && { projectId: activeProjectId }) })}/>,
      presetMentions: prioritize(catalog.presetMentions, preferredTeam?.presetIds),
      crewMentions: prioritize(catalog.crewMentions, preferred ? [preferred] : undefined),
      memberMentions: ctx.isDraft ? [] : catalog.memberMentions,
      invalidExecutionRefs,
      blocked,
      headerLead: (
        <>
          {ctx.isDraft && (
            <MainThreadPresetBar
              providers={ctx.providers}
              selectedPreset={mainPreset}
              overrideSummary={overrideSummary}
              resolution={ctx.mainPresetId ? mainPresetResolution.data : undefined}
              onClearPreset={() => ctx.setMainPresetId(null)}
              onUndoOverride={() => ctx.undoOverride(mainPreset?.selection, mainPreset?.runtimeMode)}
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
      renderPortal: ({ skills, files, searchFiles }: {
        readonly skills: readonly ComposerSkillCandidate[];
        readonly files: readonly ComposerFileCandidate[];
        readonly searchFiles: (query: string | null) => void;
      }) => teamModal?.scopeKey === scopeKey && (
        <ExecutionTeamDialog
          configure={presetsApi.configure}
          sourceThreads={props.model.threadRows.filter(row => !row.parentThreadId && !row.archivedAt &&
            row.projectId === activeProjectId && (!threadId || row.id === threadId))
            .map(({ id, projectId, title }) => ({ id, projectId, title, project: activeProject?.name ?? tWorkbench("noProject") }))}
          open={modalOpen}
          onOpenChange={open => setTeamModal(prev => prev?.scopeKey === scopeKey ? { ...prev, open } : prev)}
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
          catalogConfirmed={catalog.catalogConfirmed}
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
          searchFiles={searchFiles}
          initialTeam={preferredTeam}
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
            ctx.setMainPresetId(presetId, preset?.selection, preset?.runtimeMode);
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
  const message = (error: unknown) => error instanceof Error ? formatApiFailure(error, t) : t("reconnect");
  async function cancel(id: string) {
    const task = rows.find(row => row.id === id);
    if (!threadId || !canManage || !task || cancelling.has(id)) return;
    setCancelling(previous => new Set(previous).add(id));
    try {
      const confirmed = await requestMemberCancel(threadId, task);
      if (!confirmed) throw new Error("Member cancellation unconfirmed");
    } catch (error) {
      if (isMemberReadRejected(error)) revoke(task.childThreadId);
      else throw error;
    } finally {
      setRevision(value => value + 1);
      setCancelling(previous => {
        const next = new Set(previous);
        next.delete(id);
        return next;
      });
    }
  }
  const restrictedMembers = [...restricted].filter(([id]) => id !== threadId);
  async function retryAccess(parentId: string) {
    if (checkingAccess) return;
    setCheckingAccess(true);
    const targets = restrictedMembers;
    const failed = new Set(targets.map(([, generation]) => generation));
    const signal = new AbortController().signal;
    try {
      const snapshot = await threads.snapshot(parentId, signal, false);
      if (snapshot.thread.id !== parentId) return;
      const restored = new Set([parentId]);
      for (const [id, generation] of targets) {
        try {
          const detail = await threads.memberAccess(parentId, id, undefined, signal);
          if (detail.member.parentThreadId !== parentId || detail.member.childThreadId !== id) continue;
          if (isMemberDetailDenied(detail)) failed.delete(generation);
          else restored.add(id);
        } catch (error) {
          if (isMemberReadRejected(error)) failed.delete(generation);
        }
      }
      if (snapshot.delegations?.items.length) {
        await refreshDelegations(parentId, signal);
        await roster.refetch({ throwOnError: true });
        void memberDirectory.refetch();
      }
      stream.refresh(true);
      useRightPanelStore.getState().restoreThreadReads(parentId, restricted, restored);
      for (const [id, generation] of targets) {
        if (restored.has(id)) failed.delete(generation);
      }
    } catch {
      // Keep the original restrictions if the parent or directory could not be refreshed.
    } finally {
      setFailedChecks(previous => {
        const next = new Set(previous);
        for (const [, generation] of targets) {
          if (failed.has(generation)) next.add(generation);
          else next.delete(generation);
        }
        return next;
      });
      setCheckingAccess(false);
    }
  }
  const conversation = <Conversation {...props} promoted={!!threadId && threadId === reservation} stream={stream} useExecution={useExecution} />;
  return {
    threadId, active, parentDenied, directoryDenied, restricted, rows, baseMembers, catalogMembers,
    directoryPending, roster, memberDirectory, revoke, stream, failure, message, canManage, cancelling,
    current, parent, providers, activeProject, selectedCrewProps, isChildThread, client, cancel, retryAccess,
    revision, setRevision, setFailure, tWorkbench, respondProposal, readSource, props, localDraft,
    conversation, restrictedMembers, checkingAccess, failedChecks, retryDelegations,
  };
}

// Keep query notifications and child stream frames out of the parent controller.
function MemberSession({ parentState }: { parentState: ReturnType<typeof useParentConversation> }) {
  const {
    threadId, active, parentDenied, directoryDenied, restricted, rows, baseMembers, catalogMembers,
    directoryPending, roster, memberDirectory, revoke, stream, failure, message, canManage, cancelling,
    current, parent, providers, activeProject, selectedCrewProps, isChildThread, client, cancel, retryAccess,
    revision, setRevision, setFailure, tWorkbench, respondProposal, readSource, props, localDraft,
    conversation, restrictedMembers, checkingAccess, failedChecks, retryDelegations,
  } = parentState;
  const [localTaskId, setTaskId] = useState<string>();
  const outlet = useContext(ReviewOutlet)?.target;
  const memberTab = useRightPanelStore(useShallow(state => {
    const panel = threadId ? state.byThreadId[threadId] : undefined;
    if (!panel?.open) return undefined;
    const tab = panel.tabs.find(item => item.id === panel.activeTabId) ?? panel.tabs[0];
    return tab?.kind === "member" ? { childThreadId: tab.childThreadId, delegationId: tab.delegationId } : undefined;
  }));
  const activeMemberChildId = memberTab?.childThreadId ?? null;
  const taskId = outlet ? memberTab?.delegationId ?? memberTab?.childThreadId : localTaskId;
  const explicitTask = rows.find(row => row.id === taskId);
  const targetId = outlet ? memberTab?.childThreadId : explicitTask?.childThreadId ?? localTaskId;
  const delegationId = outlet ? memberTab?.delegationId : explicitTask?.id;
  const initialSelected = resolveSelectedMember(baseMembers, taskId);
  if (!outlet && localTaskId && !initialSelected && !directoryPending && !roster.isError) setTaskId(undefined);
  const member = active && !parentDenied && !directoryDenied && targetId && !restricted.has(targetId) &&
    rows.some(row => row.childThreadId === targetId && (!delegationId || delegationId === row.id)) ? targetId : undefined;
  const reading = useMemberReading(threadId, member, delegationId);
  const sessionNonce = useMemo(() => Symbol(), [threadId, member, delegationId, reading.denied]);
  const currentSession = useRef<symbol | null>(null);
  useLayoutEffect(() => {
    currentSession.current = sessionNonce;
    return () => { currentSession.current = null; };
  }, [sessionNonce]);
  const authorizedChild = !!reading.member;
  const currentMember = reading.member;
  const members = useMemo(() => {
    const eligibilityByChild = new Map(catalogMembers.map(item => [item.childThreadId, item.reuse]));
    const members = baseMembers.map(item => {
      if (item.childThreadId === member) return currentMember ?? item;
      const reuse = eligibilityByChild.get(item.childThreadId);
      return reuse ? { ...item, reuse } : item;
    });
    if (currentMember && !initialSelected) members.push(currentMember);
    return members;
  }, [baseMembers, catalogMembers, member, currentMember, initialSelected]);
  // Only a missing or renamed roster entry changes the parent task projection.
  const override = currentMember && currentMember.displayName !== initialSelected?.displayName ? currentMember : undefined;
  const overrideId = override?.childThreadId;
  const overrideName = override?.displayName;
  const tasks = useMemo(() => {
    const displayByChild = new Map(baseMembers.map(item => [item.childThreadId, item.displayName]));
    if (overrideId && overrideName !== undefined) displayByChild.set(overrideId, overrideName);
    return rows.filter(row => displayByChild.has(row.childThreadId)).map(row => {
      const title = displayByChild.get(row.childThreadId);
      return row.followUpInputId && !row.title && title ? { ...row, title } : row;
    });
  }, [rows, baseMembers, overrideId, overrideName]);
  const [unreadState, setUnreadState] = useState<{
    threadId: string | undefined;
    seen: Record<string, string>;
    counts: Record<string, number>;
  }>({ threadId, seen: {}, counts: {} });
  const currentSignatures = useMemo(() => {
    const currentSignatures: Record<string, string> = {};
    for (const task of tasks) {
      const prev = currentSignatures[task.childThreadId] ?? "";
      const token = `${task.id}:${task.status}:${task.resultReady ? 1 : 0}:${task.updatedAt}`;
      currentSignatures[task.childThreadId] = prev ? `${prev}|${token}` : token;
    }
    return currentSignatures;
  }, [tasks]);
  let nextUnread = unreadState;
  if (unreadState.threadId !== threadId) {
    nextUnread = { threadId, seen: currentSignatures, counts: {} };
  } else {
    let changed = false;
    const nextSeen = { ...unreadState.seen };
    const nextCounts = { ...unreadState.counts };
    for (const [childId, sig] of Object.entries(currentSignatures)) {
      const previousSig = nextSeen[childId];
      if (previousSig === undefined) {
        nextSeen[childId] = sig;
        changed = true;
      } else if (previousSig !== sig) {
        nextSeen[childId] = sig;
        if (childId !== activeMemberChildId) {
          nextCounts[childId] = (nextCounts[childId] ?? 0) + 1;
        }
        changed = true;
      }
    }
    if (activeMemberChildId && nextCounts[activeMemberChildId]) {
      nextCounts[activeMemberChildId] = 0;
      changed = true;
    }
    if (changed) nextUnread = { threadId, seen: nextSeen, counts: nextCounts };
  }
  if (nextUnread !== unreadState) setUnreadState(nextUnread);
  const unreadByChild = nextUnread.counts;
  const selectedMember = resolveSelectedMember(members, taskId);
  const selected = selectedMember && (delegationId
    ? tasks.find(task => task.id === delegationId && task.childThreadId === selectedMember.childThreadId)
    : representativeTaskForMember(selectedMember, tasks));
  const canStreamChild = authorizedChild && !!selected && selected.childThreadId === member;
  const child = useThreadStream(canStreamChild ? member : undefined, canStreamChild, reading.grant);
  const childSnapshot = child.snapshot;
  useEffect(() => {
    if (childSnapshot && childSnapshot.thread.id === member) reconcileInterrupt(childSnapshot);
  }, [childSnapshot, member]);
  const result = useQuery({
    queryKey: ["delegation-result", threadId, selected?.id, selected?.boundRunId, selected?.updatedAt],
    enabled: !!(canStreamChild && selected?.resultReady && selected.boundRunId), gcTime: 0, retry: false,
    queryFn: ({ signal }) => threads.delegationResult(threadId!, selected!.id, selected!.boundRunId!, signal),
  });
  const sendFailure = failure && failure.childThreadId === member ? {
    ...failure,
    dismiss: () => setFailure(current => current === failure ? null : current),
  } : undefined;
  const view: MemberView = reading.error
    ? { status: "error", message: message(reading.error) }
    : reading.denied
      ? { status: "error", message: tWorkbench("decisionMemberRevoked") }
      : !authorizedChild
        ? { status: "loading" }
        : child.error
          ? { status: "error", message: message(child.error.cause) }
          : child.snapshot
            ? { status: "ready", snapshot: child.snapshot, live: child.live ?? null, sendFailure }
            : { status: "loading" };
  const deliveries = active && threadId && !parentDenied
    ? tasks.filter(task => task.resultReady && !restricted.has(task.childThreadId) && Boolean(task.boundRunId))
    : [];
  const deliveryQueries = useQueries({ queries: deliveries.map(task => ({
    queryKey: ["delegation-result", threadId, task.id, task.boundRunId, task.updatedAt],
    enabled: Boolean(active && threadId && !parentDenied && !restricted.has(task.childThreadId) && task.boundRunId),
    gcTime: 0, retry: false,
    queryFn: ({ signal }: { signal: AbortSignal }) => threads.delegationResult(threadId!, task.id, task.boundRunId!, signal),
  })) });
  useLayoutEffect(() => {
    if (!active) return;
    if (member && (reading.denied || isThreadRevoked(child.error?.cause) || isMemberReadRejected(result.error))) revoke(member);
    deliveryQueries.forEach((item, index) => {
      const task = deliveries[index];
      if (task && isMemberReadRejected(item.error)) revoke(task.childThreadId);
    });
  });
  const failedDelivery = deliveryQueries.find(item => item.isError && !isMemberReadRejected(item.error));
  const deliveryLoadError = failedDelivery?.error ?? roster.error ?? reading.eligibility.error;
  const retryDisplayedRead = result.error ? () => void result.refetch()
    : failedDelivery ? () => void failedDelivery.refetch() : roster.isError ? () => void roster.refetch()
    : reading.eligibility.isError ? () => void reading.eligibility.refetch()
    : memberDirectory.isError ? () => void memberDirectory.refetch()
    : stream.delegationError ? stream.retryDelegations : undefined;

  const results = canStreamChild && selected && result.isSuccess && result.data.delegationId === selected.id
    ? { [selected.id]: result.data } : {};
  const loadedDeliveryResults = Object.fromEntries(deliveryQueries.flatMap((item, index) =>
    item.isSuccess && item.data.delegationId === deliveries[index]?.id ? [[item.data.delegationId, item.data]] : []));

  if (!threadId) {
    if (!localDraft) return null;
    return <MemberDecisions state="draft" parentId={localDraft.reservedThreadId} draft={{
      title: tWorkbench("untitled"), providers, project: activeProject, selectedCrew: selectedCrewProps,
      renderParent: () => <DelegationContext.Provider value={null}>
        {conversation}
      </DelegationContext.Provider>,
    }} />;
  }
  const activeRun = parent?.thread.activeRun;
  const liveForThread = stream.live?.threadId === threadId ? stream.live : null;
  const liveMatchesActive = liveForThread
    ? activeRun
      ? liveForThread.runId === activeRun.runId
      : !parent?.runs.some(run => run.id === liveForThread.runId && "finishedAt" in run)
    : false;
  const activeRunId = activeRun?.runId ?? (liveMatchesActive ? liveForThread?.runId : undefined);
  const activeRunRecord = activeRunId ? parent?.runs.find(run => run.id === activeRunId) : undefined;
  const activeAttemptId =
    (liveMatchesActive ? liveForThread?.attemptId : undefined) ??
    (activeRunId ? parent?.attempts.filter(attempt => attempt.runId === activeRunId).at(-1)?.id : undefined);
  const parentRequestsList = currentRequests(stream, current);
  const activePlanSnapshot = selectCurrentTaskPlanSnapshot({
    threadId,
    runId: activeRunId,
    attemptId: activeAttemptId,
    live: liveMatchesActive ? liveForThread : null,
    plansByAttempt: parent?.plansByAttempt,
  });
  const taskProgress: FloatingTaskProgress | undefined = activeRunId
    ? {
        runId: activeRunId,
        attemptId: activeAttemptId,
        runStatus: activeRunRecord ? activeRunRecord.status : activeRun?.status ?? "running",
        snapshot: activePlanSnapshot,
        pendingRequests: parentRequestsList,
        connected: !props.model.hostOffline && !stream.error,
        holdingQueue: heldRunId(current) === activeRunId,
        stopping: isAttemptCancelPending(parent, activeRunId),
        ready: stream.syncReady && (stream.live !== undefined || Boolean(stream.error)),
      }
    : undefined;
  const followUp = async (command: MemberSubmission, click?: SendClick, draftKey?: string): Promise<false | { inputId: string }> => {
    const id = command.childThreadId;
    if (!draftKey || id !== member || currentSession.current !== sessionNonce) return false;
    try {
      const receipt = await submitMemberFollowUp(threadId, command, draftKey, click);
      if (!receipt || currentSession.current !== sessionNonce) return false;
      setFailure(current => current?.childThreadId === id ? null : current);
      setRevision(value => value + 1);
      child.refresh(true);
      return receipt;
    } catch (error) {
      // A rejected write does not revoke access to the member or its draft.
      const policyRejected = "prompt" in command && error instanceof ApiClientError &&
        error.errorInfo.code === RUNTIME_ERROR_CODES.PolicyNotAllowed && isSendRejected(error);
      if (!policyRejected && (isMemberReadRejected(error) || isThreadRevoked(error))) {
        revoke(id);
        return false;
      }
      if (currentSession.current !== sessionNonce) return false;
      if (error instanceof MemberSubmissionError || ("prompt" in command && isSendRejected(error))) {
        setFailure({ childThreadId: id, commandId: command.commandId,
          message: error instanceof MemberSubmissionError ? tWorkbench(error.reason)
            : policyRejected ? tWorkbench("memberPolicyRejected", { reason: message(error) }) : message(error) });
      }
      void reading.eligibility.refetch();
      return false;
    }
  };
  const workbench: DecisionProps = {
    background: { enabled: active && !parentDenied && !!current && !current.archivedAt && !current.readOnly, running: !!parent?.thread.activeRun },
    taskProgress,
    parentId: threadId,
    parentRequests: parentRequestsList,
    parentDecisions: parent?.requestDecisions,
    parentReviews: parent?.requestReviews,
    parentReady: stream.requestsReady,
    memberReady: stream.syncReady && roster.isSuccess && !roster.isPlaceholderData && !stream.delegationError,
    offline: !!stream.error,
    state: parentDenied ? "revoked" : stream.error && (tasks.length || parent?.pendingRequests.length) ? "error" : "ready",
    onDenied: revoke,
    retryAccess: () => void retryAccess(threadId),
    retry: () => { stream.refresh(true); void roster.refetch(); },
    readCurrent: async (id,task) => {
      const signal = new AbortController().signal;
      if (task) {
        const owner = await threads.snapshot(threadId, signal, false).catch(error => {
          if (!isAccessDenied(error)) throw error;
          revoke(threadId);
          throw new Error("Parent unavailable");
        });
        if (owner.thread.id !== threadId || owner.thread.readOnly || owner.thread.archivedAt ||
          !owner.delegations?.items.some(item => item.childThreadId === id && sameDelegationBinding(item, task))) {
          throw new Error("Original delegation unavailable");
        }
        const detail = await threads.memberAccess(threadId, id, task.id, signal);
        if (isMemberDetailDenied(detail)) {
          revoke(id);
          throw new Error("Member unavailable");
        }
        if (detail.member.parentThreadId !== threadId || detail.member.childThreadId !== id ||
          !detail.member.tasks.some(item => item.delegationId === task.id && item.boundRunId === task.boundRunId &&
            item.boundAttemptId === task.boundAttemptId)) throw new Error("Original delegation unavailable");
      }
      const snapshot = await threads.snapshot(id,signal,false);
      if (snapshot.thread.archivedAt || (task ? snapshot.thread.parentThreadId !== threadId : snapshot.thread.readOnly)) {
        throw new Error("Request unavailable");
      }
      return snapshot;
    },
    titleInBar: props.model.titleInBar, headerActionSlot: props.model.lifecycleTarget, title: parent?.thread.title ?? "", providers,
    project: activeProject, tasks, members, results: { ...loadedDeliveryResults, ...results },
    conversations: member ? { [member]: view } : {}, cancellingIds: cancelling,
    selectedCrew: selectedCrewProps,
    memberSelectionUnresolved: directoryPending || (!!member && !reading.error && !authorizedChild),
    actionError: restricted.size || directoryDenied ? <PersistentFeedback
      title={tWorkbench("decisionMemberRevoked")} retryLabel={tWorkbench("decisionRetry")}
      disabled={checkingAccess} retry={() => void retryAccess(threadId)}>
      {restrictedMembers.map(([id, generation]) => {
        return <div key={id} className="break-words">{id} · {tWorkbench(failedChecks.has(generation)
          ? "policyReadFailed" : "decisionMemberRestricted")}</div>;
      })}
    </PersistentFeedback> : (result.error || deliveryLoadError || memberDirectory.error || stream.delegationError)
      ? <Banner role="alert" tone="amber">{message(result.error ?? deliveryLoadError ?? memberDirectory.error ?? stream.delegationError)}
          {retryDisplayedRead && <Button size="sm" onClick={retryDisplayedRead}>{tWorkbench("decisionRetry")}</Button>}
        </Banner>
      : (taskId && !initialSelected && directoryPending && <DelayedFeedback><output>{tWorkbench("delegationDirectoryLoading")}</output></DelayedFeedback>),
    onMemberChange: id => { setFailure(null); setTaskId(id); },
    onCheckMember: async () => {
      child.refresh(true);
      retryDelegations();
      await reading.eligibility.refetch();
    },
    onRetry: () => {
      if (member) clearViewCache(member, client);
      reading.retry();
      void roster.refetch();
    },
    respond: canManage ? async (id, requestId, body) => {
      try {
        return await threads.respondRequest(id, requestId, body);
      } finally {
        if (id === threadId) stream.refresh(true);
        else setRevision(value => value + 1);
        if (id === member) child.refresh(true);
      }
    } : undefined,
    onResume: canManage && canStreamChild && childSnapshot && childSnapshot.thread.id === member ? async target => {
      await requestResume(childSnapshot, target, queuedInputs(childSnapshot));
      child.refresh(true);
    } : undefined,
    onCancelMember: canManage ? cancel : undefined,
    onQueueAction: canManage && canStreamChild && childSnapshot?.thread.id === member ? async (id, inputId, action) => {
      if (id !== member || !childSnapshot || childSnapshot.thread.parentThreadId !== threadId) return false;
      try {
        return await requestQueueAction(childSnapshot, inputId, action);
      } catch (error) {
        if (isMemberReadRejected(error)) revoke(id);
        throw error;
      } finally {
        child.refresh(true);
        setRevision(value => value + 1);
      }
    } : undefined,
    onInterrupt: canManage && canStreamChild && childSnapshot && childSnapshot.thread.id === member ? async (delegationId, expectedRunId, continueOriginal = false) => {
      try {
        return await requestInterrupt(threadId, childSnapshot, delegationId, expectedRunId, { continueOriginal });
      } catch (error) {
        if (isMemberReadRejected(error)) revoke(childSnapshot.thread.id);
        throw error;
      } finally {
        setRevision(value => value + 1);
        child.refresh(true);
      }
    } : undefined,
    parentRevision: `${parent?.throughSeq ?? 0}:${parent?.thread.projectId ?? ""}:${parent?.thread.worktreeId ?? ""}:${revision}`,
    onPreviewFollowUpPolicy: canManage ? (childThreadId, body, signal) =>
      threads.previewMemberFollowUpPolicy(threadId, childThreadId, body, signal) : undefined,
    onFollowUp: canManage ? followUp : undefined,
    onCheckFollowUp: canManage ? (childThreadId, commandId, draftKey) =>
      followUp({ childThreadId, commandId }, undefined, draftKey) : undefined,
    renderParent: (dock, onInspect, pending, identityByChild) => <DelegationContext.Provider value={{
      managesDecisions: true,
      originalMemberAccess: { restricted, revoke }, items: tasks, notDispatched: parent?.delegations?.notDispatched ?? [], dock,
      members, identityByChild, unreadByChild, activeMemberChildId,
      results, requests: pending, cancellingIds: cancelling, onCancel: canManage ? cancel : undefined, onInspect,
      board: !isChildThread && !parent?.thread.archivedAt && !props.model.initialThread?.archivedAt ? {
        view: stream.board,
        onRespondProposal: respondProposal,
        onConflictRefresh: stream.retryBoard,
        readOnly: !canManage,
      } : undefined,
    }}>
      {conversation}
    </DelegationContext.Provider>,
  };
  if (isChildThread || parent?.thread.archivedAt || props.model.initialThread?.archivedAt) return <MemberDecisions {...workbench} />;
  return <MemberTaskRead.Provider value={retryDelegations}><MemberDecisions {...workbench} workingBoard={{
    parentThreadId: threadId,
    view: stream.board,
    retry: stream.retryBoard,
    readSource,
    offline: !!stream.error,
    readOnly: !canManage,
    onRespondProposal: respondProposal,
  }} /></MemberTaskRead.Provider>;
}

// Move manual @ choices forward without filtering other roles or changing the document.
function prioritize<T extends { id: string }>(items: readonly T[], ids: readonly string[] | undefined) {
  if (!ids?.length) return items;
  const selected = new Set(ids);
  return [...items.filter(item => selected.has(item.id)), ...items.filter(item => !selected.has(item.id))];
}
