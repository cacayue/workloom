import type { UsageSummaryResponse } from "@workloom/contracts";
import { useTranslation } from "react-i18next";
import { ProviderGlyph } from "@/components/ui/provider-glyph";
import { cn } from "@/lib/cn";
import { useLimitCountdown } from "./usage-values";

export function AccountLimits({ data }: { data: UsageSummaryResponse }) {
  const { t, i18n } = useTranslation("workbench");
  const countdown = useLimitCountdown();
  return <div className="space-y-5">
    {data.providerLimits.map(({ instanceId, driver, displayName, usageLimits: limits }) => {
      const reason = limits?.unavailable?.reason;
      const name = <h3 className="flex min-w-30 max-w-full items-start gap-2 text-sm font-semibold">
        <ProviderGlyph driver={driver} className="size-5 shrink-0" /><span>{displayName}</span>
      </h3>;
      if (limits?.zeroSpendCap || limits?.unavailable || !limits?.windows.length) {
        const status = limits?.zeroSpendCap ? "usageCap" : reason === "unsupported" ? "usageUnsupported" :
          reason === "probeFailed" ? "usageProbe" : "usageUnavailable";
        return <section key={instanceId} className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {name}
          <p className={cn("text-ui", status === "usageProbe" || status === "usageCap" ? "text-amber" : "text-secondary")}>{t(status)}</p>
        </section>;
      }

      return <section key={instanceId} className="space-y-4">
        {name}
        {limits.windows.map(window => {
          const left = Math.max(0, Math.round(100 - window.usedPercent));
          const duration = window.resetsAt && countdown(window.resetsAt);
          return <div key={window.id} className="space-y-1.5 tabular-nums">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
              <span className="text-balance text-ui font-medium">{window.label}</span>
              <div className="flex flex-auto items-baseline gap-2">
                {window.resetsAt && <time dateTime={window.resetsAt} className="text-secondary"
                  title={t("usageReset", { time: new Date(window.resetsAt).toLocaleString(i18n.language) })}>
                  {duration ? t("usageResetsIn", { time: duration }) : t("usageDue")}
                </time>}
                <strong className={cn("ml-auto shrink-0 text-sm font-semibold", left <= 20 && "text-amber")}>
                  {t("usageRemaining", { amount: left })}
                </strong>
                <span className="sr-only">{t("usageUsed", { amount: window.usedPercent })}</span>
              </div>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-hairline">
              <div className={cn("h-full rounded-full", left <= 20 ? "bg-amber" : "bg-sage")} style={{ width: left + "%" }} />
            </div>
          </div>;
        })}
      </section>;
    })}
  </div>;
}
