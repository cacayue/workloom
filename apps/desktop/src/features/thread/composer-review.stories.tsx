import type { Meta, StoryObj } from "@storybook/react-vite";
import type { JSONContent } from "@tiptap/core";
import { executionTargetKey, promptFragmentsSchema, serializePromptFragments } from "@workloom/contracts";
import { StoryWorkspace } from "@/stories/workbench/story-workspace";
import { storyTransport } from "@/stories/workbench/story-transport";
import { LegacyComposerMode } from "./inline-reference-chip";
import { serializeComposerDocText } from "./composer-ergonomics";
import { project } from "@/stories/workbench/story-data";
import { useDraftStore, updateThreadInput } from "./draft-store";
import "./composer-review.story.css";

const meta = {
  title: "Design-Only/Composer Review", component: StoryWorkspace,
  parameters: { layout: "fullscreen" },
  beforeEach: ({ parameters, id, args }) => {
    const cleanup = storyTransport(id, parameters.scene ?? "sidebar", {
      workspaceCatalog: true, projectInput: true, composerReview: "ready", ...parameters.fixture,
    });
    const chipDoc: JSONContent = parameters.document;
    if (args.draftId) {
      useDraftStore.setState({ drafts: { [args.draftId]: {
        id: args.draftId, reservedThreadId: "review-reserved", phase: "editing",
        binding: { projectId: project.id, worktreeId: null }, isolateInWorktree: false,
        isolateBaseBranch: null, environmentInitialized: true, chipDoc, prompt: serializeComposerDocText(chipDoc),
      } } });
    } else if (chipDoc) updateThreadInput("refund", () => ({ chipDoc, prompt: serializeComposerDocText(chipDoc) }));
    return cleanup;
  },
  render: (args, { parameters }) => parameters.original ?
    <LegacyComposerMode.Provider value={true}><div data-composer-original="" className="h-full"><StoryWorkspace {...args} /></div></LegacyComposerMode.Provider> :
    <StoryWorkspace {...args} />,
  args: { path: "/?threadId=refund" },
} satisfies Meta<typeof StoryWorkspace>;
export default meta;
type Story = StoryObj<typeof meta>;
const chip = (kind: string, label: string, value: string, target?: string) =>
  ({ type: "composerChip", attrs: { kind, label, value, target, status: "active" } });
const paragraph = (...parts: (string | JSONContent)[]) => ({ type: "paragraph",
  content: parts.map(part => typeof part === "string" ? { type: "text", text: part } : part) });
const doc = (...content: JSONContent[]) => ({ type: "doc", content });
const file = chip("file", "refund.md", "rules/refund.md");
const old = chip("file", "archive/refund.md", "archive/refund.md");
const compare = doc(paragraph("请比较 ", file, " 与 ", old, "，只更新后者。"));
const selection = { instanceId: "codex-main", model: "gpt-5.4" };
const mixed = doc(paragraph("请 ", chip("crew", "发布检查", "crew-release-check"), " 用 ", chip("skill", "build", "build"),
  " 构建，参考 ", file, " 和 ", chip("file", "rules", "rules/"), "。由 ", chip("preset", "架构审校", "preset-arch-review"),
  " 与 ", chip("target", "Codex / GPT-5.4", executionTargetKey(selection), JSON.stringify(selection)), " 复核。"));
const team = { team: true };
export const Before: Story = { parameters: { original: true, document: mixed, fixture: team } };
export const Empty: Story = { args: { path: "/" }, parameters: { scene: "draft" } };
export const LongDraft: Story = { parameters: { document: doc(...Array.from({ length: 12 }, (_, i) => paragraph(
  "第 " + (i + 1) + " 条：核对 ", file, " 中的退款上限，保留凭证及原始金额。"))) } };
export const Busy: Story = { parameters: { scene: "conversation", document: doc(paragraph("先保留当前结果，稍后再核对。")) } };
export const Mixed: Story = { parameters: { document: mixed, fixture: team } };
export const Repeated: Story = { parameters: { document: doc(paragraph("先检查 ", file, "，最后再读一次 ", file, "。")) } };
export const Narrow: Story = { parameters: { document: doc(paragraph("请核对 ", chip("file",
  "release-2026-12-29-transaction-settlement-and-partial-refund-review.md", "rules/release-2026-12-29-transaction-settlement-and-partial-refund-review.md"), "。")) } };
export const Checking: Story = { parameters: { document: compare, fixture: { composerReview: "waiting" } } };
export const Unavailable: Story = { parameters: { document: compare, fixture: { composerReview: "missing" } } };
export const Retry: Story = { parameters: { document: compare, fixture: { fault: { path: "/api/providers/workspace", kind: "http500" } } } };
export const Switch: Story = { args: { path: "/", draftId: "compare" }, parameters: {
  scene: "draft", document: compare, fixture: { composerReview: "switch", workspace: {
    projects: [project, { ...project, id: "notes", name: "Notes", workspaceRoot: "/workspace/notes" }],
    slots: [], rows: [], mainBranch: "main", branches: [],
  } },
} };
export const Bound: Story = { parameters: { document: doc(paragraph("继续核对 ", file, "。")) } };
const recorded = promptFragmentsSchema.parse([
  { kind: "text", text: "请参考 " }, { kind: "file", path: "rules/refund.md", label: "refund.md" },
  { kind: "text", text: " 核对上限" },
]);
const recordedPrompt = serializePromptFragments(recorded);
export const History: Story = { parameters: { fixture: { history: true, reviewTitle: "核对上限", exchange: {
  prompt: recordedPrompt, promptFragments: recorded, followUp: "保留原始金额。", answer: "已记录原始实付金额。"
} } } };
export const Title: Story = { args: { path: "/", draftId: "summary" }, parameters: {
  scene: "draft", document: doc(paragraph(file, " 核对退款上限与实付金额")),
} };
