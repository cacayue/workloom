import { Effect, Fiber, Ref, Stream } from "effect";
import type { Scope, Duration } from "effect";
import type { ChildProcessSpawner } from "effect/process";
const STDERR_TAIL_MAX_CHARS = 8_192;
export const EXIT_STATUS_GRACE: Duration.Input = "250 millis";

function appendStderrTail(current: string, chunk: string): string {
  const next = `${current}${chunk}`;
  return next.length <= STDERR_TAIL_MAX_CHARS ? next : next.slice(-STDERR_TAIL_MAX_CHARS);
}

export const makeStderrTail = (
  stderr: ChildProcessSpawner.ChildProcessHandle["stderr"],
): Effect.Effect<
  {
    readonly read: Effect.Effect<string>;
    readonly awaitDrained: Effect.Effect<void>;
  },
  never,
  Scope.Scope
> =>
  Effect.gen(function* () {
    const tail = yield* Ref.make("");
    const drainFiber = yield* stderr.pipe(
      Stream.decodeText(),
      Stream.runForEach((chunk) =>
        Ref.update(tail, (current) => appendStderrTail(current, chunk)),
      ),
      Effect.ignore,
      Effect.forkScoped,
    );
    return {
      read: Ref.get(tail),
      awaitDrained: Fiber.join(drainFiber).pipe(
        Effect.timeout(EXIT_STATUS_GRACE),
        Effect.ignore,
      ),
    };
  });

