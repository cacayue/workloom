import { cn } from "@/lib/cn.ts";
import type { ProvidersListResponse, ServerProvider } from "@workloom/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getApiErrorMessage } from "./api/error-message.ts";
import { refreshProviders } from "./api/providers.ts";
import { queryKeys } from "./api/query-client.ts";
import { healthQueryOptions, providersQueryOptions } from "./api/query-options.ts";
import "./App.css";
import { providerClients } from "./features/providers/provider-clients.ts";

const STATUS_LABELS: Record<ServerProvider["status"], string> = {
  ready: "就绪 (ready)",
  warning: "警告 (warning)",
  error: "异常 (error)",
  disabled: "已禁用 (disabled)",
};

const AUTH_STATUS_LABELS: Record<ServerProvider["auth"]["status"], string> = {
  authenticated: "已认证 (authenticated)",
  unauthenticated: "未认证 (unauthenticated)",
  unknown: "未知 (unknown)",
};

function formatCheckedAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return `${date.toLocaleString()} (${value})`;
}

function ProviderCard({ provider }: { readonly provider: ServerProvider }) {
  const clientDefinition = providerClients.get(provider.driver);
  const title = provider.displayName ?? clientDefinition?.label ?? provider.instanceId;
  const authLabel = provider.auth.label;
  const supportedModes = provider.supportedRuntimeModes ?? [];

  return (
    <article className="provider-card" data-status={provider.status}>
      <header className="provider-card-header">
        <div>
          <h3 className="provider-card-title">{title}</h3>
          <p className="provider-card-id">
            实例 ID：<code>{provider.instanceId}</code>
          </p>
        </div>
        <span className={cn("status-badge", `status-badge--${provider.status}`)}>
          {STATUS_LABELS[provider.status]}
        </span>
      </header>

      <dl className="provider-details">
        <div className="provider-detail-row">
          <dt>驱动名称</dt>
          <dd>
            <code>{provider.driver}</code>
          </dd>
        </div>

        <div className="provider-detail-row">
          <dt>CLI 状态与版本</dt>
          <dd>
            {provider.installed ? "已安装" : "未安装"}
            {" · "}
            {provider.version ? <code>{provider.version}</code> : "版本未知"}
          </dd>
        </div>

        <div className="provider-detail-row">
          <dt>认证状态</dt>
          <dd>
            <span>{AUTH_STATUS_LABELS[provider.auth.status]}</span>
            {authLabel ? <span className="provider-auth-label">（{authLabel}）</span> : null}
          </dd>
        </div>

        <div className="provider-detail-row">
          <dt>运行时路径</dt>
          <dd className="provider-paths">
            {provider.runtimePaths ? (
              <>
                <div>
                  <span className="detail-sublabel">Home：</span>
                  <code>{provider.runtimePaths.homePath}</code>
                </div>
                {provider.runtimePaths.shadowHomePath ? (
                  <div>
                    <span className="detail-sublabel">Shadow Home：</span>
                    <code>{provider.runtimePaths.shadowHomePath}</code>
                  </div>
                ) : null}
              </>
            ) : (
              <span className="muted">未配置</span>
            )}
          </dd>
        </div>

        <div className="provider-detail-row">
          <dt>支持运行模式</dt>
          <dd>
            {supportedModes.length > 0 ? (
              <ul className="tag-list">
                {supportedModes.map((mode) => (
                  <li key={mode} className="tag">
                    <code>{mode}</code>
                  </li>
                ))}
              </ul>
            ) : (
              <span className="muted">未声明</span>
            )}
          </dd>
        </div>

        <div className="provider-detail-row">
          <dt>模型列表</dt>
          <dd>
            {provider.models.length > 0 ? (
              <ul className="tag-list">
                {provider.models.map((model) => (
                  <li key={model.slug} className="tag">
                    <span>{model.name}</span>
                    {model.name !== model.slug ? (
                      <code className="model-slug">{model.slug}</code>
                    ) : null}
                    {model.isCustom ? <span className="tag-badge">自定义</span> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <span className="muted">暂无可用模型（未发现模型或未配置自定义模型）</span>
            )}
          </dd>
        </div>

        <div className="provider-detail-row">
          <dt>最近检测时间</dt>
          <dd className="checked-at">{formatCheckedAt(provider.checkedAt)}</dd>
        </div>
      </dl>

      {provider.message ? (
        <p className={`provider-message provider-message--${provider.status}`} role="note">
          {provider.message}
        </p>
      ) : null}
    </article>
  );
}

function App() {
  const client = useQueryClient();
  const health = useQuery(healthQueryOptions());
  const list = useQuery(providersQueryOptions());
  const refresh = useMutation({
    mutationFn: () => refreshProviders(),
    onSuccess: (data) => client.setQueryData<ProvidersListResponse>(queryKeys.providers, data),
  });
  const hostStatus = health.isPending
    ? "正在检查 Host…"
    : health.data?.status === "ok"
      ? "Host 可用"
      : "Host 不可用";
  const providers = list.data?.providers ?? [];
  const isLoading = health.isPending || list.isPending;
  const isRefreshing = refresh.isPending;
  const errorMessage = refresh.error ? getApiErrorMessage(refresh.error, "重新检测失败")
    : !isRefreshing && list.error ? getApiErrorMessage(list.error, "加载 Provider 状态失败") : null;

  return (
    <main className="app-shell">
      <header className="app-header">
        <div>
          <h1>Workloom</h1>
          <p className="host-status" role="status">
            {hostStatus}
          </p>
        </div>
        <button
          type="button"
          className="refresh-button"
          onClick={() => refresh.mutate()}
          disabled={isLoading || isRefreshing}
        >
          {isRefreshing ? "正在重新检测…" : "重新检测"}
        </button>
      </header>

      <section className="providers-section" aria-label="Providers">
        <div className="section-heading">
          <h2>Provider 实例状态</h2>
          <span className="provider-count">共 {providers.length} 个实例</span>
        </div>

        {errorMessage ? (
          <p className="error-banner" role="alert">
            {errorMessage}
          </p>
        ) : null}

        {isLoading ? (
          <p className="empty-state">正在加载 Provider 状态…</p>
        ) : providers.length === 0 ? (
          <p className="empty-state">暂无已注册的 Provider 实例。</p>
        ) : (
          <div className="provider-grid">
            {providers.map((provider) => (
              <ProviderCard key={provider.instanceId} provider={provider} />
            ))}
          </div>
        )}
      </section>
    </main>
  );
}

export default App;
