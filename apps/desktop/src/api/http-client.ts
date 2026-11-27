import type { z } from "zod";
import { errorEnvelopeSchema, errorInfoSchema, type ErrorInfo } from "@workloom/contracts";

export class ApiClientError extends Error {
  readonly errorInfo: ErrorInfo;
  readonly status: number | undefined;

  constructor(info: ErrorInfo, status?: number) {
    super(info.message);
    this.name = "ApiClientError";
    this.errorInfo = info;
    this.status = status;
  }
}

function isAbort(error: unknown) {
  return typeof error === "object" && error !== null && "name" in error && error.name === "AbortError";
}

// shortcut: fixed paths and no request body, replace with the OpenAPI client in S05.
export async function requestJson<T>(endpoint: {
  readonly "~orpc": {
    readonly route: { readonly path?: string; readonly method?: string };
    readonly outputSchema?: z.ZodType<T>;
  };
}, signal?: AbortSignal): Promise<T> {
  const { route: { path, method }, outputSchema } = endpoint["~orpc"];
  if (path === undefined || method === undefined || outputSchema === undefined) {
    throw new Error("HTTP endpoint requires a path, method and output schema");
  }
  let response: Response;
  try {
    response = await fetch(path, { method, ...(signal !== undefined && { signal }) });
  } catch (error) {
    if (isAbort(error)) throw error;
    throw new ApiClientError({ code: "Client:NetworkError", message: error instanceof Error ? error.message : "网络请求失败" });
  }
  let data: unknown;
  try {
    data = await response.json();
  } catch (error) {
    if (isAbort(error)) throw error;
    if (response.ok) throw new ApiClientError({ code: "Client:InvalidResponse", message: "响应不是有效的 JSON" }, response.status);
  }
  if (!response.ok) {
    const flat = errorInfoSchema.safeParse(data);
    const info = flat.success ? flat.data : errorEnvelopeSchema.safeParse(data).data?.error;
    throw new ApiClientError(info ?? { code: "Client:HttpError", message: `HTTP ${response.status}` }, response.status);
  }
  const parsed = outputSchema.safeParse(data);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new ApiClientError({ code: "Client:InvalidResponse", message: `${issue.path.join(".") || "$"}: ${issue.message}` }, response.status);
  }
  return parsed.data;
}
