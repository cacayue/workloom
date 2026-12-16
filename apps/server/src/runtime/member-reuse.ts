import { constants } from "node:fs";
import { access, stat } from "node:fs/promises";
import { Effect } from "effect";
import {
  ACTIVE_RUN_STATUSES,
  DELEGATION_ACTIVE_STATUSES,
  type DelegationConsumptionState,
  type DelegationMemberSummary,
  type FirstExecutionContext,
  type MemberDetailResponse,
  type MemberDirectoryQuery,
  type MemberDirectoryResponse,
  type MemberReuseEligibility,
  type MemberRunAttemptDetail,
  type MemberTaskEntry,
  type MemberUserCorrection,
} from "@workloom/contracts";
import type { ProviderRegistry } from "../providers/provider-registry.ts";
import type { DelegationRecord } from "../shared/ports/delegations.ts";
import type { ThreadReadStore } from "../shared/ports/runtime-stores.ts";
import { delegationModes } from "./policy-resolver.ts";

export interface MemberReuseFactInput {
  readonly childThreadId: string;
  readonly projectId: string | null;
  readonly worktreeId: string | null;
  readonly checkoutRoot: string | null;
  readonly cwd: string | null;
  readonly selection: FirstExecutionContext["selection"] | null;
  readonly interactionMode: FirstExecutionContext["policy"]["interactionMode"];
  readonly runtimeMode: FirstExecutionContext["policy"]["runtimeMode"];
  readonly parentRuntimeMode: FirstExecutionContext["policy"]["runtimeMode"] | undefined;
}

export interface MemberDirectorySourceResult {
  readonly directory: MemberDirectoryResponse;
  readonly factsByChild: ReadonlyMap<string, MemberReuseFactInput>;
}

export interface MemberDetailSourceResult {
  readonly detail: MemberDetailResponse;
  readonly fact: MemberReuseFactInput;
}

export interface MemberReuseDeps {
  readonly authorize?: ((threadId: string) => Promise<void>) | undefined;
  readonly providers: Pick<typeof ProviderRegistry.Service, "resolveAdapter" | "resolveModel" | "listSnapshots">;
}

const activeRunStatusSet = new Set<string>(ACTIVE_RUN_STATUSES);
const activeDelegationStatusSet = new Set<string>(DELEGATION_ACTIVE_STATUSES);

function summarizePrompt(prompt: string): string {
  return prompt.trim().match(/^.{0,160}/su)?.[0] ?? "";
}

