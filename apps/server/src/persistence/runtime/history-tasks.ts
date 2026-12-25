import type { HistoryRound, ThreadInput } from "@workloom/contracts";
import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import type { SqliteDb } from "../sqlite.ts";
import { conversationDeletions, conversationMessages, delegations as tasks, runs } from "./schema.ts";

type Task = HistoryRound["tasks"][number];

// A recovery can rebind the task to a different Run. Its original instruction
// remains the first Run of the child; follow-ups have their own input IDs.
export const runInsertionOrder = sql`${runs}.rowid`;

export function historyTasks(db: SqliteDb, threadId: string, inputs: ThreadInput[], runIds: string[]) {
  const inputIds = inputs.map(input => input.id);
  const notifications = inputs.flatMap(input => input.sourceKind === "delegation_result"
    ? input.delegationResults.map(result => result.delegationId) : []);
  const first = db.select({ id: runs.inputId }).from(runs).where(eq(runs.threadId, threadId))
    .orderBy(runInsertionOrder).limit(1).get();
  const rows = db.select({
    delegationId: tasks.id, handle: tasks.shortHandle, parentRunId: tasks.parentRunId,
    childThreadId: tasks.childThreadId, boundRunId: tasks.boundRunId, boundAttemptId: tasks.boundAttemptId,
    followUpInputId: tasks.followUpInputId,
    resultAccess: sql<Task["resultAccess"]>`case
      when ${tasks.settledAt} is null then 'pending'
      when ${tasks.boundRunId} is null then 'unavailable'
      when exists (select 1 from ${conversationDeletions} d where d.thread_id = ${tasks.childThreadId}) then 'unavailable'
      when ${tasks.resultRefJson} is not null and exists (select 1 from ${conversationMessages} m
        where m.thread_id = ${tasks.childThreadId} and m.attempt_id = ${tasks.boundAttemptId}
        and m.kind = 'answer' and m.integrity = 'confirmed') then 'available'
      else 'unavailable' end`,
  }).from(tasks).where(or(
    and(eq(tasks.parentThreadId, threadId), or(inArray(tasks.parentRunId, runIds), inArray(tasks.id, notifications))),
    and(eq(tasks.childThreadId, threadId), or(inArray(tasks.followUpInputId, inputIds), inArray(tasks.boundRunId, runIds),
      first && inputIds.includes(first.id) ? isNull(tasks.followUpInputId) : undefined)),
  )).all();
  const instruction = new Map<string, { delegationId: string; sourceKind: "delegation" | "delegation_follow_up" }>();
  const byId = new Map<string, Task>();
  for (const { followUpInputId, ...task } of rows) {
    byId.set(task.delegationId, task);
    const id = followUpInputId ?? first?.id;
    if (id && task.childThreadId === threadId) instruction.set(id, {
      delegationId: task.delegationId, sourceKind: followUpInputId ? "delegation_follow_up" : "delegation",
    });
  }
  return { instruction, byId };
}
