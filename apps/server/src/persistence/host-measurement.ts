import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { localDuration, measurementPoint, type Point } from "../shared/measurement.ts";
import { createMeasurementWriter } from "./measurement-writer.ts";

type Boundary = Extract<Point, { source: "host" | "persistence" | "runtime" }>;
type Phase = { [K in Boundary["source"]]: Pick<Extract<Boundary, { source: K }>, "source" | "stage"> }[Boundary["source"]];
export type HostMeasurement = ReturnType<typeof createHostMeasurement>;
export const databaseMeasurements = new WeakMap<DatabaseSync, HostMeasurement>();

// A request links transport and nested work. Background work gets its own local identity.
export function createHostMeasurement(directory: string) {
  const writer = createMeasurementWriter(directory, measurementPoint);
  const generation = randomUUID();
  const current = new AsyncLocalStorage<string>();
  const totals = new Map<string, { count: number; elapsedMs: number }>();
  function start(phase: Phase, from = performance.now(), requestId?: string) {
    if (writer.dropIfUnavailable(phase.source, 1)) {
      return () => { writer.dropIfUnavailable(phase.source, 1); };
    }
    requestId ??= current.getStore() ?? randomUUID();
    const first: Point = { ...phase, eventVersion: 1, requestId, generation, spanId: randomUUID(), edge: "start",
      eventId: randomUUID(), monotonicMs: from, receivedAtMs: Date.now() };
    writer.record(first);
    return (to = performance.now()) => {
      const last: Point = { ...first, edge: "end", eventId: randomUUID(), monotonicMs: to, receivedAtMs: Date.now() };
      writer.record(last);
      const interval = localDuration(first, last);
      if (interval.durationMs === undefined) return;
      const key = phase.source + ":" + phase.stage;
      const prior = totals.get(key);
      totals.set(key, { count: (prior?.count ?? 0) + 1, elapsedMs: (prior?.elapsedMs ?? 0) + interval.durationMs });
    };
  }
  return {
    start,
    // Startup points use the same bounded queue; no worker competes with Host recovery.
    hostReady() {
      setImmediate(writer.open).unref();
    },
    committed(from: number, acquired: number, committing: number, done: number, phase?: Phase) {
      if (writer.dropIfUnavailable("persistence", 4)) {
        if (phase) writer.dropIfUnavailable(phase.source, 2);
        return;
      }
      const id = current.getStore() ?? randomUUID();
      start({ source: "persistence", stage: "write_wait" }, from, id)(acquired);
      start({ source: "persistence", stage: "commit" }, committing, id)(done);
      if (phase) start(phase, from, id)(done);
    },
    request: (fn: () => void) => current.run(randomUUID(), fn),
    snapshot: () => ({ ...writer.snapshot(), observed: Object.fromEntries(totals) }),
    stop() {
      current.disable();
      writer.stop();
    },
  };
}
