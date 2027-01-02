import { MaterialPortal } from "@/components/ui/material-portal";
import { ProjectRecoveryNotice } from "./project-recovery-notice";
import { useGitAdoption } from "./use-git-adoption";
import { ProjectDirectoryAction } from "@/features/thread/project-directory-action";
import { Input } from "@base-ui/react/input";
import { Popover } from "@base-ui/react/popover";
import type { Project, WorktreeSlotView } from "@workloom/contracts";
import { AlertTriangle, Check, ChevronDown, Folder, FolderGit, FolderGit2, GitBranch, Plus, RefreshCw } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { StatusDot } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { popoverSurfaceClass } from "@/components/ui/popover-surface";
import { cn } from "@/lib/cn";
import { ComposerControl, ComposerPopupContent } from "./composer-control";
import { slotLabel, usableSlot } from "./composer-options";
import type { BranchItem, ProjectGitState } from "@workloom/contracts";

const branchLabel = "truncate font-mono-code text-primary @max-[218px]/context:text-left @max-[218px]/context:whitespace-normal @max-[218px]/context:[overflow-wrap:anywhere]";
const popupStyle = popoverSurfaceClass("max-h-[var(--available-height)] w-[min(328px,calc(100vw-24px))] overflow-y-auto p-0");

export interface ComposerBranchControlProps {
  readonly project: Project;
  readonly bindOnly?: boolean | undefined;
  readonly canIsolate?: boolean | undefined;
  readonly projectGit: ProjectGitState;
  readonly slots: readonly WorktreeSlotView[];
  readonly selectedSlotId: string | null | undefined;
  readonly isolateInWorktree: boolean;
  readonly isolateBaseBranch: string | null;
  readonly locked?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly branches: readonly BranchItem[];
  readonly loading?: boolean | undefined;
  readonly rootUnavailable?: boolean | undefined;
  readonly retryOverview?: (() => void) | undefined;
  readonly retrySlots?: (() => void) | undefined;
  readonly error?: string | undefined;
  readonly onSelectSlot: (worktreeId: string | null) => void;
  readonly onSetIsolate: (isolated: boolean, baseBranch?: string) => void;
  readonly onSelectBranch: (branchName: string) => void;
  readonly onCreateBranch?: ((branchName: string) => void) | undefined;
  readonly onRetry?: (() => void) | undefined;
  readonly onOpenChange?: ((open: boolean) => void) | undefined;
}

