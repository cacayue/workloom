import * as Effect from "effect/Effect";
import {
  type CodexAppServerError,
  CodexAppServerProtocolError,
  type CodexAppServerProtocolOperation,
  isCodexAppServerError,
} from "../errors.ts";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Cause from "effect/Cause";
import type { CodexServerNotification, CodexServerRequest } from "../protocol.ts";
import * as Semaphore from "effect/Semaphore";
import * as Ref from "effect/Ref";
import * as Deferred from "effect/Deferred";
import type { ChildProcessSpawner } from "effect/process";
import { readProcessTerminationError, EXIT_STATUS_GRACE } from "./stdio.ts";
import * as Stream from "effect/Stream";
import * as Sink from "effect/Sink";

const textEncoder = new TextEncoder();

interface JsonlReader<R = never> {
    readonly push: (chunk: string) => Effect.Effect<void, CodexAppServerError, R>;
    readonly finish: () => Effect.Effect<void, CodexAppServerError, R>;
}

export const makeJsonlReader = <R = never>(
    maxBytes: number,
    handleLine: (line: string) => Effect.Effect<void, CodexAppServerError, R>,
): JsonlReader<R> => {
    const remainder: Array<string> = [];
    let remainderBytes = 0;

    const takeLine = (): string => {
        const line = remainder.join("").replace(/\r$/, "");
        remainder.length = 0;
        remainderBytes = 0;
        return line;
    };

    const push: JsonlReader<R>["push"] = (chunk) =>
        Effect.gen(function* () {
            let start = 0;
            while (start < chunk.length) {
                const newLine = chunk.indexOf("\n", start);
                const fragment = chunk.slice(start, newLine === -1 ? chunk.length : newLine);
                remainderBytes += Buffer.byteLength(fragment, "utf-8");
                if (remainderBytes > maxBytes) {
                    remainder.length = 0;
                    remainderBytes = 0;
                    return yield* new CodexAppServerProtocolError({
                        operation: "read-input-stream",
                        cause: new Error(`Incoming message exceeded ${maxBytes} bytes.`),
                    });
                }
                remainder.push(fragment);
                if (newLine === -1) {
                    break;
                }
                yield* handleLine(takeLine());
                start = newLine + 1;
            }
        });

    const finish: JsonlReader<R>["finish"] = () =>
        Effect.sync(takeLine).pipe(Effect.flatMap(handleLine));

    return { push, finish };
};

type TerminationClassify = () => Effect.Effect<CodexAppServerError>;

type ExitStatusOr = (
    fallback: CodexAppServerError,
    operation: "read-input-stream" | "write-output-stream",
) => Effect.Effect<CodexAppServerError>;

interface ClientTermination {
    readonly getError: Effect.Effect<Option.Option<CodexAppServerError>>;
    readonly signal: Effect.Effect<void>;
    readonly await: Effect.Effect<never, CodexAppServerError>;
    readonly terminate: (classify: TerminationClassify) => Effect.Effect<void>;
}

