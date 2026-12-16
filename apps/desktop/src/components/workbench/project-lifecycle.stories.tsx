import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within } from "storybook/test";
import { projectsContract, threadsContract, type FirstExecutionContext } from "@workloom/contracts";
import { i18n } from "@/i18n/start";
import { approval, at, earlier, context, project as sampleProject, row as sampleThread, slot as sampleSlot } from "@/stories/workbench/story-data";
import { StoryWorkspace } from "@/stories/workbench/story-workspace";
import { storyTransport } from "@/stories/workbench/story-transport";
import type { WorkspaceFixture } from "@/stories/workbench/story-projects";
import { openProjectDraft, showThreadSidebar } from "@/stories/workbench/story-sidebar-actions";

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
const states = ["attention", "failed", "unread", "working", "idle"] as const;
const warning = "Worktree 路径已失效，无法读取原始凭证。";
const rows = states.map(id => rowSchema.parse({ ...sampleThread, id, title: titles[id],
  worktreeId: slots[id === "failed" ? 2 : id === "idle" ? 1 : 0]!.id,
  activeRun: id === "attention" || id === "working" ? { runId: id + "-run", status: "running" } : null }));
const snapshots: WorkspaceFixture["snapshots"] = Object.fromEntries(states.map((id, index) => {
  const slot = slots.find(slot => slot.id === rows[index]!.worktreeId)!;
  const base = context("gpt-5.4");
  const run = { id: id + "-run", threadId: id, inputId: id + "-input", createdAt: earlier, startedAt: earlier,
    firstContext: { ...base, projectId: cafe.id, worktreeId: slot.id, checkout: { root: slot.checkoutPath, branch: slot.git?.branch ?? null, head: null },
      policy: { ...base.policy, cwd: slot.checkoutPath, runtimeMode: slot.readonly ? "read-only" : base.policy.runtimeMode } } satisfies FirstExecutionContext };
  return [id, { pendingRequests: id === "attention" ? [approval] : [], runs: [
    id === "working" || id === "attention" ? { ...run, status: "running" } :
    id === "failed" ? { ...run, status: "failed", finishedAt: at, error: { code: "Runtime:WorktreeUnavailable", message: warning } } :
    { ...run, status: "succeeded", finishedAt: at, result: null },
  ] }];
}));

