import type { UsageRange, UsageSummaryResponse } from "@workloom/contracts";
import { RefreshCw } from "lucide-react";
import { type ReactNode, useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { DelayedFeedback } from "@/components/ui/delayed-feedback";
import { EmptyUsage } from "./usage-coverage";
import { AccountLimits } from "./usage-limits";
import { UsageMetrics } from "./usage-metrics";
import { UsageToolbar } from "./usage-toolbar";

export interface UsageFilter {
  range: UsageRange;
  instanceId: string;
  scope: "global" | "thread";
}

export type UsageView = "costUsd" | "totalTokens" | "limits";

export interface UsageControls {
  providers: readonly { instanceId: string; displayName: string }[];
  filter: UsageFilter;
  onFilter: (filter: UsageFilter) => void;
  hasThread: boolean;
  refresh: () => void;
  refreshing: boolean;
}

type Props = UsageControls & {
  view: UsageView;
  onViewChange: (view: UsageView) => void;
  close: ReactNode;
  error: string | undefined;
  children: ReactNode;
};

export function UsagePanelBody({ providers, filter, onFilter, hasThread, refresh, refreshing,
  view, onViewChange, close, error, children }: Props) {
  const { t } = useTranslation("workbench");
  const results = useRef<HTMLDivElement>(null);
  const notice = useRef<HTMLDivElement>(null);
  const refreshOrigin = useRef<HTMLButtonElement>(null);

  // Switching between days and models can change the content height without firing a scroll event.
  useLayoutEffect(() => {
    const node = results.current;
    const row = notice.current;
    if (!node || node.scrollTop <= 0 || !row?.parentElement) return;
    const addedHeight = row.offsetHeight + parseFloat(getComputedStyle(row.parentElement).rowGap);
    const remaining = node.scrollHeight - node.clientHeight - node.scrollTop;
    if (Math.abs(remaining - addedHeight) <= 1) node.scrollTop = node.scrollHeight;
  }, [error]);

  // Disabling the refresh button releases keyboard focus. Don't take it back if the reader moved on.
  useLayoutEffect(() => {
    if (refreshing || !refreshOrigin.current) return;
    if (document.activeElement === document.body) refreshOrigin.current.focus({ preventScroll: true });
    refreshOrigin.current = null;
  }, [refreshing]);

  return <>
    <UsageToolbar providers={providers} filter={filter} onFilter={onFilter} hasThread={hasThread}
      view={view} onViewChange={onViewChange} actions={<>
        <Button size="iconSm" aria-label={t("usageRefresh")} disabled={refreshing}
          onClick={event => {
            refreshOrigin.current = event.currentTarget;
            refresh();
          }}>
          <RefreshCw className={refreshing ? "motion-safe:animate-spin" : ""} />
        </Button>
        {close}
      </>}>
      {error && <div ref={notice} role="alert" className="order-last flex w-full items-center justify-between gap-3 px-1 text-ui text-danger">
        <span className="text-balance">{error}</span>
        <Button variant="outline" disabled={refreshing} onClick={() => {
          results.current?.focus({ preventScroll: true });
          refresh();
        }}>{t("usageRetry")}</Button>
      </div>}
    </UsageToolbar>
    <div ref={results} tabIndex={-1} className="min-h-0 flex-1 overflow-y-auto p-4 text-xs [overflow-wrap:anywhere] md:p-6">
      {children}
    </div>
  </>;
}

export function UsageReadings({ data, view, failed }: { data: UsageSummaryResponse | undefined; view: UsageView; failed: boolean }) {
  const { t } = useTranslation("workbench");
  if (!data) return failed ? null : <DelayedFeedback><output>{t("usageLoading")}</output></DelayedFeedback>;
  if (view === "limits") return data.providerLimits.length ? <AccountLimits data={data} /> : <p>{t("usageUnavailable")}</p>;
  return data.totals.attemptCount ? <UsageMetrics data={data} metric={view} /> : <EmptyUsage data={data} />;
}
