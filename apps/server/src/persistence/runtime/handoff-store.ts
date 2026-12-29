import { isDeepStrictEqual } from "node:util";
import { and, eq, inArray, isNull } from "drizzle-orm";
import {
  HANDOFF_FAILURES, HandoffError, type HandoffAccess, type HandoffBinding, type HandoffInput,
  type HandoffPosition, type HandoffReceipt, type HandoffReference, type HandoffStore,
} from "../../shared/ports/handoff.ts";
import { type SqliteDb, withReadTx, withWriteTx } from "../sqlite.ts";
import { attempts, runs, conversationDeletions, conversationHandoffs as transfers, conversationMessages as messages } from "./schema.ts";

type Row = typeof transfers.$inferSelect;

function binding(db: SqliteDb, attemptId: string, canRead: HandoffAccess): HandoffBinding {
  const row = db.select({
    threadId: runs.threadId, attemptId: attempts.id, instanceId: attempts.instanceId,
    providerThreadId: attempts.providerThreadId, providerSessionId: attempts.providerSessionId,
  }).from(attempts).innerJoin(runs, eq(attempts.runId, runs.id))
    .leftJoin(conversationDeletions, eq(conversationDeletions.threadId, runs.threadId))
    .where(and(eq(attempts.id, attemptId), isNull(conversationDeletions.threadId))).get();
  if (!row || !canRead(row.threadId, attemptId)) throw new HandoffError("unavailable");
  return row;
}

// The current thread_provider_bindings row can change after this attempt. A rebuilt
// target must not inherit acknowledgments even if a driver recycles its thread id.
function generation(db: SqliteDb, owner: HandoffBinding) {
  return db.select({ id: attempts.id }).from(attempts).innerJoin(runs, eq(runs.id, attempts.runId))
    .where(and(eq(runs.threadId, owner.threadId), eq(attempts.instanceId, owner.instanceId),
      eq(attempts.providerThreadId, owner.providerThreadId), eq(attempts.providerSessionId, owner.providerSessionId)));
}

function scope(db: SqliteDb, source: HandoffBinding, target: HandoffBinding, canRead: HandoffAccess) {
  if (source.threadId !== target.threadId || source.attemptId === target.attemptId) throw new HandoffError("invalid");
  const rows = db.select({
    messageId: messages.id, attemptId: messages.attemptId, orderSeq: messages.orderSeq,
    version: messages.version, integrity: messages.integrity,
  }).from(messages).where(and(eq(messages.threadId, source.threadId),
    inArray(messages.attemptId, generation(db, source)))).orderBy(messages.orderSeq).all();
  for (const attemptId of new Set(rows.map(row => row.attemptId))) {
    if (!canRead(source.threadId, attemptId)) throw new HandoffError("unavailable");
  }
  return new Map(rows.map(row => [row.messageId, row]));
}

type Current = ReturnType<typeof scope>;
function available(current: Current, ref: HandoffReference) {
  const row = current.get(ref.messageId);
  return row?.integrity === "confirmed" && row.attemptId === ref.attemptId &&
    row.orderSeq === ref.orderSeq && row.version === ref.version;
}

function validateResult({ result, failureReason }: HandoffInput | HandoffReceipt) {
  if (result === "failed" ? !failureReason || !HANDOFF_FAILURES.includes(failureReason) : failureReason !== null) {
    throw new HandoffError("invalid");
  }
}

function normalize(input: HandoffInput, current: Current): Row {
  const { id, sourceAttemptId, targetAttemptId, mode, at, result, failureReason } = input;
  validateResult(input);
  const seen = new Set<string>();
  const sources = input.sources.map(({ messageId, version, omitted }) => {
    const row = current.get(messageId);
    if (!row || row.version !== version || (!omitted && row.integrity !== "confirmed")) throw new HandoffError("unavailable");
    if (seen.has(messageId)) throw new HandoffError("invalid");
    seen.add(messageId);
    return { messageId, version, omitted, attemptId: row.attemptId, orderSeq: row.orderSeq };
  }).sort((a, b) => a.orderSeq - b.orderSeq);
  if (!id || !sources.length) throw new HandoffError("invalid");
  return { id, sourceAttemptId, targetAttemptId, mode, at, result, failureReason, sources, receipts: [] };
}

function receiptFor(row: Row, input: HandoffReceipt, target: HandoffBinding, current: Current): HandoffReceipt {
  const { id, handoffId, targetAttemptId, providerSessionId, at, result, failureReason } = input;
  validateResult(input);
  if (!id || targetAttemptId !== target.attemptId || providerSessionId !== target.providerSessionId ||
      (result === "received") !== (input.received.length > 0) || (result === "received" && row.result !== "sent")) {
    throw new HandoffError("invalid");
  }
  const selected = new Set(input.received);
  const received = row.sources.filter(ref => selected.has(ref.messageId) && !ref.omitted && available(current, ref))
    .map(ref => ref.messageId);
  if (received.length !== selected.size) throw new HandoffError("unavailable");
  return { id, handoffId, targetAttemptId, providerSessionId, at, result, failureReason, received };
}

