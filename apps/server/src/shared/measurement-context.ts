import { AsyncLocalStorage } from "node:async_hooks";
import type { Point } from "./measurement.ts";

type Phase = { [K in "runtime" | "provider"]: Pick<Extract<Point, { source: K }>, "source" | "stage"> }["runtime" | "provider"];
type Links = Partial<Record<"threadId" | "commandId" | "inputId" | "runId" | "attemptId" | "reason" | "operation", string | undefined>>;
interface Recorder {
  begin(phase: Phase, links?: Links): (closedBy?: "settled") => void;
  observe(phase: Phase, links?: Links, sourceAtMs?: number): void;
}
const context = new AsyncLocalStorage<Recorder>();
const noop = (_closedBy?: "settled") => {};

export function withMeasurementContext<T>(recorder: Recorder | undefined, fn: () => T): T {
  return recorder ? context.run(recorder, fn) : fn();
}

export function hasMeasurementRecorder() {
  return context.getStore() !== undefined;
}

export function observe(phase: Phase, links?: Links, sourceAtMs?: number) {
  context.getStore()?.observe(phase, links, sourceAtMs);
}

export function begin(phase: Phase, links?: Links) {
  return context.getStore()?.begin(phase, links) ?? noop;
}
const launchLinks = new AsyncLocalStorage<Links>();

export function measureLaunchPhase<T>(stage: "prepare" | "isolate", links: Links, action: () => Promise<T>) {
  if (!hasMeasurementRecorder()) return action();
  return launchLinks.run(links, () => measureRuntime(stage, action));
}

export function measureRuntime<T>(stage: Extract<Phase, { source: "runtime" }>["stage"], action: () => Promise<T>, links = launchLinks.getStore()): Promise<T> {
  const recorder = context.getStore();
  if (!recorder || !links) return action();
  const end = recorder.begin({ source: "runtime", stage }, links);
  try {
    return action().finally(end);
  } catch (error) {
    end();
    throw error;
  }
}

export type { Recorder as MeasurementRecorder };
