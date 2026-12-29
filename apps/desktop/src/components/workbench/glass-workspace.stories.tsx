import { userEvent, within } from "storybook/test";
import { i18n } from "@/i18n/start";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { storyTransport, type Scene } from "@/stories/workbench/story-transport";
import { StoryWorkspace } from "@/stories/workbench/story-workspace";
import dialogPreview from "./glass-workspace.story.css?inline";

const meta = {
  title: "Design-Only/Glass Workspace",
  component: StoryWorkspace,
  globals: { theme: "light", locale: "zh-Hans" },
  parameters: { layout: "fullscreen", fixture: { workspaceCatalog: true, projectInput: true } },
  args: { path: "/?threadId=refund" },
  beforeEach: ({ parameters, id }) => storyTransport(id, parameters.scene as Scene, parameters.fixture),
  decorators: [(Story) => <><style>{dialogPreview}</style><Story /></>],
} satisfies Meta<typeof StoryWorkspace>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Conversation: Story = {
  parameters: {
    scene: "healthy",
    fixture: {
      exchange: {
        prompt: "部分退款的金额如何校验？",
        followUp: "实付 128 元，已经退过 38 元，还能退多少？",
        answer: "最多还能退 **90 元**。\n\n按分计算，12,800 − 3,800 = 9,000。申请 9,000 分可以通过，9,001 分就超过了上限。",
      },
      replyText: "**先算出剩余可退金额**，再校验本次申请。所有金额都按分计算。\n\n```ts\nconst remaining = paid - refunded;\nconst allowed = amount > 0 && amount <= remaining;\n```",
    },
  },
};
export const Draft: Story = { args: { path: "/" }, parameters: { scene: "draft" } };
export const Retry: Story = { parameters: { scene: "failure" } };
export const Approval: Story = { parameters: { scene: "approval" } };

export const FileReference: Story = {
  ...Conversation,
  play: async ({ canvas }) => {
    const editor = await canvas.findByRole("textbox", { name: i18n.t("composer") });
    await userEvent.type(editor, "@");
    const page = within(document.body);
    await userEvent.click(await page.findByText("refund.md"));
    await userEvent.keyboard("@");
    await page.findByText("summary.md");
  },
};

const obsidian = { theme: "dark" };
export const DarkConversation: Story = { ...Conversation, globals: obsidian };
export const DarkDraft: Story = { ...Draft, globals: obsidian };
export const DarkRetry: Story = { ...Retry, globals: obsidian };
export const DarkApproval: Story = { ...Approval, globals: obsidian };
export const DarkFileReference: Story = { ...FileReference, globals: obsidian };
