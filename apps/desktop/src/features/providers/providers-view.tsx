import { useQuery } from "@tanstack/react-query";
import type { ServerProvider } from "@workloom/contracts";
import { RefreshCw } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { providersQueryOptions, useRefreshProviders } from "@/features/providers/api/queries";
import { Badge, StatusDot } from "@/components/ui/badge";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { providerClients } from "@/features/providers/provider-clients";
import {
  formatProviderCheckedAt,
  providerAuthKeys,
  providerStatusKeys,
} from "@/features/providers/provider-format";


const STATUS_TONES = { ready: "sage", warning: "amber", error: "danger", disabled: "neutral" } as const;

function ProviderCard({ provider: p, onSelect }: { readonly provider: ServerProvider; onSelect: (id: string) => void }) {
  const { t, i18n } = useTranslation("workbench");
  const tone = STATUS_TONES[p.status];
  const authSummary = [t(providerAuthKeys[p.auth.status]), p.auth.label].filter(Boolean).join(" · ");

  return (
    <Card
      className="relative min-w-0 [overflow-wrap:anywhere] has-[:focus-visible]:outline has-[:focus-visible]:outline-[1.5px] has-[:focus-visible]:outline-secondary has-[:focus-visible]:outline-offset-1"
    >
      <CardHeader className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <CardTitle className="text-sm font-semibold">
            <Button
              data-i18n-preserve id={`provider-card-${p.instanceId}`}
              onClick={() => onSelect(p.instanceId)}
              className="h-auto justify-start px-0 text-left text-sm font-semibold text-primary after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none"
            >
              {p.displayName ?? providerClients.get(p.driver)?.label ?? p.instanceId}
            </Button>
          </CardTitle>
          <p className="font-mono-code text-xs text-secondary">{p.instanceId}</p>
        </div>
        <Badge tone={tone}>
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            <StatusDot tone={tone === "neutral" ? "muted" : tone} />
            <span className="font-mono-code">{t(providerStatusKeys[p.status])}</span>
          </span>
        </Badge>
      </CardHeader>
      <CardContent className="text-xs">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 [&_dt]:text-secondary">
          <dt>{t("providerDriver")}</dt>
          <dd className="font-mono-code">{p.driver}</dd>
          <dt>{t("providerCli")}</dt>
          <dd className="font-mono-code">
            {p.installed ? t("installed") : t("notInstalled")} · {p.version ?? t("versionUnknown")}
          </dd>
          <dt>{t("auth")}</dt>
          <dd className="font-mono-code">{authSummary}</dd>
          <dt>{t("modelsModes")}</dt>
          <dd className="font-mono-code">
            {p.models.length} / {p.supportedRuntimeModes?.join(", ") || t("notDeclared")}
          </dd>
        </dl>
        {p.message ? <Banner tone={tone}>{p.message}</Banner> : null}
      </CardContent>
      <CardFooter>
        {t("lastChecked")}{" "}
        <time dateTime={p.checkedAt} title={p.checkedAt} className="font-mono-code">
          {formatProviderCheckedAt(p.checkedAt, i18n.language)}
        </time>
      </CardFooter>
    </Card>
  );
}

export function ProvidersView({ onSelect, renderError }: {
  onSelect: (id: string) => void;
  renderError: (error: unknown, action: "providerList" | "providerRefresh") => ReactNode;
}) {
  const { t } = useTranslation("workbench");
  const list = useQuery(providersQueryOptions());
  const { refresh, refreshErrorActive } = useRefreshProviders(list.dataUpdatedAt);
  const error = refreshErrorActive ? refresh.error : list.error;

  return (
    <section aria-label={t("providerInstances")} className="space-y-3">
      <header className="flex flex-wrap items-center gap-2">
        <h2 id="provider-list-heading" tabIndex={-1} className="text-sm font-semibold">{t("providerInstances")}</h2>
        {list.data ? <span className="font-mono-code text-xs text-secondary">{list.data.providers.length}</span> : null}
        <Button
          className="ml-auto"
          variant="outline"
          disabled={list.isPending || refresh.isPending}
          onClick={() => refresh.mutate()}
        >
          <RefreshCw aria-hidden="true" />
          {refresh.isPending ? t("providerChecking") : t("providerRecheck")}
        </Button>
      </header>
      {error ? (
        <Banner role="alert" tone="danger">
          {renderError(error, refreshErrorActive ? "providerRefresh" : "providerList")}
        </Banner>
      ) : null}
      {list.isPending ? <output className="text-xs text-secondary">{t("instancesLoading")}</output> : null}
      {list.data?.providers.length === 0 ? <p className="text-xs text-secondary">{t("noInstances")}</p> : null}
      <div className="grid max-w-full grid-cols-[repeat(auto-fill,minmax(min(320px,100%),1fr))] gap-3">
        {list.data?.providers.map((provider) => (
          <ProviderCard key={provider.instanceId} provider={provider} onSelect={onSelect} />
        ))}
      </div>
    </section>
  );
}
