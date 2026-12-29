import type { Meta, StoryObj } from "@storybook/react-vite";
import { errorEnvelopeSchema, usageSummaryResponseSchema } from "@workloom/contracts";
import { X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { accounts, isolatedUsage, summary } from "./usage-fixtures";
import { type UsageFilter, UsagePanelBody, UsageReadings, type UsageView } from "./usage-panel-body";
import "./usage-refresh-typography.story.css";

const scenes = ["刷新失败", "正常", "首次失败", "长名称", "加载中", "空数据"] as const;
const widths = { "320px": 300.8, "400px": 376, "1180px": 960 };
const offline = errorEnvelopeSchema.parse({ error: { code: "Client:NetworkError", message: "Offline" } });
type Scene = typeof scenes[number];
type Size = keyof typeof widths;

function snapshots(scene: Scene, filter: UsageFilter, updated: boolean) {
  if (scene === "长名称" || scene === "空数据" || filter.instanceId || filter.range !== "7d") {
    return summary(scene === "长名称" ? "long" : scene === "空数据" ? "empty" : "default", filter, Date.parse("2026-12-27T02:00:00Z"));
  }
  const data = isolatedUsage(false);
  return usageSummaryResponseSchema.parse({
    ...data, coverage: ["deleted_sources_excluded", "legacy_summary_only", "parent_scope_unknown"],
    byModel: data.byModel.map(row => updated && row.driver === "antigravity" ? { ...row, model: "child-E" } : row),
  });
}

function Pair({ scene, size }: { scene: Scene; size: Size }) {
  const { t } = useTranslation("workbench");
  const pair = useRef<HTMLDivElement>(null);
  const [filter, setFilter] = useState<UsageFilter>({ range: "7d", instanceId: "", scope: "global" });
  const [view, setView] = useState<UsageView>("totalTokens");
  const [open, setOpen] = useState(true);
  const [failure, setFailure] = useState(scene === "刷新失败" || scene === "首次失败" || scene === "长名称" ? offline : null);
  const [refreshing, setRefreshing] = useState(false);
  const [updated, setUpdated] = useState(false);
  const loading = scene === "加载中";
  const data = loading || (failure && scene === "首次失败" && !updated) ? undefined : snapshots(scene, filter, updated);
  const error = failure ? t(data ? "usageRefreshFail" : "usageFail") : undefined;
  const refresh = () => setRefreshing(true);

  useEffect(() => {
    if (!refreshing) return;
    const timer = setTimeout(() => {
      if (failure) setUpdated(true);
      setFailure(failure ? null : offline);
      setRefreshing(false);
    }, 480);
    return () => clearTimeout(timer);
  }, [refreshing, failure]);

  useLayoutEffect(() => {
    const node = pair.current;
    void document.fonts.ready.then(() => {
      if (node?.isConnected) node.querySelectorAll(".overflow-y-auto").forEach(el => { el.scrollTop = el.scrollHeight; });
    });
  }, [size, open]);

  if (!open) return <Button onClick={() => setOpen(true)}>{t("usageTitle")}</Button>;
  return <div ref={pair} className="flex flex-wrap items-start justify-center gap-4">
    {["优化前", "优化后"].map(version => {
      const before = version === "优化前";
      return <section key={version} aria-label={version} className="min-w-0 max-w-full">
        <h2 className="mb-2 text-ui">{version}</h2>
        <div className="overflow-x-auto">
          <div data-refresh-proof={size === "1180px" ? "wide" : "compact"} style={{ width: widths[size], height: 636.4 }}
            className="flex flex-col overflow-hidden rounded-xl border border-strong bg-surface">
            <UsagePanelBody providers={accounts} filter={filter} hasThread={false}
              onFilter={value => { setRefreshing(false); setFailure(null); setUpdated(false); setFilter(value); }}
              view={view} onViewChange={setView} refresh={refresh} refreshing={refreshing || loading}
              close={<Button size="iconSm" aria-label={t("usageClose")} onClick={() => setOpen(false)}><X /></Button>}
              error={before ? undefined : error}>
              {before && failure && <div role="alert" className="mb-3 flex items-center justify-between text-danger">
                {error}
                <Button variant="outline" disabled={refreshing} onClick={refresh}>{t("usageRetry")}</Button>
              </div>}
              <UsageReadings data={data} view={view} failed={!!failure} />
            </UsagePanelBody>
          </div>
        </div>
      </section>;
    })}
  </div>;
}

function Comparison() {
  const [scene, setScene] = useState<Scene>("刷新失败");
  const [size, setSize] = useState<Size>("320px");
  return <main className="min-h-screen bg-canvas px-2 py-5 text-primary sm:px-4">
    <header className="mx-auto mb-4 flex max-w-[768px] flex-wrap items-center justify-between gap-3">
      <h1 className="text-heading">用量刷新反馈</h1>
      <div className="w-32"><Select size="sm" aria-label="模拟状态" value={scene} onValueChange={setScene}
        options={scenes.map(value => ({ value, label: value }))} /></div>
      <SegmentedControl aria-label="窗口宽度" size="sm" value={size} onValueChange={setSize}
        options={(Object.keys(widths) as Size[]).map(value => ({ value, label: value }))} />
    </header>
    <Pair key={scene} scene={scene} size={size} />
  </main>;
}

export default { title: "Design-Only/Usage Refresh Typography", component: Comparison, parameters: { layout: "fullscreen" } } satisfies Meta<typeof Comparison>;
export const BeforeAfter: StoryObj<typeof Comparison> = {};
