import { Threads } from "./features/thread/Threads.tsx";
import type { ServerProvider } from "@workloom/contracts";
import { useEffect, useState } from "react";
import "./App.css";
import { providerClients } from "./features/providers/provider-clients.ts";

interface ProvidersResponse {
  readonly providers: ReadonlyArray<ServerProvider>;
}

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

async function fetchProviders(
  url: string,
  init?: RequestInit,
): Promise<ReadonlyArray<ServerProvider>> {
  const response = await fetch(url, init);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  const payload = (await response.json()) as Partial<ProvidersResponse>;
  if (!Array.isArray(payload.providers)) {
    throw new Error("响应格式无效：缺少 providers 数组");
  }
  return payload.providers;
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
        <span className={`status-badge status-badge--${provider.status}`}>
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
  const [hostStatus, setHostStatus] = useState("正在检查 Host…");
  const [providers, setProviders] = useState<ReadonlyArray<ServerProvider>>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    async function loadInitialState() {
      const [healthResult, providersResult] = await Promise.allSettled([
        fetch("/healthz", { signal: controller.signal }).then(async (response) => {
          if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
          }
          return (await response.json()) as { readonly status?: string };
        }),
        fetchProviders("/api/providers", { signal: controller.signal }),
      ]);

      if (controller.signal.aborted) {
        return;
      }

      if (healthResult.status === "fulfilled") {
        setHostStatus(healthResult.value?.status === "ok" ? "Host 可用" : "Host 不可用");
      } else {
        setHostStatus("Host 不可用");
      }

      if (providersResult.status === "fulfilled") {
        setProviders(providersResult.value);
        setErrorMessage(null);
      } else {
        const reason = providersResult.reason;
        setErrorMessage(
          reason instanceof Error ? `加载 Provider 状态失败：${reason.message}` : "加载 Provider 状态失败",
        );
      }

      setIsLoading(false);
    }

    void loadInitialState();

    return () => controller.abort();
  }, []);

  async function handleRefresh() {
    if (isRefreshing) {
      return;
    }

    setIsRefreshing(true);
    setErrorMessage(null);
    try {
      const refreshed = await fetchProviders("/api/providers/refresh", {
        method: "POST",
      });
      setProviders(refreshed);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? `重新检测失败：${error.message}` : "重新检测失败",
      );
    } finally {
      setIsRefreshing(false);
    }
  }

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
          onClick={() => {
            void handleRefresh();
          }}
          disabled={isLoading || isRefreshing}
        >
          {isRefreshing ? "正在重新检测…" : "重新检测"}
        </button>
      </header>

      <Threads />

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
