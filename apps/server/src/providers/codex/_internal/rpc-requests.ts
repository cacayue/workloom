import type * as Duration from "effect/Duration";
import * as Context from "effect/Context";
import * as Deferred from "effect/Deferred";
import { type CodexAppServerError, CodexAppServerProtocolError, CodexAppServerRequestError } from "../errors.ts";
import { type ClientRequestMethod, type ClientRequestResponsesByMethod, type JsonRpcIncomingResponse, decodeClientRequestResponse } from "../protocol.ts";
import * as Effect from "effect/Effect";
import type { ProviderTurnInput, RpcRequestTable } from "@workloom/provider-core";
import type { CodexAppServerClient } from "../app-server-client.ts";

export type PendingRequests = RpcRequestTable<ClientRequestMethod, CodexAppServerError>;
export const authorizeTurnStart = Context.Reference<ProviderTurnInput["authorizeStart"]>("codex/authorize-turn-start", {
    defaultValue: () => undefined,
});

export const makeRequest = (options: {
    readonly timeout: Duration.Input;
    readonly pendingRequests: PendingRequests;
    readonly offerOutgoing: (
        message: Record<string, unknown>,
    ) => Effect.Effect<void, CodexAppServerError>;
}): CodexAppServerClient["request"] =>
    (method, ...args) => Effect.suspend(() => {
        const started = performance.now();
        const request = options.pendingRequests.request(method, id => {
            const send = Effect.suspend(() => options.offerOutgoing({
                id, method, ...(args[0] === undefined ? {} : { params: args[0] }),
            }));
            if (method !== "turn/start") return send;
            return authorizeTurnStart.pipe(Effect.flatMap(authorize => {
                const denied = authorize?.();
                return denied ? Effect.fail(new CodexAppServerProtocolError({
                    operation: "dispatch-authority-changed", method, cause: denied,
                })) : send;
            }));
        }, options.timeout, requestId => new CodexAppServerProtocolError({
            operation: "request-timeout", method, requestId,
        }));
        const observed = request.pipe(Effect.onExit(exit => Effect.logDebug("Codex RPC").pipe(Effect.annotateLogs({
            method, durationMs: performance.now() - started, outcome: exit._tag,
        }))));
        return observed as Effect.Effect<ClientRequestResponsesByMethod[typeof method], CodexAppServerError>;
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
