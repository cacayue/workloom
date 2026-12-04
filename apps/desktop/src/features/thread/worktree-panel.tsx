import { GitBranch } from "lucide-react";
import type { Project, WorktreeSlotView } from "@workloom/contracts";
import { useTranslation } from "react-i18next";
import { slotLabel, usableSlot } from "./composer-options";

export function ComposerWorktreePanel({ project, slots, selected, onSelect, disabled, loading, describedBy }: {
  disabled?: boolean; loading?: boolean; describedBy?: string | undefined;
  project: Project; slots: readonly WorktreeSlotView[]; selected: string | null; onSelect: (id: string | null) => void;
}) {
  const { t } = useTranslation("workbench");
  return <section aria-label="Composer Worktree" className="space-y-1.5 border-t border-hairline pt-2 text-primary">
    <label className="flex min-w-0 items-center gap-2 text-xs text-secondary">
      <GitBranch className="size-3.5 shrink-0" />{t("workingDirectory")}
      <select className="h-7 min-w-0 flex-1 truncate rounded-sm bg-surface px-1 font-mono-code text-xs text-primary"
        disabled={disabled} aria-describedby={describedBy} value={selected ?? ""} onChange={event => onSelect(event.target.value || null)}>
        <option value="">{t("mainDirectory")}</option>
        {selected && !slots.some(slot => slot.id === selected) && <option disabled value={selected}>{t(loading ? "checkingWorktree" : "reselectWorktree")}</option>}
        {slots.map(slot => <option key={slot.id} value={slot.id} disabled={!usableSlot(slot, project)}>
          {slotLabel(slot, t)}{slot.readonly ? ` · ${t("slotReadonly")}` : ""}{!usableSlot(slot, project) ? ` · ${t("slotInvalid")}` : ""}
        </option>)}
      </select>
    </label>
    <p className="text-meta text-muted">{t(loading ? "worktreesLoading" : "worktreeManagementHint")}</p>
  </section>;
}
