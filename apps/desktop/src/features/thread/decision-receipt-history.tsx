import { ChevronRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { DecisionReceiptItem } from "./decision-receipt-lifecycle";
import { DecisionReceiptRow } from "./runtime-request-card";

/**
 * Collapsed-by-default history disclosure rendered outside the active pending-request dock.
 * Preserves every distinct (threadId, attemptId, requestId) record without merging by title.
 */
export function DecisionReceiptHistory({ items, embedded = false }: { items: readonly DecisionReceiptItem[]; embedded?: boolean }) {
  const { t } = useTranslation("workbench");
  if (!items.length) return null;
  const list = (
    <div aria-label={t("decisionReceiptsLabel")} className={embedded ? "max-h-[60vh] space-y-1.5 overflow-y-auto" : "mt-1.5 max-h-48 space-y-1 overflow-y-auto"}>
      {items.map(item => (
        <DecisionReceiptRow
          key={item.key}
          requestId={item.requestId}
          sourceLabel={item.sourceLabel}
          sourceKind={item.sourceKind}
          outcome={item.outcome}
          promptSummary={item.promptSummary}
        />
      ))}
    </div>
  );
  if (embedded) return list;
  return (
    <details data-decision-history="" className="group/receipt-history mb-1.5 min-w-0 text-xs text-secondary">
      <summary className="inline-flex max-w-full cursor-pointer list-none items-center gap-1 rounded-md px-1.5 py-1 text-xs text-secondary hover:bg-hover hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus [&::-webkit-details-marker]:hidden">
        <ChevronRight className="size-3.5 shrink-0 transition-transform group-open/receipt-history:rotate-90" aria-hidden="true" />
        <span>{t("decisionReceiptsLabel")} · {items.length}</span>
      </summary>
      {list}
    </details>
  );
}
