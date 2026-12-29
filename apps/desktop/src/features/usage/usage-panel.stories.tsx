import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { accounts, type State, summary } from "./usage-fixtures";
import { UsagePanel, type UsageFilter } from "./usage-panel";

function Page({ state }: { state: State }) {
  const [open, setOpen] = useState(true);
  const [failed, setFailed] = useState(state === "error");
  const [refreshing, setRefreshing] = useState(false);
  const [now, setNow] = useState(Date.now);
  const [filter, setFilter] = useState<UsageFilter>({ scope: "global", instanceId: "", range: "7d" });
  return <><Button onClick={() => setOpen(true)}>Usage</Button>
    <UsagePanel open={open} onOpenChange={setOpen} failed={failed} refreshing={refreshing} refresh={() => {
      setRefreshing(true);
      setTimeout(() => { setFailed(false); setNow(Date.now()); setRefreshing(false); }, 400);
    }} providers={state === "empty" ? [] : accounts} hasThread filter={filter} onFilter={setFilter}
      initialView={state === "warning" ? "limits" : state === "unknown" || state === "unpriced" ? "costUsd" : "totalTokens"}
      data={state === "loading" || failed ? undefined : summary(state, filter, now)} /></>;
}

export default { title: "Workbench/Usage", component: Page } satisfies Meta<typeof Page>;
type Story = StoryObj<typeof Page>;
export const Default: Story = { args: { state: "default" } };
export const Empty: Story = { args: { state: "empty" } };
export const UnknownMetering: Story = { args: { state: "unknown" } };
export const LimitWarning: Story = { args: { state: "warning" } };
export const Loading: Story = { args: { state: "loading" } };
export const ErrorRetry: Story = { args: { state: "error" } };
export const LongText: Story = { args: { state: "long" } };

export const Unpriced: Story = { args: { state: "unpriced" } };
