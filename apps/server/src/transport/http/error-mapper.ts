import { ORPCError } from "@orpc/server";
import { RunExecutorError, RuntimeError } from "../../shared/runtime-errors.ts";
import { errorEnvelopeSchema, type ErrorEnvelope } from "@workloom/contracts";

export function errorEnvelope(error: ORPCError<string, unknown>): ErrorEnvelope {
  const parsed = errorEnvelopeSchema.safeParse(error.data);
  if (error.status === 503 && error.code === "SERVICE_UNAVAILABLE" && parsed.data?.error.code === "Provider:Unavailable")
    return { error: { code: "Provider:Unavailable", message: "Provider 检测超时，请重试。" } };
  if (error.status >= 500) {
    return parsed.data?.error.code === "Runtime:ExecutionFailed"
      ? { error: { code: "Runtime:ExecutionFailed", message: "运行失败" } }
      : { error: { code: "Server:InternalError", message: "请求失败" } };
  }
  if (parsed.success) return parsed.data;
  return { error: { code: error.status === 400 ? "Http:InvalidInput" : `Http:${error.code}`, message: error.message } };
}

export function mapHttpError(error: unknown) {
  if (error instanceof ORPCError) return error;
  if (error instanceof RunExecutorError) return new ORPCError("INTERNAL_SERVER_ERROR", {
    data: { error: { code: "Runtime:ExecutionFailed", message: "运行失败" } },
  });
  if (!(error instanceof RuntimeError)) return new ORPCError("INTERNAL_SERVER_ERROR");
  return new ORPCError(error.status === 400 ? "BAD_REQUEST" : error.status === 404 ? "NOT_FOUND" : "CONFLICT", {
    data: { error: { code: error.code, message: error.message } },
  });
}

export async function runtimeResponse<T>(action: () => T | Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (error) {
    throw mapHttpError(error);
  }
}
