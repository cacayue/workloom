import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within } from "storybook/test";
import { useState } from "react";
import { i18n } from "@/i18n/start";
import { allowedRuntimeModes, directoryBrowseResultSchema, projectsContract, threadsContract, type Project, type RuntimeMode } from "@workloom/contracts";
import { at, project as sampleProject, row as sampleThread, slot as sampleSlot } from "@/stories/workbench/story-data";
import { ComposerContextStrip } from "@/features/thread/composer-context-strip";
import { TiptapComposer } from "@/features/thread/tiptap-composer";
import { AddProjectPalette } from "./add-project-palette";
import type { AddProjectRequest } from "./add-project-palette-logic";
import { ProjectSettingsDialog } from "./project-settings-dialog";
import { ProjectSidebar } from "./project-sidebar";
import { RenameThreadDialog } from "./rename-thread-dialog";
import type { ProjectAction, ThreadAction } from "./sidebar-context-menus";
import type { SidebarUndo } from "./sidebar-undo-notice";
import type { SidebarThread } from "./thread-hover-card";

const projectsSchema = projectsContract.list["~orpc"].outputSchema!;
const rowSchema = threadsContract.rename["~orpc"].outputSchema!;
const projects = projectsSchema.parse([
  { ...sampleProject, repositoryIdentity: "/workspace/cafe/.git" },
  { id: "notes", name: "Notes", status: "active", workspaceRoot: "/workspace/notes", repositoryIdentity: null },
]);
const cafe = projects[0]!;
const slots = projectsContract.listWorktreeSlots["~orpc"].outputSchema!.parse([
  sampleSlot,
  { ...sampleSlot, id: "audit", checkoutPath: "/workspace/cafe-audit", readonly: true, git: { ...sampleSlot.git, branch: "review/statement" } },
  { ...sampleSlot, id: "stale", checkoutPath: "/workspace/archive/refund-ledger-export", git: { ...sampleSlot.git, branch: "fix/partial-refund-ledger-export-for-historical-orders", prunable: true } },
]);
const titles = { attention: "确认退款凭证的读取权限", failed: "修复历史订单退款明细导出时缺失的原始凭证编号", unread: "核对部分退款的入账规则", working: "同步门店日结记录", idle: "整理退款审核清单" };
const rows: SidebarThread[] = (["attention", "failed", "unread", "working", "idle"] as const).map(state => {
  const slot = slots[state === "failed" ? 2 : state === "idle" ? 1 : 0]!;
  return { state, completed: state !== "working" && state !== "attention", model: "gpt-5.4", branch: slot.git?.branch ?? null, path: slot.checkoutPath,
    ...(state === "failed" && { warning: "Worktree 路径已失效，无法读取原始凭证。" }),
    thread: rowSchema.parse({ ...sampleThread, archivedAt: null, title: titles[state], id: state, worktreeId: slot.id,
      activeRun: state === "attention" || state === "working" ? { runId: state + "-run", status: "running" } : null }) };
});
type Scene = "sidebar" | "collapsed" | "emptyProject" | "loading" | "error" | "empty" | "settings" | "archive" | "archived" | "add" | "composer";
function toggle(set: ReadonlySet<string>, id: string) {
  const next = new Set(set);
  if (next.has(id)) next.delete(id); else next.add(id);
  return next;
}

