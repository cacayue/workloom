import type * as Duration from "effect/Duration";
import * as Deferred from "effect/Deferred";
import { type CodexAppServerError, CodexAppServerProtocolError, CodexAppServerRequestError } from "../errors.ts";
import { type ClientRequestMethod, type ClientRequestResponsesByMethod, type JsonRpcIncomingResponse, decodeClientRequestResponse } from "../protocol.ts";
import * as Effect from "effect/Effect";
import type { RpcRequestTable } from "@workloom/provider-core";
import type { CodexAppServerClient } from "../app-server-client.ts";

export type PendingRequests = RpcRequestTable<ClientRequestMethod, CodexAppServerError>;

export const makeRequest = (options: {
    readonly timeout: Duration.Input;
    readonly pendingRequests: PendingRequests;
    readonly offerOutgoing: (
        message: Record<string, unknown>,
    ) => Effect.Effect<void, CodexAppServerError>;
}): CodexAppServerClient["request"] =>
    (method, ...args) => options.pendingRequests.request(method, id => options.offerOutgoing({
        id, method, ...(args[0] === undefined ? {} : { params: args[0] }),
    }), options.timeout, requestId => new CodexAppServerProtocolError({
        operation: "request-timeout", method, requestId,
    })) as Effect.Effect<ClientRequestResponsesByMethod[typeof method], CodexAppServerError>;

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
