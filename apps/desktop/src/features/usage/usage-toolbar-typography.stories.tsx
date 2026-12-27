import type { Meta, StoryObj } from "@storybook/react-vite";
import { RefreshCw, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { isolatedProviders as providers, isolatedReadings } from "./usage-fixtures";
import { type UsageFilter, UsageReadings, type UsageView } from "./usage-panel-body";
import { UsageToolbar, type UsageToolbarProps } from "./usage-toolbar";
import "./usage-refresh-typography.story.css";

const widths = { "320px": 300.8, "360px": 338.4, "375px": 352.5, "400px": 376, "630px": 592.2, "768px": 721.9, "1180px": 960 };
type Size = keyof typeof widths;
const scenes = ["已有会话", "新对话", "刷新失败", "长名称", "加载中", "空数据", "首次失败"] as const;
type Scene = typeof scenes[number];
// Freeze the original wrapping order, including the two independently wrapped icon buttons.
function Previous({ providers, filter, onFilter, hasThread, view, onViewChange, actions, children }: UsageToolbarProps) {
  const { t } = useTranslation("workbench");
  return <header className="flex flex-wrap items-center gap-2 border-b border-hairline px-3 py-3 md:px-5">
    <span aria-hidden="true" className="mr-1 text-sm font-semibold">{t("usageTitle")}</span>
    <div className="w-32"><Select size="sm" aria-label={t("usageAll")} value={filter.instanceId}
      onValueChange={instanceId => onFilter({ ...filter, instanceId })}
      options={[{ value: "", label: t("usageAll") }, ...providers.map(p => ({ value: p.instanceId, label: p.displayName }))]} /></div>
    {hasThread && view !== "limits" && <div className="w-24"><Select size="sm" aria-label={t("usageGlobal")} value={filter.scope}
      onValueChange={scope => onFilter({ ...filter, scope })}
      options={[{ value: "global", label: t("usageGlobal") }, { value: "thread", label: t("usageThread") }]} /></div>}
    <div className="order-last flex flex-wrap items-center gap-2 md:order-none md:ml-auto">
      {view !== "limits" && <SegmentedControl size="sm" aria-label={t("usageRange")} value={filter.range}
        onValueChange={range => onFilter({ ...filter, range })} options={([ "24h", "7d", "30d", "90d" ] as const)
          .map(value => ({ value, label: value === "24h" ? t("usageHours") : t("usageDays", { n: parseInt(value, 10) }) }))} />}
      <SegmentedControl size="sm" aria-label={t("usageTitle")} value={view} onValueChange={onViewChange}
        options={[{ value: "costUsd", label: t("usageCost") }, { value: "totalTokens", label: "token" }, { value: "limits", label: t("usageLimits") }]} />
    </div>
    {actions}
    {children}
  </header>;
}

function Pair({ size, scene }: { size: Size; scene: Scene }) {
  const { t } = useTranslation("workbench");
  const [filter, setFilter] = useState<UsageFilter>({ range: "7d", instanceId: scene === "长名称" ? "codex" : "", scope: "global" });
  const [view, setView] = useState<UsageView>("totalTokens");
  const [open, setOpen] = useState(true);
  const [failed, setFailed] = useState(scene === "刷新失败" || scene === "首次失败");
  const [refreshing, setRefreshing] = useState(false);
  const loading = scene === "加载中";
  const data = loading || (failed && scene === "首次失败") ? undefined : isolatedReadings(filter, scene === "空数据");
  const choices = scene === "长名称"
    ? providers.map(p => p.instanceId === "codex" ? { ...p, displayName: "Codex · Research workspace — extended context" } : p)
    : providers;
  const refresh = () => setRefreshing(true);
  useEffect(() => {
    if (!refreshing) return;
    const timer = setTimeout(() => { setFailed(false); setRefreshing(false); }, 480);
    return () => clearTimeout(timer);
  }, [refreshing]);
  if (!open) return <Button onClick={() => setOpen(true)}>{t("usageTitle")}</Button>;
  return <div className="flex flex-wrap items-start justify-center gap-4">
    {["优化前", "优化后"].map(version => {
      const before = version === "优化前";
      const Toolbar = before ? Previous : UsageToolbar;
      const wide = size === "1180px" || size === "768px";
      return <section key={version} aria-label={version} className="min-w-0 max-w-full">
        <h2 className="mb-2 text-ui">{version}</h2>
        <div className="overflow-x-auto">
          <div data-refresh-proof={wide ? "wide" : "compact"} style={{ width: widths[size], height: 550.4 }}
            className="flex flex-col overflow-hidden rounded-xl border border-strong bg-surface">
            <Toolbar providers={choices} filter={filter} hasThread={scene !== "新对话"} view={view} onViewChange={setView}
              onFilter={value => { setFilter(value); setFailed(false); }} actions={<>
                <Button size="iconSm" className={before ? "max-md:ml-auto" : undefined} aria-label={t("usageRefresh")} onClick={refresh} disabled={refreshing || loading}>
                  <RefreshCw className={refreshing ? "motion-safe:animate-spin" : ""} />
                </Button>
                <Button size="iconSm" aria-label={t("usageClose")} onClick={() => setOpen(false)}><X /></Button>
              </>}>
              {failed && <div role="alert" className="order-last flex w-full items-center justify-between gap-3 px-1 text-ui text-danger">
                <span className="text-balance">{t(data ? "usageRefreshFail" : "usageFail")}</span>
                <Button variant="outline" disabled={refreshing} onClick={refresh}>{t("usageRetry")}</Button>
              </div>}
            </Toolbar>
            <div className="min-h-0 flex-1 overflow-y-auto p-4 text-xs [overflow-wrap:anywhere] md:p-6">
              <UsageReadings data={data} view={view} failed={failed} />
            </div>
          </div>
        </div>
      </section>;
    })}
  </div>;
}

function Comparison() {
  const [size, setSize] = useState<Size>("360px");
  const [scene, setScene] = useState<Scene>("已有会话");
  return <main className="min-h-screen bg-canvas px-2 py-5 text-primary sm:px-4">
    <header className="mx-auto mb-4 flex max-w-[800px] flex-wrap items-center justify-between gap-3">
      <h1 className="text-heading">用量筛选栏</h1>
      <div className="w-32"><Select size="sm" aria-label="状态" value={scene} onValueChange={setScene}
        options={scenes.map(value => ({ value, label: value }))} /></div>
      <div className="max-w-full overflow-x-auto"><SegmentedControl size="sm" aria-label="窗口宽度" value={size} onValueChange={setSize}
        options={(Object.keys(widths) as Size[]).map(value => ({ value, label: value }))} /></div>
    </header>
    <Pair key={scene} size={size} scene={scene} />
  </main>;
}

export default { title: "Design-Only/Usage Toolbar Typography", component: Comparison, parameters: { layout: "fullscreen" } } satisfies Meta<typeof Comparison>;
export const BeforeAfter: StoryObj<typeof Comparison> = {};
