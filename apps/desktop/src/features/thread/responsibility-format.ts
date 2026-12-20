import type {
  ResponsibilityTransferAction,
  ThreadSummary,
} from "@workloom/contracts";
import type { TFunction } from "i18next";

export function responsibilityActionLabel(
  action: ResponsibilityTransferAction,
  expectedVersion: number,
  t: TFunction<"workbench">,
) {
  if (action === "complete") return t("responsibilityActionComplete");
  if (action === "terminate") return t("responsibilityActionTerminate");
  return expectedVersion === 0 ? t("responsibilityActionRegister") : t("responsibilityActionTransfer");
}

export function resolveThreadTitle(
  threadId: string | null | undefined,
  currentThreadId: string | undefined,
  threadRows: readonly ThreadSummary[],
  t: TFunction<"workbench">,
): string {
  if (!threadId) return "—";
  const isCurrent = threadId === currentThreadId;
  const matched = threadRows.find(row => row.id === threadId);
  if (!matched) {
    return isCurrent
      ? t("responsibilityAuthCurrentThreadFallback")
      : t("responsibilityAuthUnavailableThread");
  }
  const title = matched.title.trim() || t("untitled");
  const isArchived = Boolean(matched.archivedAt);
  if (isCurrent && isArchived) return t("responsibilityAuthCurrentArchivedThread", { title });
  if (isCurrent) return t("responsibilityAuthCurrentThread", { title });
  if (isArchived) return t("responsibilityAuthArchivedThread", { title });
  return title;
}
