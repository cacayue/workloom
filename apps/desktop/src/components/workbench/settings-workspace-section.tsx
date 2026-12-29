import { SettingsTeam } from "./settings-team";
import { Input } from "@base-ui/react/input";
import type { CleanWorktreeRequest, ThreadEnvMode } from "@workloom/contracts";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import {
  SettingsRow,
  SettingsSelectRow,
  SettingsSwitchRow,
} from "@/components/ui/settings-primitives";
import type {
  WorkspacePolicyState,
  WorkspaceProjectAsset,
} from "./settings-types";

import { SelectedProjectPanel } from "./settings-project-panel";

const DEFAULT_ENV_PROJECT_DECIDES = "__project_decides__" as const;
type WorkspaceEnvOptionValue =
  ThreadEnvMode | typeof DEFAULT_ENV_PROJECT_DECIDES;

export interface SettingsWorkspaceSectionProps {
  readonly projectScope: boolean;
  readonly setProjectScope: (project: boolean) => void;
  readonly globalMode: string;
  readonly policy: WorkspacePolicyState;
  readonly projects: readonly WorkspaceProjectAsset[];
  readonly projectRead?: { state: "pending"; visible: boolean } | { state: "failed"; retry: () => void } | undefined;
  readonly selectedProjectId: string | null;
  readonly onChangePolicy: <
    K extends
      | "defaultThreadEnvMode"
      | "worktreesDirectory"
      | "newWorktreesStartFromOrigin",
  >(
    key: K,
    value: WorkspacePolicyState[K],
  ) => void;
  readonly onResetPolicyField: (
    key:
      | "defaultThreadEnvMode"
      | "worktreesDirectory"
      | "newWorktreesStartFromOrigin",
  ) => void;
  readonly onSelectProject: (projectId: string) => void;
  readonly onRenameProject: (projectId: string, name: string) => void;
  readonly onPinProject: (projectId: string, pinned: boolean) => void;
  readonly onArchiveProject: (projectId: string) => void;
  readonly onRestoreProject: (projectId: string) => void;
  readonly onCleanWorktree: (
    projectId: string,
    request: CleanWorktreeRequest,
  ) => void;
  readonly onCopyPath: (path: string) => void;
}