// Calculate the contiguous prefix from committed receipts, never from send order,
// attempt completion or a previously cached watermark.
function position(current: Current, rows: Row[]): HandoffPosition {
  const ordered = new Map<number, { messageId: string; orderSeq: number; version: number }>();
  for (const message of current.values()) ordered.set(message.orderSeq, message);
  const acknowledged = new Set<number>();
  const omitted = new Set<number>();
  const revised = new Set<number>();
  for (const row of rows) {
    const received = new Set(row.receipts.flatMap(receipt => receipt.result === "received" ? receipt.received : []));
    for (const ref of row.sources) {
      if (!ordered.has(ref.orderSeq)) ordered.set(ref.orderSeq, ref);
      if (!available(current, ref)) revised.add(ref.orderSeq);
      else if (ref.omitted) omitted.add(ref.orderSeq);
      else if (received.has(ref.messageId)) acknowledged.add(ref.orderSeq);
    }
  }
  let through: HandoffPosition["through"] = null;
  const gaps: HandoffPosition["gaps"][number][] = [];
  for (const { messageId, orderSeq, version } of [...ordered.values()].sort((a, b) => a.orderSeq - b.orderSeq)) {
    const row = current.get(messageId);
    if (acknowledged.has(orderSeq)) {
      if (!gaps.length) through = { messageId, orderSeq, version };
      continue;
    }
    const reason = !row || row.orderSeq !== orderSeq ? "missing" : row.integrity !== "confirmed" ? "unconfirmed"
      : revised.has(orderSeq) ? "revised" : omitted.has(orderSeq) ? "omitted" : "unacknowledged";
    gaps.push({ messageId, orderSeq, version, reason });
  }
  return { through, gaps };
}

// Source resolution and receipt checks must share the caller’s read snapshot.
export function handoffsForAttempt(db: SqliteDb, targetAttemptId: string, canRead: HandoffAccess) {
  const target = binding(db, targetAttemptId, canRead);
  return db.select().from(transfers).where(eq(transfers.targetAttemptId, targetAttemptId))
    .orderBy(transfers.at, transfers.id).all().map(row => {
      const source = binding(db, row.sourceAttemptId, canRead);
      const current = scope(db, source, target, canRead);
      const unavailable = row.sources.filter(ref => !available(current, ref)).map(ref => ref.messageId);
      return { ...row, source, target, unavailable };
    });
}

export function handoffPosition(db: SqliteDb, sourceAttemptId: string, targetAttemptId: string, canRead: HandoffAccess) {
  const source = binding(db, sourceAttemptId, canRead);
  const target = binding(db, targetAttemptId, canRead);
  const current = scope(db, source, target, canRead);
  const rows = db.select().from(transfers).where(and(
    inArray(transfers.sourceAttemptId, generation(db, source)),
    inArray(transfers.targetAttemptId, generation(db, target)),
  )).all();
  for (const row of rows) {
    if (!canRead(source.threadId, row.sourceAttemptId) || !canRead(target.threadId, row.targetAttemptId)) {
      throw new HandoffError("unavailable");
    }
  }
  return position(current, rows);
}

export function createHandoffStore(db: SqliteDb): HandoffStore {
  return {
    record: (input, canRead) => withWriteTx(db, tx => {
      const source = binding(tx, input.sourceAttemptId, canRead);
      const target = binding(tx, input.targetAttemptId, canRead);
      const row = normalize(input, scope(tx, source, target, canRead));
      const old = tx.select().from(transfers).where(eq(transfers.id, row.id)).get();
      if (old) {
        if (!isDeepStrictEqual({ ...old, receipts: [] }, row)) throw new HandoffError("conflict");
        return "replay" as const;
      }
      tx.insert(transfers).values(row).run();
      return "recorded" as const;
    }),
    receive: (input, canRead) => withWriteTx(db, tx => {
      const row = tx.select().from(transfers).where(eq(transfers.id, input.handoffId)).get();
      if (!row) throw new HandoffError("unavailable");
      const source = binding(tx, row.sourceAttemptId, canRead);
      const target = binding(tx, row.targetAttemptId, canRead);
      const receipt = receiptFor(row, input, target, scope(tx, source, target, canRead));
      const old = row.receipts.find(previous => previous.id === receipt.id);
      if (old) {
        if (!isDeepStrictEqual(old, receipt)) throw new HandoffError("conflict");
        return "replay" as const;
      }
      tx.update(transfers).set({ receipts: [...row.receipts, receipt] }).where(eq(transfers.id, row.id)).run();
      return "recorded" as const;
    }),
    forAttempt: (target, canRead) => withReadTx(db.$client, () => handoffsForAttempt(db, target, canRead)),
    position: (source, target, canRead) => withReadTx(db.$client, () => handoffPosition(db, source, target, canRead)),
  };
}
