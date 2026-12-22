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

export function comparablePair(delivered: readonly DelegationSummary[]) {
  const [a,b] = delivered.map(task => task.resultDisposition);
  return delivered.length === 2 && a?.boardBlockId && a.boardBlockId === b?.boardBlockId &&
    a.basisInputId && a.basisInputId === b.basisInputId && a.candidateRef && b.candidateRef && a.candidateRef !== b.candidateRef;
}
