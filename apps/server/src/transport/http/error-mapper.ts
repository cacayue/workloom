import { ORPCError } from "@orpc/server";
import { ExecutionPresetError } from "../../runtime/execution-presets.ts";
import { isRunExecutorBaseCode, RunExecutorError, RuntimeError } from "../../shared/runtime-errors.ts";
import { RUNTIME_ERROR_CODES, providerExecutionReasonSchema, rpcFailureSchema, errorEnvelopeSchema, type ErrorEnvelope } from "@workloom/contracts";

export function errorEnvelope(error: ORPCError<string, unknown>): ErrorEnvelope {
  const parsed = errorEnvelopeSchema.safeParse(error.data);
  if (error.status === 503 && error.code === "SERVICE_UNAVAILABLE" && parsed.data?.error.code === "Provider:Unavailable")
    return { error: { code: "Provider:Unavailable", message: "Provider 检测超时，请重试。" } };
  if (error.status === 500 && error.code === "INTERNAL_SERVER_ERROR" && parsed.data?.error.code === "Runtime:ExecutionFailed") {
    const { reasonCode, reason } = parsed.data.error.params ?? {};
    const rpc = reasonCode === "Runtime:DispatchFailed" ? rpcFailureSchema.safeParse(parsed.data.error.params).data : undefined;
    const safeReason = providerExecutionReasonSchema.safeParse(reason).data;
    return { error: { code: "Runtime:ExecutionFailed", message: "运行失败",
      ...(typeof reasonCode === "string" && isRunExecutorBaseCode(reasonCode) && {
        params: { reasonCode, ...rpc, ...(safeReason && { reason: safeReason }) },
      }) } };
  }
  if (error.status >= 500) return { error: { code: "Server:InternalError", message: "请求失败" } };
  if (parsed.success) return parsed.data;
  return { error: { code: error.status === 400 ? "Http:InvalidInput" : `Http:${error.code}`, message: error.message } };
}

export function mapHttpError(error: unknown) {
  if (error instanceof ORPCError) return error;
  if (error instanceof RunExecutorError) {
    const { baseCode } = error;
    const rpc = baseCode === "Runtime:DispatchFailed" ? rpcFailureSchema.safeParse(error.params).data : undefined;
    return new ORPCError("INTERNAL_SERVER_ERROR", {
      cause: error, data: { error: { code: "Runtime:ExecutionFailed", message: "运行失败", params: { reasonCode: baseCode, ...rpc, ...(error.params?.reason !== undefined && { reason: error.params.reason }) } } },
    });
  }
  if (error instanceof ExecutionPresetError) {
    const status = error.status === "not_found" ? "NOT_FOUND"
      : error.status === "forbidden" ? "FORBIDDEN"
      : error.status === "bad_request" ? "BAD_REQUEST"
      : "CONFLICT";
    return new ORPCError(status, { data: { error: { code: error.errorCode, message: error.message } } });
  }
  if (!(error instanceof RuntimeError)) return new ORPCError("INTERNAL_SERVER_ERROR");
  const includeReferenceId = Boolean(error.referenceId) && error.code !== RUNTIME_ERROR_CODES.PolicyNotAllowed;
  const mergedParams = includeReferenceId || error.params
    ? { ...error.params, ...(includeReferenceId && error.referenceId ? { referenceId: error.referenceId } : {}) }
    : undefined;
  return new ORPCError(error.status === 400 ? "BAD_REQUEST" : error.status === 404 ? "NOT_FOUND" : "CONFLICT", {
    data: { error: { code: error.code, message: error.message, ...(mergedParams && { params: mergedParams }) } },
  });
}

export async function runtimeResponse<T>(action: () => T | Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (error) {
    throw mapHttpError(error);
  }
}
