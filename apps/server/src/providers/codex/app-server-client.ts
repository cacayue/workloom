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

import { isIncomingNotification, isIncomingRequest, isIncomingResponse, toServerNotification, toServerRequest, type ClientNotificationMethod, type ClientNotificationParamsByMethod, type ClientRequestMethod, type ClientRequestParamsByMethod, type ClientRequestResponsesByMethod, type CodexServerNotification, type CodexServerRequest, type JsonRpcError, type JsonRpcId, type JsonRpcIncomingResponse } from "./protocol.ts";
import { CodexAppServerProtocolError, type CodexAppServerProtocolOperation, isCodexAppServerError,type CodexAppServerError, CodexAppServerProcessExitedError, CodexAppServerRequestError, CodexAppServerSpawnError } from "./errors.ts";

import { makeStderrTail, readProcessTerminationError } from "./_internal/stdio.ts";


// 来源：T3 `_internal/stdio.ts:55-59`、`protocol.ts:22-23`、`CodexAdapterV2.ts:1575`
const MAX_INCOMING_MESSAGE_BYTES = 128 * 1024 * 1024;
const EXIT_STATUS_GRACE: Duration.Input = "250 millis";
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
     * 单行 JSONL 最大字节数 默认 128Mib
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
        error: JsonRpcError
    ) => Effect.Effect<void, CodexAppServerError>;
    readonly respondError: (
        id: JsonRpcId,
        error: JsonRpcError
    ) => Effect.Effect<void, CodexAppServerError>;
}

interface PendingRequest {
    readonly deferred: Deferred.Deferred<unknown, CodexAppServerError>;
    readonly method: string;
}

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

// ============================================================================
// 核心客户端构造：基于 ChildProcessHandle
// 来源：T3 `protocol.ts:161-585`、`client.ts:100-321`
// ============================================================================