function validBranchName(value: string) {
  const trimmed = value.trim();
  return trimmed.length > 0 && !/\s|\.\.|~|\^|:|\?|\*|\[|\\/.test(trimmed) && !trimmed.startsWith("-") && !trimmed.endsWith("/");
}

export function ComposerBranchControl({
  project,
  projectGit,
  slots,
  selectedSlotId,
  isolateInWorktree,
  isolateBaseBranch,
  locked = false,
  bindOnly = false,
  canIsolate = false,
  disabled = false,
  branches,
  rootUnavailable,
  loading = false,
  error, retryOverview, retrySlots,
  onSelectSlot,
  onSetIsolate,
  onSelectBranch,
  onCreateBranch,
  onRetry,
  onOpenChange,
}: ComposerBranchControlProps) {
  const { t } = useTranslation("workbench");
  const [open, setOpen] = useState(false);
  const recoverRoot = !!rootUnavailable && !selectedSlotId;
  const adoption = useGitAdoption(project, recoverRoot);
  const waiting = adoption?.pending === true;
  const recoveryOnly = recoverRoot && (!projectGit.isGit || waiting);
  const [query, setQuery] = useState("");
  const [choosingIsolation, setChoosingIsolation] = useState(false);
  const showingBases = isolateInWorktree || (canIsolate && choosingIsolation);
  const searchRef = useRef<HTMLInputElement>(null);

  const chosenSlot = slots.find(slot => slot.id === selectedSlotId);
  const baseBranch = isolateBaseBranch ?? projectGit.branch ?? branches[0]?.name ?? "main";
  const currentBranch = chosenSlot ? slotLabel(chosenSlot, t) : selectedSlotId ?? projectGit.branch ?? t("mainDirectory");
  const triggerPath = selectedSlotId ? chosenSlot?.checkoutPath ?? selectedSlotId : project.workspaceRoot;

  if (locked && !waiting) {
    return (
      <span
        title={triggerPath}
        className="inline-flex h-6 max-w-[240px] min-w-0 items-center gap-1.5 px-1.5 text-[12px] text-secondary"
      >
        {selectedSlotId ? (
          <FolderGit className="size-3.5 shrink-0" aria-hidden="true" />
        ) : (
          <GitBranch className="size-3.5 shrink-0" aria-hidden="true" />
        )}
        <span data-i18n-preserve className={branchLabel}>
          {currentBranch}
        </span>
      </span>
    );
  }

  const triggerText = recoveryOnly ? t("mainDirectory") : isolateInWorktree
    ? t("workspaceIsolatedTrigger", { branch: baseBranch })
    : currentBranch;

  return (
    <Popover.Root
      open={open && (!disabled || waiting)}
      onOpenChange={next => {
        if (next) setQuery("");
        else setChoosingIsolation(false);
        setOpen(next);
        onOpenChange?.(next);
      }}
    >
      <Popover.Trigger
        disabled={disabled && !waiting}
        title={triggerPath}
        aria-label={t("workingDirectory") + " · " + triggerText}
        render={<ComposerControl size="xs" className="max-w-[240px]" />}
      >
        {recoveryOnly ? (
          <Folder className="shrink-0" aria-hidden="true" />
        ) : isolateInWorktree ? (
          <FolderGit2 className="shrink-0 text-primary" aria-hidden="true" />
        ) : selectedSlotId ? (
          <FolderGit className="shrink-0" aria-hidden="true" />
        ) : (
          <GitBranch className="shrink-0" aria-hidden="true" />
        )}
        <span data-i18n-preserve className={branchLabel}>
          {triggerText}
        </span>
        {!recoveryOnly && !isolateInWorktree && !selectedSlotId && projectGit.dirty && <StatusDot tone="amber" />}
        <ChevronDown className="size-3 shrink-0 opacity-70" aria-hidden="true" />
      </Popover.Trigger>

      <MaterialPortal as={Popover.Portal}>
        <ComposerPopupContent>{() => {
          const recovery = recoverRoot && (
            <div className="flex flex-wrap px-2.5 py-2">
              {adoption ? <ProjectRecoveryNotice message={adoption} path={project.workspaceRoot} /> :
                <ProjectDirectoryAction key={project.id + project.workspaceRoot} project={project} recovery />}
            </div>
          );
          if (recoveryOnly) return (
            <Popover.Positioner side="top" align="start" sideOffset={6} className="z-20">
              <Popover.Popup className={popupStyle}>
                <Popover.Title className="sr-only">{t("workingDirectory")}</Popover.Title>
                {recovery}
              </Popover.Popup>
            </Popover.Positioner>
          );
          const needle = query.trim().toLowerCase();
          const matchingSlots = slots.filter(slot => {
            if (!usableSlot(slot, project)) return false;
            const label = slotLabel(slot, t).toLowerCase();
            return !needle || label.includes(needle) || slot.checkoutPath.toLowerCase().includes(needle);
          });
          const freeBranches = branches.filter(item => !item.occupiedSlotId && (!needle || item.name.toLowerCase().includes(needle)));
          const allBaseBranches = branches.filter(item => !needle || item.name.toLowerCase().includes(needle));
          const exactExists = branches.some(item => item.name.toLowerCase() === needle);
          const canCreate = !loading && !error && !retryOverview && !retrySlots && (!!branches.length || !!projectGit.head) && !bindOnly && !isolateInWorktree && !selectedSlotId && validBranchName(query) && !exactExists && !!onCreateBranch;
          const dirtyInMain = !canIsolate && !isolateInWorktree && !selectedSlotId && !!projectGit.dirty;
          return <Popover.Positioner side="top" align="start" sideOffset={6} className="z-20">
          <Popover.Popup initialFocus={searchRef} className={popupStyle}>
            <Popover.Title className="sr-only">{t("workingDirectory")}</Popover.Title>

            <div className="grid grid-cols-2 gap-1 border-b border-hairline bg-subtle p-1.5 max-[260px]:grid-cols-1">
              <Button
                size="xs"
                aria-pressed={!showingBases}
                className="h-auto min-h-6 justify-center aria-pressed:bg-surface aria-pressed:text-primary aria-pressed:shadow-popover"
                onClick={() => {
                  if (canIsolate) { setChoosingIsolation(false); setQuery(""); }
                  else onSetIsolate(false);
                }}
              >
                <GitBranch className="size-3.5" aria-hidden="true" />
                {t("workspaceModeMain")}
              </Button>
              <Button
                size="xs"
                disabled={(bindOnly && !canIsolate) || !branches.length}
                aria-pressed={showingBases}
                className="h-auto min-h-6 justify-center aria-pressed:bg-surface aria-pressed:text-primary aria-pressed:shadow-popover"
                onClick={() => {
                  if (canIsolate) { setChoosingIsolation(true); setQuery(""); }
                  else onSetIsolate(true, baseBranch);
                }}
              >
                <FolderGit2 className="size-3.5" aria-hidden="true" />
                {t("workspaceModeIsolated")}
              </Button>
            </div>

            {showingBases && (
              <p className="border-b border-hairline bg-subtle/60 px-2.5 py-1.5 text-[11px] text-secondary">
                {canIsolate
                  ? isolateBaseBranch
                    ? t("workspaceChooseBaseWithDefault", { branch: isolateBaseBranch })
                    : t("workspaceChooseBase")
                  : t("workspaceIsolatedHint", { branch: baseBranch })}
              </p>
            )}

            <div className="border-b border-hairline p-2">
              <Input
                ref={searchRef}
                value={query}
                onValueChange={setQuery}
                aria-label={t(!branches.length && !projectGit.head ? "inputSearch" : showingBases ? "workspaceSearchBaseBranches" : "workspaceSearchBranches")}
                placeholder={t(!branches.length && !projectGit.head ? "inputSearch" : showingBases ? "workspaceSearchBaseBranches" : "workspaceSearchBranches")}
                className="h-7 w-full rounded-md border border-hairline bg-canvas px-2 text-xs text-primary placeholder:text-muted focus:border-strong"
              />
            </div>

            {retryOverview && <div role="alert" className="flex items-center justify-between gap-2 p-2 text-xs text-amber">
              {t("gitOverviewFailed")} <Button size="xs" onClick={retryOverview}>{t("workspaceRetry")}</Button>
            </div>}
            {retrySlots && <div role="alert" className="flex items-center justify-between gap-2 p-2 text-xs text-amber">
              {t("gitSlotsFailed")} <Button size="xs" onClick={retrySlots}>{t("workspaceRetry")}</Button>
            </div>}
            {error && !adoption && (
              <div role="alert" className="flex items-center justify-between gap-2 border-b border-hairline bg-danger-soft px-2.5 py-2 text-xs text-danger">
                <span className="flex min-w-0 items-center gap-1.5">
                  <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                  <span className="min-w-0">{error}</span>
                </span>
                {onRetry && (
                  <Button size="xs" variant="outline" onClick={onRetry}>
                    <RefreshCw className="size-3" aria-hidden="true" />
                    {t("workspaceRetry")}
                  </Button>
                )}
              </div>
            )}

            {recovery}
            {dirtyInMain && (
              <p className="border-b border-hairline bg-amber-soft px-2.5 py-1.5 text-[11px] text-amber">
                {t("workspaceDirtyCheckoutHint")}
              </p>
            )}

            <div className="max-h-60 overflow-y-auto p-1.5">
              {canCreate && (
                <Button
                  size="sm"
                  className="mb-1.5 h-auto w-full justify-start gap-1.5 px-2 py-1.5 text-left"
                  onClick={() => {
                    onCreateBranch?.(query.trim());
                    setOpen(false);
                  }}
                >
                  <Plus className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                  <span className="truncate text-xs font-medium text-primary">
                    {t("workspaceCreateBranch", { branch: query.trim() })}
                  </span>
                </Button>
              )}

              {loading && branches.length === 0 ? (
                <p className="px-2 py-3 text-center text-xs text-secondary">{t("workspaceBranchesLoading")}</p>
              ) : !branches.length && !projectGit.head && !error ? (
                <p className="px-2 py-3 text-xs text-secondary">{t("inputUnborn")}</p>
              ) : showingBases ? (
                allBaseBranches.length === 0 ? error ? null : (
                  <p className="px-2 py-3 text-center text-xs text-muted">{t("workspaceBranchesEmpty")}</p>
                ) : (
                  <section aria-label={t("workspaceSectionBaseBranches")}>
                    <p className="px-2 py-1 text-[11px] font-medium text-muted">{t("workspaceSectionBaseBranches")}</p>
                    <div className="space-y-0.5">
                      {allBaseBranches.map(item => (
                        <Button
                          key={item.name}
                          size="sm"
                          aria-pressed={item.name === (canIsolate ? isolateBaseBranch : baseBranch)}
                          className="h-auto w-full justify-between gap-2 px-2 py-1.5 text-left font-normal aria-pressed:bg-active aria-pressed:text-primary"
                          onClick={() => {
                            onSetIsolate(true, item.name);
                            setChoosingIsolation(false);
                            setOpen(false);
                          }}
                        >
                          <span data-i18n-preserve className="truncate font-mono-code text-xs text-primary">
                            {item.name}
                          </span>
                          {item.name === (canIsolate ? isolateBaseBranch : baseBranch) && <Check className="size-3.5 shrink-0" aria-hidden="true" />}
                        </Button>
                      ))}
                    </div>
                  </section>
                )
              ) : matchingSlots.length === 0 && freeBranches.length === 0 && !canCreate ? error ? null : (
                <p className="px-2 py-3 text-center text-xs text-muted">{t("workspaceBranchesEmpty")}</p>
              ) : (
                <div className="space-y-2">
                  {matchingSlots.length > 0 && (
                    <section aria-label={t("workspaceSectionWorktrees")}>
                      <p className="px-2 py-1 text-[11px] font-medium text-muted">{t("workspaceSectionWorktrees")}</p>
                      <div className="space-y-0.5">
                        {matchingSlots.map(slot => {
                          const active = selectedSlotId === slot.id;
                          return (
                            <Button
                              key={slot.id}
                              size="sm"
                              aria-pressed={active}
                              className="h-auto w-full justify-between gap-2 px-2 py-1.5 text-left font-normal aria-pressed:bg-active aria-pressed:text-primary"
                              onClick={() => {
                                onSetIsolate(false);
                                onSelectSlot(slot.id);
                                setOpen(false);
                              }}
                            >
                              <span className="flex min-w-0 flex-1 items-start gap-1.5">
                                <FolderGit className="mt-0.5 size-3.5 shrink-0 text-secondary" aria-hidden="true" />
                                <span className="min-w-0 flex-1">
                                  <span className="flex items-center gap-1.5">
                                    <span data-i18n-preserve className="truncate font-mono-code text-xs text-primary">
                                      {slotLabel(slot, t)}
                                    </span>
                                    {branches.some(item => item.occupiedSlotId === slot.id) && <span className="shrink-0 text-xs text-secondary">{t("inputOccupied")}</span>}
                                    {slot.readonly && <span className="shrink-0 text-[11px] text-secondary">· {t("slotReadonly")}</span>}
                                  </span>
                                  <span data-i18n-preserve className="block truncate font-mono-code text-[11px] text-muted">
                                    {slot.checkoutPath}
                                  </span>
                                </span>
                              </span>
                              {active && <Check className="size-3.5 shrink-0" aria-hidden="true" />}
                            </Button>
                          );
                        })}
                      </div>
                    </section>
                  )}

                  {freeBranches.length > 0 && (
                    <section aria-label={t("workspaceSectionBranches")}>
                      <p className="px-2 py-1 text-[11px] font-medium text-muted">{t("workspaceSectionBranches")}</p>
                      <div className="space-y-0.5">
                        {freeBranches.map(item => {
                          const active = !selectedSlotId && item.name === projectGit.branch;
                          return (
                            <Button
                              key={item.name}
                              size="sm"
                              disabled={item.name !== projectGit.branch && (loading || !!error || !!retryOverview || !!retrySlots || bindOnly || !!projectGit.dirty)}
                              aria-pressed={active}
                              className="h-auto w-full justify-between gap-2 px-2 py-1.5 text-left font-normal aria-pressed:bg-active aria-pressed:text-primary"
                              onClick={() => {
                                onSetIsolate(false);
                                onSelectSlot(null);
                                if (item.name !== projectGit.branch) onSelectBranch(item.name);
                                setOpen(false);
                              }}
                            >
                              <span className="flex min-w-0 items-center gap-1.5">
                                <GitBranch className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
                                <span data-i18n-preserve className={cn("truncate font-mono-code text-xs", active ? "text-primary" : "text-secondary")}>
                                  {item.name}
                                </span>
                              </span>
                              {active && <Check className="size-3.5 shrink-0" aria-hidden="true" />}
                            </Button>
                          );
                        })}
                      </div>
                    </section>
                  )}
                </div>
              )}
            </div>

            <p className="border-t border-hairline px-2.5 py-1.5 text-[11px] text-muted">
              {t("worktreeManagementHint")}
            </p>
          </Popover.Popup>
          </Popover.Positioner>;
        }}</ComposerPopupContent>
      </MaterialPortal>
    </Popover.Root>
  );
}
