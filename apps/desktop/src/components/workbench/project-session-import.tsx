import { useTranslation } from "react-i18next";
import { useState } from "react";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";

export type SessionChoice = { id: string; title: string; source: string; time: string; imported: boolean; status?: string | undefined };

export function ProjectSessionImport({ project, sessions, controls, feedback, busy, onClose, onImport }: {
  controls?: React.ReactNode; feedback?: React.ReactNode; busy?: boolean;
  project: string; sessions: readonly SessionChoice[]; onClose: () => void; onImport: (ids: string[]) => void;
}) {
  const { t } = useTranslation("workbench");
  const [query, setQuery] = useState("");
  const [source, setSource] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const visible = sessions.filter(row => (!source || row.source === source) &&
    row.title.toLowerCase().includes(query.trim().toLowerCase()));
  const ids = visible.filter(row => !row.imported && selected.includes(row.id)).map(row => row.id);
  return <Dialog open size="md" title={t("importTitle")} closeLabel={t("importClose")} description={t("importDescription", { project })}
    onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <div className="flex flex-wrap gap-2">
      <input type="search" aria-label={t("importSearch")} placeholder={t("importSearch")} value={query}
        className="min-w-0 flex-1 basis-40 rounded-md border border-hairline bg-transparent px-3 py-2 text-sm"
        onChange={event => setQuery(event.target.value)} />
      <select aria-label={t("importSource")} className="min-h-9 rounded-md border border-hairline bg-elevated px-2 text-sm" value={source}
        onChange={event => setSource(event.target.value)}>
        <option value="">{t("importSources")}</option>
        {[...new Set(sessions.map(row => row.source))].map(name => <option key={name}>{name}</option>)}
      </select>
    </div>
    <div className="max-h-[46dvh] overflow-auto divide-y divide-hairline">
      {visible.map(row => <label key={row.id} className="flex min-h-14 items-center gap-3 px-2 hover:bg-hover has-disabled:text-muted">
        <input type="checkbox" disabled={busy || row.imported} checked={row.imported || selected.includes(row.id)}
          onChange={event => setSelected(event.target.checked ? [...selected, row.id] : selected.filter(id => id !== row.id))} />
        <span className="min-w-0 flex-1 text-sm [overflow-wrap:anywhere]">{row.title}
          <span className="block text-xs text-secondary">{row.source} · {row.time}</span></span>
        {!row.imported && row.status && <span className="text-xs text-amber">{row.status}</span>}
        {row.imported && <span className="text-xs">{t("importDone")}</span>}
      </label>)}
      {!feedback && !visible.length && <p className="py-8 text-center text-sm text-secondary">{t(sessions.length ? "importNoMatch" : "importEmpty")}</p>}
    </div>
    {feedback}
    {controls}
    <div className="flex flex-wrap items-center justify-end gap-2">
      {selected.some(id => !visible.some(row => row.id === id)) && <span className="mr-auto text-xs text-secondary">{t("importVisible")}</span>}
      <Button disabled={busy} onClick={onClose}>{t("importCancel")}</Button>
      <Button variant="ink" disabled={busy || !ids.length} onClick={() => onImport(ids)}>{ids.length ? t("importCount", { n: ids.length }) : t("importSubmit")}</Button>
    </div>
  </Dialog>;
}
