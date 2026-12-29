import { useState } from "react";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";

export type SessionChoice = { id: string; title: string; source: string; time: string; imported: boolean };

export function ProjectSessionImport({ project, sessions, onClose, onImport }: {
  project: string; sessions: readonly SessionChoice[]; onClose: () => void; onImport: (ids: string[]) => void;
}) {
  const [query, setQuery] = useState("");
  const [source, setSource] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const visible = sessions.filter(row => (!source || row.source === source) &&
    row.title.toLowerCase().includes(query.trim().toLowerCase()));
  const ids = visible.filter(row => !row.imported && selected.includes(row.id)).map(row => row.id);
  return <Dialog open size="md" title="导入本地会话" description={`导入到 ${project}，每条会话单独保存。`}
    onOpenChange={open => { if (!open) onClose(); }}>
    <div className="flex flex-wrap gap-2">
      <input type="search" aria-label="搜索会话" placeholder="搜索会话" value={query}
        className="min-w-0 flex-1 basis-40 rounded-md border border-hairline bg-transparent px-3 py-2 text-sm"
        onChange={event => setQuery(event.target.value)} />
      <select aria-label="会话来源" className="min-h-9 rounded-md border border-hairline bg-elevated px-2 text-sm" value={source}
        onChange={event => setSource(event.target.value)}>
        <option value="">全部来源</option>
        {[...new Set(sessions.map(row => row.source))].map(name => <option key={name}>{name}</option>)}
      </select>
    </div>
    <div className="max-h-[46dvh] overflow-auto divide-y divide-hairline">
      {visible.map(row => <label key={row.id} className="flex min-h-14 items-center gap-3 px-2 hover:bg-hover has-disabled:text-muted">
        <input type="checkbox" disabled={row.imported} checked={row.imported || selected.includes(row.id)}
          onChange={event => setSelected(event.target.checked ? [...selected, row.id] : selected.filter(id => id !== row.id))} />
        <span className="min-w-0 flex-1 text-sm [overflow-wrap:anywhere]">{row.title}
          <span className="block text-xs text-secondary">{row.source} · {row.time}</span></span>
        {row.imported && <span className="text-xs">已导入</span>}
      </label>)}
      {!visible.length && <p className="py-8 text-center text-sm text-secondary">{sessions.length ? "没有匹配的会话" : "此项目没有可导入的本地会话"}</p>}
    </div>
    <div className="flex flex-wrap items-center justify-end gap-2">
      {selected.length > ids.length && <span className="mr-auto text-xs text-secondary">仅导入当前筛选中勾选的会话</span>}
      <Button onClick={onClose}>取消</Button>
      <Button variant="ink" disabled={!ids.length} onClick={() => onImport(ids)}>导入{ids.length ? ` ${ids.length} 条会话` : ""}</Button>
    </div>
  </Dialog>;
}
