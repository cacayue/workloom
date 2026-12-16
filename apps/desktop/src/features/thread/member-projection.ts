import {
  DELEGATION_ACTIVE_STATUSES,
  delegationPermissions,
  type DelegationMemberSummary,
  type DelegationSummary,
  type MemberReuseEligibility,
  type MemberTaskEntry,
  type MemberUserCorrection,
} from "@workloom/contracts";
import type { TFunction } from "i18next";
import type { MemberView } from "./delegation-member";

const activeStatusSet = new Set<string>(DELEGATION_ACTIVE_STATUSES);

function summarizePrompt(prompt: string): string {
  return prompt.trim().match(/^.{0,160}/su)?.[0] ?? "";
}

function toMemberTaskEntry(task: DelegationSummary): MemberTaskEntry {
  return {
    delegationId: task.id,
    handle: task.handle,
    parentRunId: task.parentRunId,
    followUpInputId: task.followUpInputId ?? null,
    boundRunId: task.boundRunId,
    boundAttemptId: task.boundAttemptId,
    ...(task.role !== undefined && { role: task.role }),
    ...(task.title !== undefined && { title: task.title }),
    status: task.status,
    requestedTarget: task.requestedTarget,
    actualTarget: task.actualTarget,
    runtimeMode: task.runtimeMode ?? "read-only",
    ...(task.presetId !== undefined && { presetId: task.presetId }),
    ...(task.presetSource !== undefined && { presetSource: task.presetSource }),
    ...(task.adoption !== undefined && { adoption: task.adoption }),
    resultReady: task.resultReady,
    consumptionState: task.consumptionState,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
    settledAt: task.settledAt,
  };
}

function isCancelledMember(tasks: readonly DelegationSummary[]): boolean {
  return (
    tasks.some(
      task => task.status === "cancelled" && (task.followUpInputId == null || task.boundRunId !== null),
    ) || tasks.every(task => task.status === "cancelled")
  );
}

function computeMemberReuse(
  tasks: readonly DelegationSummary[],
  view: MemberView | undefined,
): MemberReuseEligibility {
  if (isCancelledMember(tasks)) {
    return { canFollowUp: false, reasonCode: "cancelled" };
  }
  if (view?.status === "ready") {
    if (view.snapshot.thread.archivedAt !== null) {
      return { canFollowUp: false, reasonCode: "thread_archived" };
    }
    if (view.snapshot.thread.canFollowUp === false) {
      return { canFollowUp: false, reasonCode: "caller_not_authorized" };
    }
  }
  const latest = tasks.at(-1)!;
  if (tasks.some(task => task.canFollowUp === false) || !delegationPermissions(latest).canFollowUp) {
    return { canFollowUp: false, reasonCode: "caller_not_authorized" };
  }
  return { canFollowUp: true };
}

function deriveCorrections(
  tasks: readonly DelegationSummary[],
  view: MemberView | undefined,
): MemberUserCorrection[] | undefined {
  if (view?.status !== "ready") return undefined;
  const { snapshot } = view;
  const initialRunId = tasks.find(task => task.followUpInputId == null)?.boundRunId;
  const initialInputId =
    (initialRunId ? snapshot.runs.find(run => run.id === initialRunId)?.inputId : undefined) ??
    snapshot.runs[0]?.inputId ??
    snapshot.inputs?.find(input => input.sourceKind === "user")?.id;
  const runIdByInput = new Map(snapshot.runs.map(run => [run.inputId, run.id]));
  return (snapshot.inputs ?? [])
    .filter(input => input.sourceKind === "user" && input.id !== initialInputId)
    .map(input => ({
      inputId: input.id,
      runId: runIdByInput.get(input.id) ?? input.targetRunId ?? null,
      promptSummary: summarizePrompt(input.prompt),
      status: input.status,
      createdAt: input.createdAt,
    }));
}

export function projectDelegationMembers(
  parentThreadId: string,
  tasks: readonly DelegationSummary[],
  conversations?: Readonly<Record<string, MemberView>>,
): DelegationMemberSummary[] {
  const ordered = [...tasks].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  const byChild = new Map<string, DelegationSummary[]>();
  for (const task of ordered) {
    const group = byChild.get(task.childThreadId);
    if (group) group.push(task);
    else byChild.set(task.childThreadId, [task]);
  }

  const members: DelegationMemberSummary[] = [];
  for (const [childThreadId, group] of byChild) {
    const view = conversations?.[childThreadId];
    const entries = group.map(toMemberTaskEntry);
    const latest = group.at(-1)!;
    const title = [...group].reverse().find(item => item.title?.trim())?.title?.trim();
    const role = [...group].reverse().find(item => item.role?.trim())?.role?.trim();
    const threadTitle = view?.status === "ready" ? view.snapshot.thread.title.trim() : undefined;
    const displayName = title || role || threadTitle || latest.handle;
    const actualTarget = latest.actualTarget ?? [...group].reverse().find(item => item.actualTarget !== null)?.actualTarget ?? null;
    const presetSource = [...group].reverse().find(item => item.presetSource !== undefined)?.presetSource;
    const presetId = presetSource?.presetId ?? [...group].reverse().find(item => item.presetId !== undefined)?.presetId;
    const corrections = deriveCorrections(group, view);

    members.push({
      childThreadId,
      parentThreadId: parentThreadId || latest.parentThreadId,
      displayName,
      latestHandle: latest.handle,
      latestDelegationId: latest.id,
      latestStatus: latest.status,
      runtimeMode: latest.runtimeMode ?? "read-only",
      requestedTarget: latest.requestedTarget,
      actualTarget,
      ...(presetId !== undefined && { presetId }),
      ...(presetSource !== undefined && { presetSource }),
      reuse: computeMemberReuse(group, view),
      taskCount: entries.length,
      latestTaskAt: latest.createdAt,
      tasks: entries,
      ...(corrections !== undefined && { corrections }),
    });
  }

  members.sort((a, b) => {
    const aActive = activeStatusSet.has(a.latestStatus) ? 1 : 0;
    const bActive = activeStatusSet.has(b.latestStatus) ? 1 : 0;
    if (aActive !== bActive) return bActive - aActive;
    return b.latestTaskAt.localeCompare(a.latestTaskAt) || a.childThreadId.localeCompare(b.childThreadId);
  });
  return members;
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
