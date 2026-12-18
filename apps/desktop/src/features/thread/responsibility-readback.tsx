import type {
  ResponsibilityAuthorization,
  ThreadSnapshotWithHistory,
  ThreadSummary,
} from "@workloom/contracts";
import { ArrowRightLeft, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { resolveThreadTitle, responsibilityActionLabel } from "./responsibility-format";

export function ResponsibilityAuthBanner({
  value,
  currentThreadId,
  threadRows,
  onClear,
}: {
  readonly value: ResponsibilityAuthorization;
  readonly currentThreadId: string;
  readonly threadRows: readonly ThreadSummary[];
  readonly onClear: () => void;
}) {
  const { t } = useTranslation("workbench");
  const actionText = responsibilityActionLabel(value.action, value.expectedVersion, t);
  const fromTitle = value.fromThreadId
    ? resolveThreadTitle(value.fromThreadId, currentThreadId, threadRows, t)
    : undefined;
  const toTitle = value.toThreadId
    ? resolveThreadTitle(value.toThreadId, currentThreadId, threadRows, t)
    : undefined;
  return (
    <output className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-md border border-hairline bg-surface px-3 py-1.5 text-xs text-primary">
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        <ArrowRightLeft className="size-3.5 shrink-0 text-secondary" aria-hidden="true" />
        <span className="font-medium">
          {t("responsibilityAuthAttached", {
            action: actionText,
            deliverable: value.deliverableRef,
            version: value.expectedVersion,
          })}
        </span>
        {value.action === "transfer" && fromTitle && toTitle && (
          <span data-i18n-preserve className="text-secondary">
            · {t("responsibilityAuthAttachedRoute", { from: fromTitle, to: toTitle })}
          </span>
        )}
      </div>
      <Button size="xs" variant="ghost" onClick={onClear} aria-label={t("responsibilityAuthClear")}>
        <X className="size-3" aria-hidden="true" />
        {t("responsibilityAuthClear")}
      </Button>
    </output>
  );
}

export function ResponsibilityAuthBadge({ value }: { readonly value: ResponsibilityAuthorization }) {
  const { t } = useTranslation("workbench");
  return (
    <div className="ml-auto flex max-w-[85%] flex-wrap items-center justify-end gap-1.5 text-[11px] text-secondary">
      <Badge tone="blue">
        <span className="inline-flex max-w-[320px] items-center gap-1 py-0.5">
          <ArrowRightLeft className="size-3 shrink-0" aria-hidden="true" />
          <span className="truncate">
            {t("responsibilityAuthAttached", {
              action: responsibilityActionLabel(value.action, value.expectedVersion, t),
              deliverable: value.deliverableRef,
              version: value.expectedVersion,
            })}
          </span>
        </span>
      </Badge>
    </div>
  );
}

export function ResponsibilityMarkerBanners({
  threadId,
  systemMarkers,
  threadRows,
}: {
  readonly threadId: string;
  readonly systemMarkers: ThreadSnapshotWithHistory["systemMarkers"];
  readonly threadRows: readonly ThreadSummary[];
}) {
  const { t } = useTranslation("workbench");
  const events = (systemMarkers ?? []).filter(({ marker }) =>
    marker.markerKind === "responsibility_handoff" ||
    marker.markerKind === "late_delegation_notice" ||
    marker.markerKind === "stale_responsibility_blocked",
  );
  if (!events.length) return null;
  return (
    <>
      {events.map(({ seq, marker }) => {
        if (marker.markerKind === "responsibility_handoff") {
          const actionText = responsibilityActionLabel(marker.action, marker.version === 1 ? 0 : marker.version, t);
          const text = marker.action === "transfer"
            ? t("responsibilityHandoffRecorded", {
              action: actionText,
              deliverable: marker.deliverableRef,
              version: marker.version,
              from: resolveThreadTitle(marker.fromThreadId, threadId, threadRows, t),
              to: resolveThreadTitle(marker.toThreadId, threadId, threadRows, t),
            })
            : t("responsibilityHandoffClosed", {
              action: actionText,
              deliverable: marker.deliverableRef,
              version: marker.version,
              owner: resolveThreadTitle(marker.toThreadId, threadId, threadRows, t),
            });
          return (
            <Banner key={`resp-handoff-${seq}`} tone="neutral" role="note">
              <p className="font-medium">{text}</p>
              <p data-i18n-preserve className="text-xs text-secondary">{marker.operator} · {marker.authorizationBasis}</p>
            </Banner>
          );
        }
        if (marker.markerKind === "late_delegation_notice") {
          return (
            <Banner key={`resp-late-${seq}`} tone="amber" role="note">
              <p>{t("responsibilityLateDelegation", {
                deliverable: marker.deliverableRef,
                version: marker.version,
                handle: marker.handle,
                from: resolveThreadTitle(marker.originalParentThreadId, threadId, threadRows, t),
              })}</p>
            </Banner>
          );
        }
        if (marker.markerKind === "stale_responsibility_blocked") {
          return (
            <Banner key={`resp-stale-${seq}`} tone="amber" role="alert">
              <p>{t("responsibilityStaleBlocked", {
                deliverable: marker.deliverableRef,
                expected: marker.expectedVersion,
                current: marker.currentVersion ?? "—",
                source: marker.source,
              })}</p>
            </Banner>
          );
        }
        return null;
      })}
    </>
  );
}
