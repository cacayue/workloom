import type {
  AgentPreset,
  AgentPresetSummary,
  CrewDetail,
  CrewSummary,
  DelegationMemberSummary,
  DelegationSummary,
  ModelSelection,
  RuntimeMode,
  SaveAgentPresetBody,
  SaveCrewBody,
  ServerProvider,
  TargetResolutionInput,
} from "@workloom/contracts";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { presetsApi, threads, wireSelection } from "@/features/thread/api";
import type {
  ComposerCrewMentionCandidate,
  ComposerMemberMentionCandidate,
  ComposerPresetMentionCandidate,
} from "@/features/thread/composer-trigger";
import { extractExecutionMentionRefs, findBrokenExecutionChips } from "@/features/thread/composer-ergonomics";
import { memberReuseStatusMessage, representativeTaskForMember } from "@/features/thread/member-projection";
import { type DelegationRequests, resolveDelegationDisplayState } from "@/lib/delegation-format";
import type { JSONContent } from "@tiptap/core";

export function describeSelectionOverride(
  baseline: ModelSelection | undefined,
  current: ModelSelection | undefined,
  baselineMode: RuntimeMode,
  currentMode: RuntimeMode,
  t: ReturnType<typeof useTranslation<"workbench">>["t"],
): string | null {
  if (!baseline || !current) return null;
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

export function useExecutionPresetsCatalog({
  scopeProjectId,
  providers,
  members,
  tasks,
  requests,
  cancellingIds,
  enabled = true,
}: {
  readonly scopeProjectId: string | null;
  readonly providers: readonly ServerProvider[];
  readonly members: readonly DelegationMemberSummary[];
  readonly tasks: readonly DelegationSummary[];
  readonly requests: DelegationRequests;
  readonly cancellingIds: ReadonlySet<string>;
  readonly enabled?: boolean | undefined;
}) {
  const { t } = useTranslation("workbench");
  const queryClient = useQueryClient();

  const catalogQuery = useQuery({
    queryKey: ["execution-presets", "catalog", scopeProjectId],
    queryFn: ({ signal }) => presetsApi.discoverCatalog(scopeProjectId, signal),
    enabled,
    staleTime: 10_000,
  });

  const presetsQuery = useQuery({
    queryKey: ["execution-presets", "list", scopeProjectId],
    queryFn: ({ signal }) => presetsApi.listPresets(scopeProjectId, signal),
    enabled,
    staleTime: 10_000,
  });

  const catalogData = catalogQuery.data?.view === "catalog" ? catalogQuery.data : undefined;
  const presetSummaries: readonly AgentPresetSummary[] = useMemo(
    () => catalogData?.presets ?? [],
    [catalogData],
  );
  const crews: readonly CrewSummary[] = useMemo(
    () => catalogData?.crews ?? [],
    [catalogData],
  );
  const presets: readonly AgentPreset[] = useMemo(
    () => presetsQuery.data ?? [],
    [presetsQuery.data],
  );

  const crewDetailQueries = useQueries({
    queries: crews.map(crew => ({
      queryKey: ["execution-presets", "crew", scopeProjectId, crew.id],
      queryFn: ({ signal }: { signal: AbortSignal }) => presetsApi.getCrew(crew.id, scopeProjectId, signal),
      enabled,
      staleTime: 10_000,
    })),
  });

  const crewDetails = useMemo(() => {
    const record: Record<string, CrewDetail> = {};
    crewDetailQueries.forEach((query, index) => {
      const crew = crews[index];
      if (crew && query.data) record[crew.id] = query.data;
    });
    return record;
  }, [crewDetailQueries, crews]);

  const anyDetailError = crewDetailQueries.find(q => q.isError)?.error;
  const catalogStatus: "ready" | "loading" | "error" =
    catalogQuery.isError || presetsQuery.isError || !!anyDetailError
      ? "error"
      : catalogQuery.isPending || presetsQuery.isPending || crewDetailQueries.some(q => q.isPending)
        ? "loading"
        : "ready";

  const catalogError =
    (catalogQuery.error instanceof Error ? catalogQuery.error.message : undefined)
    ?? (presetsQuery.error instanceof Error ? presetsQuery.error.message : undefined)
    ?? (anyDetailError instanceof Error ? anyDetailError.message : undefined);

  function retryCatalog() {
    void catalogQuery.refetch();
    void presetsQuery.refetch();
    for (const q of crewDetailQueries) void q.refetch();
  }

  const savePresetMutation = useMutation({
    mutationFn: (body: SaveAgentPresetBody) => presetsApi.savePreset(body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["execution-presets"] }),
  });

  const deletePresetMutation = useMutation({
    mutationFn: (presetId: string) => presetsApi.deletePreset(presetId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["execution-presets"] }),
  });

  const saveCrewMutation = useMutation({
    mutationFn: (body: SaveCrewBody) => presetsApi.saveCrew(body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["execution-presets"] }),
  });

  const presetMentions = useMemo<ComposerPresetMentionCandidate[]>(() => presets.map(preset => {
    const summary = presetSummaries.find(item => item.id === preset.id);
    const prov = providers.find(item => item.instanceId === preset.selection.instanceId);
    const effort = preset.selection.options?.find(opt => opt.id === "reasoningEffort")?.value;
    const forbidden = !!(preset.projectId && preset.projectId !== scopeProjectId);
    const available = !forbidden && (summary?.available ?? true);
    return {
      kind: "preset",
      id: preset.id,
      name: preset.name,
      description: preset.description,
      driver: prov?.driver,
      modelLabel: preset.selection.model,
      optionLabel: typeof effort === "string" ? effort : undefined,
      status: forbidden ? "forbidden" : available ? "ready" : "unavailable",
      reason: forbidden ? t("executionMentionForbidden") : summary?.unavailableReason,
    };
  }), [presetSummaries, presets, providers, scopeProjectId, t]);

  const crewMentions = useMemo<ComposerCrewMentionCandidate[]>(() => crews.map(crew => ({
    kind: "crew",
    id: crew.id,
    name: crew.name,
    description: crew.description,
    presetCount: crew.presetCount,
    invalidCount: crew.invalidPresetIds?.length,
    status: "ready",
  })), [crews]);

  const memberMentions = useMemo<ComposerMemberMentionCandidate[]>(() => members.map(member => {
    const task = representativeTaskForMember(member, tasks);
    const state = task
      ? resolveDelegationDisplayState(task, t, "member", requests, cancellingIds.has(task.id), member.reuse.canFollowUp)
      : undefined;
    const prov = member.actualTarget ? providers.find(item => item.instanceId === member.actualTarget?.instanceId) : undefined;
    return {
      kind: "child_thread",
      id: member.childThreadId,
      name: member.displayName,
      statusLabel: state?.label ?? member.latestStatus,
      driver: prov?.driver,
      modelLabel: member.actualTarget?.model ?? member.requestedTarget.model,
      status: member.reuse.canFollowUp ? "ready" : "unavailable",
      reason: member.reuse.canFollowUp ? undefined : memberReuseStatusMessage(member.reuse, t),
    };
  }), [cancellingIds, members, providers, requests, tasks, t]);

  function computeInvalidRefs(doc: JSONContent | undefined) {
    const map: Record<string, { status: "active" | "missing" | "forbidden" | "unavailable"; reason?: string }> = {};
    for (const preset of presets) {
      const candidate = presetMentions.find(p => p.id === preset.id);
      map[`preset:${preset.id}`] = candidate && candidate.status !== "ready"
        ? { status: candidate.status, ...(candidate.reason && { reason: candidate.reason }) }
        : { status: "active" };
    }
    for (const crew of crews) {
      map[`crew:${crew.id}`] = crew.invalidPresetIds?.length
        ? { status: "unavailable", reason: t("crewInvalidMembers", { count: crew.invalidPresetIds.length }) }
        : { status: "active" };
    }
    for (const member of members) {
      map[`child_thread:${member.childThreadId}`] = member.reuse.canFollowUp
        ? { status: "active" }
        : { status: "unavailable", reason: memberReuseStatusMessage(member.reuse, t) };
    }
    for (const ref of extractExecutionMentionRefs(doc)) {
      const id = ref.kind === "preset" ? ref.presetId : ref.kind === "crew" ? ref.crewId : ref.childThreadId;
      const key = `${ref.kind}:${id}`;
      if (!map[key]) {
        map[key] = { status: "missing", reason: t("executionMentionMissing") };
      }
    }
    for (const chip of findBrokenExecutionChips(doc)) {
      const key = `${chip.kind}:${chip.id}`;
      if (!map[key]) {
        map[key] = { status: "missing", reason: chip.reason ?? t("executionMentionMissing") };
      }
    }
    return map;
  }

  return {
    presets,
    presetSummaries,
    crews,
    crewDetails,
    catalogStatus,
    catalogError,
    retryCatalog,
    presetMentions,
    crewMentions,
    memberMentions,
    computeInvalidRefs,
    savePreset: (body: SaveAgentPresetBody) => savePresetMutation.mutateAsync(body),
    deletePreset: async (presetId: string) => { await deletePresetMutation.mutateAsync(presetId); },
    saveCrew: (body: SaveCrewBody) => saveCrewMutation.mutateAsync(body),
  };
}

