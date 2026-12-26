import { optionEffort } from "./preset-selection";
import {
  executionTargetKey,
  type AgentPreset,
  type AgentPresetSummary,
  type CrewDetail,
  type CrewSummary,
  type DelegationMemberSummary,
  type DelegationSummary,
  type ModelSelection,
  type PresetCatalogSnapshot,
  type ResolveTargetBody,
  type RuntimeMode,
  type SaveAgentPresetBody,
  type SaveCrewBody,
  type ServerProvider,
} from "@workloom/contracts";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { presetsApi, threads, wireSelection } from "@/features/thread/api";
import { readyModels, resolveOptions } from "@/features/thread/composer-options";
import { clearDeletedCrewMix } from "@/features/thread/draft-store";
import type {
  ComposerCrewMentionCandidate,
  ComposerMemberMentionCandidate,
  ComposerPresetMentionCandidate,
} from "@/features/thread/composer-trigger";
import { extractExecutionMentionRefs, findBrokenExecutionChips } from "@/features/thread/composer-ergonomics";
import { memberReuseStatusMessage, representativeTaskForMember } from "@/features/thread/member-projection";
import { type DelegationRequests, resolveDelegationDisplayState } from "@/lib/delegation-format";
import type { JSONContent } from "@tiptap/core";

const EMPTY_CREW_IDS: readonly string[] = [];

function normalizeSelectionForCompare(selection: ModelSelection, providers: readonly ServerProvider[]): ModelSelection {
  const provider = providers.find(item => item.instanceId === selection.instanceId);
  const model = provider && readyModels(provider).find(item => item.slug === selection.model);
  return resolveOptions(selection, model);
}