export const makeTermination = (options: {
    readonly failAllPending: (error: CodexAppServerError) => Effect.Effect<void>;
    readonly outgoing: Queue.Queue<string, Cause.Done<void>>;
    readonly notifications: Queue.Queue<CodexServerNotification, Cause.Done<void>>;
    readonly serverRequests: Queue.Queue<CodexServerRequest, Cause.Done<void>>;
}): Effect.Effect<ClientTermination> =>
    Effect.gen(function* () {
        const lock = yield* Semaphore.make(1);
        const errorRef = yield* Ref.make(Option.none<CodexAppServerError>());
        const signal = yield* Deferred.make<void>();
        const deferred = yield* Deferred.make<never, CodexAppServerError>();

        const terminate: ClientTermination["terminate"] = (classify) =>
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

// stdout EOF 或 stdin EPIPE 后最多等 250ms 汇合真实退出码和 stderr（来源：T3 `protocol.ts:235-250`）
export const makeExitStatusOr =
    (
        handle: Pick<ChildProcessSpawner.ChildProcessHandle, "exitCode" | "pid">,
        stderrTail: Effect.Effect<string>,
    ): ExitStatusOr =>
    (fallback, operation) =>
        readProcessTerminationError(handle, stderrTail).pipe(
            Effect.timeoutOrElse({
                duration: EXIT_STATUS_GRACE,
                orElse: () => Effect.succeed(fallback),
            }),
            Effect.catchDefect((cause) =>
                Effect.succeed(new CodexAppServerProtocolError({ operation, cause })),
            ),
        );

export const runStdoutReader = <R>(options: {
    readonly stdout: ChildProcessSpawner.ChildProcessHandle["stdout"];
    readonly awaitStderrDrained: Effect.Effect<void>;
    readonly terminationSignal: Effect.Effect<void>;
    readonly reader: JsonlReader<R>;
    readonly onTerminate: (classify: TerminationClassify) => Effect.Effect<void>;
    readonly exitStatusOr: ExitStatusOr;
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
                        normalizeError(error, "read-input-stream"),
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
                                    new CodexAppServerProtocolError({
                                        operation: "input-stream-ended",
                                    }),
                                    "read-input-stream",
                                ),
                            ),
                    }),
                ),
        }),
        Effect.catchCause((cause) => Cause.hasInterruptsOnly(cause) ? Effect.interrupt :
            options.onTerminate(() =>
                Effect.succeed(
                    new CodexAppServerProtocolError({
                        operation: "read-input-stream",
                        cause: Cause.squash(cause),
                    }),
                ),
            ),
        ),
    );

export const runStdinWriter = (options: {
    readonly stdin: ChildProcessSpawner.ChildProcessHandle["stdin"];
    readonly outgoing: Queue.Dequeue<string, Cause.Done<void>>;
    readonly onTerminate: (classify: TerminationClassify) => Effect.Effect<void>;
    readonly exitStatusOr: ExitStatusOr;
}): Effect.Effect<void> =>
    Stream.fromQueue(options.outgoing).pipe(
        Stream.run(
            Sink.mapInput(options.stdin, (chunk: string) => textEncoder.encode(chunk)),
        ),
        Effect.catchCause((cause) => Cause.hasInterruptsOnly(cause) ? Effect.interrupt :
            options.onTerminate(() =>
                options.exitStatusOr(
                    new CodexAppServerProtocolError({
                        operation: "write-output-stream",
                        cause: Cause.squash(cause),
                    }),
                    "write-output-stream",
                ),
            ),
        ),
    );

// ============================================================================
// JSONL 编解码辅助
// 来源：T3 `protocol.ts:107-159`
// ============================================================================
export const encodeWireMessage = (
    message: Record<string, unknown>,
): Effect.Effect<string, CodexAppServerProtocolError> =>
    Effect.try({
        try: () => `${JSON.stringify(message)}\n`,
        catch: (cause) => {
            const method = typeof message.method === "string" ?
                message.method : undefined;
            const requestId = typeof message.id === "string" || typeof message.id === "number"
                ? String(message.id)
                : undefined;
            return new CodexAppServerProtocolError({
                operation: "encode-wire-message",
                ...(method === undefined ? {} : { method }),
                ...(requestId === undefined ? {} : { requestId }),
                cause
            });
        }
    });

export const decodeWireMessage = (
    line: string,
): Effect.Effect<unknown, CodexAppServerProtocolError> =>
    Effect.try({
        try: () => JSON.parse(line) as unknown,
        catch: (cause) =>
            new CodexAppServerProtocolError({
                operation: "decode-wire-message",
                cause
            })
    });

const normalizeError = (
    error: unknown,
    operation: CodexAppServerProtocolOperation,
): CodexAppServerError =>
    isCodexAppServerError(error) ? error : new CodexAppServerProtocolError(
        {
            operation, cause: error
        }
    );
