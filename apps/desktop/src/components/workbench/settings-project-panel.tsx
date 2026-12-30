import { usableSlot } from "@/features/thread/composer-options";
import { useProjectLabels } from "@/features/thread/project-read-label";
import { ProjectDirectoryAction } from "@/features/thread/project-directory-action";
import { RUNTIME_MODE_LABEL_KEYS } from "./runtime-mode-labels";
import { useModelPreferences, type SavedPreferences } from "./model-preferences-context";
import { SettingsTeam } from "./settings-team";
import { ModelPicker } from "./settings-model-picker";
import { RUNTIME_MODES, type CleanWorktreeRequest, type ThreadEnvMode } from "@workloom/contracts";
import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { SettingsSwitch } from "@/components/ui/settings-control-rows";
import { FormField } from "@/components/ui/form-field";
import { SettingsSelectRow } from "@/components/ui/settings-primitives";
import { SettingsSelect } from "@/components/ui/settings-control-rows";
import { ProjectWorktreesSection } from "./project-worktrees-section";
import type { WorkspaceProjectAsset } from "./settings-types";

import { useQuery } from "@tanstack/react-query";
import { apiQuery } from "@/api/orpc-client";

const INHERIT_OVERRIDE_VALUE = "__inherit__";

export function SelectedProjectPanel({
  projects,
  onSelectProject,
  globalEnv,
  globalMode,
  asset,
  copiedPath,
  onCopy,
  onRename,
  onPin,
  onArchive,
  onRestore,
  onCleanWorktree,
}: {
  readonly projects: readonly WorkspaceProjectAsset[];
  readonly onSelectProject: (id: string) => void;
  readonly globalEnv: ThreadEnvMode | null;
  readonly globalMode: string;
  readonly asset: WorkspaceProjectAsset;
  readonly copiedPath: string | null;
  readonly onCopy: (path: string) => void;
  readonly onRename: (name: string) => void;
  readonly onPin: (pinned: boolean) => void;
  readonly onArchive: () => void;
  readonly onRestore: () => void;
  readonly onCleanWorktree: (request: CleanWorktreeRequest) => void;
}) {
  const { t } = useTranslation(["workbench", "settings"]);
  const { labels, hints } = useProjectLabels(projects.map((item) => item.project));
  const [name, setName] = useState(asset.project.name);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const { modes, mode, values, instances, teams, select, projectDefaults } = useModelPreferences();
  const selection = values["project:" + asset.project.id] ?? values.global;
  const provider = selection
    ? instances.find((i) => i.instanceId === selection.instanceId)
    : instances.find((i) => i.enabled);
  const archived = asset.project.status === "archived";

  const [editing, setEditing] = useState(false);
  const customModel = !!values["project:" + asset.project.id];
  const baseKey = asset.project.id + ":base";
  const base = modes[baseKey];
  const branches = useQuery({
    ...apiQuery.projects.listBranches.queryOptions({ input: { params: { projectId: asset.project.id } } }),
    enabled: !!asset.project.repositoryIdentity && !archived,
  });
  const names = branches.data?.items.map((item) => item.name) ?? [];
  const count = [
    base,
    customModel,
    teams?.projects[asset.project.id] !== undefined,
    modes[asset.project.id + ":env"],
    modes[asset.project.id + ":mode"],
  ].filter(Boolean).length;
  const scope = "project:" + asset.project.id;
  const id = asset.project.id;
  const [undo, setUndo] = useState<((store: SavedPreferences["projectDefaults"]) => void) | null>(null);
  function reset() {
    if (projectDefaults) {
      const previous = projectDefaults.values[id];
      setUndo(() => (current: SavedPreferences["projectDefaults"]) => current?.replace(id, previous));
      projectDefaults.replace(id);
      return;
    }
    const restore = (previous: boolean) => {
      select(scope, previous ? (values[scope] ?? null) : null);
      teams?.change(id, previous ? teams.projects[id] : undefined);
      for (const key of [baseKey, id + ":env", id + ":mode"]) {
        mode(key, previous ? (modes[key] ?? "") : "");
      }
    };
    setUndo(() => () => restore(true));
    restore(false);
  }
  return (
    <div className="min-w-0">
      <div className="min-w-0">
        <div className="flex items-center gap-2 pb-1">
          <SettingsSelect
            aria-label={t("settings:workspaceSelectProject")}
            className="min-w-0 w-auto max-w-[48%] border-transparent bg-transparent px-1 font-semibold"
            value={asset.project.id}
            onValueChange={onSelectProject}
            options={projects.map(({ project }) => ({
              value: project.id,
              textValue: labels.get(project.id) ?? project.name,
              preserveI18n: true,
              label:
                project.status === "archived" ? (
                  project.name + " · " + t("settings:workspaceArchivedTab")
                ) : hints.has(project.id) ? (
                  <span className="flex min-w-0 gap-1">
                    <span className="truncate">{project.name}</span>
                    <span className="max-w-[70%] shrink-0 truncate">· {hints.get(project.id)}</span>
                  </span>
                ) : (
                  project.name
                ),
            }))}
          />
          {asset.busy && (
            <span className="flex shrink-0 items-center gap-1 text-xs text-sage">
              <span className="size-1.5 rounded-full bg-sage" />
              {t("settings:workspaceStatusBusy")}
            </span>
          )}
          {!archived && (count > 0 || undo) && (
            <Button
              size="xs"
              variant="outline"
              className="ml-auto shrink-0"
              onClick={
                count
                  ? reset
                  : () => {
                      undo?.(projectDefaults);
                      setUndo(null);
                    }
              }
            >
              {t(count ? "settings:restoreProjectDefaults" : "settings:undoProjectDefaults")}
            </Button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 pb-5">
          <code className="min-w-0 break-all font-mono-code text-xs text-secondary">
            <span className="sr-only">{t("settings:projectDirectory")}: </span>
            {asset.project.workspaceRoot}
          </code>
          <Button
            size="iconSm"
            variant="outline"
            aria-label={t("workbench:copyProjectPath")}
            onClick={() => onCopy(asset.project.workspaceRoot)}
          >
            {copiedPath === asset.project.workspaceRoot ? (
              <Check className="size-3.5 text-sage" aria-hidden="true" />
            ) : (
              <Copy className="size-3.5" aria-hidden="true" />
            )}
          </Button>
        </div>

        <fieldset disabled={archived} className="min-w-0 pb-3">
          <legend className="sr-only">{t("settings:projectOverrides")}</legend>
          <ModelPicker scope={scope} inherit groupReset />
          <SettingsTeam groupReset projectId={asset.project.id} />
          {[
            {
              id: "env",
              title: t("settings:workspaceDefaultEnvTitle"),
              base: globalEnv,
              choices: [
                ["local", t("settings:workspaceEnvLocal")],
                ["worktree", t("settings:workspaceEnvWorktree")],
              ],
            },
            {
              id: "mode",
              title: t("settings:providersDefaultModeTitle"),
              base: globalMode,
              choices: RUNTIME_MODES.map((id) => [id, t(RUNTIME_MODE_LABEL_KEYS[id])]),
            },
          ].map((row) => {
            const key = asset.project.id + ":" + row.id;
            const inheritedLabel = `${
              row.choices.find((c) => c[0] === row.base)?.[1] ?? t("settings:workspaceEnvProjectDecides")
            }`;
            return (
              <div key={key}>
                <SettingsSelectRow
                  className="py-3"
                  title={row.title}
                  value={modes[key] || INHERIT_OVERRIDE_VALUE}
                  onValueChange={(next) => mode(key, next === INHERIT_OVERRIDE_VALUE ? "" : next)}
                  options={[
                    {
                      value: INHERIT_OVERRIDE_VALUE,
                      label: inheritedLabel,
                      description: t("settings:inheritGlobal"),
                    },
                    ...row.choices.map(([id, label]) => ({
                      value: id!,
                      label: label!,
                      disabled:
                        row.id === "mode" &&
                        !provider?.supportedRuntimeModes?.some((supported) => supported === id),
                    })),
                  ]}
                />
                {row.id === "env" && asset.project.repositoryIdentity && (
                  <SettingsSelectRow
                    className="border-l border-hairline pl-3 py-1"
                    title={t("settings:workspaceBaseBranch")}
                    description={
                      branches.isError
                        ? t("workbench:projectsReadFailed")
                        : base && branches.data && !names.includes(base)
                          ? t("settings:workspaceBaseMissing")
                          : (modes[key] || globalEnv) === "local"
                            ? t("settings:baseForNewWorktrees")
                            : undefined
                    }
                    value={base || ":auto"}
                    onValueChange={(value) => mode(baseKey, value === ":auto" ? "" : value)}
                    options={[
                      { value: ":auto", label: t("settings:workspaceBaseAuto") },
                      ...[...new Set(base ? [base, ...names] : names)].map((name) => ({
                        value: name,
                        label: name,
                        disabled: !names.includes(name),
                      })),
                    ]}
                  />
                )}
              </div>
            );
          })}
        </fieldset>
        <details className="settings-disclosure border-t border-hairline py-3">
          <summary className="settings-fold px-0 text-page-title">
            {t("settings:manageWorktrees")}{" "}
            <span className="text-muted">
              {asset.slotsReadFailure ? "" : asset.slots.filter((slot) => usableSlot(slot, asset.project)).length}
            </span>
          </summary>
          <ProjectWorktreesSection
            project={asset.project}
            slots={asset.slots}
            busySlots={asset.busySlots}
            archived={archived}
            slotsStatus={asset.slotsStatus}
            pending={asset.slotsPending}
            readFailure={asset.slotsReadFailure}
            copiedPath={copiedPath}
            onCopy={onCopy}
            projectGit={asset.projectGit}
            dirtySlots={asset.dirtySlots}
            actionError={asset.actionError}
            onCleanWorktree={onCleanWorktree}
          />
        </details>
      </div>

      <details open={archived} className="settings-disclosure border-t border-hairline py-3">
        <summary className="settings-fold px-0 text-page-title">{t("workbench:projectManagement")}</summary>
        {!archived && (
          <div className="ml-auto flex items-center gap-4">
            <Button
              size="xs"
              variant="ghost"
              aria-expanded={editing}
              onClick={() => {
                setName(asset.project.name);
                setEditing(!editing);
              }}
            >
              {t("settings:editName")}
            </Button>
            <label className="flex cursor-pointer items-center gap-3 text-ui">
              {t("workbench:pinInSidebar")}
              <SettingsSwitch checked={asset.pinned} onCheckedChange={onPin} />
            </label>
          </div>
        )}
        {editing && !archived && (
          <div className="p-3">
            <form
              className="flex flex-wrap items-end gap-2 [&>label]:min-w-[180px] [&>label]:flex-1"
              onSubmit={(event) => {
                event.preventDefault();
                if (name.trim()) {
                  onRename(name.trim());
                  setEditing(false);
                }
              }}
            >
              <FormField
                label={t("workbench:projectName")}
                value={name}
                onValueChange={setName}
                maxLength={80}
                required
              />
              <Button
                type="submit"
                variant="outline"
                disabled={!name.trim() || asset.project.name === name.trim()}
              >
                {t("workbench:saveProject")}
              </Button>
            </form>
          </div>
        )}
        {!archived && (
          <ProjectDirectoryAction key={asset.project.id + asset.project.workspaceRoot} project={asset.project} />
        )}
        <div className="flex flex-col gap-2 px-1 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-0.5">
            <p className="text-xs text-secondary">
              {archived
                ? t("workbench:restoreProjectHint")
                : asset.busy
                  ? t("workbench:projectBusyHint")
                  : t("workbench:archiveProjectHint")}
            </p>
          </div>
          {archived ? (
            <Button size="sm" variant="outline" onClick={onRestore}>
              {t("workbench:restoreProject")}
            </Button>
          ) : (
            <div className="flex shrink-0 items-center gap-2">
              {confirmArchive ? (
                <Button size="sm" onClick={() => setConfirmArchive(false)}>
                  {t("workbench:cancelArchive")}
                </Button>
              ) : null}
              <Button
                size="sm"
                variant="danger"
                disabled={asset.busy}
                onClick={() => (confirmArchive ? onArchive() : setConfirmArchive(true))}
              >
                {confirmArchive ? t("workbench:confirmArchive") : t("workbench:archiveProject")}
              </Button>
            </div>
          )}
        </div>
      </details>
    </div>
  );
}
