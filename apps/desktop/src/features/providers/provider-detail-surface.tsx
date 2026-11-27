import { useQuery } from "@tanstack/react-query";
import { providersQueryOptions } from "@/features/providers/api/queries";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { HostOverview } from "@/components/workbench/host-overview";
import {
  formatProviderCheckedAt,
  PROVIDER_AUTH_STATUS_LABELS,
  PROVIDER_STATUS_LABELS,
} from "@/features/providers/provider-format";
import { useUiStore } from "@/stores/ui-store";

export function ProviderDetailSurface() {
  const { data } = useQuery(providersQueryOptions());
  const id = useUiStore((s) => s.selectedProviderId);
  const select = useUiStore((s) => s.selectProvider);
  const p = data?.providers.find((item) => item.instanceId === id);

  if (!p) {
    return (
      <>
        <HostOverview />
        <p className="mt-3 text-xs text-secondary">点选左侧实例查看完整能力。</p>
      </>
    );
  }

  const fields: ReadonlyArray<readonly [string, string | null | undefined]> = [
    ["实例 ID", p.instanceId],
    ["驱动", p.driver],
    ["状态", PROVIDER_STATUS_LABELS[p.status]],
    ["CLI", [p.installed ? "已安装" : "未安装", p.version ?? "版本未知"].join(" · ")],
    ["认证", [PROVIDER_AUTH_STATUS_LABELS[p.auth.status], p.auth.label, p.auth.email].filter(Boolean).join(" · ")],
    ["Home", p.runtimePaths?.homePath],
    ["Shadow Home", p.runtimePaths?.shadowHomePath],
    ["运行模式", p.supportedRuntimeModes?.join(", ") || "未声明"],
  ];

  return (
    <div className="space-y-4 text-xs [overflow-wrap:anywhere]">
      <Button variant="outline" size="sm" onClick={() => select(null)}>
        返回概览
      </Button>
      <dl className="space-y-2">
        {fields.map(([label, value]) => (
          <div key={label}>
            <dt className="text-secondary">{label}</dt>
            <dd className="font-mono-code text-primary">{value ?? "未提供"}</dd>
          </div>
        ))}
        <div>
          <dt className="text-secondary">最近检测</dt>
          <dd className="font-mono-code text-primary">
            <time dateTime={p.checkedAt} title={p.checkedAt}>
              {formatProviderCheckedAt(p.checkedAt)}
            </time>
          </dd>
        </div>
      </dl>
      <section className="space-y-1">
        <h3 className="text-xs font-semibold text-secondary">模型 · {p.models.length}</h3>
        {p.models.length > 0 ? (
          <ul className="space-y-1 font-mono-code">
            {p.models.map((m) => (
              <li key={m.slug}>
                {[m.name, m.slug !== m.name && m.slug, m.isDefault && "默认", m.isCustom && "自定义", m.isLegacy && "旧版"]
                  .filter(Boolean)
                  .join(" · ")}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted">暂无可用模型</p>
        )}
      </section>
      <section className="space-y-1">
        <h3 className="text-xs font-semibold text-secondary">Slash Commands · {p.slashCommands.length}</h3>
        {p.slashCommands.length > 0 ? (
          <ul className="space-y-1 font-mono-code">
            {p.slashCommands.map((c) => (
              <li key={c.name}>
                {c.name}
                {c.description ? ` · ${c.description}` : ""}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted">无</p>
        )}
      </section>
      <section className="space-y-1">
        <h3 className="text-xs font-semibold text-secondary">Skills · {p.skills.length}</h3>
        {p.skills.length > 0 ? (
          <ul className="space-y-1 font-mono-code">
            {p.skills.map((s) => (
              <li key={s.path}>
                {s.name} · {s.enabled ? "启用" : "停用"}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted">无</p>
        )}
      </section>
      {p.message ? <Banner>{p.message}</Banner> : null}
      {p.versionAdvisory ? (
        <Banner>
          版本 ·{" "}
          <span className="font-mono-code">
            {[p.versionAdvisory.status, p.versionAdvisory.latestVersion, p.versionAdvisory.message].filter(Boolean).join(" · ")}
          </span>
        </Banner>
      ) : null}
      {p.compatibilityAdvisory ? (
        <Banner>
          兼容性 ·{" "}
          <span className="font-mono-code">
            {[
              p.compatibilityAdvisory.status,
              p.compatibilityAdvisory.recommendedRange,
              p.compatibilityAdvisory.recommendedVersion,
              p.compatibilityAdvisory.message,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </Banner>
      ) : null}
    </div>
  );
}
