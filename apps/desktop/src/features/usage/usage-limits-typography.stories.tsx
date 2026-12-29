import type { Meta, StoryObj } from "@storybook/react-vite";
import { type UsageSummaryResponse, usageSummaryResponseSchema } from "@workloom/contracts";
import { RefreshCw, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { ProviderGlyph } from "@/components/ui/provider-glyph";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/cn";
import { accounts, isolatedProviders, isolatedReadings, summary } from "./usage-fixtures";
import { AccountLimits } from "./usage-limits";
import { type UsageFilter, UsagePanelBody, UsageReadings, type UsageView } from "./usage-panel-body";
import { useLimitCountdown } from "./usage-values";
import "./usage-refresh-typography.story.css";

const widths = { "320px": 300.8, "360px": 338.4, "375px": 352.5, "400px": 376, "630px": 592.2, "768px": 721.9, "1180px": 960 };
type Size = keyof typeof widths;
const scenes = ["隔离实测", "模拟额度", "用尽与零上限", "长名称", "刷新失败", "首次失败", "加载中", "空数据"] as const;
type Scene = typeof scenes[number];

function readings(scene: Scene, filter: UsageFilter, now: number, refreshed: boolean) {
  if (scene === "隔离实测") return isolatedReadings(filter);
  if (scene === "空数据") return summary("empty", filter, now);
  const data = summary(refreshed ? "default" : "warning", filter, now);
  if (scene !== "用尽与零上限" && scene !== "长名称") return data;
  const checkedAt = new Date(now).toISOString();
  const providerLimits = data.providerLimits.map(provider => {
    const codex = provider.driver === "codex";
    if (scene === "长名称") return {
      ...provider, displayName: provider.displayName + " · Research workspace — extended context",
      usageLimits: codex ? { checkedAt, windows: [
        { id: "primary", kind: "session", label: "ResearchWorkspaceExtendedContext-2026-12", usedPercent: 80, resetsAt: new Date(now + 3600000).toISOString() },
      ] } : { checkedAt, windows: [], unavailable: { reason: "unsupported" } },
    };
    return { ...provider, usageLimits: codex ? { checkedAt, windows: [
      { id: "primary", kind: "session", label: "5-hour", usedPercent: 100, resetsAt: checkedAt },
      { id: "secondary", kind: "weekly", label: "Weekly", usedPercent: 0 },
    ] } : { checkedAt, windows: [], zeroSpendCap: true } };
  });
  return usageSummaryResponseSchema.parse({ ...data, providerLimits });
}

// Keep the previous layout at the dialog's own breakpoint, not the Storybook canvas width.
function Previous({ data, wide }: { data: UsageSummaryResponse; wide: boolean }) {
  const { t, i18n } = useTranslation("workbench");
  const countdown = useLimitCountdown();
  return <div className="space-y-6">
    {data.providerLimits.map(({ instanceId, driver, displayName, usageLimits: limits }) =>
      <section key={instanceId} className="space-y-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold"><ProviderGlyph driver={driver} className="size-5 shrink-0" />{displayName}</h3>
        {limits?.zeroSpendCap || limits?.unavailable || !limits?.windows.length
          ? <p className="rounded-lg border border-hairline p-4 text-secondary">{t(limits?.zeroSpendCap ? "usageCap" :
            limits?.unavailable?.reason === "unsupported" ? "usageUnsupported" :
            limits?.unavailable?.reason === "probeFailed" ? "usageProbe" : "usageUnavailable")}</p>
          : limits.windows.map(window => {
            const left = Math.max(0, Math.round(100 - window.usedPercent));
            return <div key={window.id} className={cn("grid items-center gap-3 rounded-lg border border-hairline p-4", wide && "grid-cols-[180px_1fr]")}>
              <div><div className="text-secondary">{window.label}</div>
                <strong className={"text-2xl " + (left <= 20 ? "text-amber" : "")}>{left}%</strong> {t("usageLeft")}
                <span className="sr-only">{t("usageUsed", { amount: window.usedPercent })}</span>
              </div>
              <div className="relative flex h-7 items-center justify-end overflow-hidden rounded-md bg-subtle pr-1"
                style={{ backgroundImage: "repeating-linear-gradient(120deg,transparent 0 5px,var(--border-hairline) 5px 7px)" }}>
                <span className={"absolute inset-y-0 left-0 rounded-md " + (left <= 20 ? "bg-amber" : "bg-sage")} style={{ width: left + "%" }} />
                {window.resetsAt && <time dateTime={window.resetsAt} title={t("usageReset", { time: new Date(window.resetsAt).toLocaleString(i18n.language) })}
                  className="relative flex items-center gap-1 rounded-full bg-surface px-2 py-0.5 text-meta"><RefreshCw className="size-3" />{countdown(window.resetsAt) ?? t("usageDue")}</time>}
              </div>
            </div>;
          })}
      </section>)}
  </div>;
}

function Pair({ size, scene }: { size: Size; scene: Scene }) {
  const { t } = useTranslation("workbench");
  const [now] = useState(Date.now);
  const [filter, setFilter] = useState<UsageFilter>({ range: "7d", instanceId: "", scope: "global" });
  const [view, setView] = useState<UsageView>("limits");
  const [open, setOpen] = useState(true);
  const [failed, setFailed] = useState(scene === "刷新失败" || scene === "首次失败");
  const [refreshing, setRefreshing] = useState(false);
  const [refreshed, setRefreshed] = useState(false);
  const loading = scene === "加载中";
  const data = loading || (failed && scene === "首次失败") ? undefined : readings(scene, filter, now, refreshed);
  const providers = scene === "隔离实测" ? isolatedProviders : scene === "长名称"
    ? accounts.map(p => ({ ...p, displayName: p.displayName + " · Research workspace — extended context" }))
    : accounts;
  useEffect(() => {
    if (!refreshing) return;
    const timer = setTimeout(() => { setFailed(false); setRefreshed(true); setRefreshing(false); }, 480);
    return () => clearTimeout(timer);
  }, [refreshing]);
  if (!open) return <Button onClick={() => setOpen(true)}>{t("usageTitle")}</Button>;
  const wide = size === "1180px" || size === "768px";
  return <div className="flex flex-wrap items-start justify-center gap-4">
    {["优化前", "优化后"].map(version =>
      <section key={version} aria-label={version} className="min-w-0 max-w-full">
        <h2 className="mb-2 text-ui">{version}</h2>
        <div className="overflow-x-auto">
          <div data-refresh-proof={wide ? "wide" : "compact"} style={{ width: widths[size], height: 550.4 }}
            className="flex flex-col overflow-hidden rounded-xl border border-strong bg-surface">
            <UsagePanelBody providers={providers} filter={filter} hasThread={false} view={view} onViewChange={setView}
              onFilter={value => { setFilter(value); setFailed(false); }} refresh={() => setRefreshing(true)} refreshing={refreshing || loading}
              close={<Button size="iconSm" aria-label={t("usageClose")} onClick={() => setOpen(false)}><X /></Button>}
              error={failed ? t(data ? "usageRefreshFail" : "usageFail") : undefined}>
              {view === "limits" && data?.providerLimits.length
                ? version === "优化前" ? <Previous data={data} wide={wide} /> : <AccountLimits data={data} />
                : <UsageReadings data={data} view={view} failed={failed} />}
            </UsagePanelBody>
          </div>
        </div>
      </section>)}
  </div>;
}

function Comparison() {
  const [size, setSize] = useState<Size>("360px");
  const [scene, setScene] = useState<Scene>("隔离实测");
  return <main className="min-h-screen bg-canvas px-2 py-5 text-primary sm:px-4">
    <header className="mx-auto mb-4 flex max-w-[800px] flex-wrap items-center justify-between gap-3">
      <h1 className="text-heading">账户额度</h1>
      <div className="w-32"><Select size="sm" aria-label="状态" value={scene} onValueChange={setScene}
        options={scenes.map(value => ({ value, label: value }))} /></div>
      <div className="max-w-full overflow-x-auto"><SegmentedControl size="sm" aria-label="窗口宽度" value={size} onValueChange={setSize}
        options={(Object.keys(widths) as Size[]).map(value => ({ value, label: value }))} /></div>
    </header>
    <p className="mx-auto mb-3 max-w-[800px] text-ui text-secondary">
      {scene === "隔离实测" ? "按隔离窗口的实际读数复现。切换到「模拟额度」查看剩余量和重置时间。" : "模拟数据 · 两侧同步切换，便于对照。"}
    </p>
    <Pair key={scene} size={size} scene={scene} />
  </main>;
}

export default { title: "Design-Only/Usage Limits Typography", component: Comparison, parameters: { layout: "fullscreen" } } satisfies Meta<typeof Comparison>;
export const BeforeAfter: StoryObj<typeof Comparison> = {};
