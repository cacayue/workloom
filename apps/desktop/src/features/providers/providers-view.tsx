import { useQuery } from "@tanstack/react-query";
import type { ServerProvider } from "@workloom/contracts";
import { RefreshCw } from "lucide-react";
import { getApiErrorMessage } from "@/api/error-message";
import { providersQueryOptions, useRefreshProviders } from "@/features/providers/api/queries";
import { Badge, StatusDot } from "@/components/ui/badge";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { providerClients } from "@/features/providers/provider-clients";
import {
  formatProviderCheckedAt,
  PROVIDER_AUTH_STATUS_LABELS,
  PROVIDER_STATUS_LABELS,
} from "@/features/providers/provider-format";


const STATUS_TONES = { ready: "sage", warning: "amber", error: "danger", disabled: "neutral" } as const;

function ProviderCard({ provider: p, onSelect }: { readonly provider: ServerProvider; onSelect: (id: string) => void }) {
  const tone = STATUS_TONES[p.status];
  const authSummary = [PROVIDER_AUTH_STATUS_LABELS[p.auth.status], p.auth.label].filter(Boolean).join(" · ");

  return (
    <Card
      className="relative min-w-0 [overflow-wrap:anywhere] has-[:focus-visible]:outline has-[:focus-visible]:outline-[1.5px] has-[:focus-visible]:outline-secondary has-[:focus-visible]:outline-offset-1"
    >
      <CardHeader className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <CardTitle className="text-sm font-semibold">
            <Button
              id={`provider-card-${p.instanceId}`}
              onClick={() => onSelect(p.instanceId)}
              className="h-auto justify-start px-0 text-left text-sm font-semibold text-primary after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none"
            >
              {p.displayName ?? providerClients.get(p.driver)?.label ?? p.instanceId}
            </Button>
          </CardTitle>
          <p className="font-mono-code text-xs text-secondary">{p.instanceId}</p>
        </div>
        <Badge tone={tone}>
          <span className="flex items-center gap-1.5">
            <StatusDot tone={tone === "neutral" ? "muted" : tone} />
            <span className="font-mono-code">{PROVIDER_STATUS_LABELS[p.status]}</span>
          </span>
        </Badge>
      </CardHeader>
      <CardContent className="text-xs">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 [&_dt]:text-secondary">
          <dt>驱动</dt>
          <dd className="font-mono-code">{p.driver}</dd>
          <dt>CLI</dt>
          <dd className="font-mono-code">
            {p.installed ? "已安装" : "未安装"} · {p.version ?? "版本未知"}
          </dd>
          <dt>认证</dt>
          <dd className="font-mono-code">{authSummary}</dd>
          <dt>模型 / 模式</dt>
          <dd className="font-mono-code">
            {p.models.length} / {p.supportedRuntimeModes?.join(", ") || "未声明"}
          </dd>
        </dl>
        {p.message ? <Banner tone={tone}>{p.message}</Banner> : null}
      </CardContent>
      <CardFooter>
        最近检测{" "}
        <time dateTime={p.checkedAt} title={p.checkedAt} className="font-mono-code">
          {formatProviderCheckedAt(p.checkedAt)}
        </time>
      </CardFooter>
    </Card>
  );
}

export function ProvidersView({ onSelect }: { onSelect: (id: string) => void }) {
  const list = useQuery(providersQueryOptions());
  const { refresh, refreshErrorActive } = useRefreshProviders(list.dataUpdatedAt);
  const error = refreshErrorActive ? refresh.error : list.error;

  return (
    <section aria-label="Provider 实例" className="space-y-3">
      <header className="flex flex-wrap items-center gap-2">
        <h2 id="provider-list-heading" tabIndex={-1} className="text-sm font-semibold">Provider 实例</h2>
        {list.data ? <span className="font-mono-code text-xs text-secondary">{list.data.providers.length}</span> : null}
        <Button
          className="ml-auto"
          variant="outline"
          disabled={list.isPending || refresh.isPending}
          onClick={() => refresh.mutate()}
        >
          <RefreshCw aria-hidden="true" />
          {refresh.isPending ? "正在检测…" : "重新检测"}
        </Button>
      </header>
      {error ? (
        <Banner role="alert" tone="danger">
          {getApiErrorMessage(error, refreshErrorActive ? "重新检测失败" : "加载 Provider 状态失败")}
        </Banner>
      ) : null}
      {list.isPending ? <output className="text-xs text-secondary">正在加载实例…</output> : null}
      {list.data?.providers.length === 0 ? <p className="text-xs text-secondary">暂无已注册的实例。</p> : null}
      <div className="grid max-w-full grid-cols-[repeat(auto-fill,minmax(min(320px,100%),1fr))] gap-3">
        {list.data?.providers.map((provider) => (
          <ProviderCard key={provider.instanceId} provider={provider} onSelect={onSelect} />
        ))}
      </div>
    </section>
  );
}
