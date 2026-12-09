import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within } from "storybook/test";
import { Settings } from "lucide-react";
import { useState } from "react";
import {
  allowedRuntimeModes,
  projectsContract,
  threadsContract,
  type Project,
  type RuntimeMode,
  type WorktreeSlotView,
} from "@workloom/contracts";
import { Button } from "@/components/ui/button";
import { ComposerContextStrip } from "@/features/thread/composer-context-strip";
import { TiptapComposer } from "@/features/thread/tiptap-composer";
import type { BranchItem, CleanWorktreeRequest, ProjectGitState } from "@workloom/contracts";
import { project as sampleProject, row as sampleThread, slot as sampleSlot } from "@/stories/workbench/story-data";
import { ProjectSettingsDialog } from "./project-settings-dialog";
import { ProjectSidebar } from "./project-sidebar";
import type { SidebarThread } from "./thread-hover-card";

const projectsSchema = projectsContract.list["~orpc"].outputSchema!;
const slotsSchema = projectsContract.listWorktreeSlots["~orpc"].outputSchema!;
const rowSchema = threadsContract.rename["~orpc"].outputSchema!;

const baseProjects = projectsSchema.parse([
  { ...sampleProject, id: "myagent", name: "MyAgent", workspaceRoot: "/home/dev/Workspaces/MyAgent", repositoryIdentity: "/home/dev/Workspaces/MyAgent/.git" },
  { id: "notes", name: "Notes", status: "active", workspaceRoot: "/home/dev/Workspaces/Notes", repositoryIdentity: null },
]);

const initialSlots = slotsSchema.parse([
  {
    ...sampleSlot,
    id: "wt-branch-ui",
    projectId: "myagent",
    checkoutPath: "/home/dev/.workloom/worktrees/MyAgent/feat-workspace-branch-ui",
    readonly: false,
    git: { branch: "feat/workspace-branch-ui", head: "a1b2c3d4", locked: false, prunable: false },
  },
  {
    ...sampleSlot,
    id: "wt-nav-251",
    projectId: "myagent",
    checkoutPath: "/home/dev/Workspaces/MyAgent/.worktrees/thread-stream-nav-branch",
    readonly: false,
    git: { branch: "feat/issue-251-thread-stream-nav-branch", head: "b2c3d4e5", locked: false, prunable: false },
  },
]);

const longSlots = slotsSchema.parse([
  {
    ...sampleSlot,
    id: "wt-long",
    projectId: "myagent",
    checkoutPath: "/home/dev/.workloom/worktrees/MyAgent/feat-issue-252-minimal-workspace-branch-selector",
    readonly: false,
    git: {
      branch: "feat/issue-252-minimal-workspace-and-branch-selector-verification",
      head: "f1e2d3c4",
      locked: false,
      prunable: false,
    },
  },
]);

function buildThreads(slots: readonly WorktreeSlotView[], mainBranch: string): SidebarThread[] {
  return [
    {
      state: "idle",
      completed: true,
      model: "gpt-5.4",
      branch: mainBranch,
      path: baseProjects[0]!.workspaceRoot,
      thread: rowSchema.parse({
        ...sampleThread,
        id: "t-main",
        projectId: "myagent",
        worktreeId: null,
        archivedAt: null,
        title: "梳理 M1.5 主线发布清单",
        activeRun: null,
      }),
    },
    {
      state: "working",
      completed: false,
      model: "gpt-5.4",
      branch: slots[0]?.git?.branch ?? "feat/workspace-branch-ui",
      path: slots[0]?.checkoutPath ?? "/home/dev/.workloom/worktrees/MyAgent/feat-workspace-branch-ui",
      thread: rowSchema.parse({
        ...sampleThread,
        id: "t-wt-1",
        projectId: "myagent",
        worktreeId: slots[0]?.id ?? "wt-branch-ui",
        archivedAt: null,
        title: "工作区与分支极简控件设计",
        activeRun: { runId: "run-252", status: "running" },
      }),
    },
    {
      state: "idle",
      completed: true,
      model: "gpt-5.4",
      branch: slots[1]?.git?.branch ?? "feat/issue-251-thread-stream-nav-branch",
      path: slots[1]?.checkoutPath ?? "/home/dev/Workspaces/MyAgent/.worktrees/thread-stream-nav-branch",
      thread: rowSchema.parse({
        ...sampleThread,
        id: "t-wt-2",
        projectId: "myagent",
        worktreeId: slots[1]?.id ?? "wt-nav-251",
        archivedAt: null,
        title: "对话流分界重构与导航联调",
        activeRun: null,
      }),
    },
  ];
}

type Scene =
  | "draft"
  | "popoverMain"
  | "popoverIsolated"
  | "activeReadonly"
  | "branchError"
  | "settings"
  | "nonGit"
  | "longNarrow";

