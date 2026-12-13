import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Dialog } from "@/components/ui/dialog";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  defaultServerSettings as defaults,
  RUNTIME_MODES,
  type Project,
  type ThreadSummary,
  type SettingsSnapshot,
  type SettingsPatch,
} from "@workloom/contracts";
import { api, apiQuery } from "@/api/orpc-client";
import { SettingsModal } from "@/components/workbench/settings-shell";
import { savedModelPreferences } from "./saved-model-preferences";
import type {
  GeneralSettingsState,
  SettingsPageCallbacks,
  SettingsSectionId,
} from "@/components/workbench/settings-types";
import { healthQueryOptions } from "@/features/host/api";
import type { InstanceControls } from "./provider-instance-controls";
import { providersQueryOptions, useRefreshProviders } from "@/features/providers/api/queries";
import { projectCommands, projectsQuery } from "@/features/thread/api";
import { useWorkspaceBranches } from "@/features/thread/use-workspace-branches";
import { useUiStore } from "@/stores/ui-store";
import type { useSettings } from "@/features/settings/use-settings";

type Props = { projects: readonly Project[]; rows: readonly ThreadSummary[] };
function general(
  s: Pick<
    SettingsSnapshot["settings"],
    "workbench" | "continueThreadsAfterRestart"
  >,
): GeneralSettingsState {
  return {
    localePreference: s.workbench.localePreference,
    theme: s.workbench.theme,
    followUpBehavior: s.workbench.followUpBehavior,
    continueThreadsAfterRestart: s.continueThreadsAfterRestart,
    collapseLongResponses: s.workbench.collapseLongReplies,
    sidebarProjectSort:
      s.workbench.sidebarProjectSort === "pinned_recent"
        ? "pinned-recent"
        : s.workbench.sidebarProjectSort,
    sidebarGroupRunning: s.workbench.sidebarRunningGroup,
  };
}
export function WorkbenchSettings({
  settings,
  ...props
}: Props & { settings: ReturnType<typeof useSettings> }) {
  const { t } = useTranslation(["settings", "workbench"]);
  const open = useUiStore((s) => s.settingsOpen);
  const { snapshot, change } = settings;
  if (!open) return null;
  if (!snapshot.data)
    return (
      <Dialog
        open
        onOpenChange={useUiStore.getState().setSettingsOpen}
        title={t("title")}
        closeLabel={t("close")}
      >
        <output>
          {snapshot.error?.message ?? t("workbench:loadingInstances")}
        </output>
        {snapshot.error && (
          <button onClick={() => void snapshot.refetch()}>
            {t("diagnosticReload")}
          </button>
        )}
      </Dialog>
    );
  return (
    <OpenSettings
      {...props}
      data={snapshot.data}
      update={change.mutate}
      error={change.error}
      busy={change.isPending}
    />
  );
}
function OpenSettings({
  projects,
  rows,
  data,
  update,
  error,
  busy,
}: Props & {
  data: SettingsSnapshot;
  update(p: SettingsPatch): void;
  error: Error | null;
  busy: boolean;
}) {
  const { t } = useTranslation("workbench");
  const ui = useUiStore();
  const [section, setSection] = useState<SettingsSectionId>(
    ui.settingsTarget?.section ?? "general",
  );
  const [selectedId, setSelectedId] = useState(
    ui.settingsTarget?.projectId,
  );
  const id = selectedId ?? projects.find(p => p.status === "active")?.id ?? projects[0]?.id ?? "";
  const branches = useWorkspaceBranches(projects.find((p) => p.id === id));
  function select(next: string) {
    branches.remove.reset();
    setSelectedId(next);
  }
  const client = useQueryClient();
  const catalog = useQuery(providersQueryOptions());
  const providers = catalog.data?.providers ?? [];
  const drivers = catalog.data?.drivers ?? [];
  const refresh = useRefreshProviders();
  const health = useQuery(healthQueryOptions());
  const storage = useQuery(apiQuery.settings.get.queryOptions({
    enabled: section === "system",
    refetchInterval: ({ state }) => state.status === "success" && state.data?.storage.some(entry => entry.status === "measuring")
      ? 750 : false,
  }));
  const action = useMutation({
    mutationFn: (f: () => Promise<unknown>) => f(),
  });
  const reset = (f: () => Promise<SettingsSnapshot>) =>
    action.mutate(async () =>
      client.setQueryData(apiQuery.settings.get.queryKey(), await f()),
    );
  const projectAction = (f: () => Promise<Project>) =>
    action.mutate(async () => {
      const updated = await f();
      const previous = projects.find((p) => p.id === updated.id);
      if (previous && previous.status !== updated.status)
        select(
          projects.find(
            (p) => p.id !== updated.id && p.status === previous.status,
          )?.id ?? updated.id,
        );
      await client.invalidateQueries({ queryKey: projectsQuery().queryKey });
    });
  const s = data.settings;
  const configured = Object.keys(s.providerInstances);
  const ids = configured.length ? configured : providers.map(p => p.instanceId);
  const instances = ids.map((instanceId) => {
    const p = providers.find((item) => item.instanceId === instanceId);
    const entry = s.providerInstances[instanceId];
    const config = entry?.config;
    return {
      instanceId,
      driver: entry?.driver ?? p?.driver ?? instanceId,
      displayName: entry?.displayName ?? p?.displayName ?? instanceId,
      ...(p && { auth: p.auth, version: p.version }),
      ...(p?.message && { providerMessage: p.message }),
      status: p?.status ?? ("pending" as const),
      enabled: entry?.enabled ?? p?.enabled ?? false,
      ...(p?.supportedRuntimeModes && { supportedRuntimeModes: p.supportedRuntimeModes }),
      reserved: !entry,
      binaryPath: config?.binaryPath ?? "",
      homePath: config?.homePath ?? "",
      launchArgs: config?.launchArgs ?? "",
      customModels: config?.customModels ?? [],
    };
  });
  // PATCH replaces the instance map. Materialize implicit defaults, but leave private config on the Host.
  const envelopes = Object.fromEntries(instances.map(({ instanceId, driver, enabled }) => {
    const { config: _config, ...entry } = s.providerInstances[instanceId] ?? { driver, enabled };
    return [instanceId, entry];
  }));
  function instance(id: string, patch: Partial<SettingsSnapshot["settings"]["providerInstances"][string]>) {
    update({ providerInstances: { ...envelopes, [id]: { ...envelopes[id]!, ...patch } } });
  }
  const controls: InstanceControls = {
    drivers,
    add(driver, displayName) {
      const info = drivers.find(item => item.driverKind === driver);
      if (!info || (!info.supportsMultipleInstances && instances.some(item => item.driver === driver))) return;
      const id = "provider-" + crypto.randomUUID();
      update({ providerInstances: { ...envelopes, [id]: { driver, displayName, enabled: true } } });
    },
    rename: (id, displayName) => instance(id, { displayName }),
    remove(id) {
      const { [id]: _removed, ...remaining } = envelopes;
      update({ providerInstances: remaining });
    },
    refresh: id => refresh.mutate(id),
    feedback: Object.fromEntries(instances
      .filter(i => !refresh.isIdle && i.enabled && (!refresh.variables || refresh.variables === i.instanceId))
      .map(i => [i.instanceId, refresh.isPending ? "pending" : refresh.isError ? "failed" : "success"])),
    ...(refresh.isSuccess && { checked: new Date(refresh.submittedAt).toLocaleTimeString() }),
  };
  const saved = savedModelPreferences(s, update);
  const onChangeGeneral: SettingsPageCallbacks["onChangeGeneral"] = (
    key,
    v,
  ) => {
    if (key === "continueThreadsAfterRestart")
      return update({ continueThreadsAfterRestart: Boolean(v) });
    const wire =
      key === "collapseLongResponses"
        ? "collapseLongReplies"
        : key === "sidebarGroupRunning"
          ? "sidebarRunningGroup"
          : key;
    update({
      workbench: { [wire]: v === "pinned-recent" ? "pinned_recent" : v },
    });
  };
  const descriptions = {
    settings: "storageSettingsDesc",
    stateDb: "storageStateDbDesc",
    attachments: "storageAttachmentsDesc",
    scratch: "storageScratchDesc",
    worktrees: "storageWorktreesDesc",
  } as const;
  const message = error ?? action.error ?? branches.remove.error ?? (section === "providers" ? refresh.error ?? catalog.error
    : section === "system" ? storage.error : null);
  return (
    <SettingsModal
      pending={busy || refresh.isPending || action.isPending || branches.remove.isPending}
      feedback={message?.message}
      open
      onOpenChange={ui.setSettingsOpen}
      activeSection={section}
      saved={saved}
      general={general(s)}
      generalDefaults={general(defaults)}
      diagnostic={{
        corrupt: data.diagnostics.some(
          (d) => d.field === data.meta.settingsPath,
        ),
        filePath: data.meta.settingsPath,
        schemaVersion: data.meta.schemaVersion,
        errorDetail: data.diagnostics
          .map((d) => d.field + ": " + d.message)
          .join("; "),
        pending: action.isPending,
      }}
      providers={{
        controls,
        instances,
        availableModels: providers.flatMap((p) =>
          p.models
            .filter((m) => !m.isCustom)
            .map((m) => ({
              key: p.instanceId + ":" + m.slug,
              instanceId: p.instanceId,
              model: m.slug,
              label: m.name,
              descriptors: m.capabilities?.optionDescriptors ?? [],
            })),
        ),
        defaultModel: s.defaultModelSelection,
        defaultRuntimeMode: s.defaultRuntimeMode,
        supportedRuntimeModes: RUNTIME_MODES,
      }}
      workspacePolicy={s}
      selectedProjectId={id}
      projects={projects.map((project) => {
        const running = rows.filter(
          (r) => r.projectId === project.id && r.activeRun,
        );
        return {
          project,
          pinned: ui.pinnedProjectIds.includes(project.id),
          busy: !!running.length,
          slots: project.id === id ? (branches.slots.data ?? []) : [],
          busySlots: new Set(running.flatMap((r) => r.worktreeId ?? [])),
          ...(project.id === id && { dirtySlots: new Set(
            branches.slots.data?.filter((sl) => sl.dirty).map((sl) => sl.id),
          ),
          projectGit: branches.overview.data,
          slotsStatus: branches.slots.isPending
            ? t("worktreesLoading")
            : (branches.slots.error?.message ??
              (branches.remove.data?.branchPreservedReason === "unmerged"
                ? t("workspaceKeptBranch")
                : "")),
          actionError: message?.message }),
        };
      })}
      system={{
        transfer: { projects, rows },
        envLocks: data.meta.envLocks,
        hostStatus: health.isPending
          ? "checking"
          : health.data?.status === "ok"
            ? "online"
            : "offline",
        hostEndpoint: location.origin,
        hostVersion: "—",
        providerCounts: {
          total: providers.length,
          ready: providers.filter((p) => p.status === "ready").length,
          warning: providers.filter((p) => p.status === "warning").length,
          error: providers.filter((p) => p.status === "error").length,
          disabled: providers.filter((p) => p.status === "disabled").length,
        },
        storageEntries: data.storage.map((e) => ({
          ...e,
          ...(storage.isError && e.status === "measuring" && { status: "unavailable" as const }),
          title: e.path.split("/").pop() ?? e.id,
          descriptionKey: descriptions[e.id],
          sizeLabel: e.bytes === null ? null : e.bytes + " B",
        })),
      }}
      callbacks={{
        onChangeSection: setSection,
        onChangeGeneral,
        onResetGeneralField: (k) => onChangeGeneral(k, general(defaults)[k]),
        onRestoreGeneralDefaults: () =>
          reset(async () => {
            const snapshot = await api.settings.resetWorkbench();
            return snapshot.settings.continueThreadsAfterRestart ===
              defaults.continueThreadsAfterRestart
              ? snapshot
              : api.settings.update({
                  body: {
                    continueThreadsAfterRestart:
                      defaults.continueThreadsAfterRestart,
                  },
                });
          }),
        onReloadDiagnostic: () => reset(() => api.settings.reload()),
        onResetDiagnosticOverwrite: () =>
          reset(() =>
            api.settings.overwriteDefaults({ body: { confirm: true } }),
          ),
        onChangeDefaultRuntimeMode: (v) => update({ defaultRuntimeMode: v }),
        onResetDefaultRuntimeMode: () =>
          update({ defaultRuntimeMode: defaults.defaultRuntimeMode }),
        onToggleProviderEnabled: (id, v) => instance(id, { enabled: v }),
        onCommitProviderField: (id, k, v) => instance(id, { config: { [k]: v } }),
        onAddCustomModel: (id, v) =>
          instance(id, { config: {
            customModels: [
              ...instances.find((i) => i.instanceId === id)!.customModels,
              v,
            ],
          } }),
        onRemoveCustomModel: (id, v) =>
          instance(id, { config: {
            customModels: instances
              .find((i) => i.instanceId === id)!
              .customModels.filter(
                (m) => (typeof m === "string" ? m : m.slug) !== v,
              ),
          } }),
        onChangeWorkspacePolicy: (k, v) => update({ [k]: v }),
        onResetWorkspaceField: (k) => update({ [k]: defaults[k] }),
        onSelectProject: select,
        onPinProject: ui.setProjectPinned,
        onRenameProject: (id, name) =>
          projectAction(() => projectCommands.rename(id, name)),
        onRestoreProject: (id) =>
          projectAction(() => projectCommands.restore(id)),
        onArchiveProject: (id) =>
          projectAction(() => projectCommands.archive(id)),
        onCleanWorktree: (projectId, request) => {
          if (projectId === id) branches.remove.mutate(request);
        },
        onCopyPath: (path) => navigator.clipboard.writeText(path),
      }}
    />
  );
}
