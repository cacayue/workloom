import { ApiClientError } from "./orpc-client.ts";

export function readDiagnosticError(error: unknown) {
  if (error instanceof ApiClientError) {
    const { code, message } = error.errorInfo;
    return { code, raw: [code, message].filter(Boolean).join("\n") };
  }
  return { code: undefined, raw: error instanceof Error ? error.message : typeof error === "string" ? error : "" };
}
