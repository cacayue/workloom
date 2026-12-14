import {
  DELEGATION_ACTIVE_STATUSES,
  type DelegationReadonlyVerification,
  type DelegationStatus,
  type DelegationSummary,
  type DelegationTarget,
} from "@workloom/contracts";
import type { TFunction } from "i18next";

type DelegationDotTone = "sage" | "amber" | "danger" | "stale" | "muted";

const ACTIVE_SET = new Set<DelegationStatus>(DELEGATION_ACTIVE_STATUSES);

export function isDelegationActive(status: DelegationStatus): boolean {
  return ACTIVE_SET.has(status);
}

export function formatDelegationTarget(target: DelegationTarget): string {
  const options = target.options?.map(opt => String(opt.value)).filter(Boolean);
  const suffix = options && options.length > 0 ? ` (${options.join(" · ")})` : "";
  return `${target.instanceId} / ${target.model}${suffix}`;
}

export function formatDelegationElapsed(elapsedMs: number, t: TFunction<"workbench">): string {
  const seconds = Math.max(0, Math.round(elapsedMs / 1000));
  if (seconds < 60) return t("durationSeconds", { count: seconds });
  return t("durationMinutesSeconds", {
    minutes: t("durationMinutes", { count: Math.floor(seconds / 60) }),
    seconds: t("durationSeconds", { count: seconds % 60 }),
  });
}

export interface DelegationDisplayState {
  readonly label: string;
  readonly dotTone: DelegationDotTone;
  readonly textClass: string;
  readonly pulse: boolean;
}

/**
 * Collapses lifecycle + parent consumption into a single T3-style user-facing state
 * (one dot + one concise status label, never stacked duplicate badges).
 */
export function resolveDelegationDisplayState(
  delegation: Pick<DelegationSummary, "status" | "consumptionState">,
  t: TFunction<"workbench">,
  cancelling = false,
): DelegationDisplayState {
  if (cancelling) {
    return { label: t("delegationCancelling"), dotTone: "muted", textClass: "text-secondary", pulse: false };
  }

  switch (delegation.status) {
    case "queued":
      return { label: t("delegationStatusQueued"), dotTone: "muted", textClass: "text-secondary", pulse: false };
    case "starting":
      return { label: t("delegationStatusStarting"), dotTone: "sage", textClass: "text-sage", pulse: true };
    case "running":
      return { label: t("delegationStatusRunning"), dotTone: "sage", textClass: "text-sage", pulse: true };
    case "blocked":
      return { label: t("delegationStatusBlocked"), dotTone: "amber", textClass: "text-amber", pulse: false };
    case "recovering":
      return { label: t("delegationStatusRecovering"), dotTone: "amber", textClass: "text-amber", pulse: true };
    case "awaiting_restart_continuation":
      return { label: t("delegationStatusAwaitingRestart"), dotTone: "amber", textClass: "text-amber", pulse: false };
    case "failed":
      return { label: t("delegationStatusFailed"), dotTone: "danger", textClass: "text-danger", pulse: false };
    case "child_exited":
      return { label: t("delegationStatusChildExited"), dotTone: "stale", textClass: "text-stale", pulse: false };
    case "interrupted":
      return { label: t("delegationStatusInterrupted"), dotTone: "amber", textClass: "text-amber", pulse: false };
    case "cancelled":
      return { label: t("delegationStatusCancelled"), dotTone: "muted", textClass: "text-secondary", pulse: false };
    case "completed":
      break;
  }

  switch (delegation.consumptionState) {
    case "awaiting_read":
      return { label: t("delegationConsumptionAwaitingRead"), dotTone: "sage", textClass: "text-blue", pulse: false };
    case "processing":
      return { label: t("delegationConsumptionProcessing"), dotTone: "amber", textClass: "text-amber", pulse: true };
    case "consumed":
      return { label: t("delegationConsumptionConsumed"), dotTone: "sage", textClass: "text-sage", pulse: false };
    case "interrupted_rereadable":
      return { label: t("delegationConsumptionInterrupted"), dotTone: "amber", textClass: "text-amber", pulse: false };
    default:
      return { label: t("delegationStatusCompleted"), dotTone: "sage", textClass: "text-sage", pulse: false };
  }
}

/** Only abnormal verification states are surfaced; `clean` is the quiet default baseline. */
export function delegationVerificationWarning(
  verification: DelegationReadonlyVerification | null,
  t: TFunction<"workbench">,
): { label: string; tone: "danger" | "stale" } | null {
  if (verification === "violation") return { label: t("delegationVerifyViolation"), tone: "danger" };
  if (verification === "unverifiable") return { label: t("delegationVerifyUnverifiable"), tone: "stale" };
  return null;
}
