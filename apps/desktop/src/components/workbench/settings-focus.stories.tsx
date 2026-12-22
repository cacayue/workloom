import type { Meta, StoryObj } from "@storybook/react-vite";
import page from "./settings-page.stories";

const meta = {
  title: "Design-Only/Settings Focus",
  component: page.component,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof page.component>;
export default meta;
type Story = StoryObj<typeof meta>;

export const General: Story = {};
export const Providers: Story = { args: { initialSection: "providers" } };
export const Workspace: Story = { args: { initialSection: "workspace" } };
export const Shortcuts: Story = { args: { initialSection: "keybindings" } };
export const System: Story = { args: { initialSection: "system" } };
export const Recovery: Story = { args: { initialSection: "system", corrupt: true } };
export const Empty: Story = { args: { initialSection: "workspace", workspaceScene: "empty" } };
export const LongName: Story = { args: { initialSection: "workspace", workspaceScene: "long" } };
