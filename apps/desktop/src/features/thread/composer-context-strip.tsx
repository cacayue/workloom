import { Menu } from "@base-ui/react/menu";
import { Popover } from "@base-ui/react/popover";
import type { Project, RuntimeMode, WorktreeSlotView } from "@workloom/contracts";
import { Check, ChevronDown, Folder, GitBranch, Shield } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { popoverSurfaceClass } from "@/components/ui/popover-surface";
import { cn } from "@/lib/cn";
import { ComposerBranchControl } from "./composer-branch-control";
import { ComposerControl } from "./composer-control";
import { slotLabel, usableSlot } from "./composer-options";
import type { BranchItem, ProjectGitState } from "./workspace-branch-types";

const popupStyle = popoverSurfaceClass("max-h-[var(--available-height)] overflow-auto");
const itemStyle =
  "flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-[12px] data-highlighted:bg-hover";

const permissionCopy = {
  "read-only": ["runtimeRead", "runtimeReadHint"],
  "approval-required": ["runtimeAsk", "runtimeAskHint"],
  "auto-accept-edits": ["runtimeEdit", "runtimeEditHint"],
  auto: ["runtimeAuto", "runtimeAutoHint"],
  "full-access": ["runtimeFull", "runtimeFullHint"],
} as const;

interface MinimalBranchControl {
  readonly projectGit: ProjectGitState;
  readonly branches: readonly BranchItem[];
  readonly isolateInWorktree: boolean;
  readonly isolateBaseBranch: string | null;
  readonly locked?: boolean | undefined;
  readonly loading?: boolean | undefined;
  readonly error?: string | undefined;
  readonly onSetIsolate: (isolated: boolean, baseBranch?: string) => void;
  readonly onSelectBranch: (branchName: string) => void;
  readonly onCreateBranch?: ((branchName: string) => void) | undefined;
  readonly onRetry?: (() => void) | undefined;
}

export interface ComposerContextStripProps {
  project: Project | undefined;
  projects: readonly Project[];
  projectsRead: boolean;
  selectedProjectId: string | null | undefined;
  slots: readonly WorktreeSlotView[];
  slotsLoading: boolean;
  selectedSlotId: string | null | undefined;
  contextDisabled: boolean;
  sending: boolean;
  describedBy?: string | undefined;
  mode: RuntimeMode;
  supported: readonly RuntimeMode[];
  allowed: readonly RuntimeMode[];
  onProject: (projectId: string | null) => void;
  onSlot: (worktreeId: string | null) => void;
  onMode: (mode: RuntimeMode) => void;
  branchControl?: MinimalBranchControl | undefined;
}

