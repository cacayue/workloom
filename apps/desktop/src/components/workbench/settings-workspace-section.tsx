import { Input } from "@base-ui/react/input";
import type { CleanWorktreeRequest, ThreadEnvMode } from "@workloom/contracts";
import { Pin } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StatusDot } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SettingsRow, SettingsSection, SettingsSwitchRow } from "@/components/ui/settings-primitives";
import { cn } from "@/lib/cn";
import { ProjectBadge } from "./project-badge";
import type { WorkspacePolicyState, WorkspaceProjectAsset } from "./settings-types";

import {SelectedProjectPanel} from "./settings-project-panel";
const selectClassName =
  "h-8 w-full min-w-[200px] rounded-md border border-hairline bg-canvas px-2.5 text-xs text-primary focus:border-strong";

export interface SettingsWorkspaceSectionProps {
  readonly globalMode: string;
  readonly policy: WorkspacePolicyState;
  readonly projects: readonly WorkspaceProjectAsset[];
  readonly selectedProjectId: string | null;
  readonly onChangePolicy: <
    K extends "defaultThreadEnvMode" | "worktreesDirectory" | "newWorktreesStartFromOrigin",
  >(
    key: K,
    value: WorkspacePolicyState[K],
  ) => void;
  readonly onResetPolicyField: (
    key: "defaultThreadEnvMode" | "worktreesDirectory" | "newWorktreesStartFromOrigin",
  ) => void;
  readonly onSelectProject: (projectId: string) => void;
  readonly onRenameProject: (projectId: string, name: string) => void;
  readonly onPinProject: (projectId: string, pinned: boolean) => void;
  readonly onArchiveProject: (projectId: string) => void;
  readonly onRestoreProject: (projectId: string) => void;
  readonly onCleanWorktree: (projectId: string, request: CleanWorktreeRequest) => void;
  readonly onCopyPath: (path: string) => void;
}

