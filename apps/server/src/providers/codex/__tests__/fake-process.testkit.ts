import type * as Cause from "effect/Cause";
import * as Deferred from "effect/Deferred";
import type * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import type * as PlatformError from "effect/PlatformError";
import * as Queue from "effect/Queue";
import type * as Scope from "effect/Scope";
import * as Sink from "effect/Sink";
import * as Stream from "effect/Stream";
import { ChildProcessSpawner } from "effect/process";
import { TestClock } from "effect/testing";

const textEncoder = new TextEncoder();

export interface OutgoingJsonRpcFrame {
  readonly id?: unknown;
  readonly method?: string;
  readonly params?: unknown;
  readonly result?: unknown;
  readonly error?: unknown;
}

export interface InMemoryProcessHandleOptions {
  readonly stdin?: ChildProcessSpawner.ChildProcessHandle["stdin"];
  readonly stdout?: ChildProcessSpawner.ChildProcessHandle["stdout"];
  readonly stderr?: ChildProcessSpawner.ChildProcessHandle["stderr"];
  readonly exitCode?: ChildProcessSpawner.ChildProcessHandle["exitCode"];
  readonly kill?: ChildProcessSpawner.ChildProcessHandle["kill"];
  // The frame is already observable when the hook runs, even if the fake peer delays its reply.
  readonly onOutgoing?: (
    frame: OutgoingJsonRpcFrame,
    index: number,
    sendJsonl: InMemoryProcessHandle["sendJsonl"],
  ) => Effect.Effect<void, PlatformError.PlatformError>;
}

export interface InMemoryProcessHandle {
  readonly handle: ChildProcessSpawner.ChildProcessHandle;
  readonly outgoing: Queue.Queue<OutgoingJsonRpcFrame>;
  readonly sendJsonl: (message: unknown) => Effect.Effect<boolean, Cause.Done<void>>;
  readonly sendRaw: (chunk: string | Uint8Array) => Effect.Effect<boolean, Cause.Done<void>>;
  readonly endInput: Effect.Effect<void>;
  readonly exitWith: (code: number) => Effect.Effect<void>;
  readonly failExit: (error: PlatformError.PlatformError) => Effect.Effect<void>;
}

export const makeInMemoryProcessHandle = (
  options: InMemoryProcessHandleOptions = {},
): Effect.Effect<InMemoryProcessHandle, never, Scope.Scope> =>
  Effect.gen(function* () {
    const input = yield* Queue.unbounded<Uint8Array, Cause.Done<void>>();
    const outgoing = yield* Queue.unbounded<OutgoingJsonRpcFrame>();
    const exitDeferred = yield* Deferred.make<
      ChildProcessSpawner.ExitCode,
      PlatformError.PlatformError
    >();
    const textDecoder = new TextDecoder();
    let remainder = "";
    let outgoingIndex = 0;

    const sendRaw: InMemoryProcessHandle["sendRaw"] = (chunk) =>
      Queue.offer(input, typeof chunk === "string" ? textEncoder.encode(chunk) : chunk);

    const sendJsonl: InMemoryProcessHandle["sendJsonl"] = (message) =>
      sendRaw(`${JSON.stringify(message)}\n`);

    const defaultStdin: ChildProcessSpawner.ChildProcessHandle["stdin"] = Sink.forEach(
      (chunk: Uint8Array) =>
        Effect.sync(() => {
          remainder += textDecoder.decode(chunk, { stream: true });
          const lines = remainder.split("\n");
          remainder = lines.pop() ?? "";
          return lines;
        }).pipe(
          Effect.flatMap((lines) =>
            Effect.forEach(
              lines,
              (line) => {
                const trimmed = line.trim();
                if (trimmed.length === 0) {
                  return Effect.void;
                }
                const frame = JSON.parse(trimmed) as OutgoingJsonRpcFrame;
                const index = outgoingIndex++;
                return Queue.offer(outgoing, frame).pipe(
                  Effect.andThen(() => options.onOutgoing?.(frame, index, sendJsonl) ?? Effect.void),
                );
              },
              { discard: true },
            ),
          ),
        ),
    );

    const exitWith = (code: number) =>
      Deferred.succeed(exitDeferred, ChildProcessSpawner.ExitCode(code)).pipe(Effect.asVoid);

    const handle = ChildProcessSpawner.makeHandle({
      pid: ChildProcessSpawner.ProcessId(4242),
      exitCode: options.exitCode ?? Deferred.await(exitDeferred),
      isRunning: Effect.map(Deferred.isDone(exitDeferred), (done) => !done),
      kill: options.kill ?? (() => exitWith(0)),
      stdin: options.stdin ?? defaultStdin,
      stdout: options.stdout ?? Stream.fromQueue(input),
      stderr: options.stderr ?? Stream.empty,
      all: Stream.empty,
      getInputFd: () => Sink.drain,
      getOutputFd: () => Stream.empty,
      unref: Effect.succeed(Effect.void),
    });

    yield* Effect.addFinalizer(() => exitWith(0));

    return {
      handle,
      outgoing,
      sendJsonl,
      sendRaw,
      endInput: Queue.end(input).pipe(Effect.asVoid),
      exitWith,
      failExit: (error) => Deferred.fail(exitDeferred, error).pipe(Effect.asVoid),
    };
  });

export const withTimeout = <A, E, R>(
  effect: Effect.Effect<A, E, R>,
  label: string,
  duration: Duration.Input = "2 seconds",
): Effect.Effect<A, E, R> =>
  effect.pipe(
    Effect.timeoutOrElse({
      duration,
      orElse: () => Effect.die(new Error(`Timed out waiting for: ${label}`)),
    }),
  );

export const withLiveTimeout = <A, E, R>(
  effect: Effect.Effect<A, E, R>,
  label: string,
  duration: Duration.Input = "2 seconds",
): Effect.Effect<A, E, R> => withTimeout(effect, label, duration).pipe(TestClock.withLive);
