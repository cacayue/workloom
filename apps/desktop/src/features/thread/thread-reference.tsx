import type { ThreadReferenceResult } from "@workloom/contracts";
import { Archive, CircleAlert, MessageSquare } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";

export function ThreadReferenceLink({ reference, onOpen }: {
  reference: ThreadReferenceResult;
  onOpen: (threadId: string) => void;
}) {
  const { t } = useTranslation("workbench");
  if (reference.status === "unavailable") {
    return (
      <span className="mx-0.5 inline-flex max-w-full items-center gap-1 rounded bg-danger/10 px-1 py-px align-baseline text-[13px]/5 font-medium text-danger line-through select-none">
        <CircleAlert className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="truncate">{t("referenceUnavailable")}</span>
      </span>
    );
  }
  const { title, threadId, status } = reference;
  const Icon = status === "archived" ? Archive : MessageSquare;
  const state = status === "archived" ? t("referenceArchived") : status === "settled" ? t("settled") : t("referenceActive");
  return (
    <Tooltip side="top" className="max-w-[min(22rem,90vw)] break-words" content={`${title} · ${state} · ${t("referenceReadonly")}`}>
      <button
        type="button"
        onClick={() => onOpen(threadId)}
        className={cn(
          "mx-0.5 inline-flex max-w-full cursor-pointer items-center gap-1 rounded bg-accent/10 px-1 py-px align-baseline text-[13px]/5 font-medium text-accent transition-colors hover:bg-accent/15 focus-visible:outline-2 focus-visible:outline-accent",
        )}
      >
        <Icon className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="truncate">{title}</span>
        {status === "archived" && <span className="shrink-0 text-[11px] font-normal text-secondary">· {t("referenceArchived")}</span>}
      </button>
    </Tooltip>
  );
}
