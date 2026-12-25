import type { InspectionSource } from "./run-evidence";
import type { threads } from "./api";
import type {
  DelegationMemberSummary,
  DelegationSummary,
  MemberReuseEligibility,
} from "@workloom/contracts";
import type { TFunction } from "i18next";

export function resolveSelectedMember(
  members: readonly DelegationMemberSummary[],
  selectedId: string | undefined,
): DelegationMemberSummary | undefined {
  if (!selectedId) return undefined;
  return members.find(
    member =>
      member.childThreadId === selectedId ||
      member.latestDelegationId === selectedId ||
      member.tasks.some(task => task.delegationId === selectedId),
  );
}

export function representativeTaskForMember(
  member: DelegationMemberSummary,
  tasks: readonly DelegationSummary[],
): DelegationSummary | undefined {
  return (
    tasks.find(task => task.id === member.latestDelegationId) ??
    tasks.findLast(task => task.childThreadId === member.childThreadId)
  );
}

export function memberReuseStatusMessage(
  reuse: MemberReuseEligibility,
  t: TFunction<"workbench">,
): string {
  switch (reuse.reasonCode) {
    case "cancelled":
      return t("delegationReuseCancelled");
    case "thread_archived":
      return t("delegationReuseArchived");
    case "not_owned_by_parent":
      return t("delegationReuseNotOwned");
    case "checkout_unavailable":
      return t("delegationReuseCheckoutUnavailable");
    case "target_unavailable":
      return t("delegationReuseTargetUnavailable");
    case "caller_not_authorized":
    default:
      return t("delegationObserve");
  }
}

export function matchOriginalMember(source: Extract<InspectionSource, { kind: "member" }>, { member, readable, runs }: Awaited<ReturnType<typeof threads.memberDetail>>) {
  const task = member.tasks.find(item => item.delegationId === source.delegationId);
  if (!readable || member.parentThreadId !== source.parentId || member.childThreadId !== source.id ||
      !task || task.boundRunId !== source.runId || task.boundAttemptId !== source.attemptId) return null;
  const settlement = runs.find(item => item.runId === source.runId);
  if (source.runId && !settlement) return null;
  if (task.executionRunId && (!source.attemptId || !task.followUpInputId || settlement?.inputId !== task.followUpInputId ||
      !member.tasks.some(owner => owner.boundRunId === task.executionRunId && owner.boundAttemptId === source.attemptId &&
        owner.delegationId !== task.delegationId && owner.resultReady))) return null;
  const run = task.executionRunId ? runs.find(item => item.runId === task.executionRunId) : settlement;
  if (source.attemptId && !run?.attempts.some(item => item.id === source.attemptId)) return null;
  return { kind: "member" as const, id: member.childThreadId, name: task.title || task.role || task.handle, task, run };
}
