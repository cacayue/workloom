import { useState } from "react";
import { ProjectContextMenu } from "./sidebar-context-menus";
import { ProjectTreeGroup } from "./sidebar-project-tree";
import { ProjectSessionImport } from "./project-session-import";

export default { title: "Workbench/ProjectSessionImport", parameters: { layout: "fullscreen" } };
const sessions = [
  { id: "a", title: "修复侧栏滚动问题", source: "Codex", time: "今天 10:32", imported: false },
  { id: "b", title: "重构消息渲染", source: "Claude Code", time: "昨天 17:20", imported: false },
  { id: "c", title: "优化快捷键与窄屏项目菜单的键盘焦点恢复", source: "Codex", time: "周一 09:15", imported: false },
  { id: "d", title: "设置页面设计", source: "Codex", time: "周日 16:04", imported: true },
];
export function ProjectMenu() {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(true);
  const [pinned, setPinned] = useState(false);
  const [rows, setRows] = useState(sessions);
  const [status, setStatus] = useState("右键 MyAgent → 项目管理 → 导入本地会话…");
  const saved = rows.filter(row => row.imported);
  return <main className="flex min-h-dvh flex-wrap items-start gap-6 p-5 text-sm text-primary">
    <aside className="w-64 max-w-full">
      <ProjectContextMenu pinned={pinned} onAction={action => {
        if (action === "import") return setOpen(true);
        if (action === "pin") setPinned(!pinned);
        else setStatus({ settings: "项目设置", newThread: "新建对话", copyPath: "复制路径" }[action]);
      }}>
        <ProjectTreeGroup name="MyAgent" projectId="myagent" unassigned={false} count={saved.length} signal={null} pinned={pinned}
          open={expanded} onToggle={() => setExpanded(!expanded)} onNew={() => setStatus("新建对话")}>
          {saved.map(row => <p key={row.id} className="px-3 py-2 text-xs">{row.title}</p>)}
        </ProjectTreeGroup>
      </ProjectContextMenu>
    </aside>
    <output className="py-2 text-secondary">{status}</output>
    {open && <ProjectSessionImport project="MyAgent" sessions={rows} onClose={() => setOpen(false)} onImport={ids => {
      setRows(rows.map(row => ids.includes(row.id) ? { ...row, imported: true } : row));
      setStatus(`已导入 ${ids.length} 条会话`);
      setOpen(false);
    }} />}
  </main>;
}
