import { Worker, parentPort, workerData } from "node:worker_threads";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import type { measurementPoint, Point, CaptureLoss } from "../shared/measurement.ts";

const day = 86_400_000;
const capacity = 64 * 1024 * 1024;

// Only validated identifiers and controlled classifications share the point’s lifetime.
function correlation(point: Point) {
  if (point.source === "desktop") return JSON.stringify({ commandId: point.commandId, threadId: point.threadId, inputId: point.inputId, runId: point.runId, delivery: point.delivery });
  if (point.source !== "runtime" && point.source !== "provider") return null;
  const { commandId, threadId, inputId, runId, attemptId, reason, operation } = point;
  return JSON.stringify({ commandId, threadId, inputId, runId, attemptId, reason, operation });
}

function serve(directory: string) {
  const port = parentPort!;
  const db = new DatabaseSync(join(directory, "measurements.db"));
  const pageSize = Number(db.prepare("PRAGMA page_size").get()?.page_size);
  db.exec(`PRAGMA max_page_count = ${Math.floor(capacity / pageSize)};
    PRAGMA busy_timeout = 250;
    PRAGMA journal_mode = MEMORY;
    PRAGMA secure_delete = ON;`);
  const version = db.prepare("PRAGMA user_version").get()?.user_version;
  if (version === 0) {
    db.exec(`BEGIN;
      CREATE TABLE points (id INTEGER PRIMARY KEY, stored INTEGER NOT NULL, event_version INTEGER NOT NULL, generation TEXT NOT NULL,
        event_id TEXT NOT NULL, request_id TEXT NOT NULL, span_id TEXT NOT NULL, source TEXT NOT NULL,
        stage TEXT NOT NULL, edge TEXT NOT NULL, monotonic_ms REAL NOT NULL, received_ms INTEGER NOT NULL,
        source_ms INTEGER, UNIQUE(generation, event_id));
      CREATE INDEX points_age ON points(stored);
      PRAGMA user_version = 3;
      COMMIT;`);
  }
  if (version === 0 || version === 3) {
    db.exec("BEGIN; ALTER TABLE points ADD COLUMN links TEXT; PRAGMA user_version = 4; COMMIT;");
  } else if (version !== 4) throw new Error("Unsupported measurement version");

  const expire = db.prepare("DELETE FROM points WHERE stored <= ?");
  const insert = db.prepare(`INSERT INTO points(stored,event_version,generation,event_id,request_id,span_id,source,
    stage,edge,monotonic_ms,received_ms,source_ms,links) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(generation,event_id) DO NOTHING`);
  const evict = db.prepare("DELETE FROM points WHERE id IN (SELECT id FROM points ORDER BY id LIMIT 256)");
  function clean() {
    const expired = Number(expire.run(Date.now() - day).changes);
    if (expired) port.postMessage({ expired });
  }
  clean();
  port.postMessage({ ready: true });
  setInterval(() => {
    try {
      clean();
    } catch {
      port.postMessage({ cleanupFailed: true });
    }
  }, 1000).unref();
  function write(batch: Point[]) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const changes = batch.map(p => Number(insert.run(Date.now(), p.eventVersion, p.generation, p.eventId, p.requestId,
        p.spanId, p.source, p.stage, p.edge, p.monotonicMs, p.receivedAtMs, p.sourceAtMs ?? null, correlation(p)).changes));
      db.exec("COMMIT");
      return changes;
    } catch (error) {
      if (db.isTransaction) db.exec("ROLLBACK");
      throw error;
    }
  }

  port.on("message", (batch: Point[]) => {
    try {
      try {
        port.postMessage({ changes: write(batch) });
      } catch (error) {
        // SQLITE_FULL: reclaim the oldest rows once, never retry indefinitely.
        if (!(error instanceof Error && "errcode" in error && error.errcode === 13)) throw error;
        const expired = Number(evict.run().changes);
        if (expired) port.postMessage({ expired });
        port.postMessage({ changes: write(batch) });
      }
    } catch {
      port.postMessage({ changes: batch.map(() => -1) });
    }
  });
}

