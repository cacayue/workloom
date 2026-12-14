import {
  DELEGATION_ACTIVE_STATUSES,
  delegationPermissions,
  type PendingRequest,
  type DelegationReadonlyVerification,
  type DelegationStatus,
  type DelegationSummary,
  type DelegationTarget,
} from "@workloom/contracts";
import { runLabelKeys, waitingLabelKey } from "./thread-status";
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

export type DelegationRequests = readonly { task: DelegationSummary; request: PendingRequest }[];

// A task ends with its own run. Reading its result belongs to a different run.
export function resolveDelegationDisplayState(
  task: DelegationSummary,
  t: TFunction<"workbench">,
  surface: "task" | "member",
  requests: DelegationRequests,
  cancelling: boolean,
): DelegationDisplayState {
  if (isDelegationActive(task.status)) {
    if (cancelling) return { label: t("interrupting"), dotTone: "muted", textClass: "text-secondary", pulse: false };
    const pending = requests.filter(item => item.task.id === task.id).map(item => item.request);
    if (pending.length) {
      return { label: t(waitingLabelKey(pending)), dotTone: "amber", textClass: "text-amber", pulse: false };
    }
  }
  switch (task.status) {
    case "queued":
      return { label: t(runLabelKeys.queued), dotTone: "muted", textClass: "text-secondary", pulse: false };
    case "starting":
    case "recovering":
      return { label: t("phasePreparing"), dotTone: "sage", textClass: "text-sage", pulse: true };
    case "running":
      return { label: t(runLabelKeys.running), dotTone: "sage", textClass: "text-sage", pulse: true };
    case "blocked":
      return { label: t("delegationWaiting"), dotTone: "amber", textClass: "text-amber", pulse: false };
    case "awaiting_restart_continuation":
      return { label: t("delegationPaused"), dotTone: "amber", textClass: "text-amber", pulse: false };
    case "failed":
      return { label: t(runLabelKeys.failed), dotTone: "danger", textClass: "text-danger", pulse: false };
    case "child_exited":
    case "interrupted":
      return { label: t("interrupted"), dotTone: "amber", textClass: "text-amber", pulse: false };
    case "cancelled":
      return { label: t(runLabelKeys.cancelled), dotTone: "muted", textClass: "text-secondary", pulse: false };
    case "completed":
      return surface === "member" && delegationPermissions(task).canFollowUp
        ? { label: t("idle"), dotTone: "muted", textClass: "text-muted", pulse: false }
        : { label: t(runLabelKeys.succeeded), dotTone: "sage", textClass: "text-sage", pulse: false };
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
