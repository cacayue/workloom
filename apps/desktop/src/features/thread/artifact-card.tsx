import {
  AlertTriangle,
  ExternalLink,
  FileCode2,
  Globe,
  Image as ImageIcon,
  Lock,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import type {
  ArtifactKind,
  DeliverableArtifactItem,
  PlainPrLinkRef,
} from "./artifact-projection";

function ArtifactIcon({ kind, status }: { kind: ArtifactKind; status: DeliverableArtifactItem["status"] }) {
  if (status === "auth_expired") return <Lock aria-hidden="true" className="size-4 shrink-0 text-amber" />;
  if (status === "missing") return <AlertTriangle aria-hidden="true" className="size-4 shrink-0 text-danger" />;
  if (kind === "html") return <Globe aria-hidden="true" className="size-4 shrink-0 text-sage" />;
  if (kind === "report") return <FileCode2 aria-hidden="true" className="size-4 shrink-0 text-blue" />;
  return <ImageIcon aria-hidden="true" className="size-4 shrink-0 text-amber" />;
}

const KIND_KEY: Record<ArtifactKind, "artifactKindHtml" | "artifactKindReport" | "artifactKindImage"> = {
  html: "artifactKindHtml",
  report: "artifactKindReport",
  image: "artifactKindImage",
};

function ArtifactCard({
  item,
  active,
  onOpen,
}: {
  readonly item: DeliverableArtifactItem;
  readonly active: boolean;
  readonly onOpen: (item: DeliverableArtifactItem, button: HTMLButtonElement) => void;
}) {
  const { t } = useTranslation("workbench");
  const blocked = item.status !== "ready";

  return (
    <article
      data-artifact-card={item.sourceKey}
      data-artifact-status={item.status}
      data-artifact-ref-count={item.refCount}
      className={cn(
        "flex h-full flex-col gap-1.5 rounded-lg border p-2.5 text-xs transition-colors",
        item.status === "auth_expired"
          ? "border-amber/40 bg-amber-soft/20"
          : item.status === "missing"
            ? "border-danger/35 bg-danger-soft/20"
            : active
              ? "border-strong bg-active/60"
              : "border-hairline bg-subtle/40 hover:bg-hover/60",
      )}
    >
      <div className="flex items-start gap-2">
        <ArtifactIcon kind={item.kind} status={item.status} />
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span data-i18n-preserve className="truncate font-medium text-primary" title={item.pathOrRef}>
              {item.title}
            </span>
            <Badge tone={blocked ? (item.status === "auth_expired" ? "amber" : "danger") : "neutral"}>
              {item.status === "auth_expired"
                ? t("artifactStatusUnauthorized")
                : item.status === "missing"
                  ? t("artifactStatusMissing")
                  : t(KIND_KEY[item.kind])}
            </Badge>
            <Badge tone={item.originRunId || item.isHistorical ? "amber" : "neutral"}>
              {t(item.originRunId || item.isHistorical ? "artifactHistoryLabel" : "artifactLiveLabel")}
            </Badge>
            {item.refCount > 1 && (
              <Badge tone="sage" data-dedupe-badge={item.sourceKey}>
                {t("artifactRefCount", { count: item.refCount })}
              </Badge>
            )}
          </div>
          <p data-i18n-preserve className="truncate text-[11px] text-muted" title={item.sourceLabel}>
            {item.sourceLabel}
          </p>
        </div>
      </div>

      {blocked && item.statusReasonKey ? (
        <p className={cn("leading-5", item.status === "auth_expired" ? "text-amber" : "text-danger")}>
          {t(item.statusReasonKey)}
        </p>
      ) : (
        <p data-i18n-preserve className="truncate font-mono text-[11px] text-secondary" title={item.pathOrRef}>
          {item.pathOrRef}
        </p>
      )}

      {!blocked && (
        <div className="mt-auto flex items-center gap-2 pt-1">
          <Button
            type="button"
            size="xs"
            variant="outline"
            className="ml-auto"
            data-member-report-link={item.kind === "html" ? item.sourceThreadId : undefined}
            data-artifact-open={item.sourceKey}
            onClick={e => onOpen(item, e.currentTarget)}
          >
            {t(item.kind === "image" ? "artifactOpenImage" : "artifactOpen")}
          </Button>
        </div>
      )}
    </article>
  );
}

export function ArtifactCardGrid({
  items,
  activeSourceKey,
  onOpen,
  hideHeading = false,
}: {
  readonly items: readonly DeliverableArtifactItem[];
  readonly activeSourceKey?: string | null | undefined;
  readonly onOpen: (item: DeliverableArtifactItem, button: HTMLButtonElement) => void;
  readonly hideHeading?: boolean;
}) {
  const { t } = useTranslation("workbench");
  if (!items.length) return null;
  return (
    <section aria-label={t("artifactHeading")} className="space-y-2">
      {!hideHeading && <p className="text-xs font-medium text-secondary">{t("artifactHeading")}</p>}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {items.map((item, idx) => (
          <div
            key={item.sourceKey}
            className={cn(items.length % 2 === 1 && idx === items.length - 1 && "sm:col-span-2")}
          >
            <ArtifactCard
              item={item}
              active={activeSourceKey === item.sourceKey}
              onOpen={onOpen}
            />
          </div>
        ))}
      </div>
    </section>
  );
}

/** Ordinary PR URL without a verified Host PR creation receipt. */
export function PlainPrLink({ link }: { readonly link: PlainPrLinkRef }) {
  const { t } = useTranslation("workbench");
  return (
    <div
      data-plain-pr-link=""
      className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-hairline bg-subtle/30 px-3 py-2 text-xs text-secondary"
    >
      <ExternalLink aria-hidden="true" className="size-3.5 shrink-0 text-muted" />
      <a
        href={link.url}
        target="_blank"
        rel="noreferrer noopener"
        className="font-mono text-primary underline decoration-muted/60 underline-offset-2"
      >
        {link.label}
      </a>
      <Badge tone="neutral">{t("artifactPlainLinkBadge")}</Badge>
      <span className="text-[11px] text-muted">{t("artifactPlainLinkUnverified")}</span>
    </div>
  );
}
