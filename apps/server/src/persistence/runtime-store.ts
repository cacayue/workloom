import { createHash, randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type {
  Attempt,
  AttemptId,
  ErrorInfo,
  IsoDateTime,
  ModelSelection,
  ProjectId,
  ProviderInstanceId,
  ProviderThreadId,
  Run,
  RunId,
  Thread,
  ThreadId,
  ThreadStatus,
  WorktreeId,
} from "@workloom/contracts";
import type { ProviderRuntimePolicy, ProviderSessionEvent } from "@workloom/provider-core";
import * as Effect from "effect/Effect";
import type { RunExecutionStore } from "../runtime/run-executor.ts";
import { withTransaction } from "./sqlite.ts";

export class PersistenceError extends Error {
  readonly code: string;

  constructor(input: {
    readonly code: string;
    readonly message: string;
    readonly cause?: unknown;
  }) {
    super(input.message, input.cause !== undefined ? { cause: input.cause } : undefined);
    this.name = "PersistenceError";
    this.code = input.code;
  }
}

export interface CreateThreadInput {
  readonly id?: ThreadId;
  readonly title?: string | null;
  readonly projectId?: ProjectId | null;
  readonly worktreeId?: WorktreeId | null;
}

export interface AcceptSendMessageInput {
  readonly scope: string;
  readonly commandId: string;
  readonly threadId: ThreadId;
  readonly prompt: string;
  readonly selection: ModelSelection;
  readonly policy: ProviderRuntimePolicy;
  readonly runId?: RunId;
}

export interface AcceptSendMessageResult {
  readonly runId: RunId;
  readonly created: boolean;
}

export interface PendingDispatchRecord {
  readonly runId: RunId;
  readonly threadId: ThreadId;
  readonly prompt: string;
  readonly selection: ModelSelection;
  readonly policy: ProviderRuntimePolicy;
  readonly createdAt: IsoDateTime;
}

export interface StoredThreadEvent {
  readonly seq: number;
  readonly threadId: ThreadId;
  readonly runId: RunId | null;
  readonly attemptId: AttemptId | null;
  readonly eventType: ProviderSessionEvent["type"];
  readonly event: ProviderSessionEvent;
  readonly createdAt: IsoDateTime;
}

export interface SqliteRuntimeStore extends RunExecutionStore {
  readonly createThread: (input: CreateThreadInput) => Effect.Effect<Thread>;
  readonly getThread: (threadId: ThreadId) => Effect.Effect<Thread | undefined>;
  readonly getThreadProviderBinding: (input: {
    readonly threadId: ThreadId;
    readonly instanceId: ProviderInstanceId;
  }) => Effect.Effect<ProviderThreadId | undefined>;
  readonly acceptSendMessageCommand: (
    input: AcceptSendMessageInput,
  ) => Effect.Effect<AcceptSendMessageResult, PersistenceError>;
  readonly getRun: (runId: RunId) => Effect.Effect<Run | undefined>;
  readonly listRunsByThread: (threadId: ThreadId) => Effect.Effect<ReadonlyArray<Run>>;
  readonly listAttemptsByRun: (runId: RunId) => Effect.Effect<ReadonlyArray<Attempt>>;
  readonly claimPendingDispatches: (
    limit?: number,
  ) => Effect.Effect<ReadonlyArray<PendingDispatchRecord>>;
  readonly markDispatchDone: (runId: RunId) => Effect.Effect<void>;
  readonly listThreadEventsAfter: (input: {
    readonly threadId: ThreadId;
    readonly afterSeq: number;
    readonly limit?: number;
  }) => Effect.Effect<ReadonlyArray<StoredThreadEvent>>;
}

interface ThreadRow {
  readonly id: string;
  readonly project_id: string | null;
  readonly worktree_id: string | null;
  readonly title: string | null;
  readonly status: string;
  readonly created_at: string;
  readonly updated_at: string;
}

interface RunRow {
  readonly id: string;
  readonly thread_id: string;
  readonly status: string;
  readonly created_at: string;
  readonly started_at: string | null;
  readonly finished_at: string | null;
  readonly result_json: string | null;
  readonly error_code: string | null;
  readonly error_message: string | null;
}

interface AttemptRow {
  readonly id: string;
  readonly run_id: string;
  readonly provider_id: string;
  readonly status: string;
  readonly dispatched_at: string;
  readonly started_at: string | null;
  readonly finished_at: string | null;
  readonly provider_thread_id: string | null;
  readonly provider_session_id: string | null;
  readonly provider_turn_id: string | null;
  readonly error_code: string | null;
  readonly error_message: string | null;
}

interface ReceiptRow {
  readonly payload_hash: string;
  readonly run_id: string;
}

interface BindingRow {
  readonly provider_thread_id: string;
}

interface OutboxRow {
  readonly run_id: string;
  readonly thread_id: string;
  readonly prompt: string;
  readonly selection_json: string;
  readonly policy_json: string;
  readonly created_at: string;
}

interface ThreadEventRow {
  readonly seq: number;
  readonly thread_id: string;
  readonly run_id: string | null;
  readonly attempt_id: string | null;
  readonly event_type: string;
  readonly payload_json: string;
  readonly created_at: string;
}

function hashCommandPayload(input: AcceptSendMessageInput): string {
  return createHash("sha256")
    .update(
      JSON.stringify({
        threadId: input.threadId,
        prompt: input.prompt,
        selection: input.selection,
        policy: input.policy,
      }),
    )
    .digest("hex");
}

function rowToErrorInfo(code: string | null, message: string | null): ErrorInfo {
  const safeMessage = message ?? "未知错误";
  return code !== null ? { code, message: safeMessage } : { message: safeMessage };
}

function rowToThread(row: ThreadRow): Thread {
  const base = {
    id: row.id,
    title: row.title,
    status: row.status as ThreadStatus,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  if (row.project_id === null) {
    return { ...base, projectId: null, worktreeId: null };
  }
  return { ...base, projectId: row.project_id, worktreeId: row.worktree_id };
}

function rowToRun(row: RunRow): Run {
  const base = {
    id: row.id,
    threadId: row.thread_id,
    createdAt: row.created_at,
  };

  if (row.status === "queued") {
    return { ...base, status: "queued" };
  }
  if (row.status === "running") {
    return { ...base, status: "running", startedAt: row.started_at ?? row.created_at };
  }
  if (row.status === "succeeded") {
    return {
      ...base,
      status: "succeeded",
      startedAt: row.started_at ?? row.created_at,
      finishedAt: row.finished_at ?? row.created_at,
      result: row.result_json !== null ? (JSON.parse(row.result_json) as unknown) : null,
    };
  }
  if (row.status === "cancelled") {
    return {
      ...base,
      status: "cancelled",
      ...(row.started_at !== null ? { startedAt: row.started_at } : {}),
      finishedAt: row.finished_at ?? row.created_at,
    };
  }
  return {
    ...base,
    status: "failed",
    ...(row.started_at !== null ? { startedAt: row.started_at } : {}),
    finishedAt: row.finished_at ?? row.created_at,
    error: rowToErrorInfo(row.error_code, row.error_message),
  };
}

function rowToAttempt(row: AttemptRow): Attempt {
  const base = {
    id: row.id,
    runId: row.run_id,
    providerId: row.provider_id,
    dispatchedAt: row.dispatched_at,
    ...(row.provider_thread_id !== null ? { providerThreadId: row.provider_thread_id } : {}),
    ...(row.provider_session_id !== null ? { providerSessionId: row.provider_session_id } : {}),
    ...(row.provider_turn_id !== null ? { providerTurnId: row.provider_turn_id } : {}),
  };

  if (row.status === "dispatching") {
    return { ...base, status: "dispatching" };
  }
  if (row.status === "running") {
    return { ...base, status: "running", startedAt: row.started_at ?? row.dispatched_at };
  }
  if (row.status === "succeeded") {
    return {
      ...base,
      status: "succeeded",
      startedAt: row.started_at ?? row.dispatched_at,
      finishedAt: row.finished_at ?? row.dispatched_at,
    };
  }
  if (row.status === "cancelled") {
    return {
      ...base,
      status: "cancelled",
      ...(row.started_at !== null ? { startedAt: row.started_at } : {}),
      finishedAt: row.finished_at ?? row.dispatched_at,
    };
  }
  if (row.status === "unknown") {
    return {
      ...base,
      status: "unknown",
      ...(row.started_at !== null ? { startedAt: row.started_at } : {}),
    };
  }
  return {
    ...base,
    status: "failed",
    ...(row.started_at !== null ? { startedAt: row.started_at } : {}),
    finishedAt: row.finished_at ?? row.dispatched_at,
    error: rowToErrorInfo(row.error_code, row.error_message),
  };
}

export function makeSqliteRuntimeStore(
  db: DatabaseSync,
  options?: { readonly now?: () => IsoDateTime },
): SqliteRuntimeStore {
  const now = options?.now ?? (() => new Date().toISOString());

  const insertThreadStmt = db.prepare(
    `INSERT INTO threads (id, project_id, worktree_id, title, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'active', ?, ?)`,
  );
  const selectThreadStmt = db.prepare("SELECT * FROM threads WHERE id = ?");

  const upsertBindingStmt = db.prepare(
    `INSERT INTO thread_provider_bindings (thread_id, instance_id, provider_thread_id, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(thread_id, instance_id) DO UPDATE SET
       provider_thread_id = excluded.provider_thread_id,
       updated_at = excluded.updated_at`,
  );
  const selectBindingStmt = db.prepare(
    `SELECT provider_thread_id FROM thread_provider_bindings
     WHERE thread_id = ? AND instance_id = ?`,
  );

  const selectReceiptStmt = db.prepare(
    "SELECT payload_hash, run_id FROM command_receipts WHERE scope = ? AND command_id = ?",
  );
  const insertReceiptStmt = db.prepare(
    `INSERT INTO command_receipts (scope, command_id, payload_hash, run_id, created_at)
     VALUES (?, ?, ?, ?, ?)`,
  );
  const insertRunStmt = db.prepare(
    `INSERT INTO runs (id, thread_id, status, created_at)
     VALUES (?, ?, 'queued', ?)`,
  );
  const insertOutboxStmt = db.prepare(
    `INSERT INTO outbox_dispatches
       (run_id, thread_id, prompt, selection_json, policy_json, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'pending', ?, ?)`,
  );

  const insertAttemptStmt = db.prepare(
    `INSERT INTO attempts
       (id, run_id, provider_id, status, dispatched_at, provider_thread_id, provider_session_id, provider_turn_id)
     VALUES (?, ?, ?, 'dispatching', ?, ?, ?, ?)`,
  );

  const updateAttemptRunningStmt = db.prepare(
    `UPDATE attempts
     SET status = 'running',
         started_at = COALESCE(started_at, ?),
         provider_session_id = ?,
         provider_thread_id = ?,
         provider_turn_id = ?
     WHERE id = ? AND status = 'dispatching'`,
  );
  const updateRunRunningStmt = db.prepare(
    `UPDATE runs
     SET status = 'running',
         started_at = COALESCE(started_at, ?)
     WHERE id = ? AND status = 'queued'`,
  );

  const updateAttemptTerminalStmt = db.prepare(
    `UPDATE attempts
     SET status = ?,
         started_at = COALESCE(started_at, ?),
         finished_at = ?,
         provider_thread_id = COALESCE(?, provider_thread_id),
         provider_session_id = COALESCE(?, provider_session_id),
         provider_turn_id = COALESCE(?, provider_turn_id),
         error_code = ?,
         error_message = ?
     WHERE id = ? AND status IN ('dispatching', 'running')`,
  );
  const updateRunTerminalStmt = db.prepare(
    `UPDATE runs
     SET status = ?,
         finished_at = ?,
         error_code = ?,
         error_message = ?
     WHERE id = ? AND status IN ('queued', 'running')`,
  );
  const updateOutboxDoneStmt = db.prepare(
    `UPDATE outbox_dispatches SET status = 'done', updated_at = ? WHERE run_id = ?`,
  );

  const updateRunPrepareFailedStmt = db.prepare(
    `UPDATE runs
     SET status = 'failed',
         finished_at = ?,
         error_code = ?,
         error_message = ?
     WHERE id = ? AND status = 'queued'`,
  );

  const selectRunStmt = db.prepare("SELECT * FROM runs WHERE id = ?");
  const selectRunsByThreadStmt = db.prepare(
    "SELECT * FROM runs WHERE thread_id = ? ORDER BY created_at ASC",
  );
  const selectAttemptsByRunStmt = db.prepare(
    "SELECT * FROM attempts WHERE run_id = ? ORDER BY dispatched_at ASC",
  );

  const selectPendingOutboxStmt = db.prepare(
    `SELECT run_id, thread_id, prompt, selection_json, policy_json, created_at
     FROM outbox_dispatches
     WHERE status = 'pending'
     ORDER BY created_at ASC
     LIMIT ?`,
  );
  const markOutboxClaimedStmt = db.prepare(
    `UPDATE outbox_dispatches SET status = 'claimed', updated_at = ? WHERE run_id = ?`,
  );

  const insertThreadEventStmt = db.prepare(
    `INSERT INTO thread_events (thread_id, run_id, attempt_id, event_type, payload_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );
  const selectThreadEventsAfterStmt = db.prepare(
    `SELECT seq, thread_id, run_id, attempt_id, event_type, payload_json, created_at
     FROM thread_events
     WHERE thread_id = ? AND seq > ?
     ORDER BY seq ASC
     LIMIT ?`,
  );

  return {
    createThread: (input) =>
      Effect.sync(() => {
        const timestamp = now();
        const id = input.id ?? randomUUID();
        const projectId = input.projectId ?? null;
        const worktreeId = projectId === null ? null : (input.worktreeId ?? null);
        const title = input.title ?? null;

        insertThreadStmt.run(id, projectId, worktreeId, title, timestamp, timestamp);
        const row = selectThreadStmt.get(id) as unknown as ThreadRow;
        return rowToThread(row);
      }),

    getThread: (threadId) =>
      Effect.sync(() => {
        const row = selectThreadStmt.get(threadId) as ThreadRow | undefined;
        return row ? rowToThread(row) : undefined;
      }),

    bindThreadProvider: ({ threadId, instanceId, providerThreadId }) =>
      Effect.sync(() => {
        upsertBindingStmt.run(threadId, instanceId, providerThreadId, now());
      }),

    getThreadProviderBinding: ({ threadId, instanceId }) =>
      Effect.sync(() => {
        const row = selectBindingStmt.get(threadId, instanceId) as BindingRow | undefined;
        return row?.provider_thread_id;
      }),

    acceptSendMessageCommand: (input) =>
      Effect.try({
        try: () => {
          const payloadHash = hashCommandPayload(input);
          return withTransaction(db, () => {
            const existing = selectReceiptStmt.get(
              input.scope,
              input.commandId,
            ) as ReceiptRow | undefined;

            if (existing) {
              if (existing.payload_hash !== payloadHash) {
                throw new PersistenceError({
                  code: "Runtime:CommandConflict",
                  message: `命令 ${input.commandId} 已被不同载荷使用`,
                });
              }
              return { runId: existing.run_id, created: false };
            }

            const threadRow = selectThreadStmt.get(input.threadId) as ThreadRow | undefined;
            if (!threadRow) {
              throw new PersistenceError({
                code: "Runtime:ThreadNotFound",
                message: `未找到 Thread ${input.threadId}`,
              });
            }

            const timestamp = now();
            const runId = input.runId ?? randomUUID();
            insertRunStmt.run(runId, input.threadId, timestamp);
            insertReceiptStmt.run(input.scope, input.commandId, payloadHash, runId, timestamp);
            insertOutboxStmt.run(
              runId,
              input.threadId,
              input.prompt,
              JSON.stringify(input.selection),
              JSON.stringify(input.policy),
              timestamp,
              timestamp,
            );
            return { runId, created: true };
          });
        },
        catch: (error) =>
          error instanceof PersistenceError
            ? error
            : new PersistenceError({
                code: "Persistence:AcceptFailed",
                message: error instanceof Error ? error.message : String(error),
                cause: error,
              }),
      }),

    recordAttemptDispatching: ({ attempt }) =>
      Effect.sync(() => {
        insertAttemptStmt.run(
          attempt.id,
          attempt.runId,
          attempt.providerId,
          attempt.dispatchedAt,
          attempt.providerThreadId ?? null,
          attempt.providerSessionId ?? null,
          attempt.providerTurnId ?? null,
        );
      }),

    markAttemptRunning: ({
      runId,
      attemptId,
      providerSessionId,
      providerThreadId,
      providerTurnId,
      startedAt,
    }) =>
      Effect.sync(() => {
        withTransaction(db, () => {
          updateAttemptRunningStmt.run(
            startedAt,
            providerSessionId,
            providerThreadId,
            providerTurnId,
            attemptId,
          );
          updateRunRunningStmt.run(startedAt, runId);
        });
      }),

    markAttemptTerminal: ({ runId, attemptId, attempt, runStatus, finishedAt, error }) =>
      Effect.sync(() => {
        const attemptStartedAt = "startedAt" in attempt ? (attempt.startedAt ?? null) : null;
        const attemptFinishedAt = "finishedAt" in attempt ? attempt.finishedAt : null;
        const attemptError = attempt.status === "failed" ? attempt.error : undefined;

        withTransaction(db, () => {
          updateAttemptTerminalStmt.run(
            attempt.status,
            attemptStartedAt,
            attemptFinishedAt,
            attempt.providerThreadId ?? null,
            attempt.providerSessionId ?? null,
            attempt.providerTurnId ?? null,
            attemptError?.code ?? null,
            attemptError?.message ?? null,
            attemptId,
          );
          updateRunTerminalStmt.run(
            runStatus,
            finishedAt,
            error?.code ?? null,
            error?.message ?? null,
            runId,
          );
          updateOutboxDoneStmt.run(finishedAt, runId);
        });
      }),

    markRunPrepareFailed: ({ runId, finishedAt, error }) =>
      Effect.sync(() => {
        withTransaction(db, () => {
          updateRunPrepareFailedStmt.run(finishedAt, error.code ?? null, error.message, runId);
          updateOutboxDoneStmt.run(finishedAt, runId);
        });
      }),

    onSessionEvent: ({ threadId, runId, attemptId, event }) =>
      Effect.sync(() => {
        insertThreadEventStmt.run(
          threadId,
          runId ?? null,
          attemptId ?? null,
          event.type,
          JSON.stringify(event),
          event.at,
        );
      }),

    getRun: (runId) =>
      Effect.sync(() => {
        const row = selectRunStmt.get(runId) as RunRow | undefined;
        return row ? rowToRun(row) : undefined;
      }),

    listRunsByThread: (threadId) =>
      Effect.sync(() => {
        const rows = selectRunsByThreadStmt.all(threadId) as unknown as ReadonlyArray<RunRow>;
        return rows.map(rowToRun);
      }),

    listAttemptsByRun: (runId) =>
      Effect.sync(() => {
        const rows = selectAttemptsByRunStmt.all(runId) as unknown as ReadonlyArray<AttemptRow>;
        return rows.map(rowToAttempt);
      }),

    claimPendingDispatches: (limit = 16) =>
      Effect.sync(() =>
        withTransaction(db, () => {
          const rows = selectPendingOutboxStmt.all(limit) as unknown as ReadonlyArray<OutboxRow>;
          const timestamp = now();
          for (const row of rows) {
            markOutboxClaimedStmt.run(timestamp, row.run_id);
          }
          return rows.map(
            (row): PendingDispatchRecord => ({
              runId: row.run_id,
              threadId: row.thread_id,
              prompt: row.prompt,
              selection: JSON.parse(row.selection_json) as ModelSelection,
              policy: JSON.parse(row.policy_json) as ProviderRuntimePolicy,
              createdAt: row.created_at,
            }),
          );
        }),
      ),

    markDispatchDone: (runId) =>
      Effect.sync(() => {
        updateOutboxDoneStmt.run(now(), runId);
      }),

    listThreadEventsAfter: ({ threadId, afterSeq, limit = 200 }) =>
      Effect.sync(() => {
        const rows = selectThreadEventsAfterStmt.all(
          threadId,
          afterSeq,
          limit,
        ) as unknown as ReadonlyArray<ThreadEventRow>;
        return rows.map(
          (row): StoredThreadEvent => ({
            seq: row.seq,
            threadId: row.thread_id,
            runId: row.run_id,
            attemptId: row.attempt_id,
            eventType: row.event_type as ProviderSessionEvent["type"],
            event: JSON.parse(row.payload_json) as ProviderSessionEvent,
            createdAt: row.created_at,
          }),
        );
      }),
  };
}
