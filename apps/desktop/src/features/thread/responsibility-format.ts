import type { ResponsibilityTransferAction, ThreadSummary } from "@workloom/contracts";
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
) {
  if (!threadId) return "—";
  const matched = threadRows.find(row => row.id === threadId);
  const title = matched?.title || threadId;
  return threadId === currentThreadId ? t("responsibilityAuthCurrentThread", { title }) : title;
}