async function isDirectoryAccessible(dir: string): Promise<boolean> {
  try {
    if (!(await stat(dir)).isDirectory()) return false;
    await access(dir, constants.R_OK | constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function selectionsMatch(
  expected: FirstExecutionContext["selection"],
  resolved: FirstExecutionContext["selection"],
): boolean {
  if (resolved.instanceId !== expected.instanceId || resolved.model !== expected.model) return false;
  return !expected.options?.some(({ id, value }) =>
    !resolved.options?.some(option => option.id === id && option.value === value),
  );
}

async function verifyTargetAvailability(
  selection: FirstExecutionContext["selection"],
  runtimeMode: FirstExecutionContext["policy"]["runtimeMode"],
  interactionMode: FirstExecutionContext["policy"]["interactionMode"],
  parentRuntimeMode: FirstExecutionContext["policy"]["runtimeMode"] | undefined,
  providers: MemberReuseDeps["providers"],
): Promise<MemberReuseEligibility> {
  const snapshots = await Effect.runPromise(providers.listSnapshots).catch(() => null);
  const snapshot = snapshots?.find(item => item.instanceId === selection.instanceId);
  if (!snapshot) {
    return {
      canFollowUp: false,
      reasonCode: "target_unavailable",
      reasonMessage: `Target provider instance ${selection.instanceId} is not available`,
    };
  }
  const unavailable =
    snapshot.unavailableReason ??
    (!snapshot.enabled
      ? "disabled"
      : !snapshot.installed
        ? "not_installed"
        : snapshot.availability === "unavailable"
          ? "unavailable"
          : snapshot.status !== "ready"
            ? snapshot.status
            : undefined);
  if (unavailable !== undefined) {
    return {
      canFollowUp: false,
      reasonCode: "target_unavailable",
      reasonMessage: snapshot.message ?? `Target provider unavailable: ${unavailable}`,
    };
  }
  const capabilities = await Effect.runPromise(
    providers.resolveAdapter(selection.instanceId).pipe(Effect.flatMap(adapter => adapter.getCapabilities())),
  ).catch(() => null);
  if (!capabilities || !delegationModes(capabilities, parentRuntimeMode).includes(runtimeMode)) {
    return {
      canFollowUp: false,
      reasonCode: "target_unavailable",
      reasonMessage: `Target provider cannot enforce runtimeMode ${runtimeMode}`,
    };
  }
  const resolved = await providers.resolveModel(selection, interactionMode).catch(() => null);
  if (!resolved || !selectionsMatch(selection, resolved.selection)) {
    return {
      canFollowUp: false,
      reasonCode: "target_unavailable",
      reasonMessage: `Target model ${selection.model} or options are unavailable`,
    };
  }
  return { canFollowUp: true };
}

export function unauthorizedReuseEligibility(): MemberReuseEligibility {
  return {
    canFollowUp: false,
    reasonCode: "caller_not_authorized",
    reasonMessage: "Caller is not authorized to access this member thread",
  };
}

export async function isChildThreadAuthorized(
  authorize: ((threadId: string) => Promise<void>) | undefined,
  childThreadId: string,
): Promise<boolean> {
  if (!authorize) return true;
  try {
    await authorize(childThreadId);
    return true;
  } catch {
    return false;
  }
}

export async function evaluateMemberReuse(
  member: DelegationMemberSummary,
  fact: MemberReuseFactInput | undefined,
  deps: MemberReuseDeps,
): Promise<{ readonly reuse: MemberReuseEligibility; readonly authorized: boolean }> {
  if (!(await isChildThreadAuthorized(deps.authorize, member.childThreadId))) {
    return {
      authorized: false,
      reuse: unauthorizedReuseEligibility(),
    };
  }
  if (!member.reuse.canFollowUp) {
    return { reuse: member.reuse, authorized: true };
  }
  const dir = fact?.checkoutRoot ?? (fact?.projectId !== null ? fact?.cwd : null);
  let reuse: MemberReuseEligibility;
  if (dir && !(await isDirectoryAccessible(dir))) {
    reuse = {
      canFollowUp: false,
      reasonCode: "checkout_unavailable",
      reasonMessage: `Checkout directory is unavailable: ${dir}`,
    };
  } else {
    const selection = fact?.selection ?? member.actualTarget ?? member.requestedTarget;
    reuse = await verifyTargetAvailability(
      selection,
      fact?.runtimeMode ?? member.runtimeMode,
      fact?.interactionMode ?? "default",
      fact?.parentRuntimeMode,
      deps.providers,
    );
  }
  // Re-verify child authorization after async directory/driver checks before exposing reuse or corrections.
  if (!(await isChildThreadAuthorized(deps.authorize, member.childThreadId))) {
    return {
      authorized: false,
      reuse: unauthorizedReuseEligibility(),
    };
  }
  return { reuse, authorized: true };
}

export function withoutRestrictedCorrections(
  member: DelegationMemberSummary,
  reuse: MemberReuseEligibility,
): DelegationMemberSummary {
  const { corrections: _omitted, ...rest } = member;
  return { ...rest, reuse };
}

function deriveFallbackConsumptionState(
  row: DelegationRecord,
  parentRuns: readonly { id: string; status: string }[],
): DelegationConsumptionState | null {
  if (!row.settledAt || !row.boundRunId) return null;
  if (row.consumedAt) return "consumed";
  if (!row.readAt) return "awaiting_read";
  const reader = parentRuns.find(run => run.id === row.readByRunId);
  return reader && activeRunStatusSet.has(reader.status) ? "processing" : "interrupted_rereadable";
}

function isFallbackCancelled(records: readonly DelegationRecord[]): boolean {
  return (
    records.some(row => row.status === "cancelled" && (row.cancelRequestedAt !== null || row.followUpInputId === null)) ||
    records.every(row => row.status === "cancelled")
  );
}

export function buildFallbackMemberDirectory(
  query: MemberDirectoryQuery,
  records: readonly DelegationRecord[],
  readStore?: Pick<ThreadReadStore, "snapshot">,
  currentParentRunId?: string,
): MemberDirectorySourceResult {
  const { parentThreadId, childThreadId, includeTerminal } = query;
  const parentSnapshot = readStore?.snapshot(parentThreadId) ?? null;
  const parentRuns = parentSnapshot?.runs ?? [];
  const parentCtx = (currentParentRunId ? parentRuns.find(run => run.id === currentParentRunId) : parentRuns.at(-1))?.firstContext;
  const filtered = records
    .filter(row => !childThreadId || row.childThreadId === childThreadId)
    .toSorted((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));

  const byChild = new Map<string, DelegationRecord[]>();
  for (const row of filtered) {
    const group = byChild.get(row.childThreadId);
    if (group) group.push(row);
    else byChild.set(row.childThreadId, [row]);
  }

  const members: DelegationMemberSummary[] = [];
  const factsByChild = new Map<string, MemberReuseFactInput>();

  for (const [id, group] of byChild) {
    const childSnapshot = readStore?.snapshot(id) ?? null;
    const tasks: MemberTaskEntry[] = group.map(row => ({
      delegationId: row.id,
      handle: row.shortHandle,
      parentRunId: row.parentRunId,
      followUpInputId: row.followUpInputId,
      boundRunId: row.boundRunId,
      boundAttemptId: row.boundAttemptId,
      ...(row.role && { role: row.role }),
      ...(row.title && { title: row.title }),
      status: row.status,
      requestedTarget: row.requestedTarget,
      actualTarget: row.actualTarget,
      runtimeMode: row.runtimeMode,
      resultReady: row.settledAt !== null && row.boundRunId !== null,
      consumptionState: deriveFallbackConsumptionState(row, parentRuns),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      settledAt: row.settledAt,
    }));
    const latest = tasks.at(-1)!;
    if (includeTerminal === false && !activeDelegationStatusSet.has(latest.status) && !tasks.some(t => activeDelegationStatusSet.has(t.status))) {
      continue;
    }

    const title = [...tasks].reverse().find(t => t.title?.trim())?.title?.trim();
    const role = [...tasks].reverse().find(t => t.role?.trim())?.role?.trim();
    const displayName = title || role || childSnapshot?.thread.title?.trim() || latest.handle;
    const actualTarget = latest.actualTarget ?? [...tasks].reverse().find(t => t.actualTarget !== null)?.actualTarget ?? null;

    let reuse: MemberReuseEligibility = { canFollowUp: true };
    if (parentSnapshot?.thread.archivedAt || childSnapshot?.thread.archivedAt) {
      reuse = { canFollowUp: false, reasonCode: "thread_archived", reasonMessage: "Member or parent thread is archived" };
    } else if (isFallbackCancelled(group)) {
      reuse = { canFollowUp: false, reasonCode: "cancelled", reasonMessage: "Cancelled member cannot accept follow-up" };
    }

    const childRuns = childSnapshot?.runs ?? [];
    const childInputs = childSnapshot?.inputs ?? [];
    const initialInputId = childRuns[0]?.inputId;
    const followUpIds = new Set(group.flatMap(row => (row.followUpInputId ? [row.followUpInputId] : [])));
    const corrections: MemberUserCorrection[] = childInputs
      .filter(input => input.sourceKind === "user" && input.id !== initialInputId && !followUpIds.has(input.id))
      .map(input => ({
        inputId: input.id,
        runId: childRuns.find(run => run.inputId === input.id)?.id ?? input.targetRunId ?? null,
        promptSummary: summarizePrompt(input.prompt),
        status: input.status,
        ...(input.lastPreflightError?.code === "Runtime:OutcomeUnknown" && { deliveryUnknown: true as const }),
        createdAt: input.createdAt,
      }));

    const latestRun = childRuns.at(-1);
    const latestCtx = latestRun?.firstContext;

    members.push({
      childThreadId: id,
      parentThreadId,
      displayName,
      latestHandle: latest.handle,
      latestDelegationId: latest.delegationId,
      latestStatus: latest.status,
      runtimeMode: latest.runtimeMode,
      requestedTarget: latest.requestedTarget,
      actualTarget,
      reuse,
      taskCount: tasks.length,
      latestTaskAt: latest.createdAt,
      tasks,
      corrections,
    });
    factsByChild.set(id, {
      childThreadId: id,
      projectId: childSnapshot?.thread.projectId ?? latestCtx?.projectId ?? null,
      worktreeId: childSnapshot?.thread.worktreeId ?? latestCtx?.worktreeId ?? null,
      checkoutRoot: latestCtx?.checkout?.root ?? null,
      cwd: latestCtx?.policy.cwd ?? null,
      selection: latestCtx?.selection ?? null,
      interactionMode: latestCtx?.policy.interactionMode ?? "default",
      runtimeMode: latestCtx?.policy.runtimeMode ?? latest.runtimeMode,
      parentRuntimeMode: parentCtx?.policy.runtimeMode,
    });
  }

  members.sort((a, b) => b.latestTaskAt.localeCompare(a.latestTaskAt) || a.childThreadId.localeCompare(b.childThreadId));
  return {
    directory: { parentThreadId, members },
    factsByChild,
  };
}

export function buildFallbackMemberDetail(
  parentThreadId: string,
  childThreadId: string,
  records: readonly DelegationRecord[],
  readStore?: Pick<ThreadReadStore, "snapshot">,
  currentParentRunId?: string,
): MemberDetailSourceResult | null {
  const { directory, factsByChild } = buildFallbackMemberDirectory({ parentThreadId, childThreadId }, records, readStore, currentParentRunId);
  const member = directory.members[0];
  const fact = factsByChild.get(childThreadId);
  if (!member || !fact) return null;
  const snapshot = readStore?.snapshot(childThreadId) ?? null;
  const detailRuns: MemberRunAttemptDetail[] = (snapshot?.runs ?? []).map(run => ({
    runId: run.id,
    inputId: run.inputId,
    status: run.status,
    createdAt: run.createdAt,
    ...("startedAt" in run && run.startedAt && { startedAt: run.startedAt }),
    ...("finishedAt" in run && run.finishedAt && { finishedAt: run.finishedAt }),
    attempts: (snapshot?.attempts ?? [])
      .filter(attempt => attempt.runId === run.id)
      .map(({ id, instanceId, dispatch, native }) => ({ id, instanceId, dispatch, native })),
  }));
  return {
    detail: { member, runs: detailRuns, readable: true },
    fact,
  };
}
