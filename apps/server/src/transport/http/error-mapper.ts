import { ORPCError } from "@orpc/server";
import { errorEnvelopeSchema, type ErrorEnvelope } from "@workloom/contracts";

export function errorEnvelope(error: ORPCError<string, unknown>): ErrorEnvelope {
  if (error.status >= 500) return { error: { code: "Server:InternalError", message: "请求失败" } };
  const parsed = errorEnvelopeSchema.safeParse(error.data);
  if (parsed.success) return parsed.data;
  return { error: { code: error.status === 400 ? "Http:InvalidInput" : `Http:${error.code}`, message: error.message } };
}

export function notFound() {
  return new ORPCError("NOT_FOUND", { data: { error: { code: "Thread:NotFound", message: "Thread 不存在" } } });
}
