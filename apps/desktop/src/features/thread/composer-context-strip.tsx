import { MaterialPortal } from "@/components/ui/material-portal";
import { useProjectLabels, useUnknownProjectLabel } from "./project-read-label";
import { useThreadSettings } from "./thread-settings";
import { PermissionMenu, type PermissionMenuExtraProps } from "./permission-toolbar";
import { Menu } from "@base-ui/react/menu";
import type { Project, RuntimeMode, WorktreeSlotView } from "@workloom/contracts";
import { Check, ChevronDown, Folder } from "lucide-react";
import { useTranslation } from "react-i18next";
import { popoverSurfaceClass } from "@/components/ui/popover-surface";
import { cn } from "@/lib/cn";
import { ComposerBranchControl } from "./composer-branch-control";
import { ComposerControl, ComposerPopupContent } from "./composer-control";
import type { BranchItem, ProjectGitState } from "@workloom/contracts";

const popupStyle = popoverSurfaceClass("max-h-[var(--available-height)] overflow-auto");
const itemStyle =
  "flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-[12px] data-highlighted:bg-hover";

interface MinimalBranchControl {
  readonly bindOnly?: boolean | undefined;
  readonly canIsolate?: boolean | undefined;
  readonly projectGit: ProjectGitState;
  readonly branches: readonly BranchItem[];
  readonly isolateInWorktree: boolean;
  readonly isolateBaseBranch: string | null;
  readonly locked?: boolean | undefined;
  readonly loading?: boolean | undefined;
  readonly rootUnavailable?: boolean | undefined;
  readonly retryOverview?: (() => void) | undefined;
  readonly retrySlots?: (() => void) | undefined;
  readonly error?: string | undefined;
  readonly onSetIsolate: (isolated: boolean, baseBranch?: string) => void;
  readonly onSelectBranch: (branchName: string) => void;
  readonly onCreateBranch?: ((branchName: string) => void) | undefined;
  readonly onRetry?: (() => void) | undefined;
  readonly onOpenChange?: ((open: boolean) => void) | undefined;
}

export interface ComposerContextStripProps {
  recoveryControls?: Partial<Record<"project" | "workspace" | "permission", React.ReactNode>>;
  project: Project | undefined;
  projects: readonly Project[];
  projectsRead: boolean;
  projectsFailed?: boolean | undefined;
  projectsWaiting?: boolean | undefined;
  selectedProjectId: string | null | undefined;
  slots: readonly WorktreeSlotView[];
  slotsLoading: boolean;
  selectedSlotId: string | null | undefined;
  contextDisabled: boolean;
  permissionDisabled?: boolean;
  sending: boolean;
  previousMode?: RuntimeMode | undefined;
  mode: RuntimeMode;
  supported: readonly RuntimeMode[];
  allowed: readonly RuntimeMode[];
  policyState?: "pending" | "failed" | undefined;
  providerState?: "pending" | "failed" | undefined;
  onProject: (projectId: string | null) => void;
  onSlot: (worktreeId: string | null) => void;
  onMode: (mode: RuntimeMode) => void;
  branchControl?: MinimalBranchControl | undefined;
  permissionMenu?: PermissionMenuExtraProps | undefined;
}

export function ComposerContextStrip(props: ComposerContextStripProps) {
  const settings = useThreadSettings();
  const override = props.selectedProjectId ? settings?.projectOverrides[props.selectedProjectId]?.defaultRuntimeMode : undefined;
  return <ContextRow {...props} baseline={override ?? settings?.defaultRuntimeMode} projectDefault={!!override} />;
}

