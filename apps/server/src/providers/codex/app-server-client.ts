import type * as Duration from "effect/Duration";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Cause from "effect/Cause";
import * as Queue from "effect/Queue";
import * as Ref from "effect/Ref";
import * as Sink from "effect/Sink";

import { ChildProcess, ChildProcessSpawner } from "effect/process";
import type * as Scope from "effect/Scope";
import * as  Option from "effect/Option";
import * as Stream from "effect/Stream";

import { decodeClientRequestResponse, decodeServerNotification, decodeServerRequest, isIncomingNotification, isIncomingRequest, isIncomingResponse, isObject, type ClientNotificationMethod, type ClientNotificationParamsByMethod, type ClientRequestMethod, type ClientRequestParamsByMethod, type ClientRequestResponsesByMethod, type CodexServerNotification, type CodexServerRequest, type JsonRpcError, type JsonRpcId, type JsonRpcIncomingResponse } from "./protocol.ts";
import { CodexAppServerProtocolError, type CodexAppServerProtocolOperation, isCodexAppServerError,type CodexAppServerError, CodexAppServerProcessExitedError, CodexAppServerRequestError, CodexAppServerSpawnError } from "./errors.ts";

import { EXIT_STATUS_GRACE, makeStderrTail, readProcessTerminationError } from "./_internal/stdio.ts";


// 来源：T3 `_internal/stdio.ts:55-59`、`protocol.ts:22-23`、`CodexAdapterV2.ts:1575`
const MAX_INCOMING_MESSAGE_BYTES = 128 * 1024 * 1024;
const DEFAULT_FORCE_KILL_AFTER: Duration.Input = "2 seconds";

const textEncoder = new TextEncoder();

export interface CodexAppServerClientOptions {
    readonly binaryPath?: string;
    readonly args?: readonly string[];
    readonly useDefaultAppServerArgs?: boolean;
    readonly cwd?: string;
    readonly env?: Readonly<Record<string, string | undefined>>;
    readonly extendEnv?: boolean;
    readonly forceKillAfter?: Duration.Input;
    /**
     * 单行 JSONL 最大字节数，默认 128 MiB
     */
    readonly maxIncomingMessageBytes?: number;
    readonly onServerRequest?: (
        request: CodexServerRequest,
    ) => Effect.Effect<unknown, CodexAppServerError>;
}

export interface CodexAppServerClient {
    readonly pid: number;
    readonly notifications: Stream.Stream<CodexServerNotification>;
    readonly serverRequests: Stream.Stream<CodexServerRequest>;
    readonly awaitTermination: Effect.Effect<never, CodexAppServerError>;
    readonly request: <M extends ClientRequestMethod>(
        method: M,
        ...args: ClientRequestParamsByMethod[M] extends undefined
        ? [params?: undefined]
        : [params: ClientRequestParamsByMethod[M]]
    ) => Effect.Effect<ClientRequestResponsesByMethod[M], CodexAppServerError>;
    readonly notify: <M extends ClientNotificationMethod>(
        method: M,
        ...args: ClientNotificationParamsByMethod[M] extends undefined
        ? [params?: undefined]
        : [params: ClientNotificationParamsByMethod[M]]
    ) => Effect.Effect<void, CodexAppServerError>;
    readonly respond: (
        id: JsonRpcId,
        result: unknown,
    ) => Effect.Effect<void, CodexAppServerError>;
    readonly respondError: (
        id: JsonRpcId,
        error: JsonRpcError
    ) => Effect.Effect<void, CodexAppServerError>;
}

interface PendingRequest {
    readonly deferred: Deferred.Deferred<unknown, CodexAppServerError>;
    readonly method: ClientRequestMethod;
}

interface PendingRequests {
    readonly allocateId: () => Effect.Effect<number>;
    readonly register: (id: string, entry: PendingRequest) => Effect.Effect<void>;
    readonly take: (id: string) => Effect.Effect<PendingRequest | undefined>;
    readonly failAll: (error: CodexAppServerError) => Effect.Effect<void>;
}

const makePendingRequests = (): Effect.Effect<PendingRequests> =>
    Effect.gen(function* () {
        const nextId = yield* Ref.make(1);
        const entries = yield* Ref.make(new Map<string, PendingRequest>());

        const allocateId: PendingRequests["allocateId"] = () =>
            Ref.modify(nextId, (current) => [current, current + 1] as const);

        const register: PendingRequests["register"] = (id, entry) =>
            Ref.update(entries, (current) => new Map(current).set(id, entry));

        const take: PendingRequests["take"] = (id) =>
            Ref.modify(entries, (current) => {
                const entry = current.get(id);
                if (entry === undefined) {
                    return [undefined, current] as const;
                }
                const next = new Map(current);
                next.delete(id);
                return [entry, next] as const;
            });

        const failAll: PendingRequests["failAll"] = (error) =>
            Ref.get(entries).pipe(
                Effect.flatMap((current) =>
                    Effect.forEach(
                        [...current.values()],
                        ({ deferred }) => Deferred.fail(deferred, error),
                        { discard: true },
                    ),
                ),
                Effect.andThen(Ref.set(entries, new Map())),
            );

        return { allocateId, register, take, failAll };
    });