export function SettingsWorkspaceSection({
  globalMode,
  policy,
  projects,
  selectedProjectId,
  onChangePolicy,
  onResetPolicyField,
  onSelectProject,
  onRenameProject,
  onPinProject,
  onArchiveProject,
  onRestoreProject,
  onCleanWorktree,
  onCopyPath,
}: SettingsWorkspaceSectionProps) {
  const { t } = useTranslation(["settings", "workbench"]);
  const [emptyTab, setFilterTab] = useState<"active" | "archived">(() => projects.find(p=>p.project.id===selectedProjectId)?.project.status === "archived" ? "archived" : "active");
  const [worktreesDirDraft, setWorktreesDirDraft] = useState(policy.worktreesDirectory);
  const [syncedDir, setSyncedDir] = useState(policy.worktreesDirectory);
  const [copyFailed,setCopyFailed] = useState(false);
  const [copiedPath, setCopiedPath] = useState(false);

  if (syncedDir !== policy.worktreesDirectory) {
    setSyncedDir(policy.worktreesDirectory);
    setWorktreesDirDraft(policy.worktreesDirectory);
  }

  const activeProjects = projects.filter((item) => item.project.status === "active");
  const archivedProjects = projects.filter((item) => item.project.status === "archived");
  const filterTab = projects.find(item => item.project.id === selectedProjectId)?.project.status ?? emptyTab;
  const visibleProjects = filterTab === "active" ? activeProjects : archivedProjects;
  const selectedAsset =
    visibleProjects.find((item) => item.project.id === selectedProjectId) ??
    visibleProjects[0] ??
    null;

  return (
    <div className="space-y-6">
      <SettingsSection id="settings-workspace-policy" title={t("workspacePolicyGroup")}>
        <SettingsRow
          id="settings-row-default-env-mode"
          title={t("workspaceDefaultEnvTitle")}
          titleFor="settings-default-env-mode"
          description={t("workspaceDefaultEnvDesc")}
          isModified={policy.defaultThreadEnvMode !== null}
          resetLabel={t("resetRow")}
          onReset={() => onResetPolicyField("defaultThreadEnvMode")}
          envLocked={policy.envLocks?.defaultThreadEnvMode}
          control={
            <select
              id="settings-default-env-mode"
              className={selectClassName}
              value={policy.defaultThreadEnvMode ?? ""}
              onChange={(event) => {
                const value = event.currentTarget.value;
                onChangePolicy(
                  "defaultThreadEnvMode",
                  value === "" ? null : (value as ThreadEnvMode),
                );
              }}
            >
              <option value="">{t("workspaceEnvProjectDecides")}</option>
              <option value="local">{t("workspaceEnvLocal")}</option>
              <option value="worktree">{t("workspaceEnvWorktree")}</option>
            </select>
          }
        />

        <SettingsRow
          id="settings-row-worktrees-dir"
          title={t("workspaceWorktreesDirTitle")}
          titleFor="settings-worktrees-directory"
          description={t("workspaceWorktreesDirDesc")}
          isModified={policy.worktreesDirectory !== ""}
          resetLabel={t("resetRow")}
          onReset={() => onResetPolicyField("worktreesDirectory")}
          envLocked={policy.envLocks?.worktreesDirectory}
          control={
            <div className="w-full min-w-[220px] space-y-1">
              <Input
                id="settings-worktrees-directory"
                value={worktreesDirDraft}
                placeholder={t("workspaceWorktreesDirPlaceholder")}
                autoCapitalize="none"
                spellCheck={false}
                onValueChange={setWorktreesDirDraft}
                onBlur={() => {
                  const trimmed = worktreesDirDraft.trim();
                  if (trimmed !== policy.worktreesDirectory)
                    onChangePolicy("worktreesDirectory", trimmed);
                }}
                onKeyDown={(event) => {
                  if (event.nativeEvent.isComposing) return;
                  if (event.key === "Enter") {
                    event.preventDefault();
                    const trimmed = worktreesDirDraft.trim();
                    if (trimmed !== policy.worktreesDirectory)
                      onChangePolicy("worktreesDirectory", trimmed);
                  } else if (event.key === "Escape") {
                    event.preventDefault();
                    setWorktreesDirDraft(policy.worktreesDirectory);
                  }
                }}
                className="h-8 w-full rounded-md border border-hairline bg-canvas px-2.5 font-mono-code text-xs text-primary placeholder:text-muted focus:border-strong"
              />
              {policy.worktreesDirectoryError ? (
                <p role="alert" className="text-[11px] text-danger">
                  {policy.worktreesDirectoryError}
                </p>
              ) : null}
            </div>
          }
        />

        <SettingsSwitchRow
          id="settings-row-origin-start"
          title={t("workspaceOriginTitle")}
          description={t("workspaceOriginDesc")}
          checked={policy.newWorktreesStartFromOrigin}
          onCheckedChange={(checked) => onChangePolicy("newWorktreesStartFromOrigin", checked)}
          isModified={!policy.newWorktreesStartFromOrigin}
          resetLabel={t("resetRow")}
          onReset={() => onResetPolicyField("newWorktreesStartFromOrigin")}
          envLocked={policy.envLocks?.newWorktreesStartFromOrigin}
        />
      </SettingsSection>

      <section id="settings-workspace-projects" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="min-w-0 space-y-0.5">
            <h2 className="text-section font-semibold text-primary">
              {t("workspaceProjectsGroup")}
            </h2>
            <p className="text-xs text-secondary">{t("workspaceProjectsDesc")}</p>
          </div>
          <div
            className="flex shrink-0 gap-1 rounded-md border border-hairline bg-surface p-0.5"
            role="tablist"
          >
            <Button
              size="xs"
              role="tab"
              aria-selected={filterTab === "active"}
              variant={filterTab === "active" ? "ink" : "ghost"}
              onClick={() => { setFilterTab("active"); onSelectProject(activeProjects[0]?.project.id ?? ""); }}
            >
              {t("workspaceActiveTab")} ({activeProjects.length})
            </Button>
            <Button
              size="xs"
              role="tab"
              aria-selected={filterTab === "archived"}
              variant={filterTab === "archived" ? "ink" : "ghost"}
              onClick={() => { setFilterTab("archived"); onSelectProject(archivedProjects[0]?.project.id ?? ""); }}
            >
              {t("workspaceArchivedTab")} ({archivedProjects.length})
            </Button>
          </div>
        </div>

        {visibleProjects.length === 0 ? (
          <p className="px-1 py-2 text-xs text-muted">{t("workspaceEmptyProjects")}</p>
        ) : (
          <ul className="flex flex-wrap gap-1.5" aria-label={t("workspaceSelectProject")}>
            {visibleProjects.map((item) => {
              const active = selectedAsset?.project.id === item.project.id;
              return (
                <li key={item.project.id}>
                  <button
                    type="button"
                    aria-pressed={active}
                    onClick={() => onSelectProject(item.project.id)}
                    className={cn(
                      "inline-flex max-w-full items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs motion-interactive",
                      active
                        ? "border-strong bg-active text-primary"
                        : "border-hairline bg-surface text-secondary hover:bg-hover hover:text-primary",
                    )}
                  >
                    <ProjectBadge projectId={item.project.id} name={item.project.name} />
                    <span className="truncate font-medium">{item.project.name}</span>
                    {item.pinned ? (
                      <Pin className="size-3 shrink-0 text-muted" aria-hidden="true" />
                    ) : null}
                    {item.busy ? <StatusDot tone="sage" pulse /> : null}
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {copyFailed && <p role="alert">{t("workbench:attCopyFailed")}</p>}
        {selectedAsset ? (
          <SelectedProjectPanel
            key={selectedAsset.project.id}
            asset={selectedAsset}
            globalEnv={policy.defaultThreadEnvMode}
            globalMode={globalMode}
            copiedPath={copiedPath}
            onCopy={async (path) => {
              try { await onCopyPath(path); setCopyFailed(false); } catch {setCopyFailed(true); return;}
              setCopiedPath(true);
              window.setTimeout(() => setCopiedPath(false), 1500);
            }}
            onRename={(name) => onRenameProject(selectedAsset.project.id, name)}
            onPin={(pinned) => onPinProject(selectedAsset.project.id, pinned)}
            onArchive={() => onArchiveProject(selectedAsset.project.id)}
            onRestore={() => onRestoreProject(selectedAsset.project.id)}
            onCleanWorktree={(request) => onCleanWorktree(selectedAsset.project.id, request)}
          />
        ) : null}
      </section>
    </div>
  );
}

