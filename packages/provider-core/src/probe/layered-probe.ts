import { Clock, Effect } from "effect";

export class ProbeStageError extends Error {
  readonly exitCode: number | undefined;
  readonly stderrExcerpt: string | undefined;
  readonly stage: string;
  constructor(stage: string, cause: unknown) {
    super(stage + ": " + (cause instanceof Error ? cause.message : String(cause)), { cause });
    this.stage = stage;
    this.exitCode = cause && typeof cause === "object" && "code" in cause && typeof cause.code === "number" ? cause.code : undefined;
    this.stderrExcerpt = cause && typeof cause === "object" && "stderr" in cause && typeof cause.stderr === "string" ? cause.stderr : undefined;
  }
}

type Stage = <A, E, R>(name: string, effect: Effect.Effect<A, E, R>, discovery?: boolean) => Effect.Effect<A, ProbeStageError, R>;

export const DEFAULT_PROBE_BUDGET_MS = 20_000;
export function resolveProbeBudgetMs(raw: string | undefined) {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_PROBE_BUDGET_MS;
}

export function runLayeredProbe<A, E, R>(run: (stage: Stage) => Effect.Effect<A, E, R>, budgetMs = DEFAULT_PROBE_BUDGET_MS) {
  return Effect.gen(function* () {
    const deadline = (yield* Clock.currentTimeMillis) + budgetMs;
    const stage: Stage = (name, effect, discovery) => Effect.gen(function* () {
      const remaining = deadline - (yield* Clock.currentTimeMillis) - (discovery ? 250 : 0);
      if (remaining <= 0) return yield* Effect.fail(new ProbeStageError(name, "deadline exceeded"));
      return yield* effect.pipe(Effect.timeout(remaining), Effect.mapError(cause => cause instanceof ProbeStageError ? cause : new ProbeStageError(name, cause)));
    });
    return yield* run(stage).pipe(Effect.timeoutOrElse({ duration: budgetMs,
      orElse: () => Effect.fail(new ProbeStageError("probe", "deadline exceeded")) }));
  });
}