// : Effect.Effect<CodexAppServerClient,never,Scope.Scope>
export const makeCodexAppServerClientFromHandle = (
    handle: ChildProcessSpawner.ChildProcessHandle,
    options: Pick<
        CodexAppServerClientOptions,
        "maxIncomingMessageBytes" | "onServerRequest"
    > = {},
) =>
    Effect.gen(function* () {
        const stderrTail = yield* makeStderrTail(handle.stderr);
        const nextId = yield* Ref.make(1);
        const pending = yield* Ref.make(new Map<string, PendingRequest>());
        const terminationHandled = yield* Ref.make(false);
        const terminationError = yield* Ref.make(Option.none<CodexAppServerError>());
        const terminationSignal = yield* Deferred.make<void>();
        const terminationDeferred = yield* Deferred.make<never, CodexAppServerError>();
        const outgoing = yield* Queue.unbounded<string, Cause.Done<void>>();
        const notifications = yield* Queue.unbounded<CodexServerNotification, Cause.Done<void>>();
        const serverRequests = yield* Queue.unbounded<CodexServerRequest, Cause.Done<void>>();
        const maxIncomingMessageBytes = options.maxIncomingMessageBytes ?? MAX_INCOMING_MESSAGE_BYTES;
        const remainder: Array<string> = [];
        let remainderBytes: number = 0;

        const failAllPending = (error: CodexAppServerError): Effect.Effect<void> =>
            Ref.get(pending).pipe(
                Effect.flatMap((current) =>
                    Effect.forEach(
                        [...current.values()],
                        ({ deferred }) => Deferred.fail(deferred, error),
                        { discard: true },
                    )
                ),
                Effect.andThen(Ref.set(pending,new Map())),
            );

        // Ref.modify 保证终止清理仅执行一次（来源：T3 `protocol.ts:208-230`）
        const handleTermination = (
            classify: () => Effect.Effect<CodexAppServerError>
        ): Effect.Effect<void> =>
            Ref.modify(terminationHandled, (handled) => {
                if(handled){
                    return [Effect.void, true] as const;
                }
                return [
                    Effect.gen(function* () {
                        const error = yield* classify();
                        yield* Ref.set(terminationError, Option.some(error));
                        yield* failAllPending(error);
                        yield* Queue.end(outgoing);
                        yield* Queue.end(notifications);
                        yield* Queue.end(serverRequests);
                        yield* Deferred.fail(terminationDeferred,error).pipe(Effect.ignore);
                        yield* Deferred.succeed(terminationSignal, undefined).pipe(Effect.ignore);
                    }),
                    true,
                ] as const;
            }).pipe(Effect.flatten);

        // stdout EOF 或 stdin EPIPE 后最多等 250ms 汇合真实退出码和 stderr（来源：T3 `protocol.ts:235-250`）
        const exitStatusOr = (
            fallback: CodexAppServerError,
            operation: "read-input-stream" | "write-output-stream",
        ): Effect.Effect<CodexAppServerError> =>
            readProcessTerminationError(handle, stderrTail.read).pipe(
                Effect.timeoutOrElse({
                    duration: EXIT_STATUS_GRACE,
                    orElse: () => Effect.succeed(fallback),
                }),
                Effect.catchDefect((cause) =>
                    Effect.succeed(new CodexAppServerProtocolError({ operation,cause })),
                )
            );
        yield* Effect.addFinalizer(() =>
            handleTermination(() =>
                Effect.succeed(
                    new CodexAppServerProcessExitedError({
                        pid: handle.pid
                    })
                )
            )
        )
        const offerOutgoing = (
            message: Record<string, unknown>,
        )  =>
            Effect.gen(function* () {
                const closed = yield* Ref.get(terminationError);
                if (Option.isSome(closed)) {
                    return yield* closed.value;
                }
                const encoded = yield* encodeWireMessage(message);
                const accepted = yield* Queue.offer(outgoing, encoded);
                if (!accepted) {
                    const lastest = yield* Ref.get(terminationError);
                    return yield* Option.getOrElse(
                        lastest,
                        () => new CodexAppServerProtocolError({ operation: "input-stream-ended" }),
                    );
                }
            });

        const removePending = (requestId: string): Effect.Effect<void> =>
            Ref.update(pending, (current) => {
                if (!current.has(requestId)) {
                return current;
                }
                const next = new Map(current);
                next.delete(requestId);
                return next;
            });

        const resolvePending = (
            requestId: string,
            resolve: (entry: PendingRequest) => Effect.Effect<void>,
        ): Effect.Effect<void> =>
            Ref.modify(pending, (current) => {
                const entry = current.get(requestId);
                if (entry === undefined) {
                    return [Effect.void, current] as const;
                }
                const next = new Map(current);
                next.delete(requestId);
                return [resolve(entry), next] as const;
            });

        const respond = (
            id: JsonRpcId,
            result: unknown,
        ) => offerOutgoing({id, result});

        const respondError = (
            id: JsonRpcId,
            error: JsonRpcError,
            ): Effect.Effect<void, CodexAppServerError> =>
            offerOutgoing({ id, error });

        const handleResponse = (response: JsonRpcIncomingResponse) => {
            const requestId = String(response.id);
            if (response.error !== undefined) {
                const rpcError = response.error;
                return resolvePending(requestId, ({ deferred, method }) =>
                    Deferred.fail(
                        deferred,
                        CodexAppServerRequestError.fromJsonRpcError(rpcError, { method, requestId})
                    )
                )
            }
            return resolvePending(requestId, ({ deferred }) =>
                Deferred.succeed(deferred, response.result)
            )
        }

        const handleServerRequest = (request: CodexServerRequest) =>
            Queue.offer(serverRequests, request).pipe(
                Effect.andThen(() => {
                    const handler = options.onServerRequest;
                    if (handler == undefined) {
                        return Effect.void;
                    }
                    return Effect.suspend(() => handler(request)).pipe(
                        Effect.matchEffect({
                            onSuccess: (result) => respond(request.id, result),
                            onFailure: (error) =>
                                respondError(
                                    request.id,
                                    error._tag === "CodexAppServerRequestError"
                                    ? error.toJsonRpcError()
                                    : { code: -32603, message: error.message}
                                )
                        }),
                        Effect.ignore,
                        Effect.forkScoped,
                        Effect.asVoid
                    )
                }),
                Effect.asVoid
            )

            const routeMessage = (message: unknown) =>
                Effect.gen(function* () {
                    if (Option.isSome(yield* Ref.get(terminationError))) {
                        return;
                    }
                    if (isIncomingResponse(message)) {
                        return yield* handleResponse(message);
                    }
                    if (isIncomingNotification(message)) {
                        yield* Queue.offer(notifications, toServerNotification(message));
                        return;
                    }
                    if (isIncomingRequest(message)) {
                        return yield* handleServerRequest(toServerRequest(message));
                    }
                    return yield* new CodexAppServerProtocolError({
                        operation: "route-wire-message"
                    })
                })

            const handleLine = (line: string) =>{
                if (line.trim().length === 0) {
                    return Effect.void;
                }
                return decodeWireMessage(line).pipe(Effect.flatMap(routeMessage));
            };

            // 读 Fiber：跨 chunk 半包/粘包 + 128MB 行上限 + EOF 残余帧 flush（来源：T3 `protocol.ts:454-517`）
            yield* handle.stdout.pipe(
                Stream.onEnd(stderrTail.awaitDrained),
                Stream.interruptWhen(Deferred.await(terminationSignal)),
                Stream.decodeText(),
                Stream.runForEach((chunk) =>
                    Effect.gen(function* () {
                        let start = 0;
                        while (start < chunk.length) {
                            const newLine = chunk.indexOf("\n", start);
                            const fragment = chunk.slice(start, newLine === -1  ? chunk.length: newLine);
                            remainderBytes += Buffer.byteLength(fragment, "utf-8");
                            if (remainderBytes > maxIncomingMessageBytes) {
                                remainder.length = 0;
                                remainderBytes = 0;
                                return yield* new CodexAppServerProtocolError({
                                    operation: "read-input-stream",
                                    cause: new Error(`Incoming message exceeded ${maxIncomingMessageBytes} bytes.`)
                                });
                            }
                            remainder.push(fragment);
                            if (newLine === -1) {
                                break;
                            }
                            const line = remainder.join("").replace(/\r$/, "");
                            remainder.length = 0;
                            remainderBytes = 0;
                            yield* handleLine(line);
                            start = newLine + 1;
                        }
                    })
                ),
                Effect.matchEffect({
                    onFailure: (error) =>
                        handleTermination(() =>
                            exitStatusOr(
                                normalizeError(error, "read-input-stream"),
                                "read-input-stream"
                            )
                        ),
                    onSuccess: () =>
                        Effect.sync(() => {
                            const trailing = remainder.join("").replace(/\r$/, "");
                            remainder.length = 0;
                            remainderBytes = 0;
                            return trailing;
                        }).pipe(
                            Effect.flatMap(handleLine),
                            Effect.matchEffect({
                                onFailure: (error) => handleTermination(() => Effect.succeed(error)),
                                onSuccess: () =>
                                    handleTermination(() =>
                                        exitStatusOr(
                                            new CodexAppServerProtocolError({ operation: "input-stream-ended" }),
                                            "read-input-stream",
                                        ),
                                    ),
                            }),
                        ),
                }),
                Effect.catchCause((cause) =>
                    handleTermination(() =>
                        Effect.succeed(
                            new CodexAppServerProtocolError({
                                operation: "read-input-stream",
                                cause: Cause.squash(cause),
                            })
                        )
                    )
                ),
                Effect.forkScoped,
            );
            // 写 Fiber：outgoing Queue → child stdin，EPIPE 归因到进程退出（来源：T3 `protocol.ts:519-534`、`stdio.ts:25-28`）
            yield* Stream.fromQueue(outgoing).pipe(
                Stream.run(
                    Sink.mapInput(handle.stdin, (chunk: string) => textEncoder.encode(chunk)),
                ),
                Effect.catchCause((cause) =>
                        handleTermination(() =>
                            exitStatusOr(
                                new CodexAppServerProtocolError({
                                    operation: "write-output-stream",
                                    cause: Cause.squash(cause),
                                }),
                                "write-output-stream"
                            )
                        )
                     ),
                Effect.forkScoped
            );

            // 并发 RPC：acquireUseRelease 保证中断/异常后必清理 pending Map（来源：T3 `protocol.ts:536-569`）
            const request: CodexAppServerClient["request"] = (method, ...args) =>
                Effect.gen(function* () {
                    const closed = yield* Ref.get(terminationError);
                    if (Option.isSome(closed)) {
                        return yield* closed.value;
                    }
                    const params = args[0];
                    const requestId = yield* Ref.modify(
                        nextId,
                        (current) => [current, current + 1] as const
                    );
                    const key = String(requestId);
                    const deferred = yield* Deferred.make<unknown, CodexAppServerError>();

                    const rawResult = yield* Effect.acquireUseRelease(
                        Ref.update(pending, (current) => new Map(current).set(key, {
                            deferred, method
                        })),
                        () =>
                            Effect.gen(function* (){
                                yield* offerOutgoing({
                                    id: requestId,
                                    method,
                                    ...(params === undefined ? {} : { params }),
                                });
                                return yield* Deferred.await(deferred);
                            }),
                        () => removePending(key)
                    );

                    return rawResult as ClientRequestResponsesByMethod[typeof method];
                });

            const notify: CodexAppServerClient["notify"] = (method, ...args) => {
                const params = args[0];
                return offerOutgoing({
                    method,
                    ...(params === undefined ? {}: { params}),
                });
            };

            return {
                pid: handle.pid,
                notifications: Stream.fromQueue(notifications),
                serverRequests: Stream.fromQueue(serverRequests),
                awaitTermination: Deferred.await(terminationDeferred),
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
>  =>
    Effect.gen(function* () {
        const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
        const binaryPath = options.binaryPath ?? "codex";
        const useDefaultArgs = options.useDefaultAppServerArgs ?? true;
        const args = useDefaultArgs ?
            ["app-server", "-c", "thread_unload_delay_secs=0", ...(options.args ?? [])]
            : [...(options.args ?? [])];
        const command = ChildProcess.make(
            binaryPath, args,{
                ...(options.cwd === undefined ? {} : { cwd: options.cwd}),
                ...(options.env === undefined ? {} : { env: options.env}),
                ...(options.extendEnv === undefined ? {} : { extendEnv: options.extendEnv}),
                forceKillAfter: options.forceKillAfter ?? DEFAULT_FORCE_KILL_AFTER,
            }
        );

        const handle = yield* spawner.spawn(command).pipe(
            Effect.mapError(
                (cause) => new CodexAppServerSpawnError({
                    command: [binaryPath, ...args].join(" "),
                    cause,
                }),
            ),
        );

        return yield* makeCodexAppServerClientFromHandle(
            handle, {
                ...(options.maxIncomingMessageBytes === undefined ? {}
                    : { maxIncomingMessageBytes: options.maxIncomingMessageBytes}
                ),
                ...(options.onServerRequest === undefined) ? {} : { onServerRequest: options.onServerRequest }
            }
        );
    });
