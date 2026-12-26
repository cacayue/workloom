import type { Meta, StoryObj } from "@storybook/react-vite";
import { SettingsPageStoryScene } from "./settings-page.stories";

export default { title: "Design Only/Settings Recovery", component: SettingsPageStoryScene,
  parameters: { layout: "fullscreen" } } satisfies Meta<typeof SettingsPageStoryScene>;
type Story = StoryObj<typeof SettingsPageStoryScene>;

export const WorktreesReadFailed: Story = { args: { initialSection: "workspace", recoveryScene: "worktrees" } };
export const WorktreesFirstReadFailed: Story = { args: { initialSection: "workspace", recoveryScene: "first-worktree-read" } };
export const HostOffline: Story = { args: { initialSection: "providers", recoveryScene: "offline" } };
export const ProviderFailed: Story = { args: { initialSection: "providers", providerScene: "failed", detectionFailureBanner: true } };
export const SettingsStale: Story = { args: { initialSection: "general", recoveryScene: "stale" } };
