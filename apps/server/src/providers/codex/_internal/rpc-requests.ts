import * as Deferred from "effect/Deferred";
import { type CodexAppServerError, CodexAppServerProtocolError, CodexAppServerRequestError } from "../errors.ts";
import { type ClientRequestMethod, type ClientRequestResponsesByMethod, type JsonRpcIncomingResponse, decodeClientRequestResponse } from "../protocol.ts";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as Option from "effect/Option";
import type { CodexAppServerClient } from "../app-server-client.ts";

interface PendingRequest {
    readonly deferred: Deferred.Deferred<unknown, CodexAppServerError>;
    readonly method: ClientRequestMethod;
}

export interface PendingRequests {
    readonly allocateId: () => Effect.Effect<number>;
    readonly register: (id: string, entry: PendingRequest) => Effect.Effect<void>;
    readonly take: (id: string) => Effect.Effect<PendingRequest | undefined>;
    readonly failAll: (error: CodexAppServerError) => Effect.Effect<void>;
}

export const makePendingRequests = (): Effect.Effect<PendingRequests> =>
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

export const makeRequest = (options: {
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

            const request = Effect.acquireUseRelease(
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
            const needsDeadline = ["initialize", "thread/start", "thread/resume", "turn/start"].includes(method);
            const rawResult = yield* (needsDeadline ? request.pipe(Effect.timeoutOrElse({
                duration: "30 seconds",
                orElse: () => Effect.fail(new CodexAppServerProtocolError({ operation: "request-timeout", method, requestId: key })),
            })) : request);

            return rawResult as ClientRequestResponsesByMethod[typeof method];
        });

export const handleResponse = (pendingRequests: PendingRequests, response: JsonRpcIncomingResponse): Effect.Effect<void> =>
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
