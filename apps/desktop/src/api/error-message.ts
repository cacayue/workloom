import { ApiClientError } from "./orpc-client.ts";

export function getApiErrorMessage(error: unknown, fallback: string) {
  if (!(error instanceof ApiClientError)) return fallback;
  const { code, message } = error.errorInfo;
  return `${fallback}：${code ? `[${code}] ` : ""}${message}`;
}