interface JsonlReader<R = never> {
    readonly push: (chunk: string) => Effect.Effect<void, CodexAppServerError, R>;
    readonly finish: () => Effect.Effect<void, CodexAppServerError, R>;
}

const makeJsonlReader = <R = never>(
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

// Ref.modify 保证终止清理仅执行一次（来源：T3 `protocol.ts:208-230`）
const makeTermination = (options: {
    readonly failAllPending: (error: CodexAppServerError) => Effect.Effect<void>;
    readonly outgoing: Queue.Queue<string, Cause.Done<void>>;
    readonly notifications: Queue.Queue<CodexServerNotification, Cause.Done<void>>;
    readonly serverRequests: Queue.Queue<CodexServerRequest, Cause.Done<void>>;
}): Effect.Effect<ClientTermination> =>
    Effect.gen(function* () {
        const handled = yield* Ref.make(false);
        const errorRef = yield* Ref.make(Option.none<CodexAppServerError>());
        const signal = yield* Deferred.make<void>();
        const deferred = yield* Deferred.make<never, CodexAppServerError>();

        const terminate: ClientTermination["terminate"] = (classify) =>
            Ref.modify(handled, (alreadyHandled) => {
                if (alreadyHandled) {
                    return [Effect.void, true] as const;
                }
                return [
                    Effect.gen(function* () {
                        const error = yield* classify();
                        yield* Ref.set(errorRef, Option.some(error));
                        yield* options.failAllPending(error);
                        yield* Queue.end(options.outgoing);
                        yield* Queue.end(options.notifications);
                        yield* Queue.end(options.serverRequests);
                        yield* Deferred.fail(deferred, error).pipe(Effect.ignore);
                        yield* Deferred.succeed(signal, undefined).pipe(Effect.ignore);
                    }),
                    true,
                ] as const;
            }).pipe(Effect.flatten);

        return {
            getError: Ref.get(errorRef),
            signal: Deferred.await(signal),
            await: Deferred.await(deferred),
            terminate,
        };
    });

// stdout EOF 或 stdin EPIPE 后最多等 250ms 汇合真实退出码和 stderr（来源：T3 `protocol.ts:235-250`）
const makeExitStatusOr =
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

const runStdoutReader = <R>(options: {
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
        Effect.catchCause((cause) =>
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

const runStdinWriter = (options: {
    readonly stdin: ChildProcessSpawner.ChildProcessHandle["stdin"];
    readonly outgoing: Queue.Dequeue<string, Cause.Done<void>>;
    readonly onTerminate: (classify: TerminationClassify) => Effect.Effect<void>;
    readonly exitStatusOr: ExitStatusOr;
}): Effect.Effect<void> =>
    Stream.fromQueue(options.outgoing).pipe(
        Stream.run(
            Sink.mapInput(options.stdin, (chunk: string) => textEncoder.encode(chunk)),
        ),
        Effect.catchCause((cause) =>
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

const encodeWireMessage = (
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

const decodeWireMessage = (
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

const makeRequest = (options: {
    readonly pendingRequests: PendingRequests;
    readonly getTerminationError: Effect.Effect<Option.Option<CodexAppServerError>>;
    readonly offerOutgoing: (
        message: Record<string, unknown>,
    ) => Effect.Effect<void, CodexAppServerError>;
}): CodexAppServerClient["request"] =>
    (method, ...args) =>
        Effect.gen(function* () {
            const closed = yield* options.getTerminationError;
            if (Option.isSome(closed)) {
                return yield* closed.value;
            }
            const params = args[0];
            const requestId = yield* options.pendingRequests.allocateId();
            const key = String(requestId);
            const deferred = yield* Deferred.make<unknown, CodexAppServerError>();

            const rawResult = yield* Effect.acquireUseRelease(
                options.pendingRequests.register(key, { deferred, method }),
                () =>
                    Effect.gen(function* () {
                        yield* options.offerOutgoing({
                            id: requestId,
                            method,
                            ...(params === undefined ? {} : { params }),
                        });
                        return yield* Deferred.await(deferred);
                    }),
                () => options.pendingRequests.take(key).pipe(Effect.asVoid),
            );

            return rawResult as ClientRequestResponsesByMethod[typeof method];
        });

// ============================================================================
// 核心客户端构造：基于 ChildProcessHandle
// 来源：T3 `protocol.ts:161-585`、`client.ts:100-321`
// ============================================================================

export const makeCodexAppServerClientFromHandle = (
    handle: ChildProcessSpawner.ChildProcessHandle,
    options: Pick<
        CodexAppServerClientOptions,
        "maxIncomingMessageBytes" | "onServerRequest"
    > = {},
): Effect.Effect<CodexAppServerClient, never, Scope.Scope> =>
    Effect.gen(function* () {
        const stderrTail = yield* makeStderrTail(handle.stderr);
        const pendingRequests = yield* makePendingRequests();
        const outgoing = yield* Queue.unbounded<string, Cause.Done<void>>();
        const notifications = yield* Queue.unbounded<CodexServerNotification, Cause.Done<void>>();
        const serverRequests = yield* Queue.unbounded<CodexServerRequest, Cause.Done<void>>();
        const termination = yield* makeTermination({
            failAllPending: pendingRequests.failAll,
            outgoing,
            notifications,
            serverRequests,
        });
        const exitStatusOr = makeExitStatusOr(handle, stderrTail.read);
        const maxIncomingMessageBytes = options.maxIncomingMessageBytes ?? MAX_INCOMING_MESSAGE_BYTES;

        const offerOutgoing = (
            message: Record<string, unknown>,
        ): Effect.Effect<void, CodexAppServerError> =>
            Effect.gen(function* () {
                const closed = yield* termination.getError;
                if (Option.isSome(closed)) {
                    return yield* closed.value;
                }
                const encoded = yield* encodeWireMessage(message);
                const accepted = yield* Queue.offer(outgoing, encoded);
                if (!accepted) {
                    const latest = yield* termination.getError;
                    return yield* Option.getOrElse(
                        latest,
                        () => new CodexAppServerProtocolError({ operation: "input-stream-ended" }),
                    );
                }
            });

        const respond: CodexAppServerClient["respond"] = (id, result) =>
            offerOutgoing({ id, result });

        const respondError: CodexAppServerClient["respondError"] = (id, error) =>
            offerOutgoing({ id, error });

        const handleResponse = (response: JsonRpcIncomingResponse): Effect.Effect<void> =>
            Effect.gen(function* () {
                const requestId = String(response.id);
                const entry = yield* pendingRequests.take(requestId);
                if (entry === undefined) {
                    return;
                }
                if (response.error !== undefined) {
                    yield* Deferred.fail(
                        entry.deferred,
                        CodexAppServerRequestError.fromJsonRpcError(response.error, {
                            method: entry.method,
                            requestId,
                        }),
                    );
                    return;
                }
                yield* decodeClientRequestResponse(entry.method, response.result, requestId).pipe(
                    Effect.matchEffect({
                        onSuccess: (decoded) =>
                            Deferred.succeed(entry.deferred, decoded).pipe(Effect.asVoid),
                        onFailure: (error) =>
                            Deferred.fail(entry.deferred, error).pipe(Effect.asVoid),
                    }),
                );
            });

        const handleServerRequest = (request: CodexServerRequest) =>
            Effect.gen(function* () {
                yield* Queue.offer(serverRequests, request);
                const handler = options.onServerRequest;
                if (handler === undefined) {
                    return;
                }
                yield* Effect.suspend(() => handler(request)).pipe(
                    Effect.matchEffect({
                        onSuccess: (result) => respond(request.id, result),
                        onFailure: (error) =>
                            respondError(
                                request.id,
                                error._tag === "CodexAppServerRequestError"
                                    ? error.toJsonRpcError()
                                    : { code: -32603, message: error.message },
                            ),
                    }),
                    Effect.ignore,
                    Effect.forkScoped,
                );
            });

        const routeMessage = (message: unknown) =>
            Effect.gen(function* () {
                if (Option.isSome(yield* termination.getError)) {
                    return;
                }
                if (isIncomingResponse(message)) {
                    return yield* handleResponse(message);
                }
                if (isIncomingNotification(message)) {
                    return yield* decodeServerNotification(message).pipe(
                        Effect.matchEffect({
                            onSuccess: (decoded) =>
                                Queue.offer(notifications, decoded).pipe(Effect.asVoid),
                            onFailure: (error) =>
                                Effect.logWarning("Dropped malformed Codex server notification", {
                                    operation: error.operation,
                                    method: error.method,
                                    reason: String(error.cause),
                                }),
                        }),
                    );
                }
                if (isIncomingRequest(message)) {
                    return yield* decodeServerRequest(message).pipe(
                        Effect.matchEffect({
                            onSuccess: handleServerRequest,
                            onFailure: (error) =>
                                Effect.logWarning("Rejected malformed Codex server request", {
                                    operation: error.operation,
                                    method: error.method,
                                    requestId: error.requestId,
                                    reason: String(error.cause),
                                }).pipe(
                                    Effect.andThen(
                                        respondError(message.id, {
                                            code: -32602,
                                            message: `Invalid params for ${message.method}`,
                                        }).pipe(Effect.ignore),
                                    ),
                                ),
                        }),
                    );
                }
                // Frames with `id` and no `method` that omit both `result` and `error` (or carry
                // both) fail `isIncomingResponse` and terminate the transport via `route-wire-message`.
                const requestId =
                    isObject(message) &&
                    (typeof message.id === "string" || typeof message.id === "number")
                        ? String(message.id)
                        : undefined;
                return yield* new CodexAppServerProtocolError({
                    operation: "route-wire-message",
                    ...(requestId === undefined ? {} : { requestId }),
                });
            });

        const handleLine = (line: string) => {
            if (line.trim().length === 0) {
                return Effect.void;
            }
            return decodeWireMessage(line).pipe(Effect.flatMap(routeMessage));
        };
        const jsonlReader = makeJsonlReader(maxIncomingMessageBytes, handleLine);

        yield* Effect.addFinalizer(() =>
            termination.terminate(() =>
                Effect.succeed(
                    new CodexAppServerProcessExitedError({
                        pid: handle.pid,
                    }),
                ),
            ),
        );

        // 读 Fiber：跨 chunk 半包/粘包 + 128MB 行上限 + EOF 残余帧 flush（来源：T3 `protocol.ts:454-517`）
        yield* runStdoutReader({
            stdout: handle.stdout,
            awaitStderrDrained: stderrTail.awaitDrained,
            terminationSignal: termination.signal,
            reader: jsonlReader,
            onTerminate: termination.terminate,
            exitStatusOr,
        }).pipe(Effect.forkScoped);

        // 写 Fiber：outgoing Queue → child stdin，EPIPE 归因到进程退出（来源：T3 `protocol.ts:519-534`、`stdio.ts:25-28`）
        yield* runStdinWriter({
            stdin: handle.stdin,
            outgoing,
            onTerminate: termination.terminate,
            exitStatusOr,
        }).pipe(Effect.forkScoped);

        const request = makeRequest({
            pendingRequests,
            getTerminationError: termination.getError,
            offerOutgoing,
        });

        const notify: CodexAppServerClient["notify"] = (method, ...args) => {
            const params = args[0];
            return offerOutgoing({
                method,
                ...(params === undefined ? {} : { params }),
            });
        };

        return {
            pid: handle.pid,
            notifications: Stream.fromQueue(notifications),
            serverRequests: Stream.fromQueue(serverRequests),
            awaitTermination: termination.await,
            request,
            notify,
            respond,
            respondError,
        } satisfies CodexAppServerClient;
    });

// ============================================================================
// 生产入口：通过 ChildProcessSpawner 拉起 `codex app-server` 并绑定 Scope
// 来源：T3 `CodexAdapterV2.ts:1574-1606, 1772-1817`、`codexLaunchArgs.ts:13-18`
// ============================================================================

export const makeCodexAppServerClient = (
    options: CodexAppServerClientOptions = {},
): Effect.Effect<
    CodexAppServerClient,
    CodexAppServerSpawnError,
    ChildProcessSpawner.ChildProcessSpawner | Scope.Scope
> =>
    Effect.gen(function* () {
        const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
        const binaryPath = options.binaryPath ?? "codex";
        const useDefaultArgs = options.useDefaultAppServerArgs ?? true;
        const args = useDefaultArgs
            ? ["app-server", "-c", "thread_unload_delay_secs=0", ...(options.args ?? [])]
            : [...(options.args ?? [])];
        const command = ChildProcess.make(
            binaryPath,
            args,
            {
                ...(options.cwd === undefined ? {} : { cwd: options.cwd }),
                ...(options.env === undefined ? {} : { env: options.env }),
                ...(options.extendEnv === undefined ? {} : { extendEnv: options.extendEnv }),
                forceKillAfter: options.forceKillAfter ?? DEFAULT_FORCE_KILL_AFTER,
            },
        );

        const handle = yield* spawner.spawn(command).pipe(
            Effect.mapError(
                (cause) =>
                    new CodexAppServerSpawnError({
                        command: [binaryPath, ...args].join(" "),
                        cause,
                    }),
            ),
        );

        return yield* makeCodexAppServerClientFromHandle(handle, options);
    });
