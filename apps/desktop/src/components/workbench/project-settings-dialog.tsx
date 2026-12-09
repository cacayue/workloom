import type { Project, WorktreeSlotView } from "@workloom/contracts";
import { Copy, GitBranch, Pin } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField, ToggleField } from "@/components/ui/form-field";
import { slotLabel, usableSlot } from "@/features/thread/composer-options";
import { ProjectBadge } from "./project-badge";

export function ProjectSettingsDialog({ project, slots, pinned, busy, busySlots, onClose, onRename, onPin, onCopy, onArchive, onRestore, error, pending, slotsStatus }: {
  project: Project; slots: readonly WorktreeSlotView[]; pinned: boolean; busy: boolean; busySlots: ReadonlySet<string>;
  onClose: () => void; onRename: (name: string) => void; onPin: (pinned: boolean) => void;
  onCopy: (path: string) => void; onArchive: () => void; onRestore: () => void;
  error?: string; pending?: boolean; slotsStatus?: string;
}) {
  const { t } = useTranslation("workbench");
  const [name, setName] = useState(project.name);
  const [confirm, setConfirm] = useState<"archive" | null>(null);
  const archived = project.status === "archived";
  return <Dialog open size="md" title={t("projectSettings")} closeLabel={t("closeProjectDialog")} onOpenChange={open => { if (!open) onClose(); }}>
    <div className="flex min-w-0 items-center gap-2">
      <ProjectBadge projectId={project.id} name={project.name} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2"><strong className="min-w-0 truncate text-sm">{project.name}</strong>
          {pinned && <Pin className="size-3 shrink-0 text-muted" />}{archived && <span className="shrink-0 text-xs text-muted">{t("archivedProject")}</span>}</div>
        <code className="block break-all text-xs text-secondary">{project.workspaceRoot}</code>
      </div>
      <Button size="iconSm" aria-label={t("copyProjectPath")} onClick={() => onCopy(project.workspaceRoot)}><Copy /></Button>
    </div>
    <fieldset disabled={archived || pending} className="min-w-0 space-y-3">
      <form className="flex items-end gap-2 [&>label]:flex-1" onSubmit={event => { event.preventDefault(); if (name.trim()) onRename(name.trim()); }}>
        <FormField label={t("projectName")} value={name} onValueChange={setName} maxLength={80} required />
        <Button type="submit" variant="outline" disabled={!name.trim() || project.name === name.trim()}>{t("saveProject")}</Button>
      </form>
      <ToggleField label={t("pinInSidebar")} disabled={archived} checked={pinned} onChange={onPin} />
    </fieldset>
    <section aria-label={t("projectWorktrees")} className="space-y-2 border-t border-hairline pt-3">
      <h3 className="text-sm font-semibold">{t("projectWorktrees")}</h3>
      {slotsStatus && <output className="block py-2 text-xs text-secondary">{slotsStatus}</output>}
      {!slotsStatus && slots.length === 0 && <p className="py-2 text-xs text-muted">{t("noProjectWorktrees")}</p>}
      <ul className="max-h-52 divide-y divide-hairline overflow-auto">{slots.map(slot => <li key={slot.id} className="flex items-center gap-2 py-2">
        <GitBranch className="size-3.5 shrink-0 text-muted" />
        <div className="min-w-0 flex-1 space-y-0.5"><div className="flex flex-wrap items-center gap-x-2">
          <span className="min-w-0 truncate font-mono-code text-xs" title={slotLabel(slot, t)}>{slotLabel(slot, t)}</span>
          {slot.readonly && <span className="text-xs text-secondary">{t("slotReadonly")}</span>}
          {!usableSlot(slot, project) && <span className="text-xs text-amber">{t("slotStale")}</span>}
          {busySlots.has(slot.id) && <span className="text-xs text-blue">{t("executing")}</span>}</div>
          <code className="block break-all text-xs text-muted">{slot.checkoutPath}</code></div>
        <Button size="iconSm" aria-label={t("copyWorktreePath", { slot: slotLabel(slot, t) })} onClick={() => onCopy(slot.checkoutPath)}><Copy /></Button>
      </li>)}</ul>
    </section>
    <section className="space-y-2 border-t border-hairline pt-3">
      <h3 className="text-sm font-semibold">{archived ? t("restoreProject") : t("archiveProject")}</h3>
      <p className="text-xs text-secondary">{archived ? t("restoreProjectHint") : busy ? t("projectBusyHint") : t("archiveProjectHint")}</p>
      {archived ? <Button size="sm" variant="outline" disabled={pending} onClick={onRestore}>{t("restoreProject")}</Button> :
        <div className="flex justify-end gap-2">{confirm && <Button size="sm" onClick={() => setConfirm(null)}>{t("cancelArchive")}</Button>}
          <Button size="sm" variant="danger" disabled={busy || pending} onClick={() => confirm ? onArchive() : setConfirm("archive")}>{confirm ? t("confirmArchive") : t("archiveProject")}</Button></div>}
    </section>
    {error && <p role="alert" className="text-xs text-danger">{error}</p>}
  </Dialog>;
}