export function useMainPresetResolution({
  mainPresetId,
  activeMainPreset,
  selection,
  baselineSelection,
  mode,
  baselineMode,
  overrideSummary,
  targetCwd,
  projectId,
  enabled,
}: {
  readonly mainPresetId: string | null;
  readonly activeMainPreset: AgentPreset | undefined;
  readonly selection: ModelSelection | undefined;
  readonly baselineSelection: ModelSelection | undefined;
  readonly mode: RuntimeMode;
  readonly baselineMode: RuntimeMode;
  readonly overrideSummary: string | null;
  readonly targetCwd: string;
  readonly projectId: string | null;
  readonly enabled: boolean;
}) {
  const input: (TargetResolutionInput & { projectId?: string | null }) | undefined = useMemo(() => {
    if (!enabled || !mainPresetId || !baselineSelection || !selection) return undefined;
    return {
      presetId: mainPresetId,
      ...(activeMainPreset && {
        preset: {
          id: activeMainPreset.id,
          name: activeMainPreset.name,
          updatedAt: activeMainPreset.updatedAt,
          selection: wireSelection(activeMainPreset.selection),
          ...(activeMainPreset.skills && { skills: [...activeMainPreset.skills] }),
          ...(activeMainPreset.refs && { refs: [...activeMainPreset.refs] }),
          ...(activeMainPreset.prompt && { prompt: activeMainPreset.prompt }),
        },
      }),
      ...(overrideSummary && {
        explicit: {
          selection: wireSelection(selection),
          runtimeMode: mode,
        },
      }),
      inherited: {
        selection: wireSelection(activeMainPreset?.selection ?? baselineSelection),
        runtimeMode: baselineMode,
        interactionMode: "default",
        maxRuntimeMode: baselineMode,
      },
      targetCwd,
      projectId,
      callerKind: "user_mention",
    };
  }, [activeMainPreset, baselineMode, baselineSelection, enabled, mainPresetId, mode, overrideSummary, projectId, selection, targetCwd]);

  return useQuery({
    queryKey: ["execution-presets", "resolve-target", input],
    queryFn: ({ signal }) => threads.resolveTarget(input!, signal),
    enabled: !!input,
    staleTime: 0,
    retry: false,
  });
}
