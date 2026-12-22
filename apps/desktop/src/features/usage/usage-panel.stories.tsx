import type { Meta, StoryObj } from "@storybook/react-vite";
import { groupUsageEntries, aggregateAttemptUsages, attemptUsageSchema, usageSummaryResponseSchema } from "@workloom/contracts";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { UsagePanel, type UsageFilter } from "./usage-panel";

type State = "unpriced" | "default" | "empty" | "unknown" | "warning" | "loading" | "error" | "long";
const accounts = [
  { instanceId: "codex", driver: "codex", displayName: "Codex" },
  { instanceId: "pi", driver: "pi", displayName: "Pi Coding Agent" },
];
function summary(state: State, filter: UsageFilter, now: number) {
  const long = state === "long" ? " · " + "research-workspace-".repeat(9) : "";
  const date = (hours: number) => new Date(now + hours * 3600000).toISOString();
  const checkedAt = date(0);
  const providers = state === "empty" ? [] : accounts.filter(p => !filter.instanceId || p.instanceId === filter.instanceId)
    .map(p => ({ ...p, displayName: p.displayName + long }));
  const days = { "24h": 1, "7d": 7, "30d": 30, "90d": 90, all: 90 }[filter.range];
  const entries = Array.from({ length: days }, (_, i) => days - i - 1).flatMap(day =>
    providers.flatMap(provider => {
      const codex = provider.driver === "codex";
      const models = codex ? ["gpt-5.4", "gpt-5.4-mini", "gpt-5.3-codex"] : ["claude-sonnet-4-6", "gemini-3-pro"];
      return models.flatMap((model, index) => {
        if (filter.scope === "thread" && (!codex || index > 0)) return [];
        const n = Math.round((3 + Math.cos(day * (codex ? 1.7 : 2.4)) + Math.sin(day + index)) * (codex ? 195 : 130) / (index + 1));
        const createdAt = date(-day * 24);
        return [{ attemptId: day + "-" + model, provider, model: model + long, createdAt, threadId: "thread-" + model,
          usage: state === "unknown" ? null : attemptUsageSchema.parse({
            status: "known", inputTokens: 18240 * n, outputTokens: 3600 * n, cachedReadTokens: 11000 * n, cacheIncludedInInput: true,
            ...(state === "unpriced" ? { costSource: "unknown", costUsd: null } :
              { costSource: "estimated", estimateBasis: "USD 2 / 1M input · USD 8 / 1M output", costUsd: 0.06528 * n }), updatedAt: createdAt,
          }) }];
      });
    }));
  const byProvider = (rows: typeof entries) => [...groupUsageEntries(rows, row => row.provider)].map(([provider, group]) =>
    ({ ...provider, usage: aggregateAttemptUsages(group) }));
  return usageSummaryResponseSchema.parse({
    totals: aggregateAttemptUsages(entries), byProvider: byProvider(entries),
    byDay: [...groupUsageEntries(entries, row => row.createdAt.slice(0, 10))].map(([day, group]) =>
      ({ date: day, totals: aggregateAttemptUsages(group), byProvider: byProvider(group) })),
    byModel: [...groupUsageEntries(entries, row => row.model)].map(([model, group]) =>
      ({ model, ...group[0]!.provider, usage: aggregateAttemptUsages(group) })).sort((a,b) => (b.usage.totalTokens ?? 0) - (a.usage.totalTokens ?? 0)),
    byRun: entries.slice(-50).reverse().map(row => ({ runId: row.attemptId, threadId: row.threadId, instanceId: row.provider.instanceId,
      model: row.model, createdAt: row.createdAt, usage: aggregateAttemptUsages([row]) })),
    providerLimits: providers.map(p => ({ ...p, status: "ready", auth: { status: "authenticated" },
      usageLimits: state === "warning" && p.driver === "pi" ? { checkedAt, windows: [], unavailable: { reason: "probeFailed" } } :
        { checkedAt, windows: [
          { id: "primary", kind: "session", label: "5-hour", usedPercent: state === "warning" ? 96 : 33, resetsAt: date(3.5) },
          { id: "secondary", kind: "weekly", label: "Weekly", usedPercent: p.driver === "pi" ? 48 : 62, resetsAt: date(159) },
        ] } })),
  });
}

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
