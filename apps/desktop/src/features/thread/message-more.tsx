import { createContext, useContext, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

export const MessageTimes = createContext<{ full: Intl.DateTimeFormat; divider: Intl.DateTimeFormat; clock: Intl.DateTimeFormat } | null>(null);

export function MessageMore({ actions, bodyAction, failure, finishedAt, review }: {
  actions?: ReactNode; bodyAction?: ReactNode; failure?: string;
  finishedAt?: string | undefined; review?: ReactNode;
}) {
  const { t, i18n } = useTranslation("workbench");
  const times = useContext(MessageTimes);
  const at = finishedAt && new Date(finishedAt);
  return <div className="space-y-1 text-xs text-secondary">
    <div className="flex h-8 flex-wrap items-center justify-between gap-x-2">
      <div className="flex items-center whitespace-nowrap">
        {bodyAction}
        {actions}
        {at && <time className="ml-2 text-muted tabular-nums" dateTime={finishedAt} title={times?.full.format(at) ?? at.toLocaleString(i18n.language)}>
          {times?.clock.format(at) ?? at.toLocaleTimeString(i18n.language, { hour: "2-digit", minute: "2-digit", hour12: false })}
        </time>}
      </div>
      {review && <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-1">
        {review}
      </div>}
    </div>
    {failure && <p className="break-words text-danger">{t("runFailed")} · {failure}</p>}
  </div>;
}