function MinimalWorkspaceScene({ scene = "draft" }: { scene?: Scene }) {
  const [projects] = useState<readonly Project[]>(baseProjects);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(scene === "nonGit" ? "notes" : "myagent");
  const [slots, setSlots] = useState<readonly WorktreeSlotView[]>(() =>
    scene === "longNarrow" ? longSlots : scene === "nonGit" ? [] : initialSlots,
  );
  const [dirtySlots] = useState(() => new Set(["wt-nav-251"]));
  const [projectGit, setProjectGit] = useState<ProjectGitState>(() =>
    scene === "nonGit"
      ? { isGit: false, head: null, dirty: false, branch: null }
      : { isGit: true, head: null, branch: "milestone/m1.5", dirty: false },
  );
  const [threads, setThreads] = useState<SidebarThread[]>(() => buildThreads(initialSlots, "milestone/m1.5"));
  const [activeThreadId, setActiveThreadId] = useState<string | null>(scene === "activeReadonly" ? "t-wt-2" : null);
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(() =>
    scene === "activeReadonly" ? "wt-nav-251" : scene === "longNarrow" ? "wt-long" : null,
  );
  const [isolate, setIsolate] = useState(scene === "popoverIsolated");
  const [isolateBase, setIsolateBase] = useState<string | null>("milestone/m1.5");
  const [permission, setPermission] = useState<RuntimeMode>("auto");
  const [branchError, setBranchError] = useState<string | undefined>(
    scene === "branchError" ? "读取分支失败，当前仍显示上次结果。" : undefined,
  );
  const [settingsOpen, setSettingsOpen] = useState(scene === "settings");
  const [settingsStatus, setSettingsStatus] = useState("");
  const [prompt, setPrompt] = useState("");

  const activeProject = projects.find(item => item.id === selectedProjectId);
  const activeThread = threads.find(item => item.thread.id === activeThreadId) ?? null;
  const activeSlot = slots.find(slot => slot.id === selectedSlotId);
  const isLocked = !!activeThread && (!activeThread.thread.worktreeId || !!activeSlot);

  const extraBranches = ["main", "dev", "fix/session-reconnect-timeout"];
  const branches: BranchItem[] = !projectGit.isGit
    ? []
    : [
        ...(projectGit.branch ? [{ name: projectGit.branch, occupiedSlotId: null, isCurrent: !activeSlot }] : []),
        ...slots
          .filter(slot => !!slot.git?.branch)
          .map(slot => ({ name: slot.git!.branch!, isCurrent: false, occupiedSlotId: slot.id })),
        ...extraBranches
          .filter(name => name !== projectGit.branch && !slots.some(slot => slot.git?.branch === name))
          .map(name => ({ name, isCurrent: false, occupiedSlotId: null })),
      ];

  const busySlots = new Set(
    threads.flatMap(item => (item.thread.activeRun && item.thread.worktreeId ? [item.thread.worktreeId] : [])),
  );

  function selectThread(id: string) {
    const found = threads.find(item => item.thread.id === id);
    if (!found) return;
    setActiveThreadId(id);
    setSelectedProjectId(found.thread.projectId);
    setSelectedSlotId(found.thread.worktreeId);
    setIsolate(false);
  }

  function handleClean(request: CleanWorktreeRequest) {
    const removed = slots.find(slot => slot.id === request.slotId);
    if (!removed) return;
    setSlots(current => current.filter(slot => slot.id !== request.slotId));
    setThreads(current =>
      current.map(row =>
        row.thread.worktreeId === request.slotId ? { ...row, worktreeCleaned: true } : row,
      ),
    );
    setSettingsStatus(
      request.deleteMergedBranch
        ? `已清理目录，并安全删除已合入分支 ${removed.git?.branch ?? ""}`
        : "已清理目录，本地分支与历史对话已保留。",
    );
  }

  const supportedModes: readonly RuntimeMode[] = ["read-only", "approval-required", "auto", "full-access"];
  const allowedModes = allowedRuntimeModes(supportedModes, activeSlot?.readonly ? "read-only" : undefined);
  const effectiveMode: RuntimeMode = activeSlot?.readonly ? "read-only" : permission;
  const showSidebar = scene === "draft" || scene === "activeReadonly" || scene === "popoverMain";

  return (
    <div className="flex min-h-dvh bg-canvas text-primary">
      {showSidebar && (
        <aside className="hidden w-[240px] shrink-0 border-r border-hairline bg-surface md:flex md:flex-col">
          <ProjectSidebar
            groups={projects.map(project => ({
              project,
              rows: threads.filter(r => r.thread.projectId === project.id),
            }))}
            selected={activeThreadId}
            collapsed={new Set()}
            pinnedProjects={new Set(["myagent"])}
            pinnedThreads={new Set()}
            loading={false}
            error=""
            onRetry={() => {}}
            onClearFilter={() => {}}
            onUnsettle={() => {}}
            onToggle={() => {}}
            onOpen={selectThread}
            onProjectAction={(project, action) => {
              if (action === "settings") setSettingsOpen(true);
              if (action === "newThread") {
                setActiveThreadId(null);
                setSelectedProjectId(project.id);
                setSelectedSlotId(null);
                setIsolate(false);
              }
            }}
            onThreadAction={() => {}}
            onAdd={() => {}}
            notice={null}
            onExpire={() => {}}
            onUndo={() => {}}
          />
        </aside>
      )}

      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-10 items-center justify-between gap-2 border-b border-hairline bg-canvas px-4">
          <div className="flex min-w-0 items-center gap-2 text-xs">
            <strong className="truncate text-primary">{activeProject?.name ?? "无项目"}</strong>
            <span className="text-muted">/</span>
            <span className="truncate text-secondary">{activeThread ? activeThread.thread.title : "新对话"}</span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {activeThread && (
              <Button size="xs" variant="outline" onClick={() => { setActiveThreadId(null); setSelectedSlotId(null); setIsolate(false); }}>
                新对话
              </Button>
            )}
            {activeProject && (
              <Button size="xs" variant="outline" onClick={() => setSettingsOpen(true)}>
                <Settings className="size-3.5" aria-hidden="true" />
                项目设置
              </Button>
            )}
          </div>
        </header>

        <div className="mx-auto flex w-full max-w-[760px] flex-1 flex-col justify-end px-4 py-8">
          <h1 className="mb-5 text-center text-lg font-semibold text-primary">
            {activeThread
              ? activeThread.thread.title
              : activeProject
                ? `在 ${activeProject.name} 中要做什么？`
                : "开始自由对话"}
          </h1>

          <TiptapComposer
            value={prompt}
            onChange={setPrompt}
            projectName={activeProject?.name}
            placeholder="输入任务或问题…"
            fileState={{ status: "empty" }}
          />

          <ComposerContextStrip
            project={activeProject}
            projects={projects}
            projectsRead
            selectedProjectId={selectedProjectId}
            slots={selectedProjectId === "myagent" ? slots : []}
            slotsLoading={false}
            selectedSlotId={selectedSlotId}
            contextDisabled={!!activeThread?.thread.activeRun}
            sending={false}
            mode={effectiveMode}
            supported={supportedModes}
            allowed={allowedModes}
            onProject={id => {
              setSelectedProjectId(id);
              setSelectedSlotId(null);
              setIsolate(false);
              setProjectGit(id === "notes" ? { isGit: false, head: null, dirty: false, branch: null } : { isGit: true, head: null, branch: "milestone/m1.5", dirty: false });
            }}
            onSlot={setSelectedSlotId}
            onMode={setPermission}
            branchControl={{
              projectGit,
              branches,
              isolateInWorktree: isolate,
              isolateBaseBranch: isolateBase,
              locked: isLocked,
              error: branchError,
              onSetIsolate: (next, base) => {
                setIsolate(next);
                if (base) setIsolateBase(base);
                if (next) setSelectedSlotId(null);
              },
              onSelectBranch: branch => setProjectGit(current => ({ ...current, branch })),
              onCreateBranch: branch => setProjectGit(current => ({ ...current, branch })),
              onRetry: () => setBranchError(undefined),
            }}
          />
        </div>
      </main>

      {settingsOpen && activeProject && (
        <ProjectSettingsDialog
          project={activeProject}
          slots={activeProject.id === "myagent" ? slots : []}
          pinned
          busy={busySlots.size > 0}
          busySlots={busySlots}
          slotsStatus={settingsStatus}
          onClose={() => setSettingsOpen(false)}
          onRename={() => {}}
          onPin={() => {}}
          onCopy={path => setSettingsStatus(`已复制：${path}`)}
          onArchive={() => {}}
          onRestore={() => {}}
          projectGit={projectGit}
          dirtySlots={dirtySlots}
          onCleanWorktree={handleClean}
        />
      )}
    </div>
  );
}

