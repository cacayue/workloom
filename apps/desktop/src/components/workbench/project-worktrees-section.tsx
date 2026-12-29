import type { Project, WorktreeSlotView } from "@workloom/contracts";
import { AlertTriangle, Check, Copy, Folder, FolderGit, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { ToggleField } from "@/components/ui/form-field";
import { slotLabel, usableSlot } from "@/features/thread/composer-options";
import type { CleanWorktreeRequest, ProjectGitState } from "@workloom/contracts";
import { cn } from "@/lib/cn";

export interface ProjectWorktreesSectionProps {
  readonly project: Project;
  readonly slots: readonly WorktreeSlotView[];
  readonly busySlots: ReadonlySet<string>;
  readonly archived: boolean;
  readonly pending?: boolean | undefined;
  readonly slotsStatus?: string | undefined;
  readonly readFailure?: { hasPrevious: boolean; retry: () => void } | undefined;
  readonly copiedPath?: string | null;
  readonly onCopy: (path: string) => void;
  readonly projectGit?: ProjectGitState | undefined;
  readonly dirtySlots?: ReadonlySet<string> | undefined;
  readonly actionError?: string | undefined;
  readonly onCleanWorktree?: ((request: CleanWorktreeRequest) => void) | undefined;
}

export function ProjectWorktreesSection({
  project,
  slots,
  busySlots,
  archived,
  pending = false,
  slotsStatus,
  readFailure,
  copiedPath,
  onCopy,
  projectGit,
  dirtySlots,
  actionError,
  onCleanWorktree,
}: ProjectWorktreesSectionProps) {
  const { t } = useTranslation("workbench");
  const [cleanTargetId, setCleanTargetId] = useState<string | null>(null);
  const [forceClean, setForceClean] = useState(false);
  const [deleteMergedBranch, setDeleteMergedBranch] = useState(false);

  const available = slots.filter(slot => usableSlot(slot, project));
  const stale = slots.filter(slot => !usableSlot(slot, project));
  const staleIds = stale.filter(slot => !busySlots.has(slot.id)).map(slot => slot.id);
  const cleanTarget = slots.find(slot => slot.id === cleanTargetId) ?? null;
  const cleanDirty = !!cleanTarget && !!dirtySlots?.has(cleanTarget.id);
  const cleanBusy = !!cleanTarget && busySlots.has(cleanTarget.id);
  const cleanBlocked = !cleanTarget || cleanBusy || pending || !!readFailure || (cleanDirty && !forceClean);

  function renderSlot(slot: WorktreeSlotView) {
    const label = slotLabel(slot, t);
    const isBusy = busySlots.has(slot.id);
    return (
      <li key={slot.id} className={cn("flex items-center gap-2 py-2", cleanTargetId === slot.id && "bg-active/40")}>
        <FolderGit className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex flex-wrap items-center gap-x-2">
            <span data-i18n-preserve className="min-w-0 truncate font-mono-code text-xs text-primary" title={label}>
              {label}
            </span>
            {slot.readonly && <span className="text-xs text-secondary">{t("slotReadonly")}</span>}
            {!usableSlot(slot, project) && <span className="text-xs text-amber">{t("slotStale")}</span>}
            {isBusy && <span className="text-xs text-blue">{t("executing")}</span>}
          </div>
          <code className="block break-all text-xs text-muted">{slot.checkoutPath}</code>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button size="iconSm" aria-label={t("copyWorktreePath", { slot: label })} onClick={() => onCopy(slot.checkoutPath)}>
            {copiedPath === slot.checkoutPath ? <Check className="text-sage" /> : <Copy />}
          </Button>
          {!archived && !readFailure && onCleanWorktree && (
            <Button
              size="xs"
              disabled={isBusy || pending}
              title={isBusy ? t("workspaceCleanBusyHint") : t("workspaceCleanAction")}
              onClick={() => openClean(slot.id)}
            >
              <Trash2 className="size-3" aria-hidden="true" />
              {t("workspaceCleanAction")}
            </Button>
          )}
        </div>
      </li>
    );
  }

  function openClean(slotId: string) {
    setCleanTargetId(slotId);
    setForceClean(false);
    setDeleteMergedBranch(false);
  }

  function submitClean() {
    if (!cleanTarget || !onCleanWorktree || cleanBlocked) return;
    onCleanWorktree({
      slotId: cleanTarget.id,
      force: cleanDirty ? forceClean : false,
      deleteMergedBranch,
    });
    setCleanTargetId(null);
  }

  return (
    <section aria-label={t("projectWorktrees")} className="space-y-2.5 border-t border-hairline pt-3">
      {readFailure && <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <p role="alert" className="text-amber">{t(readFailure.hasPrevious ? "worktreeReadStale" : "worktreeReadFailed")}</p>
        <Button variant="outline" size="xs" onClick={readFailure.retry}>{t("inspectRetry")}</Button>
      </div>}
      {slotsStatus && <output className="block text-xs text-secondary">{slotsStatus}</output>}
      {actionError && <p role="alert" className="text-xs text-danger">{actionError}</p>}

      {cleanTarget && onCleanWorktree && (
        <section aria-label={t("workspaceCleanTitle")} className="space-y-2.5 rounded-lg border border-danger/25 bg-danger-soft p-3">
          <div className="min-w-0 space-y-0.5">
            <strong className="block text-xs font-semibold text-danger">{t("workspaceCleanTitle")}</strong>
            <code className="block break-all font-mono-code text-[11px] text-secondary">
              {slotLabel(cleanTarget, t)} · {cleanTarget.checkoutPath}
            </code>
          </div>
          <p className="text-xs text-secondary">{t("workspaceCleanHistorySafe")}</p>
          {cleanDirty && (
            <div className="space-y-2 rounded-md border border-amber/25 bg-surface p-2.5">
              <p className="flex items-start gap-1.5 text-xs text-amber">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                <span>{t("workspaceCleanDirtyWarn")}</span>
              </p>
              <ToggleField
                disabled={pending}
                label={t("workspaceCleanForceLabel")}
                checked={forceClean}
                onChange={setForceClean}
              />
            </div>
          )}
          <ToggleField
            disabled={pending}
            label={t("workspaceCleanDeleteBranchLabel")}
            checked={deleteMergedBranch}
            onChange={setDeleteMergedBranch}
          />
          <div className="flex justify-end gap-2">
            <Button size="xs" disabled={pending} onClick={() => setCleanTargetId(null)}>{t("cancelArchive")}</Button>
            <Button size="xs" variant="danger" disabled={cleanBlocked} onClick={submitClean}>
              {t("workspaceCleanConfirm")}
            </Button>
          </div>
        </section>
      )}

      {!readFailure && !slotsStatus && !projectGit?.isGit && slots.length === 0 ? (
        <p className="py-1 text-xs text-muted">{t("noProjectWorktrees")}</p>
      ) : (projectGit?.isGit || slots.length > 0) && (
        <ul className="max-h-56 divide-y divide-hairline overflow-auto">
          {projectGit?.isGit && (
            <li className="flex items-center gap-2 py-2">
              <Folder className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex flex-wrap items-center gap-x-2">
                  <span className="text-xs font-medium text-primary">{t("mainDirectory")}</span>
                  {projectGit.branch && (
                    <span data-i18n-preserve className="truncate font-mono-code text-xs text-secondary">
                      {projectGit.branch}
                    </span>
                  )}
                </div>
                <code className="block break-all text-xs text-muted">{project.workspaceRoot}</code>
              </div>
              <Button size="iconSm" aria-label={t("copyProjectPath")} onClick={() => onCopy(project.workspaceRoot)}>
                {copiedPath === project.workspaceRoot ? <Check className="text-sage" /> : <Copy />}
              </Button>
            </li>
          )}

          {!readFailure && slots.length === 0 && (
            <li className="py-2 text-xs text-muted">{t("noProjectWorktrees")}</li>
          )}

          {available.map(renderSlot)}
        </ul>
      )}
      {stale.length > 0 && (
        <details className="py-1">
          <summary className="cursor-pointer text-xs text-secondary">{t("staleGroup", { total: stale.length })}</summary>
          {!archived && !readFailure && onCleanWorktree && (
            <div className="flex items-center justify-between gap-2 py-2">
              <span className="text-xs text-muted">{t("forgetMissingHint")}</span>
              <Button size="xs" disabled={pending || !staleIds.length || !!cleanTarget}
                onClick={() => onCleanWorktree({ staleIds })}>{t("forgetMissing")}</Button>
            </div>
          )}
          <ul className="max-h-56 divide-y divide-hairline overflow-auto">{stale.map(renderSlot)}</ul>
        </details>
      )}
    </section>
  );
}
