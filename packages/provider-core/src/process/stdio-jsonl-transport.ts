import { Stream, Sink } from "effect";
import type { ChildProcessSpawner } from "effect/process";
import { Effect, Cause, Ref, Deferred, Option, Queue, Semaphore } from "effect";
const textEncoder = new TextEncoder();

export interface JsonlReader<E, R = never> {
    readonly push: (chunk: string) => Effect.Effect<void, E, R>;
    readonly finish: () => Effect.Effect<void, E, R>;
}

export const makeJsonlReader = <E, R = never>(
    maxBytes: number,
    overflow: () => E,
    handleLine: (line: string) => Effect.Effect<void, E, R>,
): JsonlReader<E, R> => {
    const remainder: Array<string> = [];
    let remainderBytes = 0;

    const takeLine = (): string => {
        const line = remainder.join("").replace(/\r$/, "");
        remainder.length = 0;
        remainderBytes = 0;
        return line;
    };

    const push: JsonlReader<E, R>["push"] = (chunk) =>
        Effect.gen(function* () {
            let start = 0;
            while (start < chunk.length) {
                const newLine = chunk.indexOf("\n", start);
                const fragment = chunk.slice(start, newLine === -1 ? chunk.length : newLine);
                const previous = remainder.at(-1);
                const splitPair = previous && /[\uD800-\uDBFF]$/.test(previous) && /^[\uDC00-\uDFFF]/.test(fragment);
                remainderBytes += textEncoder.encode(fragment).length - (splitPair ? 2 : 0);
                if (remainderBytes > maxBytes) {
                    remainder.length = 0;
                    remainderBytes = 0;
                    return yield* Effect.fail(overflow());
                }
                remainder.push(fragment);
                if (newLine === -1) {
                    break;
                }
                yield* handleLine(takeLine());
                start = newLine + 1;
            }
        });

    const finish: JsonlReader<E, R>["finish"] = () =>
        Effect.sync(takeLine).pipe(Effect.flatMap(handleLine));

    return { push, finish };
};

interface ClientTermination<E> {
    readonly getError: Effect.Effect<Option.Option<E>>;
    readonly signal: Effect.Effect<void>;
    readonly await: Effect.Effect<never, E>;
    readonly terminate: (classify: () => Effect.Effect<E>) => Effect.Effect<void>;
}

export const makeTermination = <E, N, Q, Frame = string>(options: {
    readonly failAllPending: (error: E) => Effect.Effect<void>;
    readonly outgoing: Queue.Queue<Frame, Cause.Done<void>>;
    readonly notifications: Queue.Queue<N, Cause.Done<void>>;
    readonly serverRequests: Queue.Queue<Q, Cause.Done<void>>;
}): Effect.Effect<ClientTermination<E>> =>
    Effect.gen(function* () {
        const lock = yield* Semaphore.make(1);
        const errorRef = yield* Ref.make(Option.none<E>());
        const signal = yield* Deferred.make<void>();
        const deferred = yield* Deferred.make<never, E>();

        const terminate: ClientTermination<E>["terminate"] = (classify) =>
            Semaphore.withPermit(lock, Effect.gen(function* () {
                if (Option.isSome(yield* Ref.get(errorRef))) return;
                const error = yield* classify();
                yield* Effect.uninterruptible(Effect.gen(function* () {
                    yield* Ref.set(errorRef, Option.some(error));
                    yield* options.failAllPending(error);
                    yield* Queue.end(options.outgoing);
                    yield* Queue.end(options.notifications);
                    yield* Queue.end(options.serverRequests);
                    yield* Deferred.fail(deferred, error);
                    yield* Deferred.succeed(signal, undefined);
                }));
            }));

        return {
            getError: Ref.get(errorRef),
            signal: Deferred.await(signal),
            await: Deferred.await(deferred),
            terminate,
        };
    });


export function StdioJsonlTransport<E>(classify: (operation: "input-stream-ended" | "read-input-stream" | "write-output-stream", cause?: unknown) => E) {
  const runStdoutReader = <R>(options: {
      readonly stdout: ChildProcessSpawner.ChildProcessHandle["stdout"];
      readonly awaitStderrDrained: Effect.Effect<void>;
      readonly terminationSignal: Effect.Effect<void>;
      readonly reader: JsonlReader<E, R>;
      readonly onTerminate: (classify: () => Effect.Effect<E>) => Effect.Effect<void>;
      readonly exitStatusOr: (error: E, operation: "read-input-stream" | "write-output-stream") => Effect.Effect<E>;
  }): Effect.Effect<void, never, R> =>
      options.stdout.pipe(
          Stream.onEnd(options.awaitStderrDrained),
          Stream.interruptWhen(options.terminationSignal),
          Stream.decodeText(),
          Stream.runForEach(options.reader.push),
          Effect.matchEffect({
              onFailure: (error) =>
                  options.onTerminate(() =>
                      options.exitStatusOr(
                          classify("read-input-stream", error),
                          "read-input-stream",
                      ),
                  ),
              onSuccess: () =>
                  options.reader.finish().pipe(
                      Effect.matchEffect({
                          onFailure: (error) => options.onTerminate(() => Effect.succeed(error)),
                          onSuccess: () =>
                              options.onTerminate(() =>
                                  options.exitStatusOr(
                                      classify("input-stream-ended"),
                                      "read-input-stream",
                                  ),
                              ),
                      }),
                  ),
          }),
          Effect.catchCause((cause) => Cause.hasInterruptsOnly(cause) ? Effect.interrupt :
              options.onTerminate(() =>
                  Effect.succeed(
                      classify("read-input-stream", Cause.squash(cause)),
                  ),
              ),
          ),
      );

  const runStdinWriter = (options: {
      readonly stdin: ChildProcessSpawner.ChildProcessHandle["stdin"];
      readonly outgoing: Queue.Dequeue<string | { readonly line: string; readonly written: Deferred.Deferred<void> }, Cause.Done<void>>;
      readonly onTerminate: (classify: () => Effect.Effect<E>) => Effect.Effect<void>;
      readonly exitStatusOr: (error: E, operation: "read-input-stream" | "write-output-stream") => Effect.Effect<E>;
  }): Effect.Effect<void> =>
      Stream.fromPull(Effect.sync(() => {
          let previous: Deferred.Deferred<void> | undefined;
          return Effect.gen(function* () {
              // The sink pulls again only after consuming the previous frame.
              if (previous) yield* Deferred.succeed(previous, undefined);
              const frame = yield* Queue.take(options.outgoing);
              previous = typeof frame === "string" ? undefined : frame.written;
              return [typeof frame === "string" ? frame : frame.line] as const;
          });
      })).pipe(
          Stream.run(
              Sink.mapInput(options.stdin, (chunk: string) => textEncoder.encode(chunk)),
          ),
          Effect.catchCause((cause) => Cause.hasInterruptsOnly(cause) ? Effect.interrupt :
              options.onTerminate(() =>
                  options.exitStatusOr(
                      classify("write-output-stream", Cause.squash(cause)),
                      "write-output-stream",
                  ),
              ),
          ),
      );

  return { runStdoutReader, runStdinWriter };
}
