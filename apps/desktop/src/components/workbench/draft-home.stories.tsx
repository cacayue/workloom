import type { Meta, StoryObj } from "@storybook/react-vite";
import { projectsContract, threadsContract } from "@workloom/contracts";
import { StoryWorkspace } from "@/stories/workbench/story-workspace";
import { storyTransport } from "@/stories/workbench/story-transport";
import { openProjectDraft } from "@/stories/workbench/story-sidebar-actions";
import { row } from "@/stories/workbench/story-data";

const longName = "Workloom Desktop · 跨平台协作与工作目录管理";
const meta = {
  title: "Workbench/DraftHome", component: StoryWorkspace, parameters: { layout: "fullscreen" },
  beforeEach: ({ id, parameters: p }) => storyTransport(id, "draft", {
    workspaceCatalog: true,
    workspace: {
      projects: projectsContract.list["~orpc"].outputSchema!.parse((p.empty ? [] : ["MyAgent", "MOM", ...(p.long ? [longName] : [])])
        .map(name => ({ id: name === longName ? "desktop" : name, name, status: "active",
          workspaceRoot: "/workspace/" + name, repositoryIdentity: "/workspace/" + name + "/.git" }))),
      slots: [], mainBranch: "main", loading: !!p.loading,
      rows: p.mixed ? ["整理本周发布清单", "核对工作树恢复流程"].map((title, index) =>
        threadsContract.rename["~orpc"].outputSchema!.parse({ ...row, id: "item-" + index, title, projectId: "MyAgent", worktreeId: null, activeRun: null })) : [],
    },
    ...(p.error && { fault: { path: "/api/projects", kind: "http500" } }),
  }),
} satisfies Meta<typeof StoryWorkspace>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Project: Story = { play: async () => { await openProjectDraft("MyAgent"); } };
export const Free: Story = {};
export const Mixed: Story = { parameters: { mixed: true }, play: async () => { await openProjectDraft("MOM"); } };
export const Long: Story = { parameters: { long: true }, play: async () => { await openProjectDraft(longName); } };
export const Empty: Story = { parameters: { empty: true } };
export const Loading: Story = { parameters: { loading: true } };
export const ErrorRetry: Story = { parameters: { error: true } };
