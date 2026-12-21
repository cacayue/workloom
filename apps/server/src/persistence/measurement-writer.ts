import { Worker, parentPort, workerData } from "node:worker_threads";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { measurementPoint, type CaptureLoss } from "../shared/measurement.ts";

const day = 86_400_000;
const capacity = 64 * 1024 * 1024;

function serve(directory: string) {
  const port = parentPort!;
  const db = new DatabaseSync(join(directory, "measurements.db"));
  const pageSize = Number(db.prepare("PRAGMA page_size").get()?.page_size);
  db.exec(`PRAGMA max_page_count = ${Math.floor(capacity / pageSize)};
    PRAGMA journal_mode = MEMORY;
    PRAGMA secure_delete = ON;`);
  const version = db.prepare("PRAGMA user_version").get()?.user_version;
  if (version === 0) {
    db.exec(`BEGIN;
      CREATE TABLE points (id INTEGER PRIMARY KEY, stored INTEGER NOT NULL, payload TEXT NOT NULL);
      CREATE INDEX points_age ON points(stored);
      PRAGMA user_version = 1;
      COMMIT;`);
  } else if (version !== 1) throw new Error("Unsupported measurement version");

  const expire = db.prepare("DELETE FROM points WHERE stored <= ?");
  const insert = db.prepare("INSERT INTO points(stored, payload) VALUES (?, ?)");
  const evict = db.prepare("DELETE FROM points WHERE id IN (SELECT id FROM points ORDER BY id LIMIT 256)");
  function clean() {
    const expired = Number(expire.run(Date.now() - day).changes);
    if (expired) port.postMessage({ expired });
  }
  clean();
  setInterval(clean, 1000).unref();
  port.on("message", (payload: string) => {
    try {
      try {
        insert.run(Date.now(), payload);
      } catch (error) {
        if (!(error instanceof Error && "errcode" in error && error.errcode === 13)) throw error;
        const expired = Number(evict.run().changes);
        if (expired) port.postMessage({ expired });
        insert.run(Date.now(), payload);
      }
      port.postMessage({ written: true });
    } catch {
      port.postMessage({ written: false });
    }
  });
}

if (parentPort && workerData?.kind === "isolated-measurements") serve(workerData.directory);

// An absent directory disables capture. Only the isolated experiment supplies one.
export function createMeasurementWriter(directory?: string) {
  const pending: string[] = [];
  const losses = new Map<string, number>();
  let worker: Worker | undefined;
  let written = 0;
  function count(source: string, reason: CaptureLoss | "invalid_point", n = 1) {
    const key = source + ":" + reason;
    losses.set(key, (losses.get(key) ?? 0) + n);
  }
  function stop() {
    const current = worker;
    worker = undefined;
    for (const source of pending.splice(0)) count(source, "writer_unavailable");
    void current?.terminate();
  }
  if (directory) {
    try {
      worker = new Worker(new URL(import.meta.url), {
        execArgv: [],
        workerData: { kind: "isolated-measurements", directory },
      });
      worker.on("error", stop).on("exit", stop);
      worker.on("message", (ack: { expired: number } | { written: boolean }) => {
        if ("expired" in ack) return count("storage", "expired", ack.expired);
        const source = pending.shift();
        if (!source) return;
        if (ack.written) written++;
        else count(source, "write_failed");
      });
      worker.unref();
    } catch {
      stop();
    }
  }
  return {
    record(value: unknown) {
      if (!directory) return;
      try {
        const parsed = measurementPoint.safeParse(value);
        if (!parsed.success) return count("unknown", "invalid_point");
        const source = parsed.data.source;
        if (!worker) return count(source, "writer_unavailable");
        if (pending.length >= 1024) return count(source, "queue_full");
        pending.push(source);
        worker.postMessage(JSON.stringify(parsed.data));
      } catch {
        stop();
      }
    },
    snapshot: () => ({ enabled: !!directory, available: !!worker, pending: pending.length,
      written, losses: Object.fromEntries(losses) }),
    stop,
  };
}
