import { CheckCircle2, Square, XCircle } from "lucide-react";
import type { RespondRuntimeRequestBody } from "@workloom/contracts";
import { cn } from "@/lib/cn";
import { StoryDecisionCard } from "./reply-batch1-controls";
import type {
  DecisionOutcome,
  DecisionReceiptItem,
  DecisionRequestItem,
} from "./reply-batch2-fixtures";

/**
 * Clean pending approval card reusing StoryDecisionCard.
 * Displays source once, concrete action/path, and action buttons —
 * no duplicate owner labels, attempt IDs, submission counts, or permanent shortcut hints.
 */
export function Batch2DecisionCard({
  item,
  offline,
  submitting,
  onRespond,
}: {
  item: DecisionRequestItem;
  offline: boolean;
  submitting: boolean;
  submitCount?: number;
  onRespond: (item: DecisionRequestItem, body: RespondRuntimeRequestBody) => Promise<void>;
}) {
  return (
    <StoryDecisionCard
      sourceLabel={item.ownerLabel}
      sourceKind={item.ownerKind}
      request={item.request}
      offline={offline}
      submitting={submitting}
      onRespond={(body) => onRespond(item, body)}
    />
  );
}

const OUTCOME_META: Record<
  DecisionOutcome,
  { label: string; toneClass: string; icon: "allowed" | "declined" | "stopped" }
> = {
  allowed: { label: "已允许", toneClass: "text-sage", icon: "allowed" },
  declined: { label: "已拒绝", toneClass: "text-danger", icon: "declined" },
  invalidated_by_stop: { label: "已失效", toneClass: "text-muted", icon: "stopped" },
  resolved_remotely: { label: "已处理", toneClass: "text-secondary", icon: "allowed" },
};

/**
 * Compact read-only receipt shown after submission, stop, remote change, or refresh.
 * Renders zero interactive submit buttons so a completed decision can never be resubmitted.
 */
export function Batch2DecisionReceiptRow({ receipt }: { receipt: DecisionReceiptItem }) {
  const meta = OUTCOME_META[receipt.outcome];
  return (
    <output
      data-receipt-id={receipt.requestId}
      data-owner-kind={receipt.ownerKind}
      className="flex min-w-0 items-center gap-2 rounded-md border border-hairline bg-subtle/40 px-2.5 py-1.5 text-xs text-secondary"
    >
      {meta.icon === "allowed" ? (
        <CheckCircle2 className={cn("size-3.5 shrink-0", meta.toneClass)} aria-hidden />
      ) : meta.icon === "declined" ? (
        <XCircle className={cn("size-3.5 shrink-0", meta.toneClass)} aria-hidden />
      ) : (
        <Square className={cn("size-3 shrink-0", meta.toneClass)} aria-hidden />
      )}
      <span className="shrink-0 font-medium text-primary">{receipt.ownerLabel}</span>
      <span className={cn("shrink-0 font-medium", meta.toneClass)}>{meta.label}</span>
      <span className="min-w-0 flex-1 truncate text-muted" title={receipt.prompt}>
        {receipt.prompt}
      </span>
    </output>
  );
}
