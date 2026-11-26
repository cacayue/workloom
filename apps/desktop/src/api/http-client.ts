import { z } from "zod";
import type { ErrorInfo } from "@workloom/contracts";

export class ApiClientError extends Error {
  readonly errorInfo: ErrorInfo;
  readonly status?: number;

  constructor(info: ErrorInfo, status?: number) {
    super(info.message);
    this.name = "ApiClientError";
    this.errorInfo = info;
    this.status = status;
  }
}

const errorInfo = z.object({ code: z.string().optional(), message: z.string() });
const httpError = z.union([errorInfo, z.object({ error: errorInfo }).transform(value => value.error)]);

function isAbort(error: unknown) {
  return typeof error === "object" && error !== null && "name" in error && error.name === "AbortError";
}

export async function requestJson<T>(url: string, options: {
  readonly method?: "GET" | "POST"; readonly signal?: AbortSignal; readonly schema: z.ZodType<T>;
}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { method: options.method, signal: options.signal });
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
    const parsed = httpError.safeParse(data);
    throw new ApiClientError(parsed.success ? parsed.data : { code: "Client:HttpError", message: `HTTP ${response.status}` }, response.status);
  }
  const parsed = options.schema.safeParse(data);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new ApiClientError({ code: "Client:InvalidResponse", message: `${issue.path.join(".") || "$"}: ${issue.message}` }, response.status);
  }
  return parsed.data;
}
