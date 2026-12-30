import { userEvent, within } from "storybook/test";
import { i18n } from "@/i18n/start";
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
export const Workspace: Story = {
  args: { initialSection: "workspace" },
  play: async () => {
    const body = within(document.body);
    await userEvent.click(await body.findByRole("button", { name: i18n.t("settings:globalScope") }));
  },
};
export const Shortcuts: Story = { args: { initialSection: "keybindings" } };
export const System: Story = { args: { initialSection: "system" } };
export const Recovery: Story = { args: { initialSection: "system", corrupt: true } };
export const Empty: Story = {
  args: { initialSection: "workspace", workspaceScene: "empty" },
  play: async () => {
    const body = within(document.body);
    await userEvent.click(await body.findByRole("button", { name: i18n.t("settings:projectScope") }));
  },
};
export const LongName: Story = { args: { initialSection: "workspace", initialProjectId: "myagent", workspaceScene: "long" } };

export const Project: Story = { args: { initialSection: "workspace", initialProjectId: "myagent" } };
export const Loading: Story = { args: { initialSection: "providers", providerScene: "pending" } };
export const Retry: Story = { args: { initialSection: "providers", providerScene: "failed" } };
export const NoProviders: Story = { args: { initialSection: "providers", providerScene: "empty" } };
export const LongProvider: Story = { args: { initialSection: "providers", providerScene: "long" } };
export const Diagnostics: Story = {
  args: { initialSection: "system" },
  play: async () => {
    const body = within(document.body);
    await userEvent.click(await body.findByText(i18n.t("settings:diagnosticDetails")));
  },
};
export const Storage: Story = {
  args: { initialSection: "system" },
  play: async () => {
    const body = within(document.body);
    await userEvent.click(await body.findByText(i18n.t("settings:systemStorageGroup")));
  },
};
export const Archived: Story = {
  args: { initialSection: "workspace" },
  play: async () => {
    const body = within(document.body);
    await userEvent.click(await body.findByRole("combobox", { name: i18n.t("settings:workspaceSelectProject") }));
    await userEvent.click(await body.findByRole("option", { name: /LegacyNotes/ }));
  },
};

export const Override: Story = {
  args: { initialSection: "workspace", initialProjectId: "myagent" },
  play: async () => {
    const body = within(document.body);
    const project = await body.findByText(i18n.t("settings:projectOverrides"), { selector: "legend" });
    const fields = within(project.parentElement!);
    await userEvent.click(await fields.findByText(i18n.t("settings:workspaceEnvWorktree")));
    await userEvent.click(await body.findByRole("option", { name: i18n.t("settings:workspaceEnvLocal") }));
  },
};