if (parentPort && workerData?.kind === "isolated-measurements") serve(workerData.directory);

// Only the isolated experiment creates a writer.
export function createMeasurementWriter(directory: string, schema: typeof measurementPoint) {
  const pending: Point[] = [];
  const readers = new Map<() => void, Point>();
  let scheduled: NodeJS.Timeout | undefined;
  let inFlight = 0;
  let duplicates = 0;
  const unconfirmed = new Map<string, number>();
  let stopped = false;
  let ready = false;
  const losses = new Map<string, number>();
  let worker: Worker | undefined;
  let written = 0;
  function count(source: string, reason: CaptureLoss | "invalid_point", n = 1) {
    const key = source + ":" + reason;
    losses.set(key, (losses.get(key) ?? 0) + n);
  }
  function stop() {
    stopped = true;
    const current = worker;
    worker = undefined;
    clearTimeout(scheduled);
    // An in-flight transaction may have committed before its acknowledgement arrived.
    for (const { source } of pending.splice(0, inFlight)) {
      unconfirmed.set(source, (unconfirmed.get(source) ?? 0) + 1);
    }
    inFlight = 0;
    for (const point of pending.splice(0)) count(point.source, "writer_unavailable");
    for (const resume of readers.keys()) resume();
    readers.clear();
    void current?.terminate();
  }
  function flush() {
    scheduled = undefined;
    if (!worker || !ready || inFlight || !pending.length) return;
    inFlight = Math.min(64, pending.length);
    try {
      worker.postMessage(pending.slice(0, inFlight));
    } catch {
      stop();
    }
  }
  function open() {
    if (stopped || worker) return;
    try {
      worker = new Worker(new URL(import.meta.url), {
        execArgv: [],
        workerData: { kind: "isolated-measurements", directory },
      });
      worker.on("error", stop).on("exit", stop);
      worker.on("message", (ack: { expired: number } | { changes: number[] } | { ready: true } | { cleanupFailed: true }) => {
        if (!worker) return;
        if ("cleanupFailed" in ack) return count("storage", "cleanup_failed");
        if ("expired" in ack) return count("storage", "expired", ack.expired);
        if ("ready" in ack) ready = true;
        else {
          const batch = pending.splice(0, inFlight);
          inFlight = 0;
          ack.changes.forEach((n, i) => {
            if (n === 1) written++;
            else if (n === 0) duplicates++;
            else count(batch[i]!.source, "write_failed");
          });
          for (const [resume, point] of readers) {
            if (!batch.includes(point)) continue;
            readers.delete(resume);
            resume();
          }
        }
        flush();
      });
      worker.unref();
    } catch {
      stop();
    }
  }
  return {
    open,
    // The queue is FIFO. Wait only through the last rejection already queued;
    // a failed batch also wakes readers, which use committed evidence only.
    waitForRejections() {
      const point = pending.findLast(p => p.source === "runtime" && p.stage === "rejected");
      if (point) return new Promise<void>(resume => readers.set(resume, point));
    },
    // Avoid allocating identifiers and serializing points after loss of the writer.
    dropIfUnavailable(source: Point["source"], n: number) {
      if (!stopped) return false;
      count(source, "writer_unavailable", n);
      return true;
    },
    record(value: unknown) {
      try {
        const parsed = schema.safeParse(value);
        if (!parsed.success) return count("unknown", "invalid_point");
        const source = parsed.data.source;
        if (stopped) return count(source, "writer_unavailable");
        if (pending.length >= 1024) return count(source, "queue_full");
        pending.push(parsed.data);
        // Batch neighbouring transactions too; slow storage never schedules extra flushes.
        if (ready && !inFlight && !scheduled) {
          scheduled = setTimeout(flush, 12).unref();
        }
      } catch {
        stop();
      }
    },
    snapshot: () => ({ enabled: !!directory, available: !!worker && ready, pending: pending.length,
      written, duplicates, unconfirmed: Object.fromEntries(unconfirmed), losses: Object.fromEntries(losses) }),
    stop,
  };
}
