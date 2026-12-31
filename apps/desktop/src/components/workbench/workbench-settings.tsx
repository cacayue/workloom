import { MessageDialog } from "@/components/ui/action-dialogs";
import { readDiagnosticError } from "@/api/error-message";
import { DelayedFeedback } from "@/components/ui/delayed-feedback";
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
} from "@workloom/contracts";
import { ApiClientError, apiQuery } from "@/api/orpc-client";
import { SettingsModal } from "@/components/workbench/settings-shell";
import { savedModelPreferences } from "./saved-model-preferences";
import type {
  GeneralSettingsState,
  SettingsPageCallbacks,
  SettingsSectionId,
} from "@/components/workbench/settings-types";
import { healthQueryOptions, useHostStatus } from "@/features/host/api";
import type { InstanceControls } from "./provider-instance-controls";
import { useRefreshProviders } from "@/api/use-refresh-providers";
import { providersQueryOptions } from "@/features/providers/api/queries";
import { projectCommands, projectsQuery } from "@/features/thread/api";
import { useWorkspaceBranches } from "@/features/thread/use-workspace-branches";
import { useUiStore } from "@/stores/ui-store";
import type { useThreadIndex } from "@/features/thread/thread-index";
import { useSettingsChange, type useSettings } from "@/features/settings/use-settings";

