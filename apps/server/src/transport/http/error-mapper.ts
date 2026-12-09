import { ORPCError } from "@orpc/server";
import { RuntimeError } from "../../runtime/runtime-errors.ts";
import { errorEnvelopeSchema, type ErrorEnvelope } from "@workloom/contracts";

export function errorEnvelope(error: ORPCError<string, unknown>): ErrorEnvelope {
  if (error.status >= 500) return { error: { code: "Server:InternalError", message: "请求失败" } };
  const parsed = errorEnvelopeSchema.safeParse(error.data);
  if (parsed.success) return parsed.data;
  return { error: { code: error.status === 400 ? "Http:InvalidInput" : `Http:${error.code}`, message: error.message } };
}

export function notFound() {
  return mapRuntimeError(new RuntimeError("Thread:NotFound"));
}

function mapRuntimeError(error: RuntimeError) {
  return new ORPCError(error.status === 400 ? "BAD_REQUEST" : error.status === 404 ? "NOT_FOUND" : "CONFLICT", {
    data: { error: { code: error.code, message: error.message } },
  });
}

export async function runtimeResponse<T>(action: () => T | Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (error) {
    throw error instanceof RuntimeError ? mapRuntimeError(error) : error;
  }
}