export function useExecutionPresetsCatalog({
  scopeProjectId,
  providers,
  providersLoading = false,
  members,
  membersReady = true,
  tasks,
  requests,
  cancellingIds,
  activeCrewIds = EMPTY_CREW_IDS,
  enabled = true,
}: {
  readonly scopeProjectId: string | null;
  readonly providers: readonly ServerProvider[];
  readonly providersLoading?: boolean | undefined;
  readonly members: readonly DelegationMemberSummary[];
  readonly membersReady?: boolean | undefined;
  readonly tasks: readonly DelegationSummary[];
  readonly requests: DelegationRequests;
  readonly cancellingIds: ReadonlySet<string>;
  readonly activeCrewIds?: readonly string[] | undefined;
  readonly enabled?: boolean | undefined;
}) {
  const { t } = useTranslation("workbench");
  const queryClient = useQueryClient();

  const catalogQuery = useQuery({
    queryKey: ["execution-presets", "catalog", scopeProjectId],
    queryFn: ({ signal }) => presetsApi.getCatalog(scopeProjectId, signal),
    enabled,
    staleTime: 10_000,
  });

  const presets: readonly AgentPreset[] = useMemo(
    () => catalogQuery.data?.presets ?? [],
    [catalogQuery.data],
  );
  const presetSummaries: readonly AgentPresetSummary[] = useMemo(
    () => catalogQuery.data?.presetSummaries ?? [],
    [catalogQuery.data],
  );
  const crews: readonly CrewSummary[] = useMemo(
    () => catalogQuery.data?.crews ?? [],
    [catalogQuery.data],
  );

  const [requestedState, setRequestedState] = useState<{ scope: string | null; ids: readonly string[] }>(
    () => ({ scope: scopeProjectId, ids: [] }),
  );
  const scopedRequestedIds = requestedState.scope === scopeProjectId ? requestedState.ids : EMPTY_CREW_IDS;

  const visibleCrewIds = useMemo(() => new Set(crews.map(c => c.id)), [crews]);
  const subscribedCrewIds = useMemo(() => {
    const ids: string[] = [];
    const seen = new Set<string>();
    for (const id of [...activeCrewIds, ...scopedRequestedIds]) {
      if (!id || seen.has(id) || !visibleCrewIds.has(id)) continue;
      seen.add(id);
      ids.push(id);
    }
    return ids;
  }, [activeCrewIds, scopedRequestedIds, visibleCrewIds]);

  const crewDetailQueries = useQueries({
    queries: subscribedCrewIds.map(crewId => ({
      queryKey: ["execution-presets", "crew", scopeProjectId, crewId],
      queryFn: ({ signal }: { signal: AbortSignal }) => presetsApi.getCrew(crewId, scopeProjectId, signal),
      enabled,
      staleTime: 10_000,
    })),
  });

  const crewDetails = useMemo(() => {
    const record: Record<string, CrewDetail> = {};
    crewDetailQueries.forEach((query, index) => {
      const crewId = subscribedCrewIds[index];
      if (crewId && query.data) record[crewId] = query.data;
    });
    return record;
  }, [crewDetailQueries, subscribedCrewIds]);

  const loadCrewDetail = useCallback(async (crewId: string): Promise<CrewDetail> => {
    setRequestedState(prev => {
      const ids = prev.scope === scopeProjectId ? prev.ids : [];
      if (ids.includes(crewId)) return prev.scope === scopeProjectId ? prev : { scope: scopeProjectId, ids };
      return { scope: scopeProjectId, ids: [...ids, crewId] };
    });
    return queryClient.fetchQuery({
      queryKey: ["execution-presets", "crew", scopeProjectId, crewId],
      queryFn: ({ signal }) => presetsApi.getCrew(crewId, scopeProjectId, signal),
      staleTime: 10_000,
    });
  }, [queryClient, scopeProjectId]);

  const catalogStatus: "ready" | "loading" | "error" =
    catalogQuery.isError
      ? "error"
      : catalogQuery.isPending
        ? "loading"
        : "ready";

  const catalogError = catalogQuery.error instanceof Error ? catalogQuery.error.message : undefined;

  function retryCatalog() {
    void catalogQuery.refetch();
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

  const deleteCrewMutation = useMutation({
    mutationFn: (crewId: string) => presetsApi.deleteCrew(crewId),
    onSuccess: (_result, crewId) => {
      setRequestedState(prev =>
        prev.ids.includes(crewId) ? { ...prev, ids: prev.ids.filter(id => id !== crewId) } : prev,
      );
      queryClient.setQueriesData<PresetCatalogSnapshot>(
        { queryKey: ["execution-presets", "catalog"] },
        old => (old ? { ...old, crews: old.crews.filter(crew => crew.id !== crewId) } : old),
      );
      queryClient.removeQueries({
        predicate: query =>
          query.queryKey[0] === "execution-presets" &&
          query.queryKey[1] === "crew" &&
          query.queryKey[3] === crewId,
      });
      clearDeletedCrewMix(crewId);
      return queryClient.invalidateQueries({ queryKey: ["execution-presets"] });
    },
  });

  const presetMentions = useMemo<ComposerPresetMentionCandidate[]>(() => presets.map(preset => {
    const summary = presetSummaries.find(item => item.id === preset.id);
    const prov = providers.find(item => item.instanceId === preset.selection.instanceId);
    const effort = optionEffort(preset.selection, providers);
    const available = summary?.available ?? true;
    const forbidden = summary?.unavailableReason === "preset_forbidden";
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
  }), [presetSummaries, presets, providers, t]);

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
    const reusable = member.reuse.canFollowUp || member.reuse.reasonCode === "target_unavailable";
    return {
      kind: "child_thread",
      id: member.childThreadId,
      name: member.displayName,
      statusLabel: state?.label ?? member.latestStatus,
      driver: prov?.driver,
      modelLabel: member.actualTarget?.model ?? member.requestedTarget.model,
      status: reusable ? "ready" : "unavailable",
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
      const reusable = member.reuse.canFollowUp || member.reuse.reasonCode === "target_unavailable";
      map[`child_thread:${member.childThreadId}`] = reusable
        ? { status: "active" }
        : { status: "unavailable", reason: memberReuseStatusMessage(member.reuse, t) };
    }
    const catalogReady = catalogStatus === "ready";
    const providersReady = !providersLoading;
    const isKindReady = (kind: "preset" | "crew" | "child_thread" | "target") =>
      kind === "preset" || kind === "crew" ? catalogReady : kind === "child_thread" ? membersReady : providersReady;
    for (const ref of extractExecutionMentionRefs(doc)) {
      if (ref.kind === "target") {
        if (!providersReady) continue;
        const key = `target:${executionTargetKey(ref.target)}`;
        const provider = providers.find(item => item.instanceId === ref.target.instanceId);
        const ready = !!provider && provider.enabled && provider.installed
          && provider.availability !== "unavailable" && provider.status === "ready"
          && provider.models.some(model => model.slug === ref.target.model);
        map[key] = ready
          ? { status: "active" }
          : { status: "unavailable", reason: t("delegationAgentUnavailableProvider") };
        continue;
      }
      if (!isKindReady(ref.kind)) continue;
      const id = ref.kind === "preset" ? ref.presetId : ref.kind === "crew" ? ref.crewId : ref.childThreadId;
      const key = `${ref.kind}:${id}`;
      if (!map[key]) {
        map[key] = { status: "missing", reason: t("executionMentionMissing") };
      }
    }
    for (const chip of findBrokenExecutionChips(doc)) {
      if (!isKindReady(chip.kind)) continue;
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
    loadCrewDetail,
    catalogStatus,
    catalogConfirmed: catalogQuery.isSuccess && !catalogQuery.isFetching && !catalogQuery.isPlaceholderData,
    catalogError,
    retryCatalog,
    presetMentions,
    crewMentions,
    memberMentions,
    computeInvalidRefs,
    savePreset: (body: SaveAgentPresetBody) => savePresetMutation.mutateAsync(body),
    deletePreset: async (presetId: string) => { await deletePresetMutation.mutateAsync(presetId); },
    saveCrew: (body: SaveCrewBody) => saveCrewMutation.mutateAsync(body),
    deleteCrew: async (crewId: string) => { await deleteCrewMutation.mutateAsync(crewId); },
  };
}

export function useMainPresetResolution({
  mainPresetId,
  selection,
  baselineSelection,
  mode,
  baselineMode,
  providers,
  targetCwd,
  projectId,
  enabled,
}: {
  readonly mainPresetId: string | null;
  readonly selection: ModelSelection | undefined;
  readonly baselineSelection: ModelSelection | undefined;
  readonly mode: RuntimeMode;
  readonly baselineMode: RuntimeMode;
  readonly providers: readonly ServerProvider[];
  readonly targetCwd: string;
  readonly projectId: string | null;
  readonly enabled: boolean;
}) {
  const input: ResolveTargetBody | undefined = useMemo(() => {
    if (!enabled || !mainPresetId || !baselineSelection || !selection) return undefined;
    const normalizedSelection = normalizeSelectionForCompare(selection, providers);
    const normalizedBaseline = normalizeSelectionForCompare(baselineSelection, providers);
    const selectionOverridden = executionTargetKey(normalizedSelection) !== executionTargetKey(normalizedBaseline);
    const modeOverridden = mode !== baselineMode;
    return {
      presetId: mainPresetId,
      ...((selectionOverridden || modeOverridden) && {
        explicit: {
          ...(selectionOverridden && { selection: wireSelection(selection) }),
          ...(modeOverridden && { runtimeMode: mode }),
        },
      }),
      inherited: {
        selection: wireSelection(baselineSelection),
        runtimeMode: baselineMode,
        interactionMode: "default",
      },
      targetCwd,
      projectId,
      callerKind: "user_mention",
    };
  }, [baselineMode, baselineSelection, enabled, mainPresetId, mode, projectId, providers, selection, targetCwd]);

  return useQuery({
    queryKey: ["execution-presets", "resolve-target", input],
    queryFn: ({ signal }) => threads.resolveTarget(input!, signal),
    enabled: !!input,
    staleTime: 0,
    retry: false,
  });
}
