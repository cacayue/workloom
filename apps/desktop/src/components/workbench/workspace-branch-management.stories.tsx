import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within } from "storybook/test";
import { projectsContract, threadsContract } from "@workloom/contracts";
import { i18n } from "@/i18n/start";
import { project as sampleProject, row as sampleThread, slot as sampleSlot } from "@/stories/workbench/story-data";
import { StoryWorkspace } from "@/stories/workbench/story-workspace";
import { storyTransport } from "@/stories/workbench/story-transport";
import { openProjectDraft } from "@/stories/workbench/story-sidebar-actions";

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
    dirty: true,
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

const rows = [
  ["t-main", "梳理 M1.5 主线发布清单", null],
  ["t-wt-1", "工作区与分支极简控件设计", "wt-branch-ui"],
  ["t-wt-2", "对话流分界重构与导航联调", "wt-nav-251"],
].map(([id, title, worktreeId]) => rowSchema.parse({ ...sampleThread, id, title, projectId: "myagent", worktreeId,
  activeRun: id === "t-wt-1" ? { runId: "run-252", status: "running" } : null }));

const meta = {
  title: "Workbench/Workspace & Branch Management", component: StoryWorkspace, parameters: { layout: "fullscreen" },
  beforeEach: ({ id, parameters }) => storyTransport(id, "draft", {
    workspace: { projects: baseProjects, slots: parameters.long ? longSlots : initialSlots, rows: parameters.long
      ? [{ ...rows[2]!, worktreeId: "wt-long" }] : parameters.branchError ? [] : rows,
      mainBranch: "milestone/m1.5", branches: ["main", "dev", "fix/session-reconnect-timeout"],
      ...(parameters.settings && { settingsProject: "myagent" }) },
    ...(parameters.branchError && { fault: { path: "/api/projects/myagent/branches/sync", kind: "http500" } }),
  }),
} satisfies Meta<typeof StoryWorkspace>;
export default meta;
type Story = StoryObj<typeof meta>;
const newDraft = () => openProjectDraft("MyAgent");
async function popover() {
  await newDraft();
  await userEvent.click(await within(document.body).findByRole("button", { name: name => name.startsWith(i18n.t("workingDirectory") + " · ") }));
}
export const WorkbenchDraft: Story = { play: newDraft };
export const BranchPopoverMain: Story = { play: popover };
export const BranchPopoverIsolated: Story = { play: async () => {
  await popover();
  await userEvent.click(await within(document.body).findByText(i18n.t("workspaceModeIsolated"), { selector: "button:enabled" }));
} };
export const ActiveThreadReadonly: Story = { args: { path: "/?threadId=t-wt-2" } };
export const BranchErrorAndRetry: Story = { parameters: { branchError: true }, play: popover };
export const SettingsCleanWorktree: Story = { parameters: { settings: true } };
export const NonGitProject: Story = { play: () => openProjectDraft("Notes") };
export const LongNamesNarrow: Story = { parameters: { long: true }, globals: { viewport: { value: "mobile" } }, play: async () => {
  await popover();
  await userEvent.click(await within(document.body).findByRole("button", { name: /feat-issue-252-minimal-workspace/ }));
} };
