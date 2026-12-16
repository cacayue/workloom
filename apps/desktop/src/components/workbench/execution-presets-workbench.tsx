import { Popover } from "@base-ui/react/popover";
import type { JSONContent } from "@tiptap/core";
import {
  allowedRuntimeModes,
  delegationPermissions,
  type AgentPreset,
  type AgentPresetSummary,
  type Crew,
  type CrewDetail,
  type CrewSummary,
  type DelegationMemberSummary,
  type DelegationResultView,
  type DelegationSummary,
  type DelegationTarget,
  type ExecutionMentionRef,
  type ModelSelection,
  type PresetRepairPath,
  type Project,
  type RuntimeMode,
  type SaveAgentPresetBody,
  type SaveCrewBody,
  type ServerProvider,
  type TargetResolutionInput,
  type TargetResolutionResult,
} from "@workloom/contracts";
import { ArrowLeft, ChevronRight, Users, X } from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { StatusDot } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { popoverSurfaceClass } from "@/components/ui/popover-surface";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { UnifiedComposer } from "@/features/thread/composer";
import {
  appendExecutionMentionChips,
  extractExecutionMentionRefs,
  findBrokenExecutionChips,
  removeExecutionMentionChip,
  serializeComposerDocText,
  type BrokenExecutionChipInfo,
} from "@/features/thread/composer-ergonomics";
import type {
  ComposerAgentCandidate,
  ComposerCrewMentionCandidate,
  ComposerFileCandidate,
  ComposerFileSearchState,
  ComposerMemberMentionCandidate,
  ComposerPresetMentionCandidate,
  ComposerSkillCandidate,
} from "@/features/thread/composer-trigger";
import { DelegationMember, type MemberActions, type MemberView } from "@/features/thread/delegation-member";
import { DelegationTargetChip } from "@/features/thread/delegation-target-chip";
import { DraftHeroLayout } from "@/features/thread/draft-hero-layout";
import { memberReuseStatusMessage, representativeTaskForMember, resolveSelectedMember } from "@/features/thread/member-projection";
import { type AnswerDrafts, RuntimeRequestDock, RuntimeRequestView } from "@/features/thread/runtime-request-card";
import type { TiptapComposerProps } from "@/features/thread/tiptap-composer";
import { type DelegationRequests, isDelegationActive, resolveDelegationDisplayState } from "@/lib/delegation-format";
import { SelectedCrewCard, type CrewMixSelection } from "./crew-popover";
import { BrokenMentionRepairBar, MainThreadPresetBar, PresetsConversationStream, TemporaryOverrideBanner, type PresetWorkbenchEvent } from "./execution-preset-bars";
import { ExecutionTeamDialog, type TeamModalSubview, type TeamModalTab } from "./execution-team-dialog";