function Page({ scene = "sidebar", aggregate = "attention" }: { scene?: Scene; aggregate?: SidebarThread["state"] }) {
  const [projectList, setProjects] = useState(() => scene === "empty" || scene === "loading" ? [] : projects.map(p => scene === "archived" && p.id === cafe.id ? { ...p, status: "archived" as const } : p));
  const [threads, setThreads] = useState(() => {
    if (scene === "emptyProject" || scene === "empty" || scene === "loading" || scene === "archive" || scene === "archived") return [];
    return scene === "collapsed" ? rows.slice(rows.findIndex(row => row.state === aggregate)) : rows;
  });
  const [permission, setPermission] = useState<RuntimeMode>("auto");
  const [mainBranch, setMainBranch] = useState("main");
  const [baseBranch, setBaseBranch] = useState<string | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<string | null>(slots[0]!.id);
  const [selected, setSelected] = useState<string | null>("idle");
  const [collapsed, setCollapsed] = useState(new Set(scene === "collapsed" ? [cafe.id] : []));
  const [pinnedProjects, setPinnedProjects] = useState(new Set<string>());
  const [pinnedThreads, setPinnedThreads] = useState(new Set<string>());
  const [notice, setNotice] = useState<SidebarUndo | null>(null);
  const [error, setError] = useState(scene === "error" ? "读取项目失败" : "");
  const [filter, setFilter] = useState<string | null>(null);
  const [add, setAdd] = useState(scene === "add");
  const [settings, setSettings] = useState<string | null>(["settings", "archive", "archived"].includes(scene) ? cafe.id : null);
  const [rename, setRename] = useState<SidebarThread | null>(null);
  const [message, setMessage] = useState("");
  const [formError, setFormError] = useState("");
  const currentProject = projectList.find(p => p.id === settings);
  function updateThread(id: string, update: (row: SidebarThread) => SidebarThread) {
    setThreads(current => current.map(row => row.thread.id === id ? update(row) : row));
  }
  function setRead(id: string) {
    setSelected(id);
    updateThread(id, row => row.state === "unread" || row.state === "failed" ? { ...row, state: "idle" } : row);
  }
  function copy(value: string) {
    void navigator.clipboard.writeText(value).then(() => setMessage("已复制：" + value), () => setMessage("复制失败"));
  }
  function newThread(p: Project, source?: SidebarThread) {
    const id = crypto.randomUUID();
    setThreads(current => [...current, { state: "idle", completed: false, model: null, path: source?.path ?? p.workspaceRoot, branch: source?.branch ?? null,
      thread: rowSchema.parse({ ...sampleThread, id, archivedAt: null, projectId: p.id, worktreeId: source?.thread.worktreeId ?? null, latestProvider: null, title: "新对话" }) }]);
    setSelected(id); setCollapsed(current => new Set([...current].filter(key => key !== p.id)));
  }
  function projectAction(p: Project, action: ProjectAction) {
    switch (action) {
      case "newThread": newThread(p); break;
      case "pin": setPinnedProjects(current => toggle(current, p.id)); break;
      case "copyPath": copy(p.workspaceRoot); break;
      case "settings": setSettings(p.id); setFormError(""); break;
    }
  }
  function threadAction(row: SidebarThread, action: ThreadAction) {
    const thread = row.thread;
    switch (action) {
      case "pin": setPinnedThreads(current => toggle(current, thread.id)); break;
      case "rename": setRename(row); break;
      case "filter": setFilter(thread.projectId); break;
      case "sameBranch": newThread(projectList.find(p => p.id === thread.projectId)!, row); break;
      case "unread": updateThread(thread.id, r => ({ ...r, state: r.warning ? "failed" : "unread" })); break;
      case "settle": case "archive":
        updateThread(thread.id, r => ({ ...r, thread: { ...r.thread, ...(action === "settle" ? { settledAt: at } : { archivedAt: at }) } }));
        setPinnedThreads(current => new Set([...current].filter(key => key !== thread.id)));
        if (selected === thread.id) setSelected(null);
        setNotice({ threadId: thread.id, title: thread.title, action }); break;
      case "copyId": copy(thread.id); break;
      case "copyTitle": copy(thread.title); break;
      case "copyBranch": if (row.branch) copy(row.branch); break;
      case "copyPath": if (row.path) copy(row.path); break;
    }
  }
  function addProject(request: AddProjectRequest) {
    const root = request.mode === "create" ? request.parentDir.replace(/\/$/, "") + "/" + request.name : request.workspaceRoot;
    if (projectList.some(p => p.workspaceRoot === root)) { setFormError("此目录已登记，请选择其他目录。"); return; }
    const git = request.mode === "create" ? request.initGit : true;
    setProjects(current => [...current, projectsContract.register["~orpc"].outputSchema!.parse({ id: crypto.randomUUID(), name: request.name, workspaceRoot: root, status: "active", repositoryIdentity: git ? root + "/.git" : null })]);
    setAdd(false); setFilter(null);
  }
  async function browseStoryDirectories(path?: string) {
    const target = !path || path === "~" ? "/workspace" : path;
    return directoryBrowseResultSchema.parse({
      status: "ready",
      currentPath: target,
      canonicalPath: target,
      parentPath: target === "/workspace" ? "/" : "/workspace",
      separator: "/",
      defaultRoot: "/workspace",
      projectsRoot: "/workspace",
      entries: target === "/workspace"
        ? [{ name: "cafe", fullPath: "/workspace/cafe" }, { name: "notes", fullPath: "/workspace/notes" }, { name: "project", fullPath: "/workspace/project" }]
        : [],
    });
  }
  function updateProject(update: Partial<Project>) {
    setProjects(current => current.map(p => p.id === settings ? { ...p, ...update } : p));
  }
  return <main className="min-h-dvh bg-canvas text-primary">
    {scene === "composer" ? (() => {
      const supportedModes: readonly RuntimeMode[] = ["read-only", "approval-required", "auto"];
      const activeSlot = slots.find(slot => slot.id === selectedSlot);
      const allowedModes = allowedRuntimeModes(supportedModes, activeSlot?.readonly ? "read-only" : undefined);
      const effectiveMode: RuntimeMode = activeSlot?.readonly ? "read-only" : permission;
      return <div className="mx-auto max-w-2xl px-3 py-8">
        <h2 className="mb-3 text-sm font-semibold">{cafe.name} <span className="font-normal text-muted">/ 新对话</span></h2>
        <TiptapComposer projectName={cafe.name} fileState={{ status: "empty" }} />
        <ComposerContextStrip
          project={cafe}
          projects={projectList}
          projectsRead
          selectedProjectId={cafe.id}
          slots={slots}
          branchControl={{ projectGit: { isGit: !!cafe?.repositoryIdentity, branch: mainBranch, head: null, dirty: false },
            branches: [{ name: mainBranch, isCurrent: true, occupiedSlotId: null }], isolateInWorktree: baseBranch !== null, isolateBaseBranch: baseBranch,
            onSetIsolate: (value, base) => setBaseBranch(value ? base ?? mainBranch : null), onSelectBranch: setMainBranch, onCreateBranch: setMainBranch }}
          slotsLoading={false}
          selectedSlotId={selectedSlot}
          contextDisabled={false}
          sending={false}
          mode={effectiveMode}
          supported={supportedModes}
          allowed={allowedModes}
          onProject={() => {}}
          onSlot={setSelectedSlot}
          onMode={setPermission}
        />
      </div>;
    })() : <div className="h-dvh">
      <ProjectSidebar groups={projectList.filter(p => !filter || p.id === filter).map(project => ({
        project, rows: threads.filter(r => r.thread.projectId === project.id),
      }))} selected={selected} collapsed={collapsed} pinnedProjects={pinnedProjects} pinnedThreads={pinnedThreads}
        loading={scene === "loading"} error={error} onRetry={() => setError("")} filterName={projectList.find(p => p.id === filter)?.name} onClearFilter={() => setFilter(null)}
        onUnsettle={id => updateThread(id, r => ({ ...r, thread: { ...r.thread, settledAt: null } }))}
        onToggle={id => setCollapsed(current => toggle(current, id))} onOpen={setRead} onProjectAction={projectAction} onThreadAction={threadAction}
        onAdd={() => { setAdd(true); setFormError(""); }} notice={notice} onExpire={() => setNotice(null)}
        onUndo={n => { updateThread(n.threadId, r => ({ ...r, thread: { ...r.thread, ...(n.action === "settle" ? { settledAt: null } : { archivedAt: null }) } })); setNotice(null); }} />
    </div>}
    {message && <output className="fixed right-2 bottom-2 max-w-[70vw] break-all rounded bg-elevated px-2 py-1 text-xs">{message}</output>}
    {add && <AddProjectPalette open projects={projectList} onBrowse={browseStoryDirectories} onClose={() => setAdd(false)} onSettings={id => { setAdd(false); setSettings(id); }} onSubmit={addProject} error={formError} />}
    {currentProject && <ProjectSettingsDialog key={currentProject.id} project={currentProject} slots={slots.filter(s => s.projectId === currentProject.id)}
      pinned={pinnedProjects.has(currentProject.id)} busy={threads.some(r => r.thread.projectId === currentProject.id && r.thread.activeRun)}
      busySlots={new Set(threads.flatMap(r => r.thread.activeRun && r.thread.worktreeId ? [r.thread.worktreeId] : []))}
      error={formError} onClose={() => setSettings(null)}
      onRename={name => updateProject({ name })} onPin={() => projectAction(currentProject, "pin")} onCopy={copy}
      onArchive={() => { updateProject({ status: "archived" }); setSettings(null); }} onRestore={() => { updateProject({ status: "active" }); setSettings(null); }} />}
    {rename && <RenameThreadDialog title={rename.thread.title} onClose={() => setRename(null)} onRename={title => {
      updateThread(rename.thread.id, r => ({ ...r, thread: { ...r.thread, title } })); setRename(null);
    }} />}
  </main>;
}

