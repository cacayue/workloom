import type { InspectionSource } from "./run-evidence";
import type { threads } from "./api";
import type {
  DelegationMemberSummary,
  DelegationSummary,
  MemberReuseEligibility,
} from "@workloom/contracts";
import type { TFunction } from "i18next";

// A receipt must keep the original task handle even after the member takes a follow-up.
export function taskSourceLabel(task: DelegationSummary, siblings: readonly DelegationSummary[]) {
  const title = task.title?.trim() || task.role?.trim();
  if (!title || title === task.handle) return task.handle;
  const shared = siblings.some(other => other.id !== task.id &&
    (other.title?.trim() || other.role?.trim() || other.handle) === title);
  return shared ? `${task.handle} · ${title}` : title;
}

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

export interface MemberIdentityMeta {
  readonly childThreadId: string;
  readonly displayName: string;
  readonly disambiguator: string | undefined;
  readonly duplicated: boolean;
  readonly tabTitle: string;
}

/**
 * Compute stable display identities for sibling members so same-name members
 * remain visibly distinct in rows, deliveries, and right-panel tabs.
 * Shared seam reusable by Batch 4 artifact and proposal surfaces.
 */
export function computeMemberIdentityMeta(
  members: readonly DelegationMemberSummary[],
  tasks: readonly DelegationSummary[],
): ReadonlyMap<string, MemberIdentityMeta> {
  const byName = new Map<string, DelegationMemberSummary[]>();
  for (const member of members) {
    const key = member.displayName.trim();
    const group = byName.get(key);
    if (group) group.push(member);
    else byName.set(key, [member]);
  }
  const result = new Map<string, MemberIdentityMeta>();
  for (const member of members) {
    const displayName = member.displayName.trim() || member.latestHandle || member.childThreadId.slice(0, 8);
    const group = byName.get(member.displayName.trim()) ?? [member];
    const duplicated = group.length > 1;
    const latestTask = representativeTaskForMember(member, tasks);
    const role = latestTask?.role?.trim();
    const roleUnique = Boolean(
      role && group.every(other => other.childThreadId === member.childThreadId || representativeTaskForMember(other, tasks)?.role?.trim() !== role),
    );
    const handle = member.latestHandle.trim();
    const handleUnique = Boolean(
      handle && handle !== displayName && group.every(other => other.childThreadId === member.childThreadId || other.latestHandle.trim() !== handle),
    );
    const disambiguator = duplicated
      ? (roleUnique ? role : handleUnique ? handle : member.childThreadId.slice(0, 8))
      : (role && role !== displayName ? role : undefined);
    const tabTitle = duplicated && disambiguator ? `${displayName} · ${disambiguator}` : displayName;
    result.set(member.childThreadId, { childThreadId: member.childThreadId, displayName, disambiguator, duplicated, tabTitle });
  }
  return result;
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
