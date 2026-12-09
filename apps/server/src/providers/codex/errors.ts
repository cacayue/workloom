import * as Schema from "effect/Schema";
import type { JsonRpcError } from "./protocol.ts";

export const CodexAppServerProtocolOperation = Schema.Literals([
  "request-timeout",
  "encode-wire-message",
  "decode-wire-message",
  "decode-response-payload",
  "decode-request-payload",
  "decode-notification-payload",
  "route-wire-message",
  "read-input-stream",
  "write-output-stream",
  "read-process-exit-status",
  "input-stream-ended",
]);
export type CodexAppServerProtocolOperation = typeof CodexAppServerProtocolOperation.Type;

export class CodexAppServerSpawnError extends Schema.TaggedError<CodexAppServerSpawnError>()(
  "CodexAppServerSpawnError",
  {
    command: Schema.optionalKey(Schema.String),
    cause: Schema.Defect(),
  },
) {
  override get message(): string {
    return this.command !== undefined
      ? `Failed to spawn Codex App Server process for command: ${this.command}`
      : "Failed to spawn Codex App Server process";
  }
}

export class CodexAppServerProcessExitedError extends Schema.TaggedError<CodexAppServerProcessExitedError>()(
  "CodexAppServerProcessExitedError",
  {
    code: Schema.optionalKey(Schema.Number),
    pid: Schema.optionalKey(Schema.Int),
    stderr: Schema.optionalKey(Schema.String),
    cause: Schema.optionalKey(Schema.Defect()),
  },
) {
  override get message(): string {
    const base =
      this.code === undefined
        ? "Codex App Server process exited"
        : `Codex App Server process exited with code ${this.code}`;
    return this.stderr !== undefined ? `${base}: ${this.stderr}` : base;
  }
}

export class CodexAppServerProtocolError extends Schema.TaggedError<CodexAppServerProtocolError>()(
  "CodexAppServerProtocolError",
  {
    operation: CodexAppServerProtocolOperation,
    method: Schema.optionalKey(Schema.String),
    requestId: Schema.optionalKey(Schema.String),
    cause: Schema.optionalKey(Schema.Defect()),
  },
) {
  override get message(): string {
    const methodSuffix = this.method === undefined ? "" : ` for method '${this.method}'`;
    return `Codex App Server protocol operation '${this.operation}' failed${methodSuffix}.`;
  }
}

export class CodexAppServerRequestError extends Schema.TaggedError<CodexAppServerRequestError>()(
  "CodexAppServerRequestError",
  {
    code: Schema.Number,
    errorMessage: Schema.String,
    method: Schema.optionalKey(Schema.String),
    requestId: Schema.optionalKey(Schema.String),
    data: Schema.optionalKey(Schema.Unknown),
  },
) {
  override get message(): string {
    return this.errorMessage;
  }

  static fromJsonRpcError(
    error: JsonRpcError,
    context: { readonly method?: string; readonly requestId?: string } = {},
  ): CodexAppServerRequestError {
    return new CodexAppServerRequestError({
      code: error.code,
      errorMessage: error.message,
      ...(context.method === undefined ? {} : { method: context.method }),
      ...(context.requestId === undefined ? {} : { requestId: context.requestId }),
      ...(error.data === undefined ? {} : { data: error.data }),
    });
  }

  toJsonRpcError(): JsonRpcError {
    return {
      code: this.code,
      message: this.errorMessage,
      ...(this.data === undefined ? {} : { data: this.data }),
    };
  }
}

export const CodexAppServerError = Schema.Union([
  CodexAppServerSpawnError,
  CodexAppServerProcessExitedError,
  CodexAppServerProtocolError,
  CodexAppServerRequestError,
]);
export type CodexAppServerError = typeof CodexAppServerError.Type;

export const isCodexAppServerError = Schema.is(CodexAppServerError);