export function ComposerContextStrip({
  project,
  projects,
  projectsRead,
  selectedProjectId,
  slots,
  slotsLoading,
  selectedSlotId,
  contextDisabled,
  sending,
  describedBy,
  mode,
  supported,
  allowed,
  onProject,
  onSlot,
  onMode,
  branchControl,
}: ComposerContextStripProps) {
  const { t } = useTranslation("workbench");
  const [policyOpen, setPolicyOpen] = useState(false);

  const chosen = slots.find(slot => slot.id === selectedSlotId);
  const slotDisplay = chosen
    ? slotLabel(chosen, t)
    : selectedSlotId
      ? t(slotsLoading ? "checkingWorktree" : "reselectWorktree")
      : t("mainDirectory");
  const slotStatusTag =
    chosen && project
      ? chosen.readonly
        ? t("slotReadonly")
        : !usableSlot(chosen, project)
          ? t("slotInvalid")
          : undefined
      : undefined;

  const projectLocked = !!branchControl?.locked && !!project;
  const useUnifiedGitControl = !!project && !!branchControl && branchControl.projectGit.isGit;

  return (
    <div className="flex min-h-8 min-w-0 flex-wrap items-center justify-between gap-2 px-1.5 pt-1.5 text-[12px] text-secondary">
      <div className="flex min-w-0 flex-wrap items-center gap-1">
        {projectLocked ? (
          <span className="inline-flex h-6 max-w-[180px] min-w-0 items-center gap-1.5 px-1.5 text-[12px] text-secondary">
            <Folder className="size-3.5 shrink-0" aria-hidden="true" />
            <span data-i18n-preserve className="truncate">{project.name}</span>
          </span>
        ) : (
          <Menu.Root>
            <Menu.Trigger
              aria-label={t("switchProject")}
              disabled={contextDisabled}
              render={<ComposerControl size="xs" className="max-w-[200px]" />}
            >
              <Folder className="shrink-0" aria-hidden="true" />
              <span data-i18n-preserve={project ? true : undefined} className="truncate">
                {project?.name ?? (selectedProjectId ? t("projectMissing") : t("chooseProject"))}
              </span>
              <ChevronDown className="size-3 shrink-0 opacity-70" aria-hidden="true" />
            </Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner side="top" align="start" sideOffset={5} className="z-20">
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
                          <span data-i18n-preserve className="truncate">{option.name}</span>
                          {selectedProjectId === option.id && <Check className="size-3.5 shrink-0" aria-hidden="true" />}
                        </Menu.RadioItem>
                      ))}
                  </Menu.RadioGroup>
                  {projectsRead && !projects.some(item => item.status === "active") && (
                    <p className="px-2.5 py-1 text-xs text-secondary">{t("noRegisteredProjects")}</p>
                  )}
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        )}

        {useUnifiedGitControl ? (
          <ComposerBranchControl
            project={project}
            projectGit={branchControl.projectGit}
            slots={slots}
            selectedSlotId={selectedSlotId}
            isolateInWorktree={branchControl.isolateInWorktree}
            isolateBaseBranch={branchControl.isolateBaseBranch}
            locked={branchControl.locked}
            disabled={contextDisabled || sending || project.status !== "active"}
            branches={branchControl.branches}
            loading={branchControl.loading}
            error={branchControl.error}
            onSelectSlot={onSlot}
            onSetIsolate={branchControl.onSetIsolate}
            onSelectBranch={branchControl.onSelectBranch}
            onCreateBranch={branchControl.onCreateBranch}
            onRetry={branchControl.onRetry}
          />
        ) : project ? (
          <Menu.Root>
            <Menu.Trigger
              aria-label={t("workingDirectory")}
              aria-describedby={describedBy}
              disabled={contextDisabled || project.status !== "active" || projectLocked}
              render={<ComposerControl size="xs" className="max-w-[240px]" />}
            >
              <GitBranch className="shrink-0" aria-hidden="true" />
              <span data-i18n-preserve={chosen ? true : undefined} className={cn("truncate", chosen && "font-mono-code")}>
                {slotDisplay}
              </span>
              {slotStatusTag && <span className="shrink-0 text-[11px] text-amber">· {slotStatusTag}</span>}
              {!projectLocked && <ChevronDown className="size-3 shrink-0 opacity-70" aria-hidden="true" />}
            </Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner side="top" align="start" sideOffset={5} className="z-20">
                <Menu.Popup aria-label={t("workingDirectory")} className={cn(popupStyle, "w-[min(340px,calc(100vw-24px))] p-1")}>
                  <Menu.RadioGroup value={selectedSlotId ?? ""} onValueChange={value => onSlot(value || null)}>
                    <Menu.RadioItem closeOnClick className={cn(itemStyle, "items-start py-1.5")} value="">
                      <span className="min-w-0">
                        <span className="block truncate text-primary">{t("mainDirectory")}</span>
                        <span data-i18n-preserve className="block truncate font-mono-code text-[11px] text-muted">
                          {project.workspaceRoot}
                        </span>
                      </span>
                      {!selectedSlotId && <Check className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />}
                    </Menu.RadioItem>
                    {selectedSlotId && !chosen && (
                      <Menu.RadioItem className={cn(itemStyle, "data-disabled:opacity-50")} value={selectedSlotId} disabled>
                        <span className="truncate">{t(slotsLoading ? "checkingWorktree" : "reselectWorktree")}</span>
                      </Menu.RadioItem>
                    )}
                    {slots.map(slot => {
                      const usable = usableSlot(slot, project);
                      return (
                        <Menu.RadioItem
                          key={slot.id}
                          value={slot.id}
                          closeOnClick
                          disabled={!usable}
                          className={cn(itemStyle, "items-start py-1.5 data-disabled:opacity-50")}
                        >
                          <span className="min-w-0 flex-1">
                            <span className="flex min-w-0 items-center gap-1.5">
                              <span data-i18n-preserve className="truncate font-mono-code text-primary">{slotLabel(slot, t)}</span>
                              {slot.readonly && <span className="shrink-0 text-[11px] text-secondary">· {t("slotReadonly")}</span>}
                              {!usable && <span className="shrink-0 text-[11px] text-amber">· {t("slotInvalid")}</span>}
                            </span>
                            <span data-i18n-preserve className="block truncate font-mono-code text-[11px] text-muted">
                              {slot.id} · {slot.checkoutPath}
                            </span>
                          </span>
                          {selectedSlotId === slot.id && <Check className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />}
                        </Menu.RadioItem>
                      );
                    })}
                  </Menu.RadioGroup>
                  <p className="mt-1 border-t border-hairline px-2.5 py-1.5 text-[11px] text-muted">
                    {t(slotsLoading ? "worktreesLoading" : "worktreeManagementHint")}
                  </p>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        ) : null}
      </div>

      <Popover.Root open={policyOpen && !contextDisabled && !sending} onOpenChange={setPolicyOpen}>
        <Popover.Trigger disabled={contextDisabled || sending} render={<ComposerControl size="xs" />}>
          <Shield className="shrink-0" aria-hidden="true" />
          <span>{t("selectedPermission", { mode: t(permissionCopy[mode][0]) })}</span>
          <ChevronDown className="size-3 shrink-0 opacity-70" aria-hidden="true" />
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Positioner side="top" align="end" sideOffset={6} className="z-20">
            <Popover.Popup className={cn(popupStyle, "w-[min(280px,calc(100vw-24px))] p-2")}>
              <Popover.Title className="px-2 py-1 text-xs text-secondary">{t("runPermissions")}</Popover.Title>
              {chosen?.readonly && <p className="px-2 py-1 text-xs text-secondary">{t("readOnlySlot")}</p>}
              {supported.map(option => (
                <Button key={option} disabled={!allowed.includes(option)} aria-pressed={mode === option}
                  className="h-auto w-full justify-between px-2 py-1.5 text-left aria-pressed:bg-active"
                  onClick={() => { if (!chosen?.readonly) onMode(option); setPolicyOpen(false); }}>
                  <span>
                    <span className="block">{t(permissionCopy[option][0])}</span>
                    <span className="block text-xs font-normal text-secondary">{t(permissionCopy[option][1])}</span>
                  </span>
                  {mode === option && <Check aria-hidden="true" />}
                </Button>
              ))}
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );
}
