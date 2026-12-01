import { useTranslation } from "react-i18next";
import { useLayoutEffect, useRef } from "react";
import type { ServerProvider } from "@workloom/contracts";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import {
  formatProviderCheckedAt,
  providerAuthKeys,
  providerStatusKeys,
} from "@/features/providers/provider-format";

export function ProviderDetailSurface({ provider: p, onBack }: { readonly provider: ServerProvider; readonly onBack: () => void }) {
  const { t, i18n } = useTranslation("workbench");
  const backButton = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => { backButton.current?.focus(); }, []);
  const fields = [
    ["instanceId", p.instanceId],
    ["providerDriver", p.driver],
    ["status", t(providerStatusKeys[p.status])],
    ["providerCli", [p.installed ? t("installed") : t("notInstalled"), p.version ?? t("versionUnknown")].join(" · ")],
    ["auth", [t(providerAuthKeys[p.auth.status]), p.auth.label, p.auth.email].filter(Boolean).join(" · ")],
    ["homeDirectory", p.runtimePaths?.homePath],
    ["shadowHome", p.runtimePaths?.shadowHomePath],
    ["runModes", p.supportedRuntimeModes?.join(", ") || t("notDeclared")],
  ] as const;

  return (
    <div className="space-y-4 text-xs [overflow-wrap:anywhere]">
      <Button ref={backButton} variant="outline" size="sm" onClick={onBack}>
        {t("backToOverview")}
      </Button>
      <dl className="space-y-2">
        {fields.map(([label, value]) => (
          <div key={label}>
            <dt className="text-secondary">{t(label)}</dt>
            <dd className="font-mono-code text-primary">{value ?? t("notProvided")}</dd>
          </div>
        ))}
        <div>
          <dt className="text-secondary">{t("lastChecked")}</dt>
          <dd className="font-mono-code text-primary">
            <time dateTime={p.checkedAt} title={p.checkedAt}>
              {formatProviderCheckedAt(p.checkedAt, i18n.language)}
            </time>
          </dd>
        </div>
      </dl>
      <section className="space-y-1">
        <h3 className="text-xs font-semibold text-secondary">{t("modelsSection", { count: p.models.length })}</h3>
        {p.models.length > 0 ? (
          <ul className="space-y-1 font-mono-code">
            {p.models.map((m) => (
              <li key={m.slug}>
                {[m.name, m.slug !== m.name && m.slug, m.isDefault && t("optionDefault"), m.isCustom && t("modelCustom"), m.isLegacy && t("modelLegacy")]
                  .filter(Boolean)
                  .join(" · ")}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted">{t("noAvailableModels")}</p>
        )}
      </section>
      <section className="space-y-1">
        <h3 className="text-xs font-semibold text-secondary">{t("commandsSection", { count: p.slashCommands.length })}</h3>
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
          <p className="text-muted">{t("noEntries")}</p>
        )}
      </section>
      <section className="space-y-1">
        <h3 className="text-xs font-semibold text-secondary">{t("skillsSection", { count: p.skills.length })}</h3>
        {p.skills.length > 0 ? (
          <ul className="space-y-1 font-mono-code">
            {p.skills.map((s) => (
              <li key={s.path}>
                {s.name} · {s.enabled ? t("skillEnabled") : t("skillDisabled")}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted">{t("noEntries")}</p>
        )}
      </section>
      {p.message ? <Banner>{p.message}</Banner> : null}
      {p.versionAdvisory ? (
        <Banner>
          {t("versionNotice")} ·{" "}
          <span className="font-mono-code">
            {[p.versionAdvisory.status, p.versionAdvisory.latestVersion, p.versionAdvisory.message].filter(Boolean).join(" · ")}
          </span>
        </Banner>
      ) : null}
      {p.compatibilityAdvisory ? (
        <Banner>
          {t("compatibilityNotice")} ·{" "}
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
