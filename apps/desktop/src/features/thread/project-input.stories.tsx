import type { Meta, StoryObj } from "@storybook/react-vite";
import { StoryWorkspace } from "@/stories/workbench/story-workspace";
import { storyTransport, type Scene } from "@/stories/workbench/story-transport";
import { project, provider, row, slot } from "@/stories/workbench/story-data";

const workspace = {
  projects: [{ ...project, repositoryIdentity: "/workspace/cafe/.git" },
    { ...project, id: "notes", name: "Notes", workspaceRoot: "/workspace/notes" }],
  slots: [slot], rows: [], mainBranch: "main", branches: ["review/ledger"],
};
const inactive = [{ ...provider, enabled: false, status: "disabled", models: [] }];
const meta = {
  title: "Design-Only/ProjectInput", component: StoryWorkspace,
  parameters: { layout: "fullscreen", fixture: { workspaceCatalog: true, projectInput: true } },
  beforeEach: ({ parameters, id }) => storyTransport(id, parameters.scene as Scene ?? "draft", parameters.fixture),
  render: args => <StoryWorkspace {...args} />,
} satisfies Meta<typeof StoryWorkspace>;
export default meta;
type Story = StoryObj<typeof meta>;
export const WriteFirst: Story = { parameters: { fixture: { workspace, providers: inactive } } };
export const MissingProgram: Story = { parameters: { fixture: { workspace, refreshedProvider: provider, providers: [{ ...provider, installed: false, status: "error", models: [] }] } } };
export const Project: Story = { parameters: { fixture: { workspace } } };
export const FirstCommit: Story = { parameters: { fixture: { workspace: { ...workspace, slots: [], branches: [], unborn: true } } } };
export const ApprovalOnly: Story = { parameters: { fixture: { workspace, providers: [{ ...provider, supportedRuntimeModes: ["approval-required"] }] } } };
export const Team: Story = { parameters: { fixture: { workspace, team: true } } };
export const SaveFailure: Story = { parameters: { fixture: { workspace, fault: { path: "/api/presets", kind: "http500" } } } };
const bound = { path: "/?threadId=refund" };
export const Bound: Story = { args: bound, parameters: { scene: "conversation", fixture: { history: true } } };
export const Pending: Story = { args: bound, parameters: { scene: "approval" } };
export const Queued: Story = { args: bound, parameters: { scene: "sidebar", fixture: { sendOutcomes: ["queuedInput", "failedRun"] } } };
export const Preflight: Story = { args: bound, parameters: { scene: "sidebar", fixture: { preflight: true } } };
export const Unknown: Story = { args: bound, parameters: { scene: "conversation", fixture: { fault: { path: "/api/threads/refund/send", kind: "outcomeUnknown" } } } };
export const Recorded: Story = { args: bound, parameters: { scene: "conversation", fixture: { loseQueueReceipt: true } } };
export const Launch: Story = { parameters: { fixture: { fault: { path: "/api/threads/launch", kind: "outcomeUnknown" } } } };
export const Rejected: Story = { args: bound, parameters: { scene: "conversation", fixture: { fault: { path: "/api/threads/refund/send", kind: "invalidInput" } } } };

const unbound = { ...workspace, rows: [{ ...row, projectId: null, worktreeId: null }] };
const missingReceipt = { path: "/api/threads/refund/send", kind: "outcomeUnknown" };
export const UnboundRecovery: Story = { args: bound, parameters: { scene: "sidebar", fixture: { workspace: unbound, fault: missingReceipt } } };
export const BindingChanged: Story = { args: bound, parameters: { scene: "sidebar", fixture: {
  workspace: unbound, fault: missingReceipt, bindingOnVerify: { projectId: project.id, worktreeId: null },
} } };
export const WorktreeChanged: Story = { args: bound, parameters: { scene: "sidebar", fixture: {
  workspace: { ...workspace, rows: [row] }, fault: missingReceipt, bindingOnVerify: { projectId: project.id, worktreeId: null },
} } };

export const RecoveryExitReview: Story = { ...BindingChanged };

export const InspectorBinding: Story = { args: bound, parameters: { scene: "sidebar", fixture: {
  workspace: { ...workspace, rows: [row] }, inspectorFile: true, fault: missingReceipt,
  bindingOnVerify: { projectId: project.id, worktreeId: null },
} } };
