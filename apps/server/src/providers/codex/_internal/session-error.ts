import { rpcFailureSchema, type RpcFailure } from "@workloom/contracts";
import type { CodexAppServerRequestError } from "../errors.ts";
import type { CodexAppServerError } from "../errors.ts";
import { ProviderSessionError } from "@workloom/provider-core";

export type CodexSessionErrorCode = `codex.${string}`;
export function codexSessionError(code: CodexSessionErrorCode, options: Omit<ConstructorParameters<typeof ProviderSessionError>[0], "code">) {
  return new ProviderSessionError({ ...options, code });
}

function rpcFailure(error: CodexAppServerRequestError): RpcFailure | undefined {
  if (!Number.isSafeInteger(error.code)) return undefined;
  const rpcMethod = rpcFailureSchema.shape.rpcMethod.safeParse(error.method).data ?? "other";
  const facts: RpcFailure = { rpcMethod, rpcCode: error.code, rpcReason: "request_rejected" };
  if (rpcMethod !== "thread/start" && rpcMethod !== "thread/resume") return facts;
  if (error.code === -32001 && error.message === "Server overloaded; retry later.") facts.rpcReason = "overloaded";
  if (error.code !== -32600) return facts;
  const data = error.data;
  if (data && typeof data === "object" && "reason" in data && data.reason === "serverShuttingDown")
    facts.rpcReason = "server_shutting_down";
  else if (error.message === "Workspace change in progress; retry when it completes") facts.rpcReason = "workspace_changing";
  else if (rpcMethod === "thread/resume" && /^thread .+ is closing; retry thread\/resume after the thread is closed$/.test(error.message))
    facts.rpcReason = "thread_closing";
  return facts;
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
    case "CodexAppServerRequestError": {
      const facts = rpcFailure(error);
      return codexSessionError(error.method === "turn/steer" ? "codex.steer_rejected" : `codex.rpc.${error.code}`, {
        ...(facts && { rpcFailure: facts }),
        ...(error.method === "turn/interrupt" ? { interruptRejected: true as const } : {}),
        ...((error.method === "thread/fork" || error.method === "turn/start" || error.method === "turn/steer") ? { dispatchDecision: "rejected" as const } : {}),
        message: error.message,
        cause: error,
      });
    }
    default:
      return codexSessionError(fallbackCode, {
        message: String(error),
        cause: error,
      });
  }
}
