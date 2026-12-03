import type { TFunction } from "i18next";
import { ApiClientError } from "@/api/orpc-client";

export type ThreadFailureKind =
  | "respondUnconfirmed"
  | "bindContext"
  | "sendCommandConflict"
  | "sendRejected"
  | "sendUnconfirmed"
  | "stopUnconfirmed"
  | "promoteReceiptMismatch"
  | "promoteCommandConflict"
  | "promoteRejected"
  | "promoteUnconfirmed";

export interface ThreadFailure {
  kind: ThreadFailureKind;
  code?: string;
  detail?: string;
}

const codeKeys = {
  "Runtime:SteerUnavailable": "codeSteerUnavailable",
  "Server:InternalError": "codeServerInternal",
  "Http:InvalidInput": "codeHttpInvalidInput",
  "Http:ForbiddenCrossSite": "codeHttpForbiddenCrossSite",
  "Client:NetworkError": "codeClientNetwork",
  "Client:InvalidResponse": "codeClientInvalidResponse",
  "Client:HttpError": "codeClientHttp",
  "Runtime:PolicyNotAllowed": "codePolicyNotAllowed",
  "Runtime:RequestNotFound": "codeRequestNotFound",
  "Runtime:InvalidResponse": "codeRuntimeInvalidResponse",
  "Runtime:ResponseRejected": "codeResponseRejected",
  "Runtime:PendingRequestBlocksAction": "codePendingRequestBlocks",
  "Project:NotFound": "codeProjectNotFound",
  "Thread:AlreadyExists": "codeThreadAlreadyExists",
  "Thread:NotFound": "codeThreadNotFound",
  "Thread:BusyCannotSettle": "codeThreadBusyCannotSettle",
  "Run:NotFound": "codeRunNotFound",
  "Project:AlreadyRegistered": "codeProjectAlreadyRegistered",
  "WorktreeSlot:AlreadyRegistered": "codeWorktreeAlreadyRegistered",
  "Runtime:WorktreeUnavailable": "codeWorktreeUnavailable",
  "Runtime:ThreadBindingChanged": "codeThreadBindingChanged",
  "Runtime:ModelUnavailable": "codeModelUnavailable",
  "Runtime:RunNotCancellable": "codeRunNotCancellable",
  "Runtime:CancelRejected": "codeCancelRejected",
  "Runtime:CancelUnconfirmed": "codeCancelUnconfirmed",
} as const;

export function toThreadFailure(kind: ThreadFailureKind, error: unknown): ThreadFailure {
  if (!(error instanceof ApiClientError)) return { kind, ...(error instanceof Error && { detail: error.message }) };
  const { code, message } = error.errorInfo;
  return {
    kind,
    ...(code && { code }),
    ...(message && { detail: message }),
  };
}

export function formatThreadFailure({ kind, code }: ThreadFailure, t: TFunction<"errors">): string {
  const action = t(kind);
  if (!code) return action;
  const reason = Object.hasOwn(codeKeys, code) ? codeKeys[code as keyof typeof codeKeys] : undefined;
  return reason ? t("withCodeReason", { action, code, reason: t(reason) }) : t("withCode", { action, code });
}