export interface ExecutionPresetsWorkbenchProps extends MemberActions {
  readonly title: string;
  readonly project: Project | undefined;
  readonly projects: readonly Project[];
  readonly providers: readonly ServerProvider[];
  readonly defaultSelection: ModelSelection;
  readonly defaultRuntimeMode?: RuntimeMode | undefined;
  readonly presets: readonly AgentPreset[];
  readonly presetSummaries: readonly AgentPresetSummary[];
  readonly crews: readonly CrewSummary[];
  readonly crewDetails: Readonly<Record<string, CrewDetail>>;
  readonly catalogStatus?: "ready" | "loading" | "error" | undefined;
  readonly catalogError?: string | undefined;
  readonly onRetryCatalog?: (() => void) | undefined;
  readonly members: readonly DelegationMemberSummary[];
  readonly tasks: readonly DelegationSummary[];
  readonly events: readonly PresetWorkbenchEvent[];
  readonly results: Readonly<Record<string, DelegationResultView>>;
  readonly conversations: Readonly<Record<string, MemberView>>;
  readonly requests: DelegationRequests;
  readonly cancellingIds: ReadonlySet<string>;
  readonly onCancel: (id: string) => void;
  readonly agents: readonly ComposerAgentCandidate[];
  readonly availableSkills: readonly ComposerSkillCandidate[];
  readonly availableFiles: readonly ComposerFileCandidate[];
  readonly fileState: ComposerFileSearchState;
  readonly resolveTarget?: ((input: TargetResolutionInput) => TargetResolutionResult) | undefined;
  readonly onSavePreset: (body: SaveAgentPresetBody) => Promise<AgentPreset>;
  readonly onDeletePreset: (presetId: string) => Promise<void>;
  readonly onSaveCrew: (body: SaveCrewBody) => Promise<Crew>;
  readonly onSendMessage: (payload: {
    prompt: string;
    selection: ModelSelection;
    runtimeMode: RuntimeMode;
    mainPresetId?: string | undefined;
    mentions: readonly ExecutionMentionRef[];
    delegationTarget?: DelegationTarget | undefined;
    overrideSummary?: string | undefined;
  }) => void;
  readonly initialDraft?: boolean | undefined;
  readonly initialMainPresetId?: string | null | undefined;
  readonly initialSelection?: ModelSelection | undefined;
  readonly initialRuntimeMode?: RuntimeMode | undefined;
  readonly initialText?: string | undefined;
  readonly initialChipDoc?: JSONContent | undefined;
  readonly initialCrewMix?: CrewMixSelection | undefined;
  readonly initialTeamModalOpen?: boolean | undefined;
  readonly initialTeamModalTab?: TeamModalTab | undefined;
  readonly initialTeamModalSubview?: TeamModalSubview | undefined;
  readonly initialCrewAdjusting?: boolean | undefined;
  readonly initialMoreMenuPresetId?: string | undefined;
  readonly initialEditorPresetId?: string | undefined;
  readonly initialEditorCreate?: boolean | undefined;
  readonly initialRepairContext?: PresetRepairPath | undefined;
  readonly initialSelectedMemberId?: string | undefined;
}

function describeSelectionOverride(
  baseline: ModelSelection,
  current: ModelSelection,
  baselineMode: RuntimeMode,
  currentMode: RuntimeMode,
  t: ReturnType<typeof useTranslation<"workbench">>["t"],
): string | null {
  const parts: string[] = [];
  if (baseline.model !== current.model || baseline.instanceId !== current.instanceId) {
    const fromLabel = baseline.instanceId !== current.instanceId ? `${baseline.instanceId}/${baseline.model}` : baseline.model;
    const toLabel = baseline.instanceId !== current.instanceId ? `${current.instanceId}/${current.model}` : current.model;
    parts.push(t("presetOverrideModel", { from: fromLabel, to: toLabel }));
  } else {
    const baseEffort = typeof baseline.options?.find(o => o.id === "reasoningEffort")?.value === "string"
      ? String(baseline.options?.find(o => o.id === "reasoningEffort")?.value) : t("optionDefault");
    const curEffort = typeof current.options?.find(o => o.id === "reasoningEffort")?.value === "string"
      ? String(current.options?.find(o => o.id === "reasoningEffort")?.value) : t("optionDefault");
    if (baseEffort !== curEffort) {
      parts.push(t("presetOverrideEffort", { from: baseEffort, to: curEffort }));
    }
  }
  if (baselineMode !== currentMode) {
    parts.push(t("presetOverrideMode", { from: baselineMode, to: currentMode }));
  }
  return parts.length > 0 ? parts.join(" · ") : null;
}

