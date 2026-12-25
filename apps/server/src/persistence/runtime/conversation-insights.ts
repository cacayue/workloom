import { conversationInsightSampleSchema, type ConversationInsightSample, type ConversationInsightsPage } from "@workloom/contracts";
import type { DatabaseSync, SQLOutputValue } from "node:sqlite";
import type { ConversationInsightsStore, InsightObservation } from "../../shared/ports/conversation-insights.ts";
import { RuntimeError } from "../../shared/runtime-errors.ts";
import { withReadTx } from "../sqlite.ts";

const RETENTION_MS = 30 * 86_400_000;
const THREAD_LIMIT = 1024;
const QUEUE_LIMIT = 256;
const WRITE_BATCH = 16;
type Row = Record<string, SQLOutputValue>;
type Pending = InsightObservation & { receivedAt: number };

function project(row: Row) {
  // Rows were validated and normalized once, at ingestion.
  return { seq: Number(row.seq), sample: JSON.parse(String(row.payload)) as ConversationInsightSample };
}

export function createConversationInsightsStore(db: DatabaseSync): ConversationInsightsStore & { close(): void } {
  const timeout = Number(db.prepare("PRAGMA busy_timeout").get()?.timeout ?? 0);
  const queue: Pending[] = [];
  const missed = new Set<string>();
  let saturated = false;
  let immediate: NodeJS.Immediate | undefined;
  let closed = false;
  const ownsThread = db.prepare("SELECT 1 FROM threads WHERE id=? AND NOT EXISTS (SELECT 1 FROM conversation_deletions WHERE thread_id=threads.id)");
  const ownsBinding = db.prepare("SELECT 1 FROM thread_provider_bindings WHERE thread_id=? AND instance_id=? AND provider_thread_id=?");
  const oldest = db.prepare("SELECT seq,thread_id FROM conversation_insight_samples WHERE received_at<=? ORDER BY received_at LIMIT ?");
  const overflow = db.prepare("SELECT seq,thread_id FROM conversation_insight_samples WHERE thread_id=? ORDER BY seq DESC LIMIT -1 OFFSET ?");
  const remove = db.prepare("DELETE FROM conversation_insight_samples WHERE seq=?");
  const pruneGap = db.prepare(`INSERT INTO conversation_insight_gaps(thread_id, pruned) VALUES(?, 1)
    ON CONFLICT(thread_id) DO UPDATE SET pruned=1`);
  const lossGap = db.prepare(`INSERT INTO conversation_insight_gaps(thread_id, loss)
    SELECT id, 1 FROM threads WHERE id=? AND NOT EXISTS (SELECT 1 FROM conversation_deletions WHERE thread_id=threads.id) ON CONFLICT(thread_id) DO UPDATE SET loss=1`);
  const linkedAttempt = db.prepare(`SELECT 1 FROM attempts a JOIN runs r ON r.id=a.run_id
    WHERE r.thread_id=? AND r.id=? AND a.id=? AND a.dispatch_kind='possiblyDelivered'
    AND a.instance_id=? AND a.provider_thread_id=? AND a.provider_session_id=?`);
  const newestWindow = db.prepare(`SELECT source_seq FROM conversation_insight_samples
    WHERE thread_id=? AND generation=? AND kind='window' ORDER BY source_seq DESC LIMIT 1`);
  const existing = db.prepare("SELECT 1 FROM conversation_insight_samples WHERE thread_id=? AND instance_id=? AND source_key=?");
  const insert = db.prepare(`INSERT INTO conversation_insight_samples
    (thread_id,instance_id,source_key,generation,source_seq,kind,received_at,payload) VALUES(?,?,?,?,?,?,?,?)
    ON CONFLICT(thread_id,instance_id,source_key) DO UPDATE SET
      seq=excluded.seq, source_seq=excluded.source_seq, received_at=excluded.received_at, payload=excluded.payload
    WHERE excluded.kind='usage' AND excluded.generation=conversation_insight_samples.generation
      AND excluded.source_seq > conversation_insight_samples.source_seq`);
  function store({ threadId, instanceId, providerThreadId, sample, receivedAt }: Pending) {
    if (!ownsThread.get(threadId) || Date.parse(sample.at) <= receivedAt - RETENTION_MS) return;
    if (sample.scope === "session" && !ownsBinding.get(threadId, instanceId, providerThreadId)) {
      lossGap.run(threadId);
      return;
    }
    let key: string;
    switch (sample.kind) {
      case "usage":
        if (!linkedAttempt.get(threadId, sample.runId, sample.attemptId, instanceId, providerThreadId, sample.generation)) {
          lossGap.run(threadId);
          return;
        }
        key = JSON.stringify(["usage", sample.attemptId]);
        break;
      case "compaction": {
        const prefix = ["compaction", providerThreadId, sample.eventKey];
        if (sample.phase === "started" && existing.get(threadId, instanceId, JSON.stringify([...prefix, "completed"]))) return;
        key = JSON.stringify([...prefix, sample.phase]);
        break;
      }
      case "window":
        key = JSON.stringify(["window", sample.generation, sample.sourceSeq]);
        if (sample.sourceSeq <= Number(newestWindow.get(threadId, sample.generation)?.source_seq ?? 0)) {
          if (!existing.get(threadId, instanceId, key)) lossGap.run(threadId);
          return;
        }
    }
    insert.run(threadId, instanceId, key, sample.generation, sample.sourceSeq, sample.kind, receivedAt, JSON.stringify(sample));
  }
  function prune(rows: Row[]) {
    for (const row of rows) {
      pruneGap.run(row.thread_id!);
      remove.run(row.seq!);
    }
  }
  function markMissed(threadId: string) {
    if (missed.size < QUEUE_LIMIT) missed.add(threadId);
    else if (!missed.has(threadId)) saturated = true;
  }
  function flush(maintenance: boolean, size = WRITE_BATCH) {
    const batch = queue.splice(0, size);
    const gaps = [...missed].slice(0, size);
    if (!maintenance && !batch.length && !gaps.length) return true;
    // No wait on a competing writer: telemetry must not stall the Host event loop.
    db.exec("PRAGMA busy_timeout=0");
    try {
      db.exec("BEGIN IMMEDIATE");
      for (const observation of batch) store(observation);
      for (const thread of new Set(batch.map(item => item.threadId))) prune(overflow.all(thread, THREAD_LIMIT));
      for (const thread of gaps) lossGap.run(thread);
      if (maintenance) prune(oldest.all(Date.now() - RETENTION_MS, 256));
      db.exec("COMMIT");
      for (const thread of gaps) missed.delete(thread);
      return true;
    } catch {
      if (db.isTransaction) db.exec("ROLLBACK");
      for (const item of batch) markMissed(item.threadId);
      // Retain only loss markers after failure. The maintenance tick retries the markers.
      return false;
    } finally {
      db.exec(`PRAGMA busy_timeout=${timeout}`);
    }
  }
  function schedule() {
    if (closed || immediate) return;
    immediate = setImmediate(() => {
      immediate = undefined;
      if (flush(false) && (queue.length || missed.size)) schedule();
    }).unref();
  }
  const maintenance = setInterval(() => {
    if (flush(true) && (queue.length || missed.size)) schedule();
  }, 30_000).unref();
  const lookup = db.prepare("SELECT project_id FROM threads WHERE id=? AND NOT EXISTS (SELECT 1 FROM conversation_deletions WHERE thread_id=threads.id)");
  const page = db.prepare(`SELECT seq,payload FROM conversation_insight_samples
    WHERE thread_id=? AND seq<? AND received_at>? ORDER BY seq DESC LIMIT ?`);
  const window = db.prepare(`SELECT seq,payload FROM conversation_insight_samples
    WHERE thread_id=? AND kind='window' AND received_at>? ORDER BY seq DESC LIMIT 1`);
  const latestAttempt = db.prepare(`SELECT a.run_id,a.id,a.provider_session_id FROM attempts a JOIN runs r ON r.id=a.run_id
    WHERE r.thread_id=? AND a.dispatch_kind='possiblyDelivered' ORDER BY a.rowid DESC LIMIT 1`);
  const unobserved = db.prepare(`SELECT 1 FROM attempts a JOIN runs r ON r.id=a.run_id
    WHERE r.thread_id=? AND a.dispatch_kind='possiblyDelivered' AND a.dispatched_at>?
    AND (a.native_outcome IS NOT NULL OR a.lost_at IS NOT NULL OR r.finished_at IS NOT NULL)
    AND NOT EXISTS(SELECT 1 FROM conversation_insight_samples s WHERE s.thread_id=r.thread_id AND s.instance_id=a.instance_id
      AND s.source_key=json_array('usage',a.id) AND s.received_at>?) LIMIT 1`);
  const gapFlags = db.prepare("SELECT loss,pruned FROM conversation_insight_gaps WHERE thread_id=?");
  const expired = db.prepare("SELECT 1 FROM conversation_insight_samples WHERE thread_id=? AND received_at<=? LIMIT 1");
  return {
    observe(observation) {
      if (closed) return;
      const result = conversationInsightSampleSchema.safeParse(observation.sample, { reportInput: false });
      if (!result.success || queue.length >= QUEUE_LIMIT) markMissed(observation.threadId);
      else queue.push({ ...observation, sample: result.data, receivedAt: Date.now() });
      schedule();
    },
    read({ threadId, projectId, before, limit = 50 }) {
      return withReadTx(db, (): ConversationInsightsPage => {
        const thread = lookup.get(threadId);
        if (!thread || thread.project_id !== projectId) throw new RuntimeError("Thread:NotFound");
        const cutoff = Date.now() - RETENTION_MS;
        const rows = page.all(threadId, before ?? Number.MAX_SAFE_INTEGER, cutoff, limit + 1);
        const entries = rows.slice(0, limit).map(project);
        const latest = window.get(threadId, cutoff);
        const attempt = latestAttempt.get(threadId);
        const flags = gapFlags.get(threadId);
        const gaps: ConversationInsightsPage["gaps"] = [];
        if (flags?.pruned || expired.get(threadId, cutoff)) gaps.push("retention");
        if (flags?.loss || missed.has(threadId) || saturated) gaps.push("collector_loss");
        if (queue.some(item => item.threadId === threadId)) gaps.push("recording_pending");
        if (unobserved.get(threadId, new Date(cutoff).toISOString(), cutoff)) gaps.push("attempt_unobserved");
        return {
          entries, nextBefore: rows.length > limit ? entries.at(-1)!.seq : null,
          latestWindow: latest ? project(latest) : null,
          latestAttempt: attempt ? { runId: String(attempt.run_id), attemptId: String(attempt.id), generation: String(attempt.provider_session_id) } : null,
          gaps,
        };
      });
    },
    close() {
      closed = true;
      if (immediate) clearImmediate(immediate);
      clearInterval(maintenance);
      if (!flush(false, QUEUE_LIMIT)) flush(false, QUEUE_LIMIT);
    },
  };
}
