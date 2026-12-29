import { makeTermination, makeRpcRequestTable, makeJsonlReader, makeStderrTail } from "@workloom/provider-core";
import type * as Duration from "effect/Duration";
import {
  type CodexServerRequest,
  type CodexServerNotification,
  type ClientRequestMethod,
  type ClientRequestParamsByMethod,
  type ClientRequestResponsesByMethod,
  type ClientNotificationMethod,
  type ClientNotificationParamsByMethod,
  type JsonRpcId,
  type JsonRpcError,
  isIncomingResponse,
  isIncomingNotification,
  decodeServerNotification,
  isIncomingRequest,
  decodeServerRequest,
  isObject,
} from "./protocol.ts";
import * as Effect from "effect/Effect";
import {
  type CodexAppServerError,
  CodexAppServerProtocolError,
  CodexAppServerProcessExitedError,
  CodexAppServerSpawnError,
} from "./errors.ts";
import * as Stream from "effect/Stream";
import { ChildProcessSpawner, ChildProcess } from "effect/process";
import type * as Scope from "effect/Scope";
import { makeRequest, handleResponse, type PendingRequests } from "./_internal/rpc-requests.ts";
import * as Deferred from "effect/Deferred";
import * as Queue from "effect/Queue";
import type * as Cause from "effect/Cause";
import {
  makeExitStatusOr,
  encodeWireMessage,
  decodeWireMessage,
  runStdoutReader,
  runStdinWriter,
} from "./_internal/stdio-transport.ts";
import * as Option from "effect/Option";

// 来源：T3 `_internal/stdio.ts:55-59`、`protocol.ts:22-23`、`CodexAdapterV2.ts:1575`
const MAX_INCOMING_MESSAGE_BYTES = 128 * 1024 * 1024;

const DEFAULT_FORCE_KILL_AFTER: Duration.Input = "2 seconds";

export interface CodexAppServerClientOptions {
    readonly binaryPath?: string;
    readonly args?: readonly string[];
    readonly useDefaultAppServerArgs?: boolean;
    readonly cwd?: string;
    readonly env?: Readonly<Record<string, string | undefined>>;
    readonly extendEnv?: boolean;
    readonly requestTimeout?: Duration.Input;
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

function incomingLines({ getError, pendingRequests, handleServerRequest, notifications, respondError }: {
    getError: Effect.Effect<Option.Option<CodexAppServerError>>;
    pendingRequests: PendingRequests;
    handleServerRequest: (request: CodexServerRequest) => Effect.Effect<void, never, Scope.Scope>;
    notifications: Queue.Queue<CodexServerNotification, Cause.Done<void>>;
    respondError: CodexAppServerClient["respondError"];
}) {
    const routeMessage = (message: unknown) =>
        Effect.gen(function* () {
            if (Option.isSome(yield* getError)) {
                return;
            }
            if (isIncomingResponse(message)) {
                return yield* handleResponse(pendingRequests, message);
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

    return (line: string) => {
        if (line.trim().length === 0) {
            return Effect.void;
        }
        return decodeWireMessage(line).pipe(Effect.flatMap(routeMessage));
    };
}

// ============================================================================
// 核心客户端构造：基于 ChildProcessHandle
// 来源：T3 `protocol.ts:161-585`、`client.ts:100-321`
// ============================================================================
export const makeCodexAppServerClientFromHandle = (
    handle: ChildProcessSpawner.ChildProcessHandle,
    options: Pick<
        CodexAppServerClientOptions,
        "maxIncomingMessageBytes" | "onServerRequest" | "requestTimeout"
    > = {},
): Effect.Effect<CodexAppServerClient, never, Scope.Scope> =>
    Effect.gen(function* () {
        const stderrTail = yield* makeStderrTail(handle.stderr);
        const pendingRequests = yield* makeRpcRequestTable<ClientRequestMethod, CodexAppServerError>();
        const outgoing = yield* Queue.unbounded<string | { line: string; written: Deferred.Deferred<void> }, Cause.Done<void>>();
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
            confirmWrite = false,
        ): Effect.Effect<void, CodexAppServerError> =>
            Effect.gen(function* () {
                const closed = yield* termination.getError;
                if (Option.isSome(closed)) {
                    return yield* closed.value;
                }
                const encoded = yield* encodeWireMessage(message);
                const written = confirmWrite ? yield* Deferred.make<void>() : undefined;
                const accepted = yield* Queue.offer(outgoing, written ? { line: encoded, written } : encoded);
                if (!accepted) {
                    const latest = yield* termination.getError;
                    return yield* Option.getOrElse(
                        latest,
                        () => new CodexAppServerProtocolError({ operation: "input-stream-ended" }),
                    );
                }
                if (written) yield* Effect.raceFirst(Deferred.await(written), termination.await);
            });

        const respond: CodexAppServerClient["respond"] = (id, result) =>
            offerOutgoing({ id, result }, true);

        const respondError: CodexAppServerClient["respondError"] = (id, error) =>
            offerOutgoing({ id, error }, true);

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

        const handleLine = incomingLines({ getError: termination.getError, pendingRequests, handleServerRequest, notifications, respondError });
        const jsonlReader = makeJsonlReader(maxIncomingMessageBytes, () => new CodexAppServerProtocolError({
            operation: "read-input-stream", cause: new Error(`Incoming message exceeded ${maxIncomingMessageBytes} bytes.`),
        }), handleLine);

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
            timeout: options.requestTimeout ?? "30 seconds",
            pendingRequests,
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
