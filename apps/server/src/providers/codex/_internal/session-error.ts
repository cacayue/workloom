import type { CodexAppServerError } from "../errors.ts";
import { ProviderSessionError } from "@workloom/provider-core";

export function toProviderSessionError(
  error: CodexAppServerError,
  fallbackCode = "codex.session_error",
): ProviderSessionError {
  switch (error._tag) {
    case "CodexAppServerSpawnError":
      return new ProviderSessionError({
        code: "codex.spawn_failed",
        message: error.message,
        cause: error,
      });
    case "CodexAppServerProcessExitedError":
      return new ProviderSessionError({
        code: "codex.process_exited",
        message: error.message,
        cause: error,
      });
    case "CodexAppServerProtocolError":
      return new ProviderSessionError({
        code: `codex.protocol.${error.operation}`,
        message: error.message,
        cause: error,
      });
    case "CodexAppServerRequestError":
      return new ProviderSessionError({
        code: error.method === "turn/steer" ? "codex.steer_rejected" : `codex.rpc.${error.code}`,
        ...(error.method === "turn/interrupt" ? { interruptRejected: true as const } : {}),
        ...((error.method === "turn/start" || error.method === "turn/steer") ? { dispatchDecision: "rejected" as const } : {}),
        message: error.message,
        cause: error,
      });
    default:
      return new ProviderSessionError({
        code: fallbackCode,
        message: String(error),
        cause: error,
      });
  }
}
