import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { Worker } from "node:worker_threads";
import {
  SESSION_DIAGNOSTIC_MAX_EVENT_BYTES, SESSION_DIAGNOSTIC_SCHEMA_VERSION, sessionDiagnosticEventSchema,
  type SessionDiagnosticBuild, type SessionDiagnosticEvent, type SessionDiagnosticSource, type SessionDiagnosticStreamPoint,
} from "@workloom/contracts";
import { segmentWorker } from "./segment-worker.ts";

const budget = 1024 * 1024;
const preludeMs = 60_000;
const tailMs = 30_000;
const historyLimit = 4096;
const streamLimit = 4096;
type Line = { event: SessionDiagnosticEvent; text: string; bytes: number; priority: boolean };
type Capture = { incidentId: string | undefined; until: number; finished: boolean };

export function createSessionDiagnosticRecorder(options: {
  stateDir: string;
  source: SessionDiagnosticSource;
  build: SessionDiagnosticBuild;
}) {
  const { stateDir, source, build } = options;
  const generation = randomUUID();
  const history: Line[] = [];
  const queue: Line[] = [];
  const captures = new Map<string, Capture>();
  let historyBytes = 0;
  let queueBytes = 0;
  let inFlightBytes = 0;
  let inFlightCount = 0;
  let ordinal = 0;
  let preludeEvicted = 0;
  let dropped = 0;
  let expiredSegments = 0;
  let lastWriteAtMs: number | undefined;
  let worker: Worker | undefined;
  let stopping = false;
  let stopped = false;
  let stopPromise: Promise<void> | undefined;
  let resolveStop: (() => void) | undefined;
  let deadline: NodeJS.Timeout | undefined;

  function status() {
    return { generation, state: stopped ? "stopped" : !worker ? "unavailable" : stopping ? "stopping" : lastWriteAtMs === undefined ? "starting" : "writing",
      dropped, preludeEvicted, expiredSegments, lastWriteAtMs, pendingBytes: queueBytes + inFlightBytes } as const;
  }

  function encode(event: SessionDiagnosticEvent, priority: boolean): Line | undefined {
    const text = JSON.stringify(event) + "\n";
    const bytes = Buffer.byteLength(text);
    if (bytes > SESSION_DIAGNOSTIC_MAX_EVENT_BYTES) { dropped++; return; }
    return { event, text, bytes, priority };
  }

  function pump() {
    if (!worker || inFlightCount) return;
    if (queue.length === 0) {
      if (stopping) worker.postMessage(null);
      return;
    }
    const batch = queue.splice(0, 64);
    inFlightCount = batch.length;
    inFlightBytes = batch.reduce((sum, line) => sum + line.bytes, 0);
    queueBytes -= inFlightBytes;
    worker.postMessage(batch.map(line => line.text));
  }

  function enqueue(line: Line) {
    if (line.priority) {
      while (queueBytes + inFlightBytes + line.bytes > budget) {
        const index = queue.findIndex(item => !item.priority);
        if (index < 0) break;
        queueBytes -= queue.splice(index, 1)[0]!.bytes;
        dropped++;
      }
    }
    if (queueBytes + inFlightBytes + line.bytes > budget) { dropped++; return; }
    queue.push(line);
    queueBytes += line.bytes;
  }

  function event(point: unknown) {
    const parsed = sessionDiagnosticEventSchema.safeParse({
      schemaVersion: SESSION_DIAGNOSTIC_SCHEMA_VERSION, generation, eventId: randomUUID(),
      ordinal: ++ordinal, monotonicMs: performance.now(), utc: new Date().toISOString(), build, point,
    });
    if (!parsed.success || parsed.data.point.source !== source) { dropped++; return; }
    return parsed.data;
  }

  function health(kind: "capture_start" | "capture_checkpoint" | "capture_stop") {
    const data = event(kind === "capture_start" ? { kind, source } : {
      kind, source, dropped, preludeEvicted, expiredSegments, ...(kind === "capture_checkpoint" && lastWriteAtMs !== undefined && { lastWriteAtMs }),
    });
    const line = data && encode(data, true);
    if (line) enqueue(line);
    pump();
  }

  function trim(now: number) {
    while (history[0] && (history[0].event.monotonicMs < now - preludeMs ||
      history.length > historyLimit || historyBytes > budget)) {
      const line = history.shift()!;
      historyBytes -= line.bytes;
      if (line.event.monotonicMs >= now - preludeMs) preludeEvicted++;
    }
    for (const [id, capture] of captures) if (capture.until < now) captures.delete(id);
  }

  // Call with explicit, classified points only. Never pass request/frame/error objects.
  function record(point: SessionDiagnosticStreamPoint, mode: "observe" | "fault" | "finish" | "persist" = "observe") {
    if (stopping) return;
    if (!worker) { dropped++; return; }
    const data = event(point);
    if (!data || !("streamId" in data.point)) return;
    const now = data.monotonicMs;
    trim(now);
    const stream = data.point;
    const active = captures.get(stream.streamId);
    const previous = mode === "fault" && active?.finished ? undefined : active;
    const incidentId = stream.incidentId ?? previous?.incidentId ?? (mode === "fault" ? randomUUID() : undefined);
    if (incidentId !== undefined) stream.incidentId = incidentId;
    const line = encode(data, (mode === "fault" && previous === undefined) || mode === "finish");
    if (!line) return;

    if (mode === "fault" || mode === "finish" || previous || incidentId || mode === "persist") {
      enqueue(line);
      if (mode !== "persist") {
        if (!previous && captures.size >= streamLimit) {
          captures.delete(captures.keys().next().value!);
          dropped++;
        }
        const until = mode === "finish" ? now + tailMs : mode === "fault" || !previous ? now + preludeMs : previous.until;
        captures.set(stream.streamId, { incidentId, until, finished: mode === "finish" || previous?.finished === true });
      }
      if (!previous) {
        // Preserve the fault before admitting less important history. Ordinals
        // capture observed order; physical line order is not the timeline.
        // Linking adds bytes. If the queue fills, retain the observations
        // closest to the fault rather than the oldest part of the prelude.
        for (let i = history.length - 1; i >= 0; i--) {
          const prior = history[i]!;
          if (!("streamId" in prior.event.point) || prior.event.point.streamId !== stream.streamId) continue;
          history.splice(i, 1);
          historyBytes -= prior.bytes;
          if (incidentId !== undefined) prior.event.point.incidentId = incidentId;
          const linked = encode(prior.event, false);
          if (linked) enqueue(linked);
        }
      }
      pump();
    } else {
      history.push(line);
      historyBytes += line.bytes;
      trim(now);
    }
  }

  const checkpoint = setInterval(() => {
    trim(performance.now());
    if (worker) health("capture_checkpoint");
  }, 30_000);
  checkpoint.unref();

  function unavailable() {
    dropped += queue.length + inFlightCount;
    queue.length = 0;
    queueBytes = inFlightBytes = inFlightCount = 0;
    worker = undefined;
    clearInterval(checkpoint);
    clearTimeout(deadline);
    resolveStop?.();
  }

  try {
    worker = new Worker(`(${segmentWorker.toString()})(require)`, {
      eval: true, execArgv: [], workerData: { directory: join(stateDir, "diagnostics", source), generation },
    });
    worker.on("message", (ack: { expiredSegments: number; lastWriteAtMs: number }) => {
      if (!worker) return;
      expiredSegments = ack.expiredSegments;
      lastWriteAtMs = ack.lastWriteAtMs;
      inFlightBytes = inFlightCount = 0;
      pump();
    });
    worker.on("error", unavailable);
    worker.on("exit", code => {
      if (worker && code === 0 && stopping && queue.length === 0 && inFlightCount === 0) stopped = true;
      unavailable();
    });
    worker.unref();
    health("capture_start");
  } catch { unavailable(); }

  function stop() {
    return stopPromise ??= new Promise<void>(resolve => {
      if (!worker) { resolve(); return; }
      stopping = true;
      resolveStop = resolve;
      clearInterval(checkpoint);
      history.length = 0;
      historyBytes = 0;
      captures.clear();
      worker.ref();
      deadline = setTimeout(() => { const current = worker; unavailable(); void current?.terminate(); }, 1000);
      health("capture_stop");
    });
  }
  return { record, status, stop };
}

export type SessionDiagnosticRecorder = ReturnType<typeof createSessionDiagnosticRecorder>;
