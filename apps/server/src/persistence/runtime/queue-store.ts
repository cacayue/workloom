import { publishThreadState } from "./thread-read-store.ts";
import { canSteerPrompt } from "../../runtime/send-eligibility.ts";
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { and, eq, inArray, isNull, notExists } from "drizzle-orm";
import type { Run, ThreadInput } from "@workloom/contracts";
import type { HostExecutionStore } from "../../runtime/runtime-ports.ts";
import { RuntimeError } from "../../runtime/runtime-errors.ts";
import { type SqliteDb, withWriteTx } from "../sqlite.ts";
import { runs, threads, threadInputs as inputs } from "./schema.ts";
import { appendThreadEvent } from "./thread-events.ts";
import { readWorkspaceBinding } from "./workspace-store.ts";

/** Filter for inputs sitting in the pending queue (not targeting a steer Run and not yet claimed by a Run). */
export function pendingQueuedInput(db: SqliteDb) {
  return and(eq(inputs.status, "queued"), isNull(inputs.targetRunId),
    notExists(db.select().from(runs).where(eq(runs.inputId, inputs.id))));
}

export function createQueueStore(db: SqliteDb): Pick<HostExecutionStore, "nextInput" | "finishPreflight" | "mutateInput" | "finishSteer"> {
  const queued = pendingQueuedInput(db);
  const order = [inputs.position, inputs.createdAt, inputs.id] as const;
  const nextInput = (): ThreadInput | null => {
    const row = db.select({ input: inputs }).from(inputs).innerJoin(threads, eq(inputs.threadId, threads.id))
      .where(and(queued, eq(threads.queueState, "active"), notExists(db.select().from(runs)
        .where(and(eq(runs.threadId, threads.id), inArray(runs.status, ["queued", "running"]))))))
      .orderBy(...order).get()?.input;
    return row ? { id: row.id, threadId: row.threadId, sourceKind: row.sourceKind, continuation: row.continuationJson,
      deliveryMode: row.deliveryMode, status: row.status, position: row.position, prompt: row.prompt,
      selection: row.selectionJson, policy: row.policyJson, attachments: row.attachmentsJson, createdAt: row.createdAt,
      updatedAt: row.updatedAt, targetRunId: row.targetRunId, lastPreflightError: row.lastPreflightErrorJson } : null;
  };
  return {
    nextInput,
    finishPreflight: (head, result, at, pending = false) => withWriteTx(db.$client, () => {
      if (!isDeepStrictEqual(nextInput(), head)) return null;
      const { threadId, prompt } = head;
      const thread = db.select().from(threads).where(eq(threads.id, threadId)).get()!;
      const headRow = db.select({ expectedBindingJson: inputs.expectedBindingJson }).from(inputs).where(eq(inputs.id, head.id)).get();
      const currentBinding = thread.projectId === null
        ? { projectId: null, worktreeId: null }
        : { projectId: thread.projectId, worktreeId: thread.worktreeId };
      if (pending) {
        const { code, message } = new RuntimeError("Runtime:PendingRequestBlocksAction");
        result = { error: { code, message } };
      } else if (
        (headRow?.expectedBindingJson && !isDeepStrictEqual(headRow.expectedBindingJson, currentBinding)) ||
        ("binding" in result && !isDeepStrictEqual(result.binding, readWorkspaceBinding(db, currentBinding)))
      ) {
        const { code, message } = new RuntimeError("Runtime:ThreadBindingChanged");
        result = { error: { code, message } };
      }
      if ("error" in result) {
        db.update(inputs).set({ lastPreflightErrorJson: result.error, updatedAt: at }).where(eq(inputs.id, head.id)).run();
        db.update(threads).set({ queueState: "paused", queuePauseReason: "preflight_failed", updatedAt: at }).where(eq(threads.id, threadId)).run();
        publishThreadState(db, threadId, at);
        return null;
      }
      const run = { id: randomUUID(), inputId: head.id, threadId, firstContext: result.firstContext, status: "queued", createdAt: at } satisfies Run;
      db.insert(runs).values({ ...run, firstContextJson: run.firstContext }).run();
      db.update(inputs).set({ status: "dispatched", targetRunId: run.id, lastPreflightErrorJson: null, updatedAt: at }).where(eq(inputs.id, head.id)).run();
      appendThreadEvent(db, threadId, { kind: "runUpdated", run }, at);
      return { runId: run.id, threadId, prompt, firstContext: run.firstContext };
    }),
    mutateInput: (threadId, id, action, steerRunId, at) => withWriteTx(db.$client, () => {
      const rows = db.select().from(inputs).where(and(queued, eq(inputs.threadId, threadId))).orderBy(...order).all();
      const index = rows.findIndex(r => r.id === id);
      const row = rows[index];
      if (!row) throw new RuntimeError("Runtime:QueueConflict");
      if (action.kind === "edit") {
        const thread = db.select({ projectId: threads.projectId, worktreeId: threads.worktreeId })
          .from(threads).where(eq(threads.id, threadId)).get();
        const expectedBindingJson = thread
          ? (thread.projectId === null ? { projectId: null, worktreeId: null } : { projectId: thread.projectId, worktreeId: thread.worktreeId })
          : null;
        db.update(inputs).set({ prompt: action.prompt, attachmentsJson: action.attachments, selectionJson: action.selection,
          policyJson: action.policy, expectedBindingJson, updatedAt: at }).where(eq(inputs.id, id)).run();
      } else {
        rows.splice(index, 1);
        if (action.kind === "reorder") rows.splice(action.position, 0, row);
        else if (action.kind === "cancel") db.update(inputs).set({ status: "cancelled", updatedAt: at }).where(eq(inputs.id, id)).run();
        else {
          const target = steerRunId && db.select().from(runs)
            .where(and(eq(runs.id, steerRunId), eq(runs.threadId, threadId), eq(runs.status, "running"))).get();
          if (!target || !canSteerPrompt(row.prompt) ||
            (row.selectionJson && row.selectionJson.instanceId !== target.firstContextJson.selection.instanceId) ||
            (row.policyJson?.runtimeMode && row.policyJson.runtimeMode !== target.firstContextJson.policy.runtimeMode) ||
            (row.policyJson?.interactionMode && row.policyJson.interactionMode !== target.firstContextJson.policy.interactionMode))
            throw new RuntimeError("Runtime:SteerUnavailable");
          db.update(inputs).set({ deliveryMode: "steer", targetRunId: steerRunId, position: 0, updatedAt: at }).where(eq(inputs.id, id)).run();
        }
        rows.forEach((entry, position) => {
          if (position !== entry.position) db.update(inputs).set({ position, updatedAt: at }).where(eq(inputs.id, entry.id)).run();
        });
        if (!rows.length) {
          db.update(threads).set({ queueState: "active", queuePauseReason: null, updatedAt: at }).where(eq(threads.id, threadId)).run();
          publishThreadState(db, threadId, at);
        }
      }
      return row.prompt;
    }),
    finishSteer: (id, ok, at) => db.update(inputs).set({ status: ok ? "dispatched" : "cancelled", updatedAt: at }).where(eq(inputs.id, id)).run(),
  };
}