export function ContextRow(props: ComposerContextStripProps & { baseline?: RuntimeMode | undefined; projectDefault?: boolean }) {
  const {
    project, projects, projectsRead, projectsFailed = false, projectsWaiting = false, selectedProjectId, slots, selectedSlotId,
    contextDisabled, sending, onProject, onSlot, branchControl,
  } = props;
  const { t } = useTranslation("workbench");
  const unknownProjectLabel = useUnknownProjectLabel(projectsRead, projectsFailed, projectsWaiting);
  const { labels, hints } = useProjectLabels(projects);
  const projectLabel = project ? labels.get(project.id) ?? project.name : selectedProjectId ? unknownProjectLabel : t("chooseProject");
  const projectText = (
    <span data-i18n-preserve={project ? true : undefined} className="flex min-w-0 gap-1 truncate @max-[218px]/context:flex-col @max-[218px]/context:gap-0 @max-[218px]/context:text-left">
      {project && hints.has(project.id) ? <>
        <span className="truncate">{project.name}</span>
        <span className="max-w-[70%] shrink-0 truncate @max-[218px]/context:max-w-full">· {hints.get(project.id)}</span>
      </> : projectLabel}
    </span>
  );
  const projectLocked = !!project && (branchControl?.locked || contextDisabled);
  const showDirectoryControl = !!project && !!branchControl &&
    (branchControl.projectGit.isGit || (branchControl.rootUnavailable && !selectedSlotId));

  return (
    <div className="@container/context flex min-h-8 min-w-0 flex-wrap items-center justify-between gap-2 px-1.5 pt-1.5 text-[12px] text-secondary">
      <div className="flex min-w-0 flex-[1_1_218px] items-center gap-1 [&>button]:shrink
        @min-[218px]/context:[&>button:first-child]:max-w-[45%]
        @max-[218px]/context:flex-col @max-[218px]/context:items-start
        @max-[218px]/context:[&>*]:h-auto @max-[218px]/context:[&>*]:min-h-6
        @max-[218px]/context:[&>*]:max-w-full @max-[218px]/context:[&>*]:gap-1 @max-[218px]/context:[&>*]:px-1">
        {props.recoveryControls?.project ?? (projectLocked ? (
          <span title={project.workspaceRoot} className="inline-flex h-6 max-w-[180px] min-w-0 items-center gap-1.5 px-1.5 text-[12px] text-secondary">
            <Folder className="size-3.5 shrink-0" aria-hidden="true" />
            {projectText}
          </span>
        ) : (
          <Menu.Root>
            <Menu.Trigger
              title={project?.workspaceRoot}
              aria-label={projectLabel ? t("switchProject") + " · " + projectLabel : t("switchProject")}
              disabled={contextDisabled}
              render={<ComposerControl size="xs" className="max-w-[200px]" />}
            >
              <Folder className="shrink-0" aria-hidden="true" />
              {projectText}
              <ChevronDown className="size-3 shrink-0 opacity-70" aria-hidden="true" />
            </Menu.Trigger>
            <MaterialPortal as={Menu.Portal}>
              <ComposerPopupContent>{() => <Menu.Positioner side="top" align="start" sideOffset={5} className="z-20">
                <Menu.Popup
                  aria-label={t("switchProject")}
                  className={cn(popupStyle, "w-[min(304px,calc(100vw-24px))] p-1")}
                >
                  <Menu.RadioGroup value={selectedProjectId ?? ""} onValueChange={value => onProject(value || null)}>
                    <Menu.RadioItem closeOnClick className={itemStyle} value="">
                      <span>{t("noProject")}</span>
                      {!selectedProjectId && <Check className="size-3.5 shrink-0" aria-hidden="true" />}
                    </Menu.RadioItem>
                    {projects
                      .filter(item => item.status === "active")
                      .map(option => (
                        <Menu.RadioItem key={option.id} closeOnClick className={itemStyle} value={option.id}>
                          <span data-i18n-preserve className="min-w-0 whitespace-normal [overflow-wrap:anywhere]">{labels.get(option.id)}</span>
                          {selectedProjectId === option.id && <Check className="size-3.5 shrink-0" aria-hidden="true" />}
                        </Menu.RadioItem>
                      ))}
                  </Menu.RadioGroup>
                  {projectsRead && !projects.some(item => item.status === "active") && (
                    <p className="px-2.5 py-1 text-xs text-secondary">{t("noRegisteredProjects")}</p>
                  )}
                </Menu.Popup>
              </Menu.Positioner>}</ComposerPopupContent>
            </MaterialPortal>
          </Menu.Root>
        ))}

        {props.recoveryControls?.workspace ?? (!props.recoveryControls?.project && showDirectoryControl ? (
          <ComposerBranchControl
            bindOnly={branchControl.bindOnly}
            canIsolate={branchControl.canIsolate}
            project={project}
            projectGit={branchControl.projectGit}
            slots={slots}
            selectedSlotId={selectedSlotId}
            isolateInWorktree={branchControl.isolateInWorktree}
            isolateBaseBranch={branchControl.isolateBaseBranch}
            locked={branchControl.locked && !branchControl.canIsolate}
            disabled={contextDisabled || sending || project.status !== "active"}
            branches={branchControl.branches}
            loading={branchControl.loading}
            rootUnavailable={branchControl.rootUnavailable}
            retryOverview={branchControl.retryOverview}
            retrySlots={branchControl.retrySlots}
            error={branchControl.error}
            onSelectSlot={onSlot}
            onSetIsolate={branchControl.onSetIsolate}
            onSelectBranch={branchControl.onSelectBranch}
            onCreateBranch={branchControl.onCreateBranch}
            onRetry={branchControl.onRetry}
            onOpenChange={branchControl.onOpenChange}
          />
        ) : null)}
      </div>

      <div className="ml-auto min-w-0 max-w-full">{props.recoveryControls?.permission ?? <PermissionMenu {...props} {...props.permissionMenu} />}</div>
    </div>
  );
}
