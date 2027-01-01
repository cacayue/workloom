import { ApiClientError } from "./orpc-client.ts";

export function readDiagnosticError(error: unknown) {
  if (error instanceof ApiClientError) {
    return { code: error.errorInfo.code, details: diagnosticText(error.errorInfo.code, error.status) };
  }
  return { code: undefined };
}

const technical = new Set(["Server:InternalError", "Client:NetworkError", "Client:HttpError",
  "Client:InvalidResponse", "Runtime:InvalidResponse", "Runtime:ExecutionFailed", "Runtime:DispatchFailed"]);

export function diagnosticText(code: string | undefined, status?: number) {
  if (!code || !technical.has(code)) return undefined;
  return status && Number.isInteger(status) && status >= 100 && status <= 599 ? code + "\nHTTP " + status : code;
}