export function ExecutionPresetsWorkbench(props: ExecutionPresetsWorkbenchProps) {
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

  const baseMode = props.defaultRuntimeMode ?? "auto";
  const [isDraft, setIsDraft] = useState(props.initialDraft ?? props.events.length === 0);
  const [selectedMemberId, setSelectedMemberId] = useState<string | undefined>(props.initialSelectedMemberId);
  const [membersPopoverOpen, setMembersPopoverOpen] = useState(false);
  const [crewMix, setCrewMix] = useState<CrewMixSelection>(props.initialCrewMix ?? { baseCrewId: null, selectedPresetIds: [] });
  const [teamModal, setTeamModal] = useState<{
    open: boolean;
    tab: TeamModalTab;
    subview: TeamModalSubview;
    presetId?: string | undefined;
    create?: boolean | undefined;
    repair?: PresetRepairPath | undefined;
  }>({
    open: props.initialTeamModalOpen ?? false,
    tab: props.initialTeamModalTab ?? ((props.initialDraft ?? props.events.length === 0) ? "presets" : "crew"),
    subview: props.initialTeamModalSubview ?? "list",
    presetId: props.initialEditorPresetId,
    create: props.initialEditorCreate,
    repair: props.initialRepairContext,
  });

  const [mainPresetId, setMainPresetId] = useState<string | null>(props.initialMainPresetId ?? null);
  const activeMainPreset = mainPresetId ? props.presets.find(p => p.id === mainPresetId) : undefined;
  const [selection, setSelection] = useState<ModelSelection>(props.initialSelection ?? activeMainPreset?.selection ?? props.defaultSelection);
  const [runtimeMode, setRuntimeMode] = useState<RuntimeMode>(props.initialRuntimeMode ?? baseMode);
  const [modelOpen, setModelOpen] = useState(false);
  const [mode, setMode] = useState<"queue" | "steer">("queue");
  const [agent, setAgent] = useState<ComposerAgentCandidate | undefined>();
  const [drafts, setDrafts] = useState<Record<string, { text: string; doc?: TiptapComposerProps["chipDoc"] }>>(() => ({
    root: {
      text: props.initialChipDoc ? serializeComposerDocText(props.initialChipDoc) : (props.initialText ?? ""),
      doc: props.initialChipDoc,
    },
  }));
  const [answers, setAnswers] = useState(() => new Map<string, AnswerDrafts>());
  const [attachments, setAttachments] = useState<string[]>([]);

  const selectedMember = resolveSelectedMember(props.members, selectedMemberId);
  const selectedTask = selectedMember ? representativeTaskForMember(selectedMember, props.tasks) : undefined;
  const threadKey = selectedTask?.childThreadId ?? "root";
  const draft = drafts[threadKey] ?? { text: "" };
  const activeMembers = props.members.filter(m => isDelegationActive(m.latestStatus));
  const historyMembers = props.members.filter(m => !isDelegationActive(m.latestStatus));
  const hasConfirmedCrew = crewMix.selectedPresetIds.length > 0;
  const floating = !narrow && !selectedTask && (props.members.length > 0 || hasConfirmedCrew);

  const presetBaseline = activeMainPreset?.selection ?? props.defaultSelection;
  const overrideSummary = describeSelectionOverride(presetBaseline, selection, baseMode, runtimeMode, t);

  const presetResolution = useMemo(() => {
    if (!props.resolveTarget || !mainPresetId) return undefined;
    return props.resolveTarget({
      presetId: mainPresetId,
      ...(activeMainPreset && {
        preset: {
          id: activeMainPreset.id, name: activeMainPreset.name, updatedAt: activeMainPreset.updatedAt,
          selection: activeMainPreset.selection,
          ...(activeMainPreset.skills && { skills: activeMainPreset.skills }),
          ...(activeMainPreset.refs && { refs: activeMainPreset.refs }),
          ...(activeMainPreset.prompt && { prompt: activeMainPreset.prompt }),
        },
      }),
      ...(overrideSummary && { explicit: { selection, runtimeMode } }),
      inherited: { selection: props.defaultSelection, runtimeMode: baseMode, interactionMode: "default", maxRuntimeMode: baseMode },
      targetCwd: props.project?.workspaceRoot ?? "",
      callerKind: "user_mention",
    });
  }, [activeMainPreset, baseMode, mainPresetId, overrideSummary, props, runtimeMode, selection]);

  const presetMentions = useMemo<ComposerPresetMentionCandidate[]>(() => props.presets.map(preset => {
    const summary = props.presetSummaries.find(s => s.id === preset.id);
    const prov = props.providers.find(p => p.instanceId === preset.selection.instanceId);
    const effort = preset.selection.options?.find(o => o.id === "reasoningEffort")?.value;
    const forbidden = !!(preset.projectId && preset.projectId !== props.project?.id);
    const available = !forbidden && (summary?.available ?? true);
    return {
      kind: "preset", id: preset.id, name: preset.name, description: preset.description,
      driver: prov?.driver, modelLabel: preset.selection.model,
      optionLabel: typeof effort === "string" ? effort : undefined,
      status: forbidden ? "forbidden" : available ? "ready" : "unavailable",
      reason: forbidden ? t("executionMentionForbidden") : summary?.unavailableReason,
    };
  }), [props.presetSummaries, props.presets, props.project?.id, props.providers, t]);

  const crewMentions = useMemo<ComposerCrewMentionCandidate[]>(() => props.crews.map(crew => ({
    kind: "crew", id: crew.id, name: crew.name, description: crew.description,
    presetCount: crew.presetCount, invalidCount: crew.invalidPresetIds?.length,
    status: "ready",
  })), [props.crews]);

  const memberMentions = useMemo<ComposerMemberMentionCandidate[]>(() => props.members.map(member => {
    const task = representativeTaskForMember(member, props.tasks);
    const state = task ? resolveDelegationDisplayState(task, t, "member", props.requests, props.cancellingIds.has(task.id), member.reuse.canFollowUp) : undefined;
    const prov = member.actualTarget ? props.providers.find(p => p.instanceId === member.actualTarget?.instanceId) : undefined;
    return {
      kind: "child_thread", id: member.childThreadId, name: member.displayName,
      statusLabel: state?.label ?? member.latestStatus, driver: prov?.driver,
      modelLabel: member.actualTarget?.model ?? member.requestedTarget.model,
      status: member.reuse.canFollowUp ? "ready" : "unavailable",
      reason: member.reuse.canFollowUp ? undefined : memberReuseStatusMessage(member.reuse, t),
    };
  }), [props.cancellingIds, props.members, props.providers, props.requests, props.tasks, t]);

  const invalidExecutionRefs = useMemo(() => {
    const map: Record<string, { status: "active" | "missing" | "forbidden" | "unavailable"; reason?: string }> = {};
    for (const preset of props.presets) {
      const candidate = presetMentions.find(p => p.id === preset.id);
      map[`preset:${preset.id}`] = candidate && candidate.status !== "ready"
        ? { status: candidate.status, ...(candidate.reason && { reason: candidate.reason }) }
        : { status: "active" };
    }
    for (const crew of props.crews) {
      map[`crew:${crew.id}`] = crew.invalidPresetIds?.length
        ? { status: "unavailable", reason: t("crewInvalidMembers", { count: crew.invalidPresetIds.length }) }
        : { status: "active" };
    }
    for (const member of props.members) {
      map[`child_thread:${member.childThreadId}`] = member.reuse.canFollowUp
        ? { status: "active" }
        : { status: "unavailable", reason: memberReuseStatusMessage(member.reuse, t) };
    }
    for (const chip of findBrokenExecutionChips(draft.doc)) {
      const key = `${chip.kind}:${chip.id}`;
      if (!map[key]) map[key] = { status: "missing", reason: chip.reason ?? t("executionMentionMissing") };
    }
    return map;
  }, [draft.doc, presetMentions, props.crews, props.members, props.presets, t]);

  const brokenChips = !selectedTask ? findBrokenExecutionChips(draft.doc) : [];
  const canSendMain = !brokenChips.length && presetResolution?.status !== "blocked" && draft.text.trim().length > 0;
  const currentProvider = props.providers.find(p => p.instanceId === selection.instanceId);
  const supportedModes = currentProvider?.supportedRuntimeModes ?? ["read-only", "approval-required", "auto"];
  const allowedModes = allowedRuntimeModes(supportedModes, undefined);

  function selectMainPreset(presetId: string | null) {
    setMainPresetId(presetId);
    const nextPreset = presetId ? props.presets.find(p => p.id === presetId) : undefined;
    setSelection(nextPreset?.selection ?? props.defaultSelection);
    setRuntimeMode(baseMode);
  }

  function applyCrewToDraft(payload: { kind: "crew"; crew: CrewSummary } | { kind: "presets"; presets: readonly AgentPresetSummary[] }) {
    const chips = payload.kind === "crew"
      ? [{
          kind: "crew" as const, label: payload.crew.name, value: payload.crew.id,
          status: payload.crew.invalidPresetIds?.length ? "unavailable" as const : "active" as const,
          ...(payload.crew.invalidPresetIds?.length && { reason: t("crewInvalidMembers", { count: payload.crew.invalidPresetIds.length }) }),
        }]
      : payload.presets.map(p => ({
          kind: "preset" as const, label: p.name, value: p.id,
          status: p.available ? "active" as const : "unavailable" as const,
          ...(p.unavailableReason && { reason: p.unavailableReason }),
        }));
    const updated = appendExecutionMentionChips(draft.doc, draft.text, chips);
    setDrafts(prev => ({ ...prev, root: { text: updated.text, doc: updated.doc } }));
  }

  function handleRepairBroken(chip: BrokenExecutionChipInfo) {
    if (chip.kind === "preset") {
      const exists = props.presets.some(p => p.id === chip.id);
      setTeamModal({
        open: true,
        tab: "presets",
        subview: "preset-editor",
        presetId: exists ? chip.id : undefined,
        create: !exists,
        repair: { kind: "open_settings_presets", presetId: chip.id, reason: chip.reason ?? t("executionMentionMissing") },
      });
    } else if (chip.kind === "crew") {
      setTeamModal({
        open: true,
        tab: "crew",
        subview: "list",
      });
    } else {
      const updated = removeExecutionMentionChip(draft.doc, chip.kind, chip.id);
      setDrafts(prev => ({ ...prev, root: { text: updated.text, doc: updated.doc } }));
    }
  }

  function handleSubmit(invert: boolean, promptText = draft.text) {
    if (!promptText.trim()) return;
    if (selectedTask) {
      void props.onFollowUp({ commandId: crypto.randomUUID(), childThreadId: selectedTask.childThreadId, prompt: promptText, deliveryMode: invert ? "steer" : mode });
      setDrafts(prev => ({ ...prev, [threadKey]: { text: "" } }));
      return;
    }
    if (!canSendMain) return;
    const mentions = extractExecutionMentionRefs(draft.doc);
    props.onSendMessage({
      prompt: promptText,
      selection,
      runtimeMode,
      ...(mainPresetId && { mainPresetId }),
      mentions,
      ...(agent && { delegationTarget: agent.selection }),
      ...(overrideSummary && { overrideSummary }),
    });
    setIsDraft(false);
    setAgent(undefined);
    setMainPresetId(null);
    setSelection(props.defaultSelection);
    setRuntimeMode(baseMode);
    setDrafts(prev => ({ ...prev, root: { text: "" } }));
  }

  function memberRow(member: DelegationMemberSummary) {
    const task = representativeTaskForMember(member, props.tasks);
    if (!task) return null;
    const state = resolveDelegationDisplayState(task, t, "member", props.requests, props.cancellingIds.has(task.id), member.reuse.canFollowUp);
    return (
      <button key={member.childThreadId} type="button" aria-current={selectedMember?.childThreadId === member.childThreadId}
        className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2 py-2 text-left text-[13px] hover:bg-hover aria-current:bg-active"
        onClick={() => { setMembersPopoverOpen(false); setSelectedMemberId(member.childThreadId); }}>
        <StatusDot tone={state.dotTone} pulse={state.pulse} />
        <span data-i18n-preserve className="min-w-0 flex-1 truncate" title={member.displayName}>{member.displayName}</span>
        <span className={`shrink-0 text-xs ${state.textClass}`}>{state.label}</span>
      </button>
    );
  }

  const membersNav = (
    <nav aria-label={t("delegationListHeading")} className="p-2">
      <h2 className="flex items-center gap-2 px-2 py-1.5 text-[13px] font-medium text-secondary">
        <Users className="size-4" aria-hidden="true" />
        {activeMembers.length ? t("delegationRunningCount", { count: activeMembers.length }) : t("delegationListHeading")}
      </h2>
      {props.members.length === 0 && <p className="px-2 py-2 text-xs text-muted">{t("delegationNoHistory")}</p>}
      {activeMembers.map(memberRow)}
      {historyMembers.length > 0 && (
        <details open={!activeMembers.length} className="group/history">
          <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg px-2 py-2 text-[13px] text-secondary hover:bg-hover">
            <ChevronRight className="size-3.5 group-open/history:rotate-90" aria-hidden="true" />
            {t("delegationHistory")} · {historyMembers.length}
          </summary>
          {historyMembers.map(memberRow)}
        </details>
      )}
    </nav>
  );

  const dock = props.requests.length > 0 && (
    <RuntimeRequestDock>
      {props.requests.map(({ task, request }) => {
        const key = JSON.stringify([task.childThreadId, request.attemptId, request.id]);
        return <RuntimeRequestView key={key} saved={answers.get(key)}
          onDraft={val => setAnswers(prev => new Map(prev).set(key, val))}
          source={task.title ?? task.role ?? task.handle} request={request}
          onRespond={answer => props.onRespond(task.childThreadId, request.id, answer)} />;
      })}
    </RuntimeRequestDock>
  );

  const memberView = selectedTask && props.conversations[selectedTask.childThreadId];
  const memberLocked = !!selectedTask && (memberView?.status !== "ready" || props.requests.some(r => r.task.childThreadId === selectedTask.childThreadId));

  return (
    <div ref={container} className="relative flex h-dvh min-w-0 overflow-hidden bg-canvas text-primary">
      <section aria-label={props.title} className={selectedTask && narrow ? "hidden" : "flex min-w-0 flex-1 flex-col"}>
        <header className="flex min-h-10 shrink-0 flex-wrap items-center gap-1.5 border-b border-hairline bg-surface px-3 py-1">
          <h1 data-i18n-preserve className="min-w-0 flex-1 truncate px-1 text-sm font-medium">{props.title}</h1>
          {!floating && props.members.length > 0 && (
            <Popover.Root open={membersPopoverOpen} onOpenChange={setMembersPopoverOpen}>
              <Popover.Trigger render={<Button size="sm" />}>
                <Users className="size-3.5" aria-hidden="true" />{t("delegationListHeading")} · {props.members.length}
              </Popover.Trigger>
              <Popover.Portal>
                <Popover.Positioner align="end" sideOffset={6} collisionPadding={12} className="z-30">
                  <Popover.Popup className={popoverSurfaceClass("max-h-[65dvh] w-[280px] max-w-[calc(100vw-24px)] overflow-y-auto rounded-2xl")}>
                    {membersNav}
                  </Popover.Popup>
                </Popover.Positioner>
              </Popover.Portal>
            </Popover.Root>
          )}
        </header>

        <div className={floating ? "relative flex min-h-0 flex-1 flex-col pr-[304px]" : "flex min-h-0 flex-1 flex-col"}>
          {narrow && !selectedTask && hasConfirmedCrew && (
            <SelectedCrewCard
              compact
              value={crewMix}
              crews={props.crews}
              crewDetails={props.crewDetails}
              presets={props.presets}
              presetSummaries={props.presetSummaries}
            />
          )}
          <DraftHeroLayout
            active={isDraft}
            continuityId="presets-main"
            projectName={props.project?.name}
            conversation={
              <div className="min-h-0 min-w-0 flex-1 overflow-y-auto">
                <div className="mx-auto w-full max-w-[792px] space-y-4 px-4 py-5 text-sm leading-relaxed">
                  <PresetsConversationStream events={props.events} tasks={props.tasks} results={props.results}
                    requests={props.requests} cancellingIds={props.cancellingIds} members={props.members}
                    onCancel={props.onCancel} onInspect={setSelectedMemberId} />
                </div>
              </div>
            }
            composerLead={
              <>
                {!isDraft && dock}
                <BrokenMentionRepairBar
                  brokenChips={brokenChips}
                  onRepair={handleRepairBroken}
                  onRemove={chip => {
                    const updated = removeExecutionMentionChip(draft.doc, chip.kind, chip.id);
                    setDrafts(prev => ({ ...prev, root: { text: updated.text, doc: updated.doc } }));
                  }}
                />
                {!isDraft && (
                  <TemporaryOverrideBanner
                    className="mb-2"
                    overrideSummary={overrideSummary}
                    onUndoOverride={() => { setSelection(props.defaultSelection); setRuntimeMode(baseMode); }}
                  />
                )}
              </>
            }
            composer={
              <div>
                {isDraft && (
                  <MainThreadPresetBar
                    providers={props.providers}
                    selectedPreset={activeMainPreset}
                    overrideSummary={overrideSummary}
                    resolution={presetResolution}
                    onClearPreset={() => selectMainPreset(null)}
                    onUndoOverride={() => { setSelection(activeMainPreset?.selection ?? props.defaultSelection); setRuntimeMode(baseMode); }}
                    onEditPreset={id => setTeamModal({ open: true, tab: "presets", subview: "preset-editor", presetId: id })}
                    onRepair={repair => setTeamModal({ open: true, tab: "presets", subview: "preset-editor", presetId: repair.presetId, repair })}
                  />
                )}
                {isDraft && <BrokenMentionRepairBar brokenChips={brokenChips} onRepair={handleRepairBroken}
                  onRemove={chip => {
                    const updated = removeExecutionMentionChip(draft.doc, chip.kind, chip.id);
                    setDrafts(prev => ({ ...prev, root: { text: updated.text, doc: updated.doc } }));
                  }} />}
                <UnifiedComposer
                  team={{
                    open: teamModal.open,
                    active: !!mainPresetId || crewMix.selectedPresetIds.length > 0,
                    badgeCount: crewMix.selectedPresetIds.length > 0 ? crewMix.selectedPresetIds.length : undefined,
                    onOpen: () =>
                      setTeamModal({
                        open: true,
                        tab: isDraft ? "presets" : "crew",
                        subview: "list",
                      }),
                  }}
                  editor={{
                    inputId: "message-input",
                    value: draft.text, initialText: draft.text, chipDoc: draft.doc,
                    projectName: props.project?.name, fileState: props.fileState,
                    presetMentions, crewMentions, memberMentions, invalidExecutionRefs,
                    agents: props.agents, skills: props.availableSkills,
                    onSelectAgent: setAgent,
                    onAddAttachment: () => setAttachments(prev => [...prev, `spec-${prev.length + 1}.md`]),
                    attachmentTray: attachments.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {attachments.map(file => (
                          <span
                            key={file}
                            className="inline-flex items-center gap-1 rounded border border-hairline bg-subtle px-2 py-0.5 font-mono-code text-[11px] text-primary"
                          >
                            <span>{file}</span>
                            <button
                              type="button"
                              aria-label={t("executionMentionRemove", { label: file })}
                              onClick={() => setAttachments(prev => prev.filter(item => item !== file))}
                              className="inline-grid size-4 place-items-center rounded text-muted hover:text-primary"
                            >
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                    ) : undefined,
                    onChange: (text, doc) => setDrafts(prev => ({ ...prev, root: { text, doc } })),
                    onSubmit: (text, invert) => handleSubmit(!!invert, text),
                    delegationBanner: agent && (
                      <DelegationTargetChip target={agent.selection} driver={agent.driver}
                        displayLabel={[agent.instanceLabel, agent.modelLabel, agent.optionLabel].filter(Boolean).join(" · ")}
                        onClear={() => setAgent(undefined)} />
                    ),
                  }}
                  picker={{
                    providers: props.providers, selection, open: modelOpen, setOpen: setModelOpen,
                    onChange: setSelection, disabled: false, loading: false,
                    capabilities: { preference: mode, changePreference: setMode, restore: v => v },
                  }}
                  primary={{ mode: canSendMain ? "send" : "blocked", canSteer: false, onAction: handleSubmit }}
                  context={{
                    project: props.project, projects: props.projects, projectsRead: true,
                    selectedProjectId: props.project?.id ?? null, slots: [], slotsLoading: false,
                    selectedSlotId: null, contextDisabled: false, sending: false,
                    mode: runtimeMode, supported: supportedModes, allowed: allowedModes,
                    onProject: () => {}, onSlot: () => {}, onMode: setRuntimeMode,
                  }}
                />
              </div>
            }
          />
          {floating && (
            <aside className="absolute right-3 top-3 z-20 max-h-[calc(100%-24px)] w-[280px] overflow-y-auto rounded-2xl border border-hairline bg-surface">
              <SelectedCrewCard
                value={crewMix}
                crews={props.crews}
                crewDetails={props.crewDetails}
                presets={props.presets}
                presetSummaries={props.presetSummaries}
              />
              {props.members.length > 0 && membersNav}
            </aside>
          )}
        </div>
      </section>

      {selectedTask && (
        <section aria-label={selectedMember?.displayName ?? t("delegationListHeading")}
          className={narrow ? "flex min-w-0 flex-1 flex-col" : "flex w-[42%] max-w-[680px] flex-none flex-col border-l border-hairline"}>
          <header className="flex min-h-10 shrink-0 items-center gap-1 border-b border-hairline bg-canvas px-3 py-1">
            {narrow && <Button size="icon" aria-label={t("delegationBack")} onClick={() => setSelectedMemberId(undefined)}><ArrowLeft /></Button>}
            <h2 data-i18n-preserve className="min-w-0 flex-1 truncate text-sm font-medium">{selectedMember?.displayName ?? selectedTask.title}</h2>
            {!narrow && <Button size="icon" aria-label={t("delegationBack")} onClick={() => setSelectedMemberId(undefined)}><X /></Button>}
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5">
            <DelegationMember task={selectedTask} member={selectedMember} view={memberView || { status: "loading" }}
              result={props.results[selectedTask.id]} onRetry={props.onRetry} />
          </div>
          <div className="shrink-0 bg-canvas px-4 py-3">
            <UnifiedComposer
              editor={{
                inputId: "member-message-input", value: draft.text, initialText: draft.text,
                disabled: memberLocked, fileState: props.fileState,
                onChange: text => setDrafts(prev => ({ ...prev, [threadKey]: { text } })),
                onSubmit: (text, invert) => handleSubmit(!!invert, text),
              }}
              picker={{
                providers: props.providers, selection: selectedTask.actualTarget ?? undefined,
                open: false, setOpen: () => {}, onChange: () => {}, disabled: true, loading: false,
                capabilities: { preference: mode, changePreference: setMode, restore: v => v },
              }}
              delivery={<SegmentedControl aria-label={t("delegationSendMode")} size="sm" value={mode} onValueChange={setMode}
                options={[{ value: "queue", label: t("delegationQueue") }, { value: "steer", label: t("delegationSteer") }]} />}
              primary={{ mode: memberLocked || !draft.text.trim() ? "blocked" : mode, canSteer: true, onAction: handleSubmit }}
              context={{
                project: props.project, projects: props.projects, projectsRead: true,
                selectedProjectId: props.project?.id ?? null, slots: [], slotsLoading: false,
                selectedSlotId: null, contextDisabled: true, sending: false,
                mode: delegationPermissions(selectedTask).runtimeMode,
                supported: [delegationPermissions(selectedTask).runtimeMode],
                allowed: [delegationPermissions(selectedTask).runtimeMode],
                onProject: () => {}, onSlot: () => {}, onMode: () => {},
              }}
            />
          </div>
        </section>
      )}

      <ExecutionTeamDialog
        open={teamModal.open}
        onOpenChange={open => setTeamModal(prev => ({ ...prev, open }))}
        initialTab={teamModal.tab}
        initialSubview={teamModal.subview}
        initialCrewAdjusting={props.initialCrewAdjusting}
        initialMoreMenuPresetId={props.initialMoreMenuPresetId}
        initialPresetId={teamModal.presetId}
        initialCreate={teamModal.create}
        repairContext={teamModal.repair}
        presets={props.presets}
        presetSummaries={props.presetSummaries}
        crews={props.crews}
        crewDetails={props.crewDetails}
        catalogStatus={props.catalogStatus}
        catalogError={props.catalogError}
        onRetryCatalog={props.onRetryCatalog}
        providers={props.providers}
        projects={props.projects}
        activeProjectId={props.project?.id ?? null}
        activeMainPresetId={mainPresetId}
        currentSelection={selection}
        availableSkills={props.availableSkills}
        availableFiles={props.availableFiles}
        crewMix={crewMix}
        onCrewMixChange={setCrewMix}
        onSavePreset={props.onSavePreset}
        onDeletePreset={props.onDeletePreset}
        onSaveCrew={props.onSaveCrew}
        onApplyToMainThread={isDraft ? selectMainPreset : undefined}
        onApplyToMessage={applyCrewToDraft}
      />
    </div>
  );
}
