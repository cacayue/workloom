import { steerExecution } from "./steer-execution.ts";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import {
  DELEGATION_ACTIVE_STATUSES,
  type DelegationMemberSummary,
  type DelegationTarget,
  type FirstExecutionContext,
  type MemberDetailResponse,
  type MemberDirectoryQuery,
  type MemberDirectoryResponse,
  type MemberReuseEligibility,
  type MemberRunAttemptDetail,
  type MemberTaskEntry,
  type MemberUserCorrection,
} from "@workloom/contracts";
import { deriveConsumptionState } from "../../shared/delegation-projection.ts";
import { type SqliteDb, withReadTx } from "../sqlite.ts";
import { readDelegationAdoptions, type ProjectedDelegationAdoption } from "./adoption-record.ts";
import { runInsertionOrder } from "./history-tasks.ts";
import { rowToAttempt } from "./attempt-row.ts";
import {
  attempts,
  delegationAuditEvents,
  delegations,
  projects,
  runs,
  threadInputs,
  threads,
  worktreeSlots,
} from "./schema.ts";

const activeDelegationStatusSet = new Set<string>(DELEGATION_ACTIVE_STATUSES);

type DelegationRow = typeof delegations.$inferSelect;
type ThreadRow = typeof threads.$inferSelect;
type RunRow = typeof runs.$inferSelect;

const memberTaskColumns = {
  id: delegations.id,
  shortHandle: delegations.shortHandle,
  parentRunId: delegations.parentRunId,
  followUpInputId: delegations.followUpInputId,
  boundRunId: delegations.boundRunId,
  boundAttemptId: delegations.boundAttemptId,
  role: delegations.role,
  title: delegations.title,
  status: delegations.status,
  requestedTargetJson: delegations.requestedTargetJson,
  actualTargetJson: delegations.actualTargetJson,
  runtimeMode: delegations.runtimeMode,
  readAt: delegations.readAt,
  readByRunId: delegations.readByRunId,
  consumedAt: delegations.consumedAt,
  createdAt: delegations.createdAt,
  updatedAt: delegations.updatedAt,
  settledAt: delegations.settledAt,
};

