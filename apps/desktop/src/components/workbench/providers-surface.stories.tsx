import type { Meta, StoryObj } from "@storybook/react-vite";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { errorEnvelopeSchema, healthContract, providersContract, type ProvidersListResponse, type ServerProvider } from "@workloom/contracts";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";
import { providersQueryOptions } from "@/features/providers/api/queries";
import { useUiStore } from "@/stores/ui-store";
import { RightSurface } from "./right-surface";

type Scenario = "loading" | "empty" | "ready" | "refresh-error" | "detail-return";
const listSchema = providersContract.list["~orpc"].outputSchema;
const healthSchema = healthContract["~orpc"].outputSchema;
if (!listSchema || !healthSchema) throw new Error("Provider 场景缺少响应契约");
const healthy = healthSchema.parse({ status: "ok" });
const empty = listSchema.parse({ providers: [] });

function provider(instanceId: string, displayName: string, status: ServerProvider["status"]): ServerProvider {
  return {
    instanceId, driver: instanceId, displayName, status,
    auth: { status: status === "ready" ? "authenticated" : "unknown" },
    enabled: true, installed: status !== "error", version: status === "error" ? null : "1.0.0",
    models: [], slashCommands: [], skills: [], checkedAt: "2026-11-30T08:00:00Z",
  };
}
const ready = listSchema.parse({ providers: [
  provider("codex", "Codex", "ready"),
  provider("claude", "Claude · 待确认认证状态的工作区实例", "warning"),
  provider("opencode", "OpenCode", "error"),
] });

function ProvidersScene({ scenario }: { scenario: Scenario }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } }));
  const [id, select] = useState<string | null>(null);
  const open = useUiStore(s => s.rightSurfaceOpen);
  const opener = useRef<HTMLButtonElement>(null);
  return (
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <div className="flex h-dvh flex-col bg-canvas text-primary">
          <div className="relative flex min-h-0 flex-1 justify-end">
            {open ? <RightSurface providerId={id} selectProvider={select} restoreFocus={() => requestAnimationFrame(() => opener.current?.focus())} /> :
              <Button ref={opener} onClick={() => useUiStore.getState().setRightSurfaceOpen(true)}>打开面板</Button>}
          </div>
          {scenario === "detail-return" && id && (
            <div className="flex justify-end border-t border-hairline p-2">
              <Button variant="outline" onClick={() => {
                client.setQueryData<ProvidersListResponse>(providersQueryOptions().queryKey, data => data && ({
                  providers: data.providers.filter(p => p.instanceId !== id),
                }));
              }}>模拟当前实例离线移除</Button>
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
  beforeEach: ({ initialArgs: { scenario } }) => {
    const originalFetch = window.fetch;
    let failRefresh = scenario === "refresh-error";
    const original = useUiStore.getState();
    useUiStore.setState({ rightSurfaceOpen: true, rightSurfaceWidth: 400 });
    window.fetch = (input, init) => {
      const url = new URL(input instanceof Request ? input.url : input.toString(), location.href);
      const method = init?.method ?? (input instanceof Request ? input.method : "GET");
      if (url.origin === location.origin) {
        if (url.pathname === "/healthz") return Promise.resolve(Response.json(healthy));
        if (url.pathname === "/api/providers" && method === "GET") {
          if (scenario === "loading") return new Promise((_resolve, reject) => {
            const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
            signal?.throwIfAborted();
            signal?.addEventListener("abort", () => reject(signal.reason), { once: true });
          });
          return Promise.resolve(Response.json(scenario === "empty" ? empty : ready));
        }
        if (url.pathname === "/api/providers/refresh" && method === "POST") {
          if (failRefresh) {
            failRefresh = false;
            return Promise.resolve(Response.json(errorEnvelopeSchema.parse({
              error: { code: "Provider:Unavailable", message: "检测服务暂不可用，请重试。" },
            }), { status: 503 }));
          }
          return Promise.resolve(Response.json(scenario === "empty" ? empty : ready));
        }
      }
      return originalFetch(input, init);
    };
    return () => {
      window.fetch = originalFetch;
      useUiStore.setState({ rightSurfaceOpen: original.rightSurfaceOpen, rightSurfaceWidth: original.rightSurfaceWidth });
    };
  },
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
    canvas.getByRole("button", { name: "重新检测" }).click();
    await canvas.findByRole("alert");
  },
};
export const DetailReturnFocus: Story = { args: { scenario: "detail-return" } };