export function SettingsWorkspaceSection({
  projectScope,
  setProjectScope,
  globalMode,
  policy,
  projects,
  projectRead,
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
  const [emptyTab, setFilterTab] = useState<"active" | "archived">(() =>
    projects.find((p) => p.project.id === selectedProjectId)?.project.status ===
    "archived"
      ? "archived"
      : "active",
  );
  const [worktreesDirDraft, setWorktreesDirDraft] = useState(
    policy.worktreesDirectory,
  );
  const [syncedDir, setSyncedDir] = useState(policy.worktreesDirectory);
  const worktreeSettingsRef = useRef<HTMLDetailsElement>(null);
  const directoryError = policy.worktreesDirectoryError?.value === worktreesDirDraft.trim() ? policy.worktreesDirectoryError.message : undefined;
  const [copyFailed, setCopyFailed] = useState(false);
  const [copiedPath, setCopiedPath] = useState<string | null>(null);

  useEffect(() => {
    // Clearing the error must not collapse the input and commit a partial path on blur.
    if (directoryError && worktreeSettingsRef.current) worktreeSettingsRef.current.open = true;
  }, [directoryError]);

  if (syncedDir !== policy.worktreesDirectory) {
    setSyncedDir(policy.worktreesDirectory);
    setWorktreesDirDraft(policy.worktreesDirectory);
  }

  const activeProjects = projects.filter(
    (item) => item.project.status === "active",
  );
  const archivedProjects = projects.filter(
    (item) => item.project.status === "archived",
  );
  const filterTab =
    projects.find((item) => item.project.id === selectedProjectId)?.project
      .status ?? emptyTab;
  const visibleProjects =
    filterTab === "active" ? activeProjects : archivedProjects;
  const selectedAsset =
    visibleProjects.find((item) => item.project.id === selectedProjectId) ??
    visibleProjects[0] ??
    null;

  return (
    <div className="workspace-settings space-y-5">
      <div className="flex gap-6 border-b border-hairline">
        {[false, true].map((project) => (
          <button
            key={String(project)}
            type="button"
            aria-pressed={projectScope === project}
            onClick={() => setProjectScope(project)}
            className="cursor-pointer border-b-2 border-transparent pb-3 text-secondary hover:text-primary aria-pressed:border-primary aria-pressed:font-semibold aria-pressed:text-primary"
          >
            {project ? t("projectScope") : t("globalScope")}
          </button>
        ))}
      </div>
      <div hidden={projectScope} id="settings-workspace-policy" className="divide-y divide-hairline">
        {!projectScope && <SettingsTeam projectId={null}/>}
        <SettingsSelectRow<WorkspaceEnvOptionValue>
          className="py-2"
          id="settings-row-default-env-mode"
          controlId="settings-default-env-mode"
          title={t("workspaceNewThreadEnv")}
          value={policy.defaultThreadEnvMode ?? DEFAULT_ENV_PROJECT_DECIDES}
          onValueChange={(next) => {
            onChangePolicy(
              "defaultThreadEnvMode",
              next === DEFAULT_ENV_PROJECT_DECIDES ? null : next,
            );
          }}
          options={[
            {
              value: DEFAULT_ENV_PROJECT_DECIDES,
              label: t("workspaceEnvProjectDecides"),
            },
            { value: "local", label: t("workspaceEnvLocal") },
            { value: "worktree", label: t("workspaceEnvWorktree") },
          ]}
          isModified={policy.defaultThreadEnvMode !== null}
          resetLabel={t("resetRow")}
          onReset={() => onResetPolicyField("defaultThreadEnvMode")}
          envLocked={policy.envLocks?.defaultThreadEnvMode}
        />

        <details ref={worktreeSettingsRef} className="settings-disclosure py-1">
          <summary className="settings-fold px-0!">{t("worktreeSettings")}</summary>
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
              <div className="w-full min-w-0 space-y-1 @[30rem]/settings-row:min-w-[220px]">
                <Input
                  id="settings-worktrees-directory"
                  aria-invalid={!!directoryError}
                  aria-describedby={directoryError ? "worktrees-directory-error" : undefined}
                  value={worktreesDirDraft}
                  placeholder={t("workspaceWorktreesDirPlaceholder")}
                  autoCapitalize="none"
                  spellCheck={false}
                  onValueChange={setWorktreesDirDraft}
                  onBlur={() => {
                    const trimmed = worktreesDirDraft.trim();
                    setWorktreesDirDraft(trimmed);
                    if (trimmed !== policy.worktreesDirectory)
                      onChangePolicy("worktreesDirectory", trimmed);
                  }}
                  onKeyDown={(event) => {
                    if (event.nativeEvent.isComposing) return;
                    if (event.key === "Enter") {
                      event.preventDefault();
                      event.currentTarget.blur();
                    } else if (event.key === "Escape" && worktreesDirDraft !== policy.worktreesDirectory) {
                      event.stopPropagation();
                      event.preventDefault();
                      setWorktreesDirDraft(policy.worktreesDirectory);
                    }
                  }}
                  className="h-8 w-full rounded-md border border-hairline bg-canvas px-2.5 font-mono-code text-xs text-primary placeholder:text-muted focus:border-strong"
                />
                {directoryError ? (
                  <p id="worktrees-directory-error" role="alert" className="text-action-notice text-danger">
                    {directoryError}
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
            onCheckedChange={(checked) =>
              onChangePolicy("newWorktreesStartFromOrigin", checked)
            }
            isModified={!policy.newWorktreesStartFromOrigin}
            resetLabel={t("resetRow")}
            onReset={() => onResetPolicyField("newWorktreesStartFromOrigin")}
            envLocked={policy.envLocks?.newWorktreesStartFromOrigin}
          />
        </details>
      </div>

      <section hidden={!projectScope} id="settings-workspace-projects" className="space-y-3">
        {!projectRead && <div className="flex flex-wrap items-center justify-end gap-2">
          <div className="sr-only">
            <h2 className="text-section font-semibold text-primary">
              {t("workspaceProjectsGroup")}
            </h2>
          </div>
          <div
            className="flex shrink-0 gap-1 rounded-lg bg-subtle p-1 [&_button]:h-8 [&_button]:text-sm [&_button[aria-selected=true]]:bg-surface [&_button[aria-selected=true]]:text-primary"
            role="tablist"
          >
            <Button
              size="xs"
              role="tab"
              aria-selected={filterTab === "active"}
              variant="ghost"
              onClick={() => {
                setFilterTab("active");
                onSelectProject(activeProjects[0]?.project.id ?? "");
              }}
            >
              {t("workspaceActiveTab")}
            </Button>
            <Button
              size="xs"
              role="tab"
              aria-selected={filterTab === "archived"}
              variant="ghost"
              onClick={() => {
                setFilterTab("archived");
                onSelectProject(archivedProjects[0]?.project.id ?? "");
              }}
            >
              {t("workspaceArchivedTab")}
            </Button>
          </div>
        </div>}

        {projectScope && projectRead?.state === "pending" && projectRead.visible && (
          <output className="block px-1 py-2 text-xs text-muted">{t("workbench:projectsLoading")}</output>
        )}
        {projectRead?.state === "failed" && (
          <div role="alert" className="px-1 py-2 text-xs text-danger">
            {t("workbench:projectsReadFailed")} <Button size="xs" onClick={projectRead.retry}>{t("workbench:attRetry")}</Button>
          </div>
        )}
        {!projectRead && visibleProjects.length === 0 ? (
          <p className="px-1 py-2 text-xs text-muted">
            {t("workspaceEmptyProjects")}
          </p>
        ) : null}

        {copyFailed && <p role="alert">{t("workbench:attCopyFailed")}</p>}
        {selectedAsset ? (
          <SelectedProjectPanel
            key={`${selectedAsset.project.id}:${selectedAsset.project.status}`}
            projects={visibleProjects}
            onSelectProject={onSelectProject}
            asset={selectedAsset}
            globalEnv={policy.defaultThreadEnvMode}
            globalMode={globalMode}
            copiedPath={copiedPath}
            onCopy={async (path) => {
              try {
                await onCopyPath(path);
                setCopyFailed(false);
              } catch {
                setCopiedPath(null);
                setCopyFailed(true);
                return;
              }
              setCopiedPath(path);
              window.setTimeout(() => setCopiedPath(current => current === path ? null : current), 1500);
            }}
            onRename={(name) => onRenameProject(selectedAsset.project.id, name)}
            onPin={(pinned) => onPinProject(selectedAsset.project.id, pinned)}
            onArchive={() => onArchiveProject(selectedAsset.project.id)}
            onRestore={() => onRestoreProject(selectedAsset.project.id)}
            onCleanWorktree={(request) =>
              onCleanWorktree(selectedAsset.project.id, request)
            }
          />
        ) : null}
      </section>
    </div>
  );
}