interface MemberReuseFact {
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

interface MemberDirectoryProjection {
  readonly directory: MemberDirectoryResponse;
  readonly factsByChild: ReadonlyMap<string, MemberReuseFact>;
}

interface MemberDetailProjection {
  readonly detail: MemberDetailResponse;
  readonly fact: MemberReuseFact;
}

function summarizePrompt(prompt: string): string {
  return prompt.trim().match(/^.{0,160}/su)?.[0] ?? "";
}

export function isMemberCancelled(rows: readonly Pick<DelegationRow, "status" | "cancelRequestedAt" | "followUpInputId">[]): boolean {
  if (!rows.length) return false;
  return (
    rows.some(row => row.status === "cancelled" && (row.cancelRequestedAt !== null || row.followUpInputId === null)) ||
    rows.every(row => row.status === "cancelled")
  );
}

function toMemberTaskEntry(
  row: Pick<DelegationRow, keyof typeof memberTaskColumns>,
  parentRunStatuses: ReadonlyMap<string, string>,
  adoptionMeta?: ProjectedDelegationAdoption,
): MemberTaskEntry {
  return {
    delegationId: row.id,
    handle: row.shortHandle,
    parentRunId: row.parentRunId,
    followUpInputId: row.followUpInputId,
    boundRunId: row.boundRunId,
    boundAttemptId: row.boundAttemptId,
    ...(row.role && { role: row.role }),
    ...(row.title && { title: row.title }),
    status: row.status,
    requestedTarget: JSON.parse(row.requestedTargetJson) as DelegationTarget,
    actualTarget: row.actualTargetJson === null ? null : (JSON.parse(row.actualTargetJson) as DelegationTarget),
    runtimeMode: row.runtimeMode,
    ...(adoptionMeta?.presetId && { presetId: adoptionMeta.presetId }),
    ...(adoptionMeta?.presetSource && { presetSource: adoptionMeta.presetSource }),
    ...(adoptionMeta?.adoption && { adoption: adoptionMeta.adoption }),
    resultReady: row.settledAt !== null && row.boundRunId !== null,
    consumptionState: deriveConsumptionState(row, parentRunStatuses),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    settledAt: row.settledAt,
  };
}

function summarizeMember(
  parentThreadId: string,
  childThreadId: string,
  childTitle: string | null | undefined,
  tasks: readonly MemberTaskEntry[],
  reuse: MemberReuseEligibility,
  includeTerminal?: boolean,
): DelegationMemberSummary | undefined {
  const latestTask = tasks.at(-1)!;
  if (includeTerminal === false && !tasks.some(task => activeDelegationStatusSet.has(task.status))) return;

  const newestFirst = [...tasks].reverse();
  const title = newestFirst.find(task => task.title?.trim())?.title?.trim();
  const role = newestFirst.find(task => task.role?.trim())?.role?.trim();
  const presetSource = newestFirst.find(task => task.presetSource !== undefined)?.presetSource;
  const presetId = presetSource?.presetId ?? newestFirst.find(task => task.presetId !== undefined)?.presetId;
  return {
    childThreadId,
    parentThreadId,
    displayName: title || role || childTitle?.trim() || latestTask.handle,
    latestHandle: latestTask.handle,
    latestDelegationId: latestTask.delegationId,
    latestStatus: latestTask.status,
    runtimeMode: latestTask.runtimeMode,
    requestedTarget: latestTask.requestedTarget,
    actualTarget: latestTask.actualTarget ?? newestFirst.find(task => task.actualTarget !== null)?.actualTarget ?? null,
    ...(presetId && { presetId }),
    ...(presetSource && { presetSource }),
    reuse,
    taskCount: tasks.length,
    latestTaskAt: latestTask.createdAt,
    tasks,
  };
}

function compareMembers(a: DelegationMemberSummary, b: DelegationMemberSummary): number {
  return b.latestTaskAt.localeCompare(a.latestTaskAt) || a.childThreadId.localeCompare(b.childThreadId);
}

export function readMemberAccessDirectory(db: SqliteDb, query: MemberDirectoryQuery): MemberDirectoryResponse | null {
  return withReadTx(db.$client, () => {
    const { parentThreadId, childThreadId, includeTerminal } = query;
    const parent = db.select({ id: threads.id }).from(threads).where(eq(threads.id, parentThreadId)).get();
    if (!parent) return null;

    // Only the reader's status is needed for task consumption; never load child runs or attempts here.
    const rows = db.select({
      task: memberTaskColumns,
      childThreadId: delegations.childThreadId,
      childTitle: threads.title,
      presetSource: delegations.presetSourceJson,
      readerStatus: runs.status,
    }).from(delegations)
      .innerJoin(threads, and(eq(threads.id, delegations.childThreadId), eq(threads.parentThreadId, delegations.parentThreadId)))
      .leftJoin(runs, and(eq(runs.id, delegations.readByRunId), eq(runs.threadId, delegations.parentThreadId)))
      .where(and(
        eq(delegations.parentThreadId, parentThreadId),
        childThreadId === undefined ? undefined : eq(delegations.childThreadId, childThreadId),
      ))
      .orderBy(asc(delegations.createdAt), asc(delegations.id))
      .all();

    const children = new Map<string, { title: string | null; tasks: MemberTaskEntry[] }>();
    const readerStatuses = new Map<string, string>();
    for (const row of rows) {
      if (row.task.readByRunId && row.readerStatus) readerStatuses.set(row.task.readByRunId, row.readerStatus);
      let child = children.get(row.childThreadId);
      if (!child) {
        child = { title: row.childTitle, tasks: [] };
        children.set(row.childThreadId, child);
      }
      const task = toMemberTaskEntry(row.task, readerStatuses);
      child.tasks.push(row.presetSource
        ? { ...task, presetSource: row.presetSource, presetId: row.presetSource.presetId }
        : task);
    }
    const members: DelegationMemberSummary[] = [];
    for (const [id, child] of children) {
      const member = summarizeMember(parentThreadId, id, child.title, child.tasks, { canFollowUp: false }, includeTerminal);
      if (member) members.push(member);
    }
    return { parentThreadId, members: members.sort(compareMembers) };
  });
}

function computePersistenceReuse(
  parent: ThreadRow | undefined,
  child: ThreadRow | undefined,
  parentThreadId: string,
  rows: readonly DelegationRow[],
  projectStatus: string | null,
  slotMatchesProject: boolean,
): MemberReuseEligibility {
  if (!parent || parent.parentThreadId !== null || parent.readOnly) {
    return {
      canFollowUp: false,
      reasonCode: "caller_not_authorized",
      reasonMessage: "Parent thread is not authorized to reuse members",
    };
  }
  if (!child || child.parentThreadId !== parentThreadId || !child.readOnly || !rows.length) {
    return {
      canFollowUp: false,
      reasonCode: "not_owned_by_parent",
      reasonMessage: "Member thread does not belong to the parent thread",
    };
  }
  if (parent.archivedAt !== null || child.archivedAt !== null) {
    return {
      canFollowUp: false,
      reasonCode: "thread_archived",
      reasonMessage: "Member or parent thread is archived",
    };
  }
  if (isMemberCancelled(rows)) {
    return {
      canFollowUp: false,
      reasonCode: "cancelled",
      reasonMessage: "Cancelled member cannot accept follow-up",
    };
  }
  if (child.projectId !== null && projectStatus !== "active") {
    return {
      canFollowUp: false,
      reasonCode: "checkout_unavailable",
      reasonMessage: "Bound project is missing or archived",
    };
  }
  if (child.worktreeId !== null && !slotMatchesProject) {
    return {
      canFollowUp: false,
      reasonCode: "checkout_unavailable",
      reasonMessage: "Bound worktree slot is unavailable",
    };
  }
  return { canFollowUp: true };
}

function buildCorrections(
  childInputs: readonly (typeof threadInputs.$inferSelect)[],
  childRuns: readonly RunRow[],
  agentFollowUpInputIds: ReadonlySet<string>,
): MemberUserCorrection[] {
  const initialInputId = childRuns[0]?.inputId;
  const runIdByInputId = new Map(childRuns.map(run => [run.inputId, run.id]));
  return childInputs
    .filter(input => input.id !== initialInputId && !agentFollowUpInputIds.has(input.id))
    .map(input => ({
      inputId: input.id,
      runId: runIdByInputId.get(input.id) ?? input.targetRunId ?? null,
      promptSummary: summarizePrompt(input.prompt),
      status: input.status,
      ...(input.lastPreflightErrorJson?.code === "Runtime:OutcomeUnknown" && { deliveryUnknown: true as const }),
      createdAt: input.createdAt,
    }));
}

function resolveMemberFact(
  childThreadId: string,
  child: ThreadRow | undefined,
  rows: readonly DelegationRow[],
  childRuns: readonly RunRow[],
  parentRuntimeMode: MemberReuseFact["parentRuntimeMode"],
): MemberReuseFact {
  const latestRun = childRuns.at(-1);
  const latestContext = latestRun?.firstContextJson;
  const latestRow = rows.at(-1)!;
  return {
    childThreadId,
    projectId: child?.projectId ?? latestContext?.projectId ?? null,
    worktreeId: child?.worktreeId ?? latestContext?.worktreeId ?? null,
    checkoutRoot: latestContext?.checkout?.root ?? null,
    cwd: latestContext?.policy.cwd ?? null,
    selection: latestContext?.selection ?? null,
    interactionMode: latestContext?.policy.interactionMode ?? "default",
    runtimeMode: latestContext?.policy.runtimeMode ?? latestRow.runtimeMode,
    parentRuntimeMode,
  };
}

function queryMemberDirectory(db: SqliteDb, query: MemberDirectoryQuery, currentParentRunId?: string): MemberDirectoryProjection | null {
  const { parentThreadId, childThreadId, includeTerminal } = query;
  const parent = db.select().from(threads).where(eq(threads.id, parentThreadId)).get();
  if (!parent) return null;

  const rows = db
    .select()
    .from(delegations)
    .where(
      and(
        eq(delegations.parentThreadId, parentThreadId),
        childThreadId ? eq(delegations.childThreadId, childThreadId) : undefined,
      ),
    )
    .orderBy(asc(delegations.createdAt), asc(delegations.id))
    .all();

  if (!rows.length) {
    return {
      directory: { parentThreadId, members: [] },
      factsByChild: new Map(),
    };
  }

  const parentRunIds = childThreadId
    ? [...new Set(rows.flatMap(row => row.readByRunId ? [row.parentRunId, row.readByRunId] : [row.parentRunId]))]
    : undefined;
  const parentRunRows = db
    .select({ id: runs.id, status: runs.status })
    .from(runs)
    .where(and(eq(runs.threadId, parentThreadId), parentRunIds && inArray(runs.id, parentRunIds)))
    .all();
  const parentRunStatuses = new Map(parentRunRows.map(run => [run.id, run.status]));
  const parentRuntimeMode = db.select({ context: runs.firstContextJson }).from(runs)
    .where(and(eq(runs.threadId, parentThreadId), currentParentRunId ? eq(runs.id, currentParentRunId) : undefined))
    .orderBy(desc(runs.createdAt), sql`rowid DESC`).get()?.context.policy.runtimeMode;

  const rowsByChild = new Map<string, DelegationRow[]>();
  for (const row of rows) {
    const group = rowsByChild.get(row.childThreadId);
    if (group) group.push(row);
    else rowsByChild.set(row.childThreadId, [row]);
  }

  const childIds = [...rowsByChild.keys()];
  const childRows = db.select().from(threads).where(inArray(threads.id, childIds)).all();
  const childById = new Map(childRows.map(row => [row.id, row]));

  const projectIds = [...new Set(childRows.flatMap(row => (row.projectId ? [row.projectId] : [])))];
  const projectById = projectIds.length
    ? new Map(db.select().from(projects).where(inArray(projects.id, projectIds)).all().map(p => [p.id, p]))
    : new Map<string, typeof projects.$inferSelect>();

  const worktreeIds = [...new Set(childRows.flatMap(row => (row.worktreeId ? [row.worktreeId] : [])))];
  const slotById = worktreeIds.length
    ? new Map(db.select().from(worktreeSlots).where(inArray(worktreeSlots.id, worktreeIds)).all().map(s => [s.id, s]))
    : new Map<string, typeof worktreeSlots.$inferSelect>();

  const childRunsAll = db
    .select()
    .from(runs)
    .where(inArray(runs.threadId, childIds))
    .orderBy(runInsertionOrder)
    .all();
  const runsByChild = new Map<string, RunRow[]>();
  for (const run of childRunsAll) {
    const group = runsByChild.get(run.threadId);
    if (group) group.push(run);
    else runsByChild.set(run.threadId, [run]);
  }

  const childUserInputs = db
    .select()
    .from(threadInputs)
    .where(and(inArray(threadInputs.threadId, childIds), eq(threadInputs.sourceKind, "user")))
    .orderBy(asc(threadInputs.position), asc(threadInputs.createdAt), asc(threadInputs.id))
    .all();
  const inputsByChild = new Map<string, (typeof threadInputs.$inferSelect)[]>();
  for (const input of childUserInputs) {
    const group = inputsByChild.get(input.threadId);
    if (group) group.push(input);
    else inputsByChild.set(input.threadId, [input]);
  }

  const delegationIds = rows.map(row => row.id);
  const delegationById = new Map(rows.map(row => [row.id, row]));
  const followUpAuditRows = db
    .select()
    .from(delegationAuditEvents)
    .where(and(inArray(delegationAuditEvents.delegationId, delegationIds), eq(delegationAuditEvents.eventKind, "agent_follow_up")))
    .all();
  const agentFollowUpInputIds = new Set<string>();
  for (const audit of followUpAuditRows) {
    const linked = delegationById.get(audit.delegationId);
    if (linked?.followUpInputId) agentFollowUpInputIds.add(linked.followUpInputId);
    try {
      const parsed = JSON.parse(audit.payloadJson) as { inputId?: unknown };
      if (typeof parsed.inputId === "string" && parsed.inputId) agentFollowUpInputIds.add(parsed.inputId);
    } catch {
      // Ignore malformed legacy audit payloads.
    }
  }

  const adoptionsById = readDelegationAdoptions(db, rows);
  const members: DelegationMemberSummary[] = [];
  const factsByChild = new Map<string, MemberReuseFact>();

  for (const [id, groupRows] of rowsByChild) {
    const child = childById.get(id);
    const childRuns = runsByChild.get(id) ?? [];
    const childInputs = inputsByChild.get(id) ?? [];
    const tasks = groupRows.map(row => toMemberTaskEntry(row, parentRunStatuses, adoptionsById.get(row.id)));

    const projectStatus = child?.projectId ? (projectById.get(child.projectId)?.status ?? null) : null;
    const slot = child?.worktreeId ? slotById.get(child.worktreeId) : undefined;
    const slotMatchesProject = Boolean(child?.projectId && slot && slot.projectId === child.projectId);
    const reuse = computePersistenceReuse(parent, child, parentThreadId, groupRows, projectStatus, slotMatchesProject);
    const member = summarizeMember(parentThreadId, id, child?.title, tasks, reuse, includeTerminal);
    if (!member) continue;
    members.push({ ...member, corrections: buildCorrections(childInputs, childRuns, agentFollowUpInputIds) });
    factsByChild.set(id, resolveMemberFact(id, child, groupRows, childRuns, parentRuntimeMode));
  }

  members.sort(compareMembers);
  return {
    directory: { parentThreadId, members },
    factsByChild,
  };
}

export function readMemberDirectoryProjection(db: SqliteDb, query: MemberDirectoryQuery, currentParentRunId?: string): MemberDirectoryProjection | null {
  return withReadTx(db.$client, () => queryMemberDirectory(db, query, currentParentRunId));
}

export function readMemberDetailProjection(db: SqliteDb, parentThreadId: string, childThreadId: string, currentParentRunId?: string): MemberDetailProjection | null {
  return withReadTx(db.$client, () => {
    const projected = queryMemberDirectory(db, { parentThreadId, childThreadId }, currentParentRunId);
    const member = projected?.directory.members[0];
    const fact = projected?.factsByChild.get(childThreadId);
    if (!member || !fact) return null;

    const childRuns = db
      .select()
      .from(runs)
      .where(eq(runs.threadId, childThreadId))
      .orderBy(runInsertionOrder)
      .all();
    const shared = db.$client.prepare(`SELECT d.id, (${steerExecution}) execution FROM delegations d
      WHERE d.parent_thread_id=? AND d.child_thread_id=? AND d.follow_up_input_id IS NOT NULL`)
      .all(parentThreadId, childThreadId);
    const executions = new Map(shared.map(row => [row.id, row.execution]));
    const runIds = childRuns.map(run => run.id);
    const runAttempts = runIds.length
      ? db.select().from(attempts).where(inArray(attempts.runId, runIds)).orderBy(asc(attempts.dispatchedAt), asc(attempts.id)).all().map(rowToAttempt)
      : [];
    const attemptsByRun = new Map<string, MemberRunAttemptDetail["attempts"][number][]>();
    for (const attempt of runAttempts) {
      const entry = {
        id: attempt.id,
        instanceId: attempt.instanceId,
        dispatch: attempt.dispatch,
        native: attempt.native,
      };
      const list = attemptsByRun.get(attempt.runId);
      if (list) list.push(entry);
      else attemptsByRun.set(attempt.runId, [entry]);
    }

    const detailRuns: MemberRunAttemptDetail[] = childRuns.map(run => ({
      runId: run.id,
      inputId: run.inputId,
      status: run.status,
      createdAt: run.createdAt,
      ...(run.startedAt !== null && { startedAt: run.startedAt }),
      ...(run.finishedAt !== null && { finishedAt: run.finishedAt }),
      attempts: attemptsByRun.get(run.id) ?? [],
    }));

    return {
      detail: {
        member: { ...member, tasks: member.tasks.map(task => {
          const executionRunId = executions.get(task.delegationId);
          return typeof executionRunId === "string" ? { ...task, executionRunId } : task;
        }) },
        runs: detailRuns,
        readable: true,
      },
      fact,
    };
  });
}

export function readMemberCanFollowUpTx(tx: SqliteDb, parentThreadId: string, childThreadId: string): MemberReuseEligibility {
  const parent = tx.select().from(threads).where(eq(threads.id, parentThreadId)).get();
  const child = tx.select().from(threads).where(eq(threads.id, childThreadId)).get();
  const rows = tx
    .select()
    .from(delegations)
    .where(and(eq(delegations.parentThreadId, parentThreadId), eq(delegations.childThreadId, childThreadId)))
    .orderBy(desc(delegations.createdAt), desc(delegations.id))
    .all();
  const projectStatus = child?.projectId
    ? (tx.select({ status: projects.status }).from(projects).where(eq(projects.id, child.projectId)).get()?.status ?? null)
    : null;
  const slot = child?.worktreeId
    ? tx.select({ projectId: worktreeSlots.projectId }).from(worktreeSlots).where(eq(worktreeSlots.id, child.worktreeId)).get()
    : undefined;
  return computePersistenceReuse(parent, child, parentThreadId, rows, projectStatus, Boolean(child?.projectId && slot && slot.projectId === child.projectId));
}
