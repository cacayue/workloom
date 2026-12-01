import { i18n } from "@/i18n/start";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { HostOverview } from "./host-overview";
import { storyTransport, type Scene } from "@/stories/workbench/story-transport";

function Diagnostics() {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  return <QueryClientProvider client={client}><main className="mx-auto max-w-lg p-4"><HostOverview /></main></QueryClientProvider>;
}
const meta = { title: "Workbench/Host Diagnostics", component: Diagnostics,
  beforeEach: ({ parameters, id }) => storyTransport(id, parameters.scene as Scene, parameters.fixture),
} satisfies Meta<typeof Diagnostics>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Healthy: Story = { parameters: { scene: "healthy" }, play: async ({ canvas }) => { await canvas.findByText(i18n.t("online")); } };
export const Degraded: Story = { parameters: { scene: "degraded" }, play: async ({ canvas }) => { await canvas.findByText(i18n.t("warning", { count: 1 })); } };
export const Disconnected: Story = { parameters: { scene: "offline" }, play: async ({ canvas }) => { await canvas.findByRole("alert"); } };
export const Reconnected: Story = { parameters: { scene: "reconnect" }, play: async ({ canvas }) => {
  await canvas.findByRole("alert"); await canvas.findByText(i18n.t("online"), {}, { timeout: 5000 });
} };
