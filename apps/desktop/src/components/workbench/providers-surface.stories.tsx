import { userEvent } from "storybook/test";
import { storyTransport } from "@/stories/workbench/story-transport";
import { useTranslation } from "react-i18next";
import { i18n } from "@/i18n/start";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ProvidersListResponse, ServerProvider } from "@workloom/contracts";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";
import { providersQueryOptions } from "@/features/providers/api/queries";
import { useUiStore } from "@/stores/ui-store";
import { RightSurface } from "./right-surface";

type Scenario = "loading" | "empty" | "ready" | "refresh-error" | "detail-return";
function provider(instanceId: string, displayName: string, status: ServerProvider["status"]): ServerProvider {
  return {
    instanceId, driver: instanceId, displayName, status,
    auth: { status: status === "ready" ? "authenticated" : "unknown" },
    enabled: true, installed: status !== "error", version: status === "error" ? null : "1.0.0",
    models: [], slashCommands: [], skills: [], checkedAt: "2026-11-30T08:00:00Z",
  };
}
const ready = [
  provider("codex", "Codex", "ready"),
  provider("claude", "Claude · 待确认认证状态的工作区实例", "warning"),
  provider("opencode", "OpenCode", "error"),
];

function ProvidersScene({ scenario }: { scenario: Scenario }) {
  const { i18n: language } = useTranslation();
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } }));
  const [id, select] = useState<string | null>(null);
  const open = useUiStore(s => s.rightSurfaceOpen);
  const opener = useRef<HTMLButtonElement>(null);
  return (
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <div className="flex h-dvh flex-col bg-canvas text-primary">
          <div className="relative flex min-h-0 flex-1 justify-end">
            <RightSurface providerId={id} selectProvider={select} restoreFocus={() => requestAnimationFrame(() => opener.current?.focus())} />
            {!open &&
              <Button ref={opener} onClick={() => useUiStore.getState().setRightSurfaceOpen(true)}>{language.language === "en" ? "Open panel" : "打开面板"}</Button>}
          </div>
          {scenario === "detail-return" && id && (
            <div className="flex justify-end border-t border-hairline p-2">
              <Button variant="outline" onClick={() => {
                client.setQueryData<ProvidersListResponse>(providersQueryOptions().queryKey, data => data && ({
                  providers: data.providers.filter(p => p.instanceId !== id),
                }));
              }}>{language.language === "en" ? "Remove offline instance" : "模拟当前实例离线移除"}</Button>
            </div>
          )}
        </div>
      </TooltipProvider>
    </QueryClientProvider>
  );
}

const meta = {
  title: "Workbench/Providers Surface",
  component: ProvidersScene,
  args: { scenario: "ready" },
  argTypes: { scenario: { control: false } },
  parameters: { layout: "fullscreen" },
  beforeEach: ({ id, initialArgs: { scenario } }) => storyTransport(id, "healthy", {
    providers: scenario === "empty" ? [] : ready, surface: true, loadingProviders: scenario === "loading",
    ...(scenario === "refresh-error" && { fault: { path: "/api/providers/refresh", kind: "providerUnavailable" } }),
  }),
} satisfies Meta<typeof ProvidersScene>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Loading: Story = { args: { scenario: "loading" } };
export const Empty: Story = { args: { scenario: "empty" } };
export const Ready: Story = {};
export const RefreshErrorKeepsList: Story = {
  args: { scenario: "refresh-error" },
  play: async ({ canvas }) => {
    await canvas.findByRole("button", { name: "Codex" });
    await userEvent.click(canvas.getByRole("button", { name: i18n.t("providerRecheck") }));
    await canvas.findByRole("alert");
    await canvas.findByRole("button", { name: "Codex" });
  },
};
export const DetailReturnFocus: Story = { args: { scenario: "detail-return" }, play: async ({ canvas }) => {
  await userEvent.click(await canvas.findByRole("button", { name: "Codex" }));
  await userEvent.click(await canvas.findByRole("button", { name: i18n.t("backToOverview") }));
  await canvas.findByText("Codex", { selector: "#provider-card-codex:focus, #provider-card-codex:focus *" });
} };