const meta = {
  title: "Workbench/ProjectLifecycle", component: StoryWorkspace, parameters: { layout: "fullscreen" },
  beforeEach: ({ id, parameters: p }) => storyTransport(id, "draft", {
    workspace: { projects: p.empty ? [] : projects.map(project => p.archived && project.id === cafe.id ? { ...project, status: "archived" } : project),
      slots, rows: p.empty || p.noThreads ? [] : p.aggregate ? rows.slice(rows.findIndex(row => row.id === p.aggregate)) : rows,
      mainBranch: "main", snapshots, collapsed: p.aggregate ? [cafe.id] : [], visits: { unread: earlier, failed: earlier },
      loading: !!p.loading, ...(p.settings && { settingsProject: cafe.id }) },
    ...(p.error && { fault: { path: "/api/projects", kind: "http500" } }),
  }),
} satisfies Meta<typeof StoryWorkspace>;
export default meta;
type Story = StoryObj<typeof meta>;
const ui = () => within(document.body);
const nameStartingWith = (title: string) => (name: string) => name.startsWith(title);
async function rightClick(name: string | RegExp | ((name: string) => boolean)) {
  const sidebar = await showThreadSidebar();
  const target = await sidebar.findByRole("button", { name });
  const rect = target.getBoundingClientRect();
  await userEvent.pointer({ keys: "[MouseRight]", target, coords: { x: rect.left + 40, y: rect.top + rect.height / 2 } });
  await ui().findByRole("menu");
}
async function threadMenu() { await rightClick(nameStartingWith(titles.idle)); }
async function threadCommand(name: string) {
  await threadMenu(); await userEvent.click(await ui().findByRole("menuitem", { name }));
}
export const Ready: Story = {};
export const EmptyProject: Story = { parameters: { noThreads: true } };
export const NoProjects: Story = { parameters: { empty: true } };
export const Loading: Story = { parameters: { loading: true, noThreads: true } };
export const RetryKeepsProjects: Story = { parameters: { error: true } };
export const CollapsedAttention: Story = { parameters: { aggregate: "attention" } };
export const CollapsedFailed: Story = { parameters: { aggregate: "failed" } };
export const CollapsedUnread: Story = { parameters: { aggregate: "unread" } };
export const CollapsedWorking: Story = { parameters: { aggregate: "working" } };
export const HoverDetails: Story = { play: async () => {
  const sidebar = await showThreadSidebar();
  await userEvent.hover(await sidebar.findByRole("button", { name: name => name.startsWith(titles.failed) }));
  await ui().findByText(warning);
} };
export const ProjectMenu: Story = { play: () => rightClick(/66Cafe 5/) };
export const ThreadMenu: Story = { play: threadMenu };
export const RunningThreadMenu: Story = { play: () => rightClick(nameStartingWith(titles.working)) };
export const CopySubmenu: Story = { play: async () => {
  await threadMenu(); const trigger = await ui().findByRole("menuitem", { name: i18n.t("copyMenu") }); trigger.focus(); await userEvent.keyboard("{ArrowRight}");
  await ui().findByRole("menuitem", { name: i18n.t("threadId") });
} };
export const RenameThread: Story = { play: async () => { await threadCommand(i18n.t("renameThreadAction")); await ui().findByLabelText(i18n.t("threadTitle")); } };
export const UndoSettle: Story = { play: async () => { await threadCommand(i18n.t("settle")); await ui().findByRole("button", { name: i18n.t("undoThread") }); } };
export const UndoArchive: Story = { play: async () => { await threadCommand(i18n.t("archiveThread")); await ui().findByRole("button", { name: i18n.t("undoThread") }); } };
export const ArchivedConversation: Story = { play: async () => {
  await threadCommand(i18n.t("archiveThread"));
  const sidebar = await showThreadSidebar();
  await userEvent.click(await sidebar.findByRole("button", { name: i18n.t("menu") }));
  await userEvent.click(await ui().findByRole("menuitemradio", { name: i18n.t("archivedThreads") }));
  await userEvent.click(await sidebar.findByRole("button", { name: nameStartingWith(titles.idle) }));
  await ui().findByRole("button", { name: nameStartingWith(i18n.t("restoreThread")) });
} };
export const RegisterProject: Story = { play: async () => {
  const sidebar = await showThreadSidebar();
  await userEvent.click(await sidebar.findByRole("button", { name: i18n.t("addProject") }));
  await userEvent.click(await ui().findByRole("button", { name: new RegExp(i18n.t("paletteLocalFolder")) }));
  await ui().findByText("project");
} };
export const CreateProject: Story = { play: async () => {
  const sidebar = await showThreadSidebar();
  await userEvent.click(await sidebar.findByRole("button", { name: i18n.t("addProject") }));
  await userEvent.click(await ui().findByRole("button", { name: new RegExp(i18n.t("createNewProject")) }));
  await userEvent.type(await ui().findByRole("textbox", { name: i18n.t("addProject") }), "ledger");
} };
export const Settings: Story = { parameters: { settings: true } };
export const ArchiveProject: Story = { parameters: { settings: true, noThreads: true } };
export const RestoreProject: Story = { parameters: { settings: true, noThreads: true, archived: true } };
export const ComposerSlots: Story = { play: async () => {
  await threadCommand(i18n.t("newSameBranch"));
  await ui().findByRole("heading", { name: i18n.t("draftHeadingInProject", { project: cafe.name }) });
} };
export const SameBranchFirstSend: Story = { play: async () => {
  await openProjectDraft(cafe.name);
  await threadCommand(i18n.t("newSameBranch"));
  const prompt = "核对本分支的退款凭证";
  await ui().findByRole("heading", { name: i18n.t("draftHeadingInProject", { project: cafe.name }) });
  await userEvent.type(await ui().findByRole("textbox", { name: i18n.t("composer") }), prompt + "{Enter}");
  await ui().findByRole("heading", { name: prompt });
} };