const meta: Meta<typeof MinimalWorkspaceScene> = {
  title: "Workbench/Workspace & Branch Management",
  component: MinimalWorkspaceScene,
  parameters: { layout: "fullscreen" },
};

export default meta;
type Story = StoryObj<typeof MinimalWorkspaceScene>;

export const WorkbenchDraft: Story = {
  args: { scene: "draft" },
};

export const BranchPopoverMain: Story = {
  args: { scene: "popoverMain" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const trigger = await canvas.findByRole("button", { name: /工作目录|Working directory/i });
    await userEvent.click(trigger);
  },
};

export const BranchPopoverIsolated: Story = {
  args: { scene: "popoverIsolated" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const trigger = await canvas.findByRole("button", { name: /工作目录|Working directory/i });
    await userEvent.click(trigger);
  },
};

export const ActiveThreadReadonly: Story = {
  args: { scene: "activeReadonly" },
};

export const BranchErrorAndRetry: Story = {
  args: { scene: "branchError" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const trigger = await canvas.findByRole("button", { name: /工作目录|Working directory/i });
    await userEvent.click(trigger);
  },
};

export const SettingsCleanWorktree: Story = {
  args: { scene: "settings" },
};

export const NonGitProject: Story = {
  args: { scene: "nonGit" },
};

export const LongNamesNarrow: Story = {
  args: { scene: "longNarrow" },
};
