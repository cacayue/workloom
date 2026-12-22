import { useModelPreferences } from "./model-preferences-context";
import { ModelPicker } from "./settings-model-picker";
import type { CleanWorktreeRequest, ThreadEnvMode } from "@workloom/contracts";
import { Check, Copy, Pin } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { FormField, ToggleField } from "@/components/ui/form-field";
import { SettingsRow, SettingsSelectRow } from "@/components/ui/settings-primitives";
import { ProjectBadge } from "./project-badge";
import { ProjectWorktreesSection } from "./project-worktrees-section";
import type { WorkspaceProjectAsset } from "./settings-types";

const INHERIT_OVERRIDE_VALUE = "__inherit__";

export function SelectedProjectPanel({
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
  readonly globalEnv: ThreadEnvMode | null;
  readonly globalMode: string;
  readonly asset: WorkspaceProjectAsset;
  readonly copiedPath: boolean;
  readonly onCopy: (path: string) => void;
  readonly onRename: (name: string) => void;
  readonly onPin: (pinned: boolean) => void;
  readonly onArchive: () => void;
  readonly onRestore: () => void;
  readonly onCleanWorktree: (request: CleanWorktreeRequest) => void;
}) {
  const { t } = useTranslation(["workbench", "settings"]);
  const [name, setName] = useState(asset.project.name);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const { modes, mode, values, instances } = useModelPreferences();
  const selection = values["project:" + asset.project.id] ?? values.global;
  const provider = selection ? instances.find(i => i.instanceId === selection.instanceId) : instances.find(i => i.enabled);
  const archived = asset.project.status === "archived";

  return (
    <div className="space-y-4 rounded-lg border border-hairline bg-surface p-4">
      <div className="flex min-w-0 items-center gap-2.5">
        <ProjectBadge projectId={asset.project.id} name={asset.project.name} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <strong className="min-w-0 truncate text-sm text-primary">{asset.project.name}</strong>
            {asset.pinned ? (
              <Pin className="size-3 shrink-0 text-muted" aria-hidden="true" />
            ) : null}
            {asset.busy ? (
              <span className="text-xs text-sage">{t("settings:workspaceStatusBusy")}</span>
            ) : null}
            {archived ? (
              <span className="text-xs text-muted">{t("workbench:archivedProject")}</span>
            ) : null}
          </div>
          <details><summary className="cursor-pointer text-xs">{t("settings:projectDirectory")}</summary>
          <code className="block break-all font-mono-code text-xs text-secondary">
            {asset.project.workspaceRoot}
          </code></details>
        </div>
        <Button
          size="iconSm"
          variant="outline"
          aria-label={t("workbench:copyProjectPath")}
          onClick={() => onCopy(asset.project.workspaceRoot)}
        >
          {copiedPath ? (
            <Check className="size-3.5 text-sage" aria-hidden="true" />
          ) : (
            <Copy className="size-3.5" aria-hidden="true" />
          )}
        </Button>
      </div>

      <fieldset disabled={archived} className="min-w-0 space-y-3">
        <form
          className="flex flex-wrap items-end gap-2 [&>label]:min-w-[180px] [&>label]:flex-1"
          onSubmit={(event) => {
            event.preventDefault();
            if (name.trim()) onRename(name.trim());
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
        <ToggleField
          label={t("workbench:pinInSidebar")}
          disabled={archived}
          checked={asset.pinned}
          onChange={onPin}
        />
      </fieldset>

      <fieldset disabled={archived} className="space-y-3">
        <legend className="text-sm font-semibold">{t("settings:projectOverrides")}</legend>
        <SettingsRow title={t("settings:projectModel")}>
          <ModelPicker scope={"project:" + asset.project.id} inherit />
        </SettingsRow>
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
            choices: [
              ["auto", t("workbench:runtimeAuto")],
              ["read-only", t("workbench:runtimeRead")],
              ["approval-required", t("workbench:runtimeAsk")],
              ["auto-accept-edits", t("workbench:runtimeEdit")],
              ["full-access", t("workbench:runtimeFull")],
            ],
          },
        ].map((row) => {
          const key = asset.project.id + ":" + row.id;
          const inheritedLabel = `${t("settings:inheritGlobal")} · ${
            row.choices.find((c) => c[0] === row.base)?.[1] ??
            t("settings:workspaceEnvProjectDecides")
          }`;
          return (
            <SettingsSelectRow
              key={key}
              title={row.title}
              value={modes[key] || INHERIT_OVERRIDE_VALUE}
              onValueChange={(next) => mode(key, next === INHERIT_OVERRIDE_VALUE ? "" : next)}
              options={[
                { value: INHERIT_OVERRIDE_VALUE, label: inheritedLabel },
                ...row.choices.map(([id, label]) => ({
                  value: id!,
                  label: label!,
                  disabled:
                    row.id === "mode" &&
                    !provider?.supportedRuntimeModes?.some((supported) => supported === id),
                })),
              ]}
            />
          );
        })}
      </fieldset>
      <details><summary className="cursor-pointer text-sm">{t("settings:manageWorktrees")}</summary>
      <ProjectWorktreesSection
        project={asset.project}
        slots={asset.slots}
        busySlots={asset.busySlots}
        archived={archived}
        slotsStatus={asset.slotsStatus}
        onCopy={onCopy}
        projectGit={asset.projectGit}
        dirtySlots={asset.dirtySlots}
        actionError={asset.actionError}
        onCleanWorktree={onCleanWorktree}
      />
      </details>

      <div className="flex flex-col gap-2 border-t border-hairline pt-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-0.5">
          <h3 className="text-xs font-semibold text-primary">
            {archived ? t("workbench:restoreProject") : t("workbench:archiveProject")}
          </h3>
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
    </div>
  );
}