type Props = {
  projectList: Pick<ReturnType<typeof useThreadIndex>["projectList"], "data" | "isError" | "refetch">;
  projectsWaiting: boolean;
  rows: readonly ThreadSummary[];
};
function general(
  s: Pick<
    SettingsSnapshot["settings"],
    "workbench" | "continueThreadsAfterRestart"
  >,
): GeneralSettingsState {
  return {
    localePreference: s.workbench.localePreference,
    theme: s.workbench.theme,
    crewRouting: s.workbench.crewRouting ?? "prefer",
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
  const { t } = useTranslation("settings");
  const open = useUiStore((s) => s.settingsOpen);
  const { snapshot, change } = settings;
  const { t: errors } = useTranslation("errors");
  if (!open) return null;
  if (!snapshot.data && snapshot.error) {
    const { raw } = readDiagnosticError(snapshot.error);
    return <MessageDialog open title={errors("settingsUnavailable")} description={errors("settingsReadFailed")}
      details={raw} closeLabel={t("close")} onClose={() => useUiStore.getState().setSettingsOpen(false)}
      pending={snapshot.isFetching} primaryAction={{ label: t("diagnosticReload"), onClick: () => void snapshot.refetch() }} />;
  }
  if (!snapshot.data)
    return (
      <Dialog
        open
        onOpenChange={useUiStore.getState().setSettingsOpen}
        title={t("title")}
        closeLabel={t("close")}
      >
        <DelayedFeedback><output>{t("loadingSettings")}</output></DelayedFeedback>
      </Dialog>
    );
  return (
    <OpenSettings
      {...props}
      snapshot={snapshot}
      data={snapshot.data}
      change={change}
    />
  );
}
function OpenSettings({
  projectList,
  projectsWaiting,
  rows,
  data,
  snapshot,
  change,
}: Props & {
  data: SettingsSnapshot;
  snapshot: ReturnType<typeof useSettings>["snapshot"];
  change: ReturnType<typeof useSettings>["change"];
}) {
  const { t } = useTranslation(["workbench", "settings"]);
  const { mutate: update, error } = change;
  // Blurring the directory can also activate a switch. Serialize both writes,
  // but keep the directory result attached to its own draft.
  const directory = useSettingsChange();
  const busy = change.isPending || directory.isPending;
  const onChangeWorkspacePolicy: SettingsPageCallbacks["onChangeWorkspacePolicy"] = (key, value) => {
    const save = key === "worktreesDirectory" ? directory.mutate : update;
    save({ [key]: value });
  };
  const ui = useUiStore();
  const [section, setSection] = useState<SettingsSectionId>(
    ui.settingsTarget?.section ?? "general",
  );
  const [selectedId, setSelectedId] = useState(
    ui.settingsTarget?.projectId,
  );
  const projects = projectList.data ?? [];
  const defaultProjectId = projects.find(p => p.status === "active")?.id ?? projects[0]?.id ?? "";
  const id = selectedId ?? defaultProjectId;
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
  const hostStatus = useHostStatus();
  const hostVersion = useQuery({
    queryKey: ["host-version", location.origin],
    enabled: section === "system" && hostStatus === "online",
    queryFn: async ({ signal }) => {
      const response = await fetch("/healthz", { signal });
      return response.ok ? response.headers.get("x-workloom-version") : null;
    },
  });
  const storage = useQuery(apiQuery.settings.get.queryOptions({
    enabled: section === "system",
    refetchInterval: ({ state }) => state.status === "success" && state.data?.storage.some(entry => entry.status === "measuring")
      ? 750 : false,
  }));
  const action = useMutation({
    mutationFn: (f: () => Promise<unknown>) => f(),
  });
  const projectAction = (f: () => Promise<Project>) =>
    action.mutate(async () => {
      const updated = await f();
      const previous = projects.find((p) => p.id === updated.id);
      if (previous && previous.status !== updated.status) {
        const next = projects.find(
          (p) => p.id !== updated.id && p.status === previous.status,
        )?.id ?? updated.id;
        // A completed project action must not take over a newer selection.
        setSelectedId(current => (current ?? defaultProjectId) === updated.id ? next : current);
      }
      await client.invalidateQueries({ queryKey: projectsQuery().queryKey });
    });
  const s = data.settings;
  const configured = Object.keys(s.providerInstances);
  const ids = [...new Set([...configured, ...providers.map(p => p.instanceId)])];
  const instances = ids.map((instanceId) => {
    const p = providers.find((item) => item.instanceId === instanceId);
    const entry = s.providerInstances[instanceId];
    const config = entry?.config;
    return {
      instanceId,
      driver: entry?.driver ?? p?.driver ?? instanceId,
      displayName: entry?.displayName ?? p?.displayName ?? instanceId,
      ...(p && { auth: p.auth, version: p.version, runtimeHome: p.runtimePaths?.homePath, executablePath: p.executablePath }),
      ...(p?.message && { providerMessage: p.message }),
      status: p?.status ?? ("pending" as const),
      enabled: entry?.enabled ?? p?.enabled ?? false,
      ...(p?.supportedRuntimeModes && { supportedRuntimeModes: p.supportedRuntimeModes }),
      installed: p?.installed ?? false,
      binaryPath: config?.binaryPath ?? "",
      homePath: config?.homePath ?? "",
      launchArgs: config?.launchArgs ?? "",
      customModels: config?.customModels ?? [],
    };
  });
  // PATCH replaces the instance map. Materialize implicit defaults, but leave private config on the Host.
  const envelopes = Object.fromEntries(instances.map(({ instanceId, driver, enabled, displayName }) => {
    const { config: _config, ...entry } = s.providerInstances[instanceId] ?? { driver, enabled, displayName };
    return [instanceId, entry];
  }));
  function instance(id: string, patch: Partial<SettingsSnapshot["settings"]["providerInstances"][string]>) {
    update({ providerInstances: { ...envelopes, [id]: { ...envelopes[id]!, ...patch } } });
  }
  const controls: InstanceControls = {
    drivers,
    refresh: id => refresh.mutate(id),
    feedback: Object.fromEntries(instances
      .filter(i => !refresh.isIdle && i.enabled && refresh.variables === i.instanceId)
      .map(i => [i.instanceId, refresh.isPending ? "pending" : refresh.isError ? "failed" : "success"])),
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
  const removal = branches.remove.variables?.projectId === id ? branches.remove : undefined;
  const offline = hostStatus === "offline";
  const reloadFailed = change.isError && change.variables === "reload";
  const rejected = directory.error;
  const directoryError = rejected instanceof ApiClientError && rejected.status === 400 &&
    typeof directory.variables === "object" && "worktreesDirectory" in directory.variables && directory.variables.worktreesDirectory !== undefined
    ? {
        value: directory.variables.worktreesDirectory,
        message: rejected.errorInfo.code === "Http:InvalidInput" && rejected.errorInfo.params?.reason === "worktreesDirectoryNotAbsolute"
          ? t("settings:workspaceWorktreesDirAbsolute")
          : rejected.message,
      }
    : undefined;
  const message = (reloadFailed ? null : error) ?? (directoryError ? null : rejected) ?? action.error ?? (section === "providers" ? catalog.error
    : section === "system" ? storage.error : null);
  const offlineDuplicate = (cause: unknown) => offline && cause instanceof ApiClientError && cause.errorInfo.code === "Client:NetworkError";
  return (
    <SettingsModal
      pending={busy || action.isPending || !!removal?.isPending}
      feedback={offlineDuplicate(message) ? undefined : message?.message}
      refreshIssue={offline || snapshot.isError || reloadFailed ? {
        kind: offline ? "offline" : "stale",
        retry: () => {
          if (offline) void client.refetchQueries({ queryKey: healthQueryOptions().queryKey });
          if (reloadFailed) update("reload");
          else void snapshot.refetch();
        },
      } : undefined}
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
        pending: busy,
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
              isDefault: m.isDefault,
              label: m.name,
              descriptors: m.capabilities?.optionDescriptors ?? [],
            })),
        ),
        defaultModel: s.defaultModelSelection,
        defaultRuntimeMode: s.defaultRuntimeMode,
        supportedRuntimeModes: RUNTIME_MODES,
      }}
      workspacePolicy={{ ...s, worktreesDirectoryError: directoryError }}
      selectedProjectId={id}
      {...(ui.settingsTarget?.section === "workspace" && { initialProjectScope: selectedId !== undefined })}
      projectRead={projectList.data ? undefined : projectList.isError
        ? { state: "failed", retry: () => void projectList.refetch() }
        : { state: "pending", visible: projectsWaiting }}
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
          ), }),
          projectGit: branches.overview.data,
          ...(project.id === id && {
            slotsStatus: removal?.isSuccess
              ? "removed" in removal.data
                ? t("missingRemoved", { total: removal.data.removed })
                : t(removal.data.branchPreservedReason === "unmerged" ? "workspaceKeptBranch" : "workspaceCleanSucceeded")
              : branches.slots.isFetching && !branches.slots.isError && !branches.slots.data ? t("worktreesLoading") : undefined,
            slotsPending: branches.slots.isError || !!removal?.isPending || (!!removal?.isSuccess && branches.slots.isFetching),
            slotsReadFailure: branches.slots.isError && !offline
              ? { hasPrevious: !!branches.slots.data, retry: () => void branches.slots.refetch() } : undefined,
            actionError: offlineDuplicate(removal?.error) ? undefined : removal?.error?.message,
          }),
        };
      })}
      system={{
        transfer: { projects, rows },
        envLocks: data.meta.envLocks,
        hostStatus,
        hostEndpoint: location.origin,
        hostVersion: hostStatus === "online" && hostVersion.isSuccess ? hostVersion.data ?? "—" : "—",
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
        onRestoreGeneralDefaults: () => update("restoreGeneral"),
        onReloadDiagnostic: () => update("reload"),
        onResetDiagnosticOverwrite: () => update("overwriteDefaults"),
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
        onChangeWorkspacePolicy,
        onResetWorkspaceField: (k) => onChangeWorkspacePolicy(k, defaults[k]),
        onSelectProject: select,
        onPinProject: ui.setProjectPinned,
        onRenameProject: (id, name) =>
          projectAction(() => projectCommands.rename(id, name)),
        onRestoreProject: (id) =>
          projectAction(() => projectCommands.restore(id)),
        onArchiveProject: (id) =>
          projectAction(() => projectCommands.archive(id)),
        onCleanWorktree: (projectId, request) => {
          if (projectId === id) branches.remove.mutate({ ...request, projectId });
        },
        onCopyPath: (path) => navigator.clipboard.writeText(path),
      }}
    />
  );
}
