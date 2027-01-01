import type { CodexAppServerError } from "../errors.ts";
import { ProviderSessionError } from "@workloom/provider-core";

export type CodexSessionErrorCode = `codex.${string}`;
export function codexSessionError(code: CodexSessionErrorCode, options: Omit<ConstructorParameters<typeof ProviderSessionError>[0], "code">) {
  return new ProviderSessionError({ ...options, code });
}

export function toProviderSessionError(
  error: CodexAppServerError,
  fallbackCode: CodexSessionErrorCode = "codex.session_error",
): ProviderSessionError {
  switch (error._tag) {
    case "CodexAppServerSpawnError":
      return codexSessionError("codex.spawn_failed", {
        message: error.message,
        cause: error,
      });
    case "CodexAppServerProcessExitedError":
      return codexSessionError("codex.process_exited", {
        message: error.message,
        cause: error,
      });
    case "CodexAppServerProtocolError":
      if (error.operation === "dispatch-authority-changed" && error.cause instanceof ProviderSessionError) return error.cause;
      return codexSessionError(`codex.protocol.${error.operation}`, {
        message: error.message,
        cause: error,
      });
    case "CodexAppServerRequestError":
      return codexSessionError(error.method === "turn/steer" ? "codex.steer_rejected" : `codex.rpc.${error.code}`, {
        ...(error.method === "turn/interrupt" ? { interruptRejected: true as const } : {}),
        ...((error.method === "thread/fork" || error.method === "turn/start" || error.method === "turn/steer") ? { dispatchDecision: "rejected" as const } : {}),
        message: error.message,
        cause: error,
      });
    default:
      return codexSessionError(fallbackCode, {
        message: String(error),
        cause: error,
      });
  }
}
