import { StdioJsonlTransport, EXIT_STATUS_GRACE } from "@workloom/provider-core";
import * as Effect from "effect/Effect";
import {
  type CodexAppServerError,
  CodexAppServerProtocolError,
  isCodexAppServerError,
} from "../errors.ts";
import type { ChildProcessSpawner } from "effect/process";
import { readProcessTerminationError } from "./stdio.ts";

type ExitStatusOr = (
    fallback: CodexAppServerError,
    operation: "read-input-stream" | "write-output-stream",
) => Effect.Effect<CodexAppServerError>;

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

export const { runStdoutReader, runStdinWriter } = StdioJsonlTransport<CodexAppServerError>(
  (operation, cause) => isCodexAppServerError(cause) ? cause : new CodexAppServerProtocolError({ operation, cause }),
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
