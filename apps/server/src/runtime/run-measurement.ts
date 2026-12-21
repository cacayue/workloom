import * as Effect from "effect/Effect";
import type { MeasurementRecorder } from "../shared/measurement-context.ts";
import type { Point } from "../shared/measurement.ts";

type AttemptLinks = { threadId: string; runId: string; attemptId: string };
type Stage = Extract<Point, { source: "runtime" }>["stage"];

// A lease or attempt also holds credentials and model inputs. Never forward it to the writer.
export function attemptLinks({ threadId, runId, attemptId }: AttemptLinks) {
  return { threadId, runId, attemptId };
}

// The scheduler and session pump outlive the HTTP call. Bind their owning Host, not
// the request that happened to wake the queue, and start only when the effect runs.
export function measureRun<A, E, R>(
  recorder: MeasurementRecorder | undefined,
  stage: Stage,
  links: { threadId: string; runId?: string; inputId?: string; attemptId?: string },
  action: Effect.Effect<A, E, R>,
): Effect.Effect<A, E, R> {
  if (!recorder) return action;
  return Effect.suspend(() => {
    const end = recorder.begin({ source: "runtime", stage }, links);
    return action.pipe(Effect.ensuring(Effect.sync(end)));
  });
}

// Keys never leave the active attempt. The persisted span UUID is independent of
// provider tool/request IDs, which need not be opaque or globally unique.
export function measureAttempt(recorder: MeasurementRecorder, links: AttemptLinks) {
  const waits = new Map<string, ReturnType<MeasurementRecorder["begin"]>>();
  let active = false;
  let text = false;
  return {
    activity(at: string) {
      if (active) return;
      active = true;
      recorder.observe({ source: "provider", stage: "activity" }, links, Date.parse(at));
    },
    assistant(at: string, body: string) {
      if (text || !/\S/.test(body)) return;
      text = true;
      // No provider exposes an independent native first-token signal in this contract.
      recorder.observe({ source: "provider", stage: "first_text" }, links, Date.parse(at));
    },
    wait(key: string, stage: "tool" | "approval" | "user_input", done: boolean, at: string) {
      const phase = stage === "tool" ? { source: "provider", stage } as const : { source: "runtime", stage } as const;
      const finish = waits.get(key);
      if (!done) {
        if (!finish) waits.set(key, recorder.begin(phase, links));
      } else if (finish) {
        finish();
        waits.delete(key);
      } else {
        // Some drivers only publish a completed tool. Its start is unknown.
        recorder.observe(phase, links, Date.parse(at));
      }
    },
    backfill() {
      for (const finish of waits.values()) finish("settled");
      waits.clear();
    },
  };
}