const meta = { title: "Workbench/ProjectLifecycle", component: Page, parameters: { layout: "fullscreen" } } satisfies Meta<typeof Page>;
export default meta;
type Story = StoryObj<typeof meta>;
const ui = () => within(document.body);
async function rightClick(name: string | RegExp) {
  const target = await ui().findByRole("button", { name });
  const rect = target.getBoundingClientRect();
  await userEvent.pointer({ keys: "[MouseRight]", target, coords: { x: rect.left + 40, y: rect.top + rect.height / 2 } });
  await ui().findByRole("menu");
}
async function threadMenu() { await rightClick(new RegExp(titles.idle)); }
async function threadCommand(name: string) {
  await threadMenu(); await userEvent.click(await ui().findByRole("menuitem", { name }));
}
export const Ready: Story = {};
export const EmptyProject: Story = { args: { scene: "emptyProject" } };
export const NoProjects: Story = { args: { scene: "empty" } };
export const Loading: Story = { args: { scene: "loading" } };
export const RetryKeepsProjects: Story = { args: { scene: "error" } };
export const CollapsedAttention: Story = { args: { scene: "collapsed" } };
export const CollapsedFailed: Story = { args: { scene: "collapsed", aggregate: "failed" } };
export const CollapsedUnread: Story = { args: { scene: "collapsed", aggregate: "unread" } };
export const CollapsedWorking: Story = { args: { scene: "collapsed", aggregate: "working" } };
export const HoverDetails: Story = { play: async () => {
  await userEvent.hover(await ui().findByRole("button", { name: new RegExp(titles.failed) }));
  await ui().findByText("Worktree 路径已失效，无法读取原始凭证。");
} };
export const ProjectMenu: Story = { play: () => rightClick(/66Cafe 5/) };
export const ThreadMenu: Story = { play: threadMenu };
export const RunningThreadMenu: Story = { play: () => rightClick(new RegExp(titles.working)) };
export const CopySubmenu: Story = { play: async () => {
  await threadMenu(); const trigger = await ui().findByRole("menuitem", { name: i18n.t("copyMenu") }); trigger.focus(); await userEvent.keyboard("{ArrowRight}");
  await ui().findByRole("menuitem", { name: i18n.t("threadId") });
} };
export const RenameThread: Story = { play: async () => { await threadCommand(i18n.t("renameThreadAction")); await ui().findByLabelText(i18n.t("threadTitle")); } };
export const UndoSettle: Story = { play: async () => { await threadCommand(i18n.t("settle")); await ui().findByRole("button", { name: i18n.t("undoThread") }); } };
export const UndoArchive: Story = { play: async () => { await threadCommand(i18n.t("archiveThread")); await ui().findByRole("button", { name: i18n.t("undoThread") }); } };
export const RegisterProject: Story = { args: { scene: "add" }, play: async () => {
  await userEvent.click(await ui().findByRole("button", { name: new RegExp(i18n.t("paletteLocalFolder")) }));
  await ui().findByText("project");
} };
export const CreateProject: Story = { args: { scene: "add" }, play: async () => {
  await userEvent.click(await ui().findByRole("button", { name: new RegExp(i18n.t("createNewProject")) }));
  await userEvent.type(await ui().findByLabelText(i18n.t("addProject")), "ledger");
} };
export const Settings: Story = { args: { scene: "settings" } };
export const ArchiveProject: Story = { args: { scene: "archive" } };
export const RestoreProject: Story = { args: { scene: "archived" } };
export const ComposerSlots: Story = { args: { scene: "composer" } };